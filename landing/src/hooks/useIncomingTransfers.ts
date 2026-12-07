import { useQuery } from "@tanstack/react-query";
import { getIncomingTransfers, type IncomingTransfer } from "@tadaima/api";
import { queryKeys } from "@/lib/queryKeys";

const NONE: IncomingTransfer[] = [];

/**
 * Traslados PENDIENTES que traen este producto hacia la tienda del usuario
 * (admin: todas). Para el aviso de «viene un traslado en camino» al subir
 * stock a mano (`lib/transferAlerts`).
 *
 * Es un apoyo, no un candado: si la consulta falla no hay aviso y el guardado
 * sigue igual. Nunca se usa un dato guardado de otra sesión (un traslado ya
 * recibido daría un aviso falso): solo cuenta lo que llegó en este montaje.
 */
export function useIncomingTransfers(productId: number | null | undefined): IncomingTransfer[] {
  const enabled = typeof productId === "number" && productId > 0;
  const { data, isFetchedAfterMount } = useQuery({
    queryKey: queryKeys.transfers.incoming(enabled ? productId : 0),
    queryFn: () => getIncomingTransfers(productId as number),
    enabled,
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });

  return enabled && isFetchedAfterMount && data ? data : NONE;
}
