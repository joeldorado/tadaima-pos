import { apiClient } from './client'

/**
 * Credenciales del stock en vivo (Supabase Realtime, 2026-12-03).
 * `enabled: false` = el servidor no lo tiene configurado o el usuario no tiene
 * tienda: el cliente sigue como siempre, sin conexión en vivo.
 */
export type RealtimeCredentials =
  | { enabled: false }
  | {
      enabled: true
      url: string
      /** Llave publicable de Supabase (pública por diseño). */
      apikey: string
      /** JWT corto firmado por el POS: solo deja escuchar el canal de la tienda. */
      token: string
      /** Vencimiento del token, en segundos Unix. */
      expires_at: number
      stock_topic_prefix: string
      stock_event: string
      /** Evento del tipo de cambio en el mismo canal (payload `{rate}`); ausente en servidores viejos. */
      exchange_rate_event?: string
      /** Tienda a la que está atado el token; null = admin (cualquier tienda). */
      store_id: number | null
    }

/** GET /realtime/token */
export async function getRealtimeCredentials(): Promise<RealtimeCredentials> {
  const response = await apiClient.get<RealtimeCredentials>('/realtime/token')
  return response.data
}
