import { describe, expect, it } from "vitest";
import type { PreSaleOrder, PreSaleOrderPayment, SaleDetail } from "@tadaima/api";
import { buildPaymentBreakdown } from "./buildReportData";

// Dólares en preventas (2026-12-07): un anticipo o una liquidación cobrados con
// dólares + pesos guardan sus dólares en el pago del folio. La tarjeta «Pago en
// efectivo … incluye N USD recibidos» de Reportes (y el Excel del corte) los
// cuenta junto con los de las ventas.
const DIA = "2026-12-07T18:00:00Z";

const payment = (id: number, amount: number, method: string, usd: number | null = null): PreSaleOrderPayment => ({
  id, amount, notes: null, created_at: DIA, payment_method: { id, name: method }, cashier: null,
  cash_received_usd: usd, exchange_rate: usd ? 18 : null,
});

const order = (payments: PreSaleOrderPayment[]): PreSaleOrder => ({
  id: 1, code: "PREV-00001", status: "pending",
  linked_sale_id: null, pickup_deadline: null, notes: null,
  created_at: DIA, updated_at: DIA,
  store: { id: 1, name: "Centro" }, user: null, customer: null,
  items: [],
  payments,
  total: 1000,
  paid_amount: payments.reduce((a, p) => a + p.amount, 0),
  balance: 1000 - payments.reduce((a, p) => a + p.amount, 0),
});

const sale = { id: 9, status: "completed", total: 300, cash_received_usd: 10, payments: [{ amount: 300, payment_method: { name: "Efectivo" } }], items: [{ id: 1 }] } as unknown as SaleDetail;

describe("buildPaymentBreakdown — dólares de preventa", () => {
  it("suma los dólares de los pagos de preventa del rango a los de las ventas", () => {
    const res = buildPaymentBreakdown([sale], [order([payment(1, 500, "Efectivo", 25)])], ["all"], "2026-12-07", "2026-12-07");
    expect(res.usd).toBe(35);
    expect(res.cash).toBe(800);
  });

  it("pagos viejos sin datos de dólares: no suman", () => {
    const res = buildPaymentBreakdown([], [order([payment(1, 500, "Efectivo")])], ["all"], "2026-12-07", "2026-12-07");
    expect(res.usd).toBe(0);
    expect(res.cash).toBe(500);
  });

  it("pagos fuera del rango no cuentan", () => {
    const res = buildPaymentBreakdown([], [order([payment(1, 500, "Efectivo", 25)])], ["all"], "2026-12-08", "2026-12-08");
    expect(res.usd).toBe(0);
  });
});
