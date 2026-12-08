import type { SaleDetail } from "@tadaima/api";

/**
 * Normaliza "cómo se pagó" una venta a una estructura única que consumen el
 * ticket (impresión/reimpresión) y los detalles del Historial (SellPage Caja +
 * SalesPage). Antes cada superficie reconstruía el desglose por su cuenta y la
 * reimpresión perdía los dólares/efectivo/cambio (usaba el TC de HOY en vez del
 * de la venta). Toda la verdad vive ahora en el backend:
 *   - payments[]          → método(s) + monto MXN
 *   - cash_received_usd    → dólares físicos recibidos
 *   - exchange_rate        → TC snapshot al cobrar
 *   - cash_received        → efectivo total entregado en MXN (incluye USD)
 *   - change_amount        → cambio devuelto en MXN
 */

/** Nombre corto para la UI: "Tarjeta débito/crédito" → "Tarjeta" (no cabe). */
export const shortMethodName = (name: string): string =>
  /tarjeta/i.test(name) ? "Tarjeta" : name;

export interface PaymentLine {
  name: string;
  amount: number;
}

export interface PaymentSummary {
  /** Etiqueta corta: "Efectivo" | "Tarjeta" | "Transferencia" | "Mixto" | … */
  methodLabel: string;
  /** Un renglón por pago registrado (para cobros divididos / mixtos). */
  lines: PaymentLine[];
  /** ¿se usó más de un método distinto? */
  isMixed: boolean;
  /** Dólares físicos recibidos (0 si no entraron USD). */
  usd: number;
  /** TC USD→MXN usado al cobrar (snapshot), o null. */
  exchangeRate: number | null;
  /** Equivalente en MXN de los dólares recibidos (usd × TC). */
  usdAsMxn: number;
  /** Efectivo total entregado en MXN, incluye USD convertido. null si no fue efectivo. */
  cashReceived: number | null;
  /** Porción en pesos del efectivo (cashReceived − usdAsMxn). null si no aplica. */
  pesosCash: number | null;
  /** Cambio devuelto en MXN. null si no aplica. */
  change: number | null;
  /** ¿entraron dólares físicos? */
  hasUsd: boolean;
}

/** Un pago, con lo único que el resumen lee (sirve para ventas y para preventas). */
export interface PaymentLike {
  amount?: number | null;
  payment_method?: { name: string } | null;
}

/** Shape mínimo que necesita el resumen — compatible con SaleDetail. */
export type SaleLikeForPayment = Pick<
  SaleDetail,
  "cash_received_usd" | "exchange_rate" | "cash_received" | "change_amount"
> & { payments?: ReadonlyArray<PaymentLike> | null };

export function buildPaymentSummary(sale: SaleLikeForPayment): PaymentSummary {
  const payments = sale.payments ?? [];
  const lines: PaymentLine[] = payments.map((p) => ({
    name: shortMethodName(p.payment_method?.name ?? "Efectivo"),
    amount: p.amount ?? 0,
  }));

  const distinct = new Set(lines.map((l) => l.name.toLowerCase()));
  const isMixed = distinct.size > 1;
  const methodLabel =
    lines.length === 0 ? "Efectivo" : isMixed ? "Mixto" : lines[0]!.name;

  const usd = Number(sale.cash_received_usd ?? 0) || 0;
  const exchangeRate = sale.exchange_rate != null ? Number(sale.exchange_rate) : null;
  const usdAsMxn = usd > 0 && exchangeRate ? usd * exchangeRate : 0;

  const cashReceived = sale.cash_received != null ? Number(sale.cash_received) : null;
  const change = sale.change_amount != null ? Number(sale.change_amount) : null;
  const pesosCash = cashReceived != null ? Math.max(0, cashReceived - usdAsMxn) : null;

  return {
    methodLabel,
    lines,
    isMixed,
    usd,
    exchangeRate,
    usdAsMxn,
    cashReceived,
    pesosCash,
    change,
    hasUsd: usd > 0,
  };
}

/** Efectivo de un registro de cobro: una venta o un pago de preventa. */
export type CashRecord = Partial<
  Pick<SaleDetail, "cash_received_usd" | "exchange_rate" | "cash_received" | "change_amount">
>;

const num = (v: unknown): number => Number(v ?? 0) || 0;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/**
 * Junta el efectivo de varios registros (2026-12-07, dólares en preventas). Los
 * dólares de un ticket se guardan en UN registro (la venta, la liquidación o el
 * anticipo), pero un folio puede traer varios cobros con dólares de días
 * distintos: se suman y el TC es el promedio ponderado, así `usd × TC` da
 * exactamente los pesos que valían. Sin efectivo registrado, todo en null.
 */
export function combineCash(records: ReadonlyArray<CashRecord | null | undefined>): Required<CashRecord> {
  const present = records.filter((r): r is CashRecord => r != null);
  const usd = round2(present.reduce((s, r) => s + num(r.cash_received_usd), 0));
  const usdMxn = present.reduce((s, r) => s + num(r.cash_received_usd) * num(r.exchange_rate), 0);
  const withReceived = present.filter((r) => r.cash_received != null);
  const withChange = present.filter((r) => r.change_amount != null);
  return {
    cash_received_usd: usd > 0 ? usd : null,
    exchange_rate: usd > 0 && usdMxn > 0 ? usdMxn / usd : null,
    cash_received: withReceived.length > 0 ? round2(withReceived.reduce((s, r) => s + num(r.cash_received), 0)) : null,
    change_amount: withChange.length > 0 ? round2(withChange.reduce((s, r) => s + num(r.change_amount), 0)) : null,
  };
}

/**
 * «Cómo se pagó» de un folio en el Historial de Caja: sus pagos (anticipo y
 * liquidaciones) más los de la venta que se cobró con él en la misma mesa, con
 * los dólares, el efectivo recibido y el cambio de todos.
 */
export function buildPresalePaymentSummary(
  order: { payments?: ReadonlyArray<PaymentLike & CashRecord> | null },
  pairedSale?: SaleLikeForPayment | null,
): PaymentSummary {
  const own = order.payments ?? [];
  return buildPaymentSummary({
    payments: [...own, ...(pairedSale?.payments ?? [])],
    ...combineCash([...own, pairedSale]),
  });
}
