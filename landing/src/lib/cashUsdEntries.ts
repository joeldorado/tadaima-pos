import type { CashSessionDetail } from "@tadaima/api";

/**
 * Entradas de dólares de un corte (2026-12-07): las ventas con dólares y, desde
 * que las preventas guardan sus dólares, los anticipos y liquidaciones de folio.
 * El total `total_usd_received` del corte ya suma las dos; esta lista es el
 * desglose que se ve al abrir «Dólares recibidos».
 */
export interface UsdCashEntry {
  key: string;
  /** Hora del cobro (ISO) o null si no viene. */
  at: string | null;
  /** «Ticket #123» o el folio «PREV-00045». */
  label: string;
  usd: number;
  exchangeRate: number | null;
}

type DetailForUsd = Pick<CashSessionDetail, "tickets" | "pre_sale_payments">;

export function usdCashEntries(detail: DetailForUsd | null | undefined): UsdCashEntry[] {
  if (!detail) return [];
  const fromSales: UsdCashEntry[] = detail.tickets
    .filter((t) => (t.cash_received_usd ?? 0) > 0)
    .map((t) => ({
      key: `sale-${t.id}`,
      at: t.sold_at,
      label: `Ticket #${t.id}`,
      usd: Number(t.cash_received_usd),
      exchangeRate: t.exchange_rate ?? null,
    }));
  const fromPresales: UsdCashEntry[] = (detail.pre_sale_payments ?? [])
    .filter((p) => (p.cash_received_usd ?? 0) > 0)
    .map((p) => ({
      key: `presale-${p.id}`,
      at: p.created_at,
      label: p.folio,
      usd: Number(p.cash_received_usd),
      exchangeRate: p.exchange_rate ?? null,
    }));
  return [...fromSales, ...fromPresales].sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));
}

/** «US$40 @ 17.5» para un renglón del corte (pantalla e impreso). */
export function usdLabel(usd: number, exchangeRate: number | null | undefined): string {
  return `US$${usd}${exchangeRate ? ` @ ${exchangeRate}` : ""}`;
}
