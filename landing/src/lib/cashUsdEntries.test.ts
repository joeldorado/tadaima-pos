import { describe, expect, it } from "vitest";
import type { CashSessionDetail } from "@tadaima/api";
import { usdCashEntries, usdLabel } from "./cashUsdEntries";

const ticket = (id: number, soldAt: string, usd: number | null, rate: number | null = null) =>
  ({ id, sold_at: soldAt, cash_received_usd: usd, exchange_rate: rate }) as CashSessionDetail["tickets"][number];
const prePay = (id: number, folio: string, at: string, usd: number | null, rate: number | null = null) =>
  ({ id, folio, status: "ready", method: "Efectivo", amount: 500, created_at: at, cash_received_usd: usd, exchange_rate: rate }) as CashSessionDetail["pre_sale_payments"][number];

describe("usdCashEntries — dólares del corte", () => {
  it("junta ventas y preventas con dólares, por hora", () => {
    const entries = usdCashEntries({
      tickets: [ticket(10, "2026-12-07T18:00:00Z", 20, 17.5), ticket(11, "2026-12-07T19:00:00Z", null)],
      pre_sale_payments: [prePay(3, "PREV-00045", "2026-12-07T17:30:00Z", 40, 18), prePay(4, "PREV-00046", "2026-12-07T20:00:00Z", 0)],
    });
    expect(entries.map((e) => e.label)).toEqual(["PREV-00045", "Ticket #10"]);
    expect(entries[0]).toMatchObject({ usd: 40, exchangeRate: 18 });
    expect(entries[1]).toMatchObject({ usd: 20, exchangeRate: 17.5 });
  });

  it("sin detalle: nada", () => {
    expect(usdCashEntries(null)).toEqual([]);
  });

  it("detalle viejo sin datos de dólares en preventas: solo ventas", () => {
    const entries = usdCashEntries({
      tickets: [ticket(10, "2026-12-07T18:00:00Z", 20, 17.5)],
      pre_sale_payments: [{ id: 3, folio: "PREV-1", status: "ready", method: "Efectivo", amount: 100, created_at: "2026-12-07T17:00:00Z" }],
    });
    expect(entries).toHaveLength(1);
  });
});

describe("usdLabel", () => {
  it("con y sin TC", () => {
    expect(usdLabel(40, 17.8)).toBe("US$40 @ 17.8");
    expect(usdLabel(40, null)).toBe("US$40");
  });
});
