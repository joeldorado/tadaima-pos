/**
 * Conexión al canal privado de stock de una tienda (Supabase Realtime).
 *
 * El cliente de Realtime se carga aparte (import dinámico): quien no tiene el
 * stock en vivo configurado no baja ese código.
 */
import { getRealtimeCredentials } from "@tadaima/api";
import type { RealtimeCredentials } from "@tadaima/api";
import { parseStockEvent, type StockEvent } from "@/lib/stockRealtime";
import { EXCHANGE_RATE_EVENT, parseExchangeRateEvent } from "@/lib/exchangeRate";

export type StockLiveStatus = "off" | "connecting" | "live" | "offline";

type EnabledCredentials = Extract<RealtimeCredentials, { enabled: true }>;

/** Los avisos se juntan este rato antes de tocar el caché (una venta mueve varias filas). */
const FLUSH_MS = 250;
/** El token se renueva cuando le quedan menos de 5 min (Realtime lo pide en cada latido). */
const REFRESH_MARGIN_S = 300;

export interface StockChannelOptions {
  storeId: number;
  onEvents: (events: StockEvent[]) => void;
  onStatus: (status: StockLiveStatus) => void;
  /** Cada vez que el canal queda suscrito (también al reconectar). */
  onSubscribed: () => void;
  /** Alguien cambió el tipo de cambio global (2026-12-14). */
  onExchangeRate?: (rate: number) => void;
}

/** Abre el canal y devuelve cómo cerrarlo. Sin configuración devuelve un cierre vacío. */
export async function connectStockChannel(options: StockChannelOptions): Promise<() => void> {
  const { storeId, onEvents, onStatus, onSubscribed, onExchangeRate } = options;

  const first = await getRealtimeCredentials();
  if (!first.enabled || (first.store_id !== null && first.store_id !== storeId)) {
    onStatus("off");
    return () => undefined;
  }

  let credentials: EnabledCredentials = first;
  const accessToken = async (): Promise<string> => {
    const secondsLeft = credentials.expires_at - Date.now() / 1000;
    if (secondsLeft > REFRESH_MARGIN_S) return credentials.token;
    try {
      const fresh = await getRealtimeCredentials();
      if (fresh.enabled) credentials = fresh;
    } catch {
      // Sin red no hay token nuevo: se sigue con el actual hasta que venza y el
      // canal marcará «sin conexión»; al volver la red se renueva solo.
    }
    return credentials.token;
  };

  const { RealtimeClient } = await import("@supabase/realtime-js");
  const client = new RealtimeClient(`${credentials.url.replace(/^http/, "ws")}/realtime/v1`, {
    params: { apikey: credentials.apikey },
    accessToken,
  });

  let buffer: StockEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    timer = null;
    const events = buffer;
    buffer = [];
    if (events.length > 0) onEvents(events);
  };

  const channel = client
    .channel(`${credentials.stock_topic_prefix}${storeId}`, { config: { private: true } })
    .on("broadcast", { event: credentials.stock_event }, message => {
      const event = parseStockEvent((message as { payload?: unknown }).payload);
      if (!event) return;
      buffer.push(event);
      timer ??= setTimeout(flush, FLUSH_MS);
    })
    .on("broadcast", { event: credentials.exchange_rate_event ?? EXCHANGE_RATE_EVENT }, message => {
      const rate = parseExchangeRateEvent((message as { payload?: unknown }).payload);
      if (rate !== null) onExchangeRate?.(rate);
    });

  onStatus("connecting");
  channel.subscribe(status => {
    if (status === "SUBSCRIBED") {
      onStatus("live");
      onSubscribed();
      return;
    }
    onStatus("offline");
  });

  return () => {
    if (timer) clearTimeout(timer);
    void client.removeChannel(channel);
    void client.disconnect();
  };
}
