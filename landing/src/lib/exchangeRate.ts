/**
 * Tipo de cambio USD → MXN global (2026-12-14, autorizado por Pier).
 *
 * Cualquier rol lo actualiza desde Caja y aplica a TODAS las tiendas y cajas, así
 * que antes de guardar se avisa y, si el salto es grande, se pide confirmar.
 * Espejo de `App\Support\ExchangeRateSetting` (rango y redondeo): si cambias uno,
 * cambia el otro.
 */

export const EXCHANGE_RATE_MIN = 5;
export const EXCHANGE_RATE_MAX = 50;
/** Evento del canal en vivo de la tienda (`stock:store:{id}`). */
export const EXCHANGE_RATE_EVENT = "exchange_rate";
/** Un cambio de más de este % contra el actual pide confirmar dos veces. */
export const BIG_CHANGE_PERCENT = 5;

export type RateInputResult =
  | { ok: true; rate: number }
  | { ok: false; error: string };

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Valida lo que escribió el cajero. Devuelve el TC a 2 decimales o el motivo. */
export function parseRateInput(input: string): RateInputResult {
  const trimmed = input.trim().replace(",", ".");
  if (trimmed === "") return { ok: false, error: "Escribe el tipo de cambio." };
  const n = Number(trimmed);
  if (!Number.isFinite(n)) return { ok: false, error: "El tipo de cambio debe ser un número." };
  const rate = round2(n);
  if (rate < EXCHANGE_RATE_MIN || rate > EXCHANGE_RATE_MAX) {
    return {
      ok: false,
      error: `El tipo de cambio debe estar entre $${EXCHANGE_RATE_MIN.toFixed(2)} y $${EXCHANGE_RATE_MAX.toFixed(2)}.`,
    };
  }
  return { ok: true, rate };
}

/** Lo mismo que se guarda en el servidor (`"18.20"`). */
export function formatRate(rate: number): string {
  return round2(rate).toFixed(2);
}

/** % de cambio contra el actual (absoluto). Sin actual, 0. */
export function rateChangePercent(current: number | null, next: number): number {
  if (current == null || current <= 0) return 0;
  return Math.abs((next - current) / current) * 100;
}

export function isSameRate(current: number | null, next: number): boolean {
  return current != null && Math.abs(round2(current) - round2(next)) < 0.005;
}

/** Aviso fuerte cuando el salto pasa de BIG_CHANGE_PERCENT (p. ej. 17.50 → 27.50). */
export function bigChangeWarning(current: number | null, next: number): string | null {
  const pct = rateChangePercent(current, next);
  if (current == null || pct <= BIG_CHANGE_PERCENT) return null;
  return `Es un cambio grande: de $${formatRate(current)} a $${formatRate(next)} (${pct.toFixed(1)}%). Revisa que esté bien escrito.`;
}

/** Valida el aviso que llega por el socket (dato externo: no se confía). */
export function parseExchangeRateEvent(payload: unknown): number | null {
  if (!payload || typeof payload !== "object") return null;
  const rate = Number((payload as Record<string, unknown>).rate);
  if (!Number.isFinite(rate) || rate < EXCHANGE_RATE_MIN || rate > EXCHANGE_RATE_MAX) return null;
  return round2(rate);
}
