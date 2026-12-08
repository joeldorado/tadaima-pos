import { describe, expect, it } from "vitest";
import { buildPaymentSummary, buildPresalePaymentSummary, combineCash } from "./paymentSummary";

const efectivo = { id: 1, name: "Efectivo" };
const transferencia = { id: 4, name: "Transferencia" };

describe("buildPaymentSummary — venta", () => {
  it("efectivo con dólares: pesos, dólares y cambio", () => {
    const sum = buildPaymentSummary({
      payments: [{ amount: 1000, payment_method: efectivo }],
      cash_received_usd: 40, exchange_rate: 17.5, cash_received: 1100, change_amount: 100,
    });
    expect(sum.methodLabel).toBe("Efectivo");
    expect(sum.hasUsd).toBe(true);
    expect(sum.usdAsMxn).toBe(700);
    expect(sum.pesosCash).toBe(400);
    expect(sum.change).toBe(100);
  });
});

describe("combineCash — efectivo de varios registros", () => {
  it("suma dólares, recibido y cambio; TC ponderado", () => {
    const cash = combineCash([
      { cash_received_usd: 20, exchange_rate: 17, cash_received: 500, change_amount: 0 },
      { cash_received_usd: 10, exchange_rate: 18, cash_received: 300, change_amount: 20 },
    ]);
    expect(cash.cash_received_usd).toBe(30);
    // 20 × 17 + 10 × 18 = 520 pesos → TC 17.333…
    expect((cash.cash_received_usd ?? 0) * (cash.exchange_rate ?? 0)).toBeCloseTo(520, 6);
    expect(cash.cash_received).toBe(800);
    expect(cash.change_amount).toBe(20);
  });

  it("sin efectivo registrado: todo en null", () => {
    expect(combineCash([{}, null, undefined])).toEqual({
      cash_received_usd: null, exchange_rate: null, cash_received: null, change_amount: null,
    });
  });
});

describe("buildPresalePaymentSummary — folio en el Historial de Caja", () => {
  it("anticipo con dólares + pesos", () => {
    const sum = buildPresalePaymentSummary({
      payments: [{
        amount: 500, payment_method: efectivo,
        cash_received_usd: 25, exchange_rate: 18, cash_received: 550, change_amount: 50,
      }],
    });
    expect(sum.methodLabel).toBe("Efectivo");
    expect(sum.usd).toBe(25);
    expect(sum.usdAsMxn).toBe(450);
    expect(sum.pesosCash).toBe(100);
    expect(sum.cashReceived).toBe(550);
    expect(sum.change).toBe(50);
  });

  it("anticipo viejo sin datos de efectivo: solo el método", () => {
    const sum = buildPresalePaymentSummary({ payments: [{ amount: 300, payment_method: transferencia }] });
    expect(sum.methodLabel).toBe("Transferencia");
    expect(sum.hasUsd).toBe(false);
    expect(sum.cashReceived).toBeNull();
  });

  it("par con venta: une los pagos y toma los dólares de la venta", () => {
    const sum = buildPresalePaymentSummary(
      { payments: [{ amount: 200, payment_method: efectivo }] },
      { payments: [{ amount: 300, payment_method: efectivo }], cash_received_usd: 30, exchange_rate: 18, cash_received: 640, change_amount: 140 },
    );
    expect(sum.lines).toHaveLength(2);
    expect(sum.isMixed).toBe(false);
    expect(sum.usd).toBe(30);
    expect(sum.cashReceived).toBe(640);
    expect(sum.change).toBe(140);
  });
});
