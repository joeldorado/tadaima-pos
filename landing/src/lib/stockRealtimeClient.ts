/**
 * Conexión a los canales privados de stock (Supabase Realtime): uno por tienda,
 * todos por la misma conexión. Un cajero o gerente escucha su tienda; un
 * administrador, todas las suyas (el token del servidor decide qué se permite).
 *
 * El cliente de Realtime se carga aparte (import dinámico): quien no tiene el
 * stock en vivo configurado no baja ese código.
 */
import { getRealtimeCredentials } from "@tadaima/api";
import type { RealtimeCredentials } from "@tadaima/api";
import {
  channelsSettled, combineChannelStates, nextChannelState, parseStockEvent,
  type StockChannelState, type StockEvent,
} from "@/lib/stockRealtime";
import { EXCHANGE_RATE_EVENT, parseExchangeRateEvent } from "@/lib/exchangeRate";

export type StockLiveStatus = "off" | "connecting" | "live" | "offline";

type EnabledCredentials = Extract<RealtimeCredentials, { enabled: true }>;

/** Los avisos se juntan este rato antes de tocar el caché (una venta mueve varias filas). */
const FLUSH_MS = 250;
/** El token se renueva cuando le quedan menos de 5 min (Realtime lo pide en cada latido). */
const REFRESH_MARGIN_S = 300;

export interface StockChannelOptions {
  /** Tiendas a escuchar (ver `stockChannelStoreIds`). */
  storeIds: readonly number[];
  onEvents: (events: StockEvent[]) => void;
  onStatus: (status: StockLiveStatus) => void;
  /**
   * Cada vez que los canales quedan suscritos (también al reconectar). Con
   * varios canales se llama una vez, cuando ya no falta ninguno por entrar.
   */
  onSubscribed: () => void;
  /** Alguien cambió el tipo de cambio global (2026-12-14). */
  onExchangeRate?: (rate: number) => void;
}

/** Abre los canales y devuelve cómo cerrarlos. Sin configuración devuelve un cierre vacío. */
export async function connectStockChannel(options: StockChannelOptions): Promise<() => void> {
  const { storeIds, onEvents, onStatus, onSubscribed, onExchangeRate } = options;

  const first = await getRealtimeCredentials();
  if (!first.enabled) {
    onStatus("off");
    return () => undefined;
  }
  // Un token atado a una tienda solo deja escuchar esa (`store_id` null = admin).
  const tokenStoreId = first.store_id;
  const allowedStoreIds = tokenStoreId === null ? [...storeIds] : storeIds.filter(id => id === tokenStoreId);
  if (allowedStoreIds.length === 0) {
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
  // El token se le pasa al cliente ANTES de suscribir. Si no, la primera
  // suscripción sale sin token, Realtime la rechaza (~2 s por canal) y el canal
  // solo entra al reintentar: el indicador pasaba por «Sin stock en vivo» en
  // cada arranque (visto en candidata, 2026-12-18).
  await client.setAuth();

  let buffer: StockEvent[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  const flush = (): void => {
    timer = null;
    const events = buffer;
    buffer = [];
    if (events.length > 0) onEvents(events);
  };

  const states = new Map<number, StockChannelState>(allowedStoreIds.map(id => [id, "joining"]));
  // Un canal quedó suscrito y falta avisar con `onSubscribed`.
  let catchUpPending = false;

  onStatus("connecting");
  const channels = allowedStoreIds.map(storeId => {
    const channel = client
      .channel(`${credentials.stock_topic_prefix}${storeId}`, { config: { private: true } })
      .on("broadcast", { event: credentials.stock_event }, message => {
        const event = parseStockEvent((message as { payload?: unknown }).payload);
        if (!event) return;
        buffer.push(event);
        timer ??= setTimeout(flush, FLUSH_MS);
      })
      // El tipo de cambio llega por el canal de cada tienda: con varios canales
      // llega repetido y no pasa nada (se asigna el mismo valor).
      .on("broadcast", { event: credentials.exchange_rate_event ?? EXCHANGE_RATE_EVENT }, message => {
        const rate = parseExchangeRateEvent((message as { payload?: unknown }).payload);
        if (rate !== null) onExchangeRate?.(rate);
      });

    channel.subscribe(status => {
      const joined = status === "SUBSCRIBED";
      states.set(storeId, nextChannelState(states.get(storeId) ?? "joining", joined));
      if (joined) catchUpPending = true;
      const all = [...states.values()];
      onStatus(combineChannelStates(all));
      // Se espera a los canales que faltan; uno que no entra no detiene al resto.
      if (catchUpPending && channelsSettled(all)) {
        catchUpPending = false;
        onSubscribed();
      }
    });
    return channel;
  });

  return () => {
    if (timer) clearTimeout(timer);
    channels.forEach(channel => { void client.removeChannel(channel); });
    void client.disconnect();
  };
}
