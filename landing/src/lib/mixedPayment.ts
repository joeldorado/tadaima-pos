/**
 * Pago Mixto: dos métodos en la misma venta (Joel 2026-08-05; cualquier par
 * desde 2026-11-28 — Efectivo + Transferencia, Efectivo + Tarjeta o
 * Tarjeta + Transferencia).
 *
 * Modelo "split por monto" (patrón Square/Clover): el cajero captura UN monto
 * y el otro método es EL RESTO. Se captura la Tarjeta si va en el par (lo que
 * se pasa por la terminal); si no, la Transferencia. El efectivo siempre es el
 * resto, así conserva su cálculo de cambio. El resto se deriva restando del
 * mismo `total` que viaja al backend: `captured + rest` suma EXACTO el total —
 * el checkout valida `Σ payments == total` (±0.01).
 *
 * La comisión de la terminal sale solo de la parte con tarjeta y la absorbe la
 * tienda. El Mixto NO cambia el precio (Joel 2026-11-28): la tarjeta ahí solo es
 * cómo se cobra. Solo la Tarjeta sola cobra Normal (`methodForcesNormalPrice`).
 */
import type { TablePayment } from "./presalePayments"

export type MixMethod = "Efectivo" | "Tarjeta" | "Transferencia"
export type MixPair = readonly [MixMethod, MixMethod]

/** Ids del catálogo de métodos de pago (seeder): los mismos que usa Caja. */
export const MIX_METHOD_IDS: Readonly<Record<MixMethod, number>> = {
  Efectivo: 1,
  Tarjeta: 2,
  Transferencia: 4,
}

/** Los tres pares que ofrece Caja, en el orden en que se muestran. */
export const MIX_PAIRS: readonly MixPair[] = [
  ["Efectivo", "Transferencia"],
  ["Efectivo", "Tarjeta"],
  ["Tarjeta", "Transferencia"],
]

/** El de siempre: lo que era Mixto antes del 2026-11-28. */
export const DEFAULT_MIX_PAIR: MixPair = MIX_PAIRS[0]!

const MIX_METHODS: readonly MixMethod[] = ["Efectivo", "Tarjeta", "Transferencia"]

/**
 * Par válido en su orden canónico (el de `MIX_PAIRS`). Cualquier otra cosa
 * (carrito guardado viejo, valor roto) cae al par de siempre.
 */
export function normalizeMixPair(raw: unknown): MixPair {
  if (!Array.isArray(raw) || raw.length !== 2) return DEFAULT_MIX_PAIR
  const [a, b] = raw as unknown[]
  if (!MIX_METHODS.includes(a as MixMethod) || !MIX_METHODS.includes(b as MixMethod) || a === b) {
    return DEFAULT_MIX_PAIR
  }
  return MIX_PAIRS.find((p) => p.includes(a as MixMethod) && p.includes(b as MixMethod)) ?? DEFAULT_MIX_PAIR
}

export const sameMixPair = (a: MixPair, b: MixPair): boolean =>
  a.includes(b[0]) && a.includes(b[1])

export const mixHasCard = (pair: MixPair): boolean => pair.includes("Tarjeta")
export const mixHasCash = (pair: MixPair): boolean => pair.includes("Efectivo")

/** Método cuyo monto captura el cajero: Tarjeta si va en el par; si no, Transferencia. */
export function capturedMethodOf(pair: MixPair): MixMethod {
  return mixHasCard(pair) ? "Tarjeta" : "Transferencia"
}

/** El otro método: se lleva el resto del total. */
export function restMethodOf(pair: MixPair): MixMethod {
  const captured = capturedMethodOf(pair)
  return pair[0] === captured ? pair[1] : pair[0]
}

/** Etiqueta del par para botones y tickets: «Efectivo + Tarjeta». */
export const mixPairLabel = (pair: MixPair): string => `${pair[0]} + ${pair[1]}`

/** Texto del campo que captura el cajero. */
export function capturedFieldLabel(pair: MixPair): string {
  return capturedMethodOf(pair) === "Tarjeta" ? "Monto con tarjeta" : "Monto por transferencia"
}

/**
 * ¿El cobro pasa por terminal? Con Tarjeta sola o con un Mixto que la lleva.
 * Decide si se pide terminal y si se enseña la comisión; NO el precio (eso es
 * `methodForcesNormalPrice` en socioPrice.ts).
 */
