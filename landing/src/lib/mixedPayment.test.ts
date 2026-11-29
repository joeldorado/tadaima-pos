import { describe, expect, it } from "vitest"
import {
  DEFAULT_MIX_PAIR,
  capturedMethodOf,
  computeMixedSplit,
  mixCommission,
  mixedBreakdown,
  mixedPayments,
  mixtoTablePayment,
  normalizeMixPair,
  paymentSides,
  paysWithCard,
  restMethodOf,
} from "./mixedPayment"

describe("computeMixedSplit", () => {
  it("split normal: captured + rest suman exacto el total", () => {
    const split = computeMixedSplit(500, "200")
    expect(split).toEqual({ captured: 200, rest: 300, valid: true })
    expect(split.captured + split.rest).toBe(500)
  })

  it("transfer vacío es inválido (reason empty) y el efectivo queda como el total", () => {
    const split = computeMixedSplit(500, "")
    expect(split.valid).toBe(false)
    expect(split.reason).toBe("empty")
    expect(split.rest).toBe(500)
  })

  it("solo espacios cuenta como vacío", () => {
    expect(computeMixedSplit(500, "   ").reason).toBe("empty")
  })

  it("transfer 0 es inválido (reason zero)", () => {
    const split = computeMixedSplit(500, "0")
    expect(split.valid).toBe(false)
    expect(split.reason).toBe("zero")
  })

  it("transfer negativo es inválido (reason zero)", () => {
    expect(computeMixedSplit(500, "-50").reason).toBe("zero")
  })

  it("texto no numérico es inválido", () => {
    const split = computeMixedSplit(500, "abc")
    expect(split.valid).toBe(false)
    expect(split.reason).toBe("zero")
  })

  it("transfer igual al total es inválido (para eso está el método Transferencia)", () => {
    const split = computeMixedSplit(500, "500")
    expect(split.valid).toBe(false)
    expect(split.reason).toBe("exceeds")
    expect(split.rest).toBe(0)
  })

  it("transfer mayor al total es inválido (reason exceeds)", () => {
    expect(computeMixedSplit(500, "600").reason).toBe("exceeds")
  })

  it("redondea a 2 decimales y la suma sigue cuadrando con centavos", () => {
    // 0.1 + 0.2 típico de flotantes: 199.995 → 200.00; 333.33 − 200 = 133.33
    const split = computeMixedSplit(333.33, "199.995")
    expect(split.captured).toBe(200)
    expect(split.rest).toBe(133.33)
    expect(split.valid).toBe(true)
    expect(Math.round((split.captured + split.rest) * 100) / 100).toBe(333.33)
  })

  it("acepta decimales chicos mientras dejen porción de efectivo real", () => {
    const split = computeMixedSplit(100, "99.99")
    expect(split.valid).toBe(true)
    expect(split.rest).toBe(0.01)
  })
})

describe("par del Mixto", () => {
  it("se captura la tarjeta si va en el par; si no, la transferencia", () => {
    expect(capturedMethodOf(["Efectivo", "Transferencia"])).toBe("Transferencia")
    expect(restMethodOf(["Efectivo", "Transferencia"])).toBe("Efectivo")
    expect(capturedMethodOf(["Efectivo", "Tarjeta"])).toBe("Tarjeta")
    expect(restMethodOf(["Efectivo", "Tarjeta"])).toBe("Efectivo")
    expect(capturedMethodOf(["Tarjeta", "Transferencia"])).toBe("Tarjeta")
    expect(restMethodOf(["Tarjeta", "Transferencia"])).toBe("Transferencia")
  })

  it("normaliza el orden y cae al par de siempre con valores rotos", () => {
    expect(normalizeMixPair(["Tarjeta", "Efectivo"])).toEqual(["Efectivo", "Tarjeta"])
    expect(normalizeMixPair(["Transferencia", "Tarjeta"])).toEqual(["Tarjeta", "Transferencia"])
    expect(normalizeMixPair(undefined)).toEqual(DEFAULT_MIX_PAIR)
    expect(normalizeMixPair(["Efectivo", "Efectivo"])).toEqual(DEFAULT_MIX_PAIR)
    expect(normalizeMixPair(["Dólares", "Efectivo"])).toEqual(DEFAULT_MIX_PAIR)
  })

  it("paga con tarjeta: Tarjeta sola o un Mixto que la lleva", () => {
    expect(paysWithCard("Tarjeta", undefined)).toBe(true)
    expect(paysWithCard("Mixto", ["Efectivo", "Tarjeta"])).toBe(true)
    expect(paysWithCard("Mixto", ["Efectivo", "Transferencia"])).toBe(false)
    expect(paysWithCard("Mixto", undefined)).toBe(false)
    expect(paysWithCard("Efectivo", ["Efectivo", "Tarjeta"])).toBe(false)
  })
})

describe("paymentSides", () => {
  it("tarjeta, efectivo y los tres pares", () => {
    expect(paymentSides("Tarjeta", undefined)).toEqual({ card: true, cash: false })
    expect(paymentSides("Transferencia", undefined)).toEqual({ card: false, cash: true })
    expect(paymentSides("Mixto", ["Efectivo", "Transferencia"])).toEqual({ card: false, cash: true })
    expect(paymentSides("Mixto", ["Efectivo", "Tarjeta"])).toEqual({ card: true, cash: true })
    expect(paymentSides("Mixto", ["Tarjeta", "Transferencia"])).toEqual({ card: true, cash: true })
  })
})

describe("pagos del Mixto", () => {
  it("efectivo + tarjeta: efectivo primero, terminal solo en la tarjeta", () => {
    const split = computeMixedSplit(800, "500")
    expect(mixedPayments(["Efectivo", "Tarjeta"], split, 7)).toEqual([
      { payment_method_id: 1, amount: 300 },
      { payment_method_id: 2, amount: 500, terminal_id: 7 },
    ])
    expect(mixedBreakdown(["Efectivo", "Tarjeta"], split)).toEqual([
      { name: "Efectivo", amount: 300 },
      { name: "Tarjeta", amount: 500 },
    ])
  })

  it("tarjeta + transferencia: la transferencia es el resto", () => {
    const split = computeMixedSplit(1000, "600")
    expect(mixedPayments(["Tarjeta", "Transferencia"], split, 3)).toEqual([
      { payment_method_id: 2, amount: 600, terminal_id: 3 },
      { payment_method_id: 4, amount: 400 },
    ])
  })

  it("efectivo + transferencia sigue igual que siempre", () => {
    const split = computeMixedSplit(500, "200")
    expect(mixedPayments(DEFAULT_MIX_PAIR, split, 9)).toEqual([
      { payment_method_id: 1, amount: 300 },
      { payment_method_id: 4, amount: 200 },
    ])
  })

  it("la comisión sale solo de la parte con tarjeta", () => {
    const split = computeMixedSplit(800, "500")
    expect(mixCommission(["Efectivo", "Tarjeta"], split, 3.5)).toBe(17.5)
    expect(mixCommission(DEFAULT_MIX_PAIR, computeMixedSplit(800, "500"), 3.5)).toBe(0)
  })

  it("forma para repartir entre bloques: terminal solo del lado de la tarjeta", () => {
    expect(mixtoTablePayment(["Efectivo", "Tarjeta"], 500, 7)).toEqual({
      rest: { methodId: 1 }, captured: { methodId: 2, terminalId: 7 }, capturedAmount: 500,
    })
    expect(mixtoTablePayment(DEFAULT_MIX_PAIR, 200, 7)).toEqual({
      rest: { methodId: 1 }, captured: { methodId: 4 }, capturedAmount: 200,
    })
  })
})
