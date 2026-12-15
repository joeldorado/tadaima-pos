/**
 * Pone un tipo de cambio nuevo en el caché de React Query (el de Caja y el mapa
 * de Configuración). Lo usan el aviso en vivo y quien acaba de guardarlo.
 * El BroadcastChannel del caché lo pasa a las otras pestañas de la misma PC.
 */
import type { QueryClient } from "@tanstack/react-query";
import type { SystemSettingsMap } from "@tadaima/api";
import { queryKeys } from "@/lib/queryKeys";
import { formatRate } from "@/lib/exchangeRate";

export function applyExchangeRate(queryClient: QueryClient, rate: number): void {
  queryClient.setQueryData<number | null>(queryKeys.systemSettings.exchangeRate(), rate);
  queryClient.setQueryData<SystemSettingsMap>(queryKeys.systemSettings.map(), prev =>
    prev ? { ...prev, exchange_rate: formatRate(rate) } : prev,
  );
}