export function paysWithCard(method: string | undefined, pair: MixPair | undefined): boolean {
  if (method === "Tarjeta") return true
  return method === "Mixto" && mixHasCard(pair ?? DEFAULT_MIX_PAIR)
}

/**
 * Qué lados toca un cobro para las restricciones de producto y promo: tarjeta,
 * y «efectivo» (todo lo que no es tarjeta, transferencia incluida, igual que
 * `SalePaymentRules::assertPaymentMethodsAllowed`). Un Mixto con tarjeta y
 * efectivo/transferencia toca los dos.
 */
export function paymentSides(method: string | undefined, pair: MixPair | undefined): { card: boolean; cash: boolean } {
  if (method === "Tarjeta") return { card: true, cash: false }
  if (method !== "Mixto") return { card: false, cash: true }
  const p = pair ?? DEFAULT_MIX_PAIR
  return { card: mixHasCard(p), cash: p.some((m) => m !== "Tarjeta") }
}

export type MixedSplitReason = "empty" | "zero" | "exceeds"

export interface MixedSplit {
  /** Monto capturado (Tarjeta o Transferencia), redondeado a 2 decimales. */
  captured: number
  /** El resto = total − captured (2 decimales). */
  rest: number
  /** true solo si 0 < captured < total. */
  valid: boolean
  reason?: MixedSplitReason
}

const round2 = (n: number): number => Math.round(n * 100) / 100

export function computeMixedSplit(total: number, capturedStr: string): MixedSplit {
  const trimmed = capturedStr.trim()
  if (trimmed === "") {
    return { captured: 0, rest: round2(total), valid: false, reason: "empty" }
  }

  const parsed = parseFloat(trimmed)
  const captured = Number.isFinite(parsed) ? round2(parsed) : 0
  if (captured <= 0) {
    return { captured: 0, rest: round2(total), valid: false, reason: "zero" }
  }

  const totalR = round2(total)
  if (captured >= totalR) {
    // captured == total sería un pago con un solo método — para eso ya existe
    // ese método; el mixto exige DOS porciones reales.
    return { captured, rest: 0, valid: false, reason: "exceeds" }
  }

  return { captured, rest: round2(totalR - captured), valid: true }
}

/** Cuánto va por cada método del par (0 en el que no va). */
export function mixAmounts(pair: MixPair, split: MixedSplit): Record<MixMethod, number> {
  const out: Record<MixMethod, number> = { Efectivo: 0, Tarjeta: 0, Transferencia: 0 }
  out[capturedMethodOf(pair)] = split.captured
  out[restMethodOf(pair)] = split.rest
  return out
}

/** Desglose para el ticket, con el efectivo primero cuando va. */
export function mixedBreakdown(pair: MixPair, split: MixedSplit): { name: MixMethod; amount: number }[] {
  const amounts = mixAmounts(pair, split)
  return MIX_METHODS.filter((m) => pair.includes(m)).map((m) => ({ name: m, amount: amounts[m] }))
}

export interface MixedPaymentRow {
  payment_method_id: number
  amount: number
  terminal_id?: number
}

/** `payments[]` de una venta Mixta: dos renglones; la terminal solo en el de tarjeta. */
export function mixedPayments(pair: MixPair, split: MixedSplit, terminalId?: number): MixedPaymentRow[] {
  return mixedBreakdown(pair, split).map(({ name, amount }) => ({
    payment_method_id: MIX_METHOD_IDS[name],
    amount,
    ...(name === "Tarjeta" && terminalId != null ? { terminal_id: terminalId } : {}),
  }))
}

/** Comisión de la terminal: solo sobre la parte con tarjeta. */
export function mixCommission(pair: MixPair, split: MixedSplit, commissionPercent: number): number {
  return round2(mixAmounts(pair, split).Tarjeta * commissionPercent / 100)
}

/**
 * Forma Mixto de `TablePayment` (reparto entre folio, venta y preventa nueva):
 * el monto capturado se reparte en orden y lo demás de cada bloque es el resto.
 */
export function mixtoTablePayment(
  pair: MixPair,
  captured: number,
  terminalId?: number,
): Omit<Extract<TablePayment, { kind: "mixto" }>, "kind"> {
  const withTerminal = (m: MixMethod) => ({
    methodId: MIX_METHOD_IDS[m],
    ...(m === "Tarjeta" && terminalId != null ? { terminalId } : {}),
  })
  return {
    rest: withTerminal(restMethodOf(pair)),
    captured: withTerminal(capturedMethodOf(pair)),
    capturedAmount: captured,
  }
}
