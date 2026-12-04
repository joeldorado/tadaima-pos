import type { QueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/queryKeys";

/**
 * Marca como viejo todo lo que muestra existencias (lista de Caja, Productos,
 * Tomos, Existencias). Llamar después de CUALQUIER cambio de stock hecho desde
 * esta PC: un traslado o un ajuste que no lo hacía dejaba agotados a la vista
 * en Caja (2026-12-03).
 */
export function invalidateStockQueries(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.mangas.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all }),
  ]).then(() => undefined);
}
