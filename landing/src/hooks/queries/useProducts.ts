import { useQuery, useQueryClient, useInfiniteQuery, keepPreviousData } from '@tanstack/react-query'
import { useEffect } from 'react'
import { getProducts, getProductsLight, getProductStats, type GetProductsParams, type ProductLight, type PaginatedResponse, type ProductStatsParams } from '@tadaima/api'
import { queryKeys } from '@/lib/queryKeys'

const ONE_DAY_MS = 24 * 60 * 60_000
// Cross-máquina no hay invalidación posible (BroadcastChannel solo cubre tabs
// del mismo browser): un tomo/producto creado por el gerente en otra PC no
// aparecía para el cajero hasta 24h o refresh manual (QA 2026-06-11). Con 5min
// + refetchOnWindowFocus, volver a enfocar la ventana lo trae en background;
// el render sigue siendo instantáneo (gcTime 24h + IndexedDB).
const CATALOG_STALE_MS = 5 * 60_000

const TOP_PAGE_SIZE = 200
const BACKGROUND_PAGES = 5 // 200 × 5 = 1000 productos extra en background

/** Búsquedas de 2+ caracteres viajan al server; menos = solo la página base. */
const SERVER_SEARCH_MIN_CHARS = 2
const SERVER_SEARCH_PAGE = 200
/** "Más vendidos" server-side: top 50 de los últimos 30 días (?sort=top). */
const TOP_SELLERS_PAGE = 50

/**
 * Chip de filtro activo en la página Productos — uno a la vez.
 * `no_category` (2026-08-18): sin NINGUNA categoría (pivote vacío).
 * `preloaded` (2026-12-04): precargados por el admin, sin completar.
 */
export type ProductsCatalogFilter = 'low_stock' | 'out_of_stock' | 'promos' | 'top' | 'no_category' | 'preloaded' | null

/**
 * Orden de la lista — independiente del chip de filtro (2026-10-10). "Más
 * vendidos" (chip `top`) pisa cualquier sort elegido aquí: fija su propio
 * `sort=top` y paginación de 50, ver `isTop` abajo.
 */
export type ProductsSortOption =
  | 'stock_desc' | 'stock_asc'
  | 'price_desc' | 'price_asc'
  | 'newest' | 'oldest'
  | null

export interface ProductsListParamsInput {
  storeId?: number | null | undefined
  search?: string | undefined
  /**
   * Modo admin (página Productos): paginación server-side real con
   * { items, pagination } del backend. Sin esta bandera se reproduce el
   * modo legacy BIT A BIT (mismo queryKey — SalesPage depende de eso).
   */
  withMeta?: boolean | undefined
  type?: 'product' | 'manga' | undefined
  filter?: ProductsCatalogFilter | undefined
  sortBy?: ProductsSortOption | undefined
  threshold?: number | undefined
  page?: number | undefined
  perPage?: number | undefined
  categoryId?: number | null | undefined
}

/**
 * ÚNICA fuente de la matriz de params de la lista de productos (y por tanto
 * del queryKey). Pura y exportada para fijarla con vitest: el modo legacy
 * debe producir params idénticos a los históricos o SalesPage cambiaría de
 * queryKey y perdería su cache persistido.
 */
export function buildProductsListParams(
  input: ProductsListParamsInput,
): (GetProductsParams & Record<string, unknown>) | undefined {
  const search = input.search?.trim() ?? ''
  const searching = search.length >= SERVER_SEARCH_MIN_CHARS
  const storeId = input.storeId

  if (!input.withMeta) {
    // Modo legacy (Caja/SalesPage): sin tienda ni búsqueda → params undefined
    // (página default 100 del backend); búsqueda → per_page 200.
    // include_unassigned: trae también productos sin inventario en la tienda
    // ("No asignado") para que la sucursal les agregue stock ella misma.
    return storeId || searching
      ? {
          ...(storeId ? { store_id: storeId, include_unassigned: true } : {}),
          ...(searching ? { search, per_page: SERVER_SEARCH_PAGE } : {}),
        }
      : undefined
  }

  // Modo admin (página Productos, 2026-08-04): todo server-side y COMBINABLE
  // por AND — tienda + búsqueda + categoría + chip + paginación real.
  const isTop = input.filter === 'top'
  return {
    with_meta: true,
    ...(input.type ? { type: input.type } : {}),
    ...(storeId ? { store_id: storeId, include_unassigned: true } : {}),
    ...(searching ? { search } : {}),
    ...(input.categoryId ? { category_id: input.categoryId } : {}),
    ...(input.filter === 'low_stock'
      ? { low_stock: true, ...(input.threshold ? { threshold: input.threshold } : {}) }
      : {}),
    ...(input.filter === 'out_of_stock' ? { out_of_stock: true } : {}),
    ...(input.filter === 'promos' ? { has_promo: true } : {}),
    ...(input.filter === 'no_category' ? { no_category: true } : {}),
    ...(input.filter === 'preloaded' ? { preloaded: true } : {}),
    // "Más vendidos" = top 50 fijo (ordenado por ventas de 30 días): pisa la
    // paginación y cualquier `sortBy` elegido — una sola página de 50.
    ...(isTop
      ? { sort: 'top' as const, per_page: TOP_SELLERS_PAGE, page: 1 }
      : {
          ...(input.sortBy ? { sort: input.sortBy } : {}),
          page: input.page ?? 1,
          per_page: input.perPage ?? 100,
        }),
  }
}

/**
 * Catálogo de productos completo. Para admin (ProductsPage) que necesita
 * todos los campos para editar. Fresh 5min, persistido 24h.
 *
 * `search` (2026-08-03): con el catálogo Macro (~14k) la página default de 100
 * ya no es "todos" — el término de búsqueda viaja al BACKEND (scopeSearch:
 * trigram/ILIKE sobre nombre/sku/barcode del catálogo completo) en lugar de
 * filtrar solo lo cargado. Cada término es su propio queryKey (cacheado);
 * keepPreviousData evita el parpadeo mientras llega el resultado.
 *
 * Opciones nuevas (2026-08-04, paginación server de ProductsPage): `withMeta`
 * activa el modo admin con `filter/page/perPage/categoryId/type/threshold` —
 * ver buildProductsListParams. Sin ellas el hook se comporta igual que siempre.
 */
export function useProductsQuery(
  storeId?: number | null,
  options?: {
    refetchIntervalMs?: number | false
    search?: string
    withMeta?: boolean
    type?: 'product' | 'manga'
    filter?: ProductsCatalogFilter
    sortBy?: ProductsSortOption
    threshold?: number
    page?: number
    perPage?: number
    categoryId?: number | null
  }
) {
  const params = buildProductsListParams({
    storeId,
    search: options?.search,
    withMeta: options?.withMeta,
    type: options?.type,
    filter: options?.filter,
    sortBy: options?.sortBy,
    threshold: options?.threshold,
    page: options?.page,
    perPage: options?.perPage,
    categoryId: options?.categoryId,
  })
  return useQuery({
    queryKey: queryKeys.products.list(params),
    queryFn: () => getProducts(params),
    // Polling casi-live opcional (Joel 2026-06-12) — solo montada + tab enfocada.
    refetchInterval: options?.refetchIntervalMs || false,
    staleTime: CATALOG_STALE_MS,
    gcTime: ONE_DAY_MS,
    // Al cambiar de tienda mantenemos el catálogo anterior en pantalla mientras
    // llega el nuevo → no parpadea a "Cargando" (el skeleton solo sale en la
    // primera carga real, sin datos previos).
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false, // Sin auto-recarga (Joel 2026-10-02): carga al entrar y con «Actualizar».
    // refetchOnMount default (true): si una mutación invalida este query
    // mientras estamos en otra página, al volver a esta vista refetch para
    // ver el dato nuevo. Si el cache sigue fresh (<24h, sin invalidaciones)
    // no hay fetch — el staleTime largo evita ruido en navegación normal.
    refetchOnReconnect: false,
  })
}

/**
 * Contadores REALES del catálogo (GET /products/stats) para los chips de la
 * página Productos: total, agotados, por agotarse, con promo, y (solo con
 * can_view_cost) sin_costo + valor invertido. Agregados por SQL en el backend
 * — NO dependen de cuántos productos tenga cargados la tabla.
 *
 * La key cuelga de la raíz ['products'] → cualquier invalidación de productos
 * (crear/editar, capturar costo, promos) refresca los contadores.
 */
export function useProductStatsQuery(options?: {
  storeId?: number | null
  type?: 'product' | 'manga'
  enabled?: boolean
}) {
  const params: ProductStatsParams = {
    ...(options?.storeId ? { store_id: options.storeId } : {}),
    ...(options?.type ? { type: options.type } : {}),
  }
  return useQuery({
    queryKey: queryKeys.products.stats(params as Record<string, unknown>),
    queryFn: () => getProductStats(params),
    enabled: options?.enabled ?? true,
    staleTime: 60_000,
    gcTime: ONE_DAY_MS,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false, // Sin auto-recarga (Joel 2026-10-02): carga al entrar y con «Actualizar».
    refetchOnReconnect: false,
  })
}

/**
 * Top N productos más vendidos (default 200, ordenados por count de ventas
 * de los últimos 30 días) para uso instantáneo en Caja. El cajero abre Caja
 * → ve los productos que más usa sin esperar fetch (vienen del cache de
 * IndexedDB o del prefetch post-login). Para búsquedas más amplias usa
 * useProductsSearchQuery, que va al servidor con debounce.
 */
export function useProductsLightQuery(
  storeId?: number | null,
  options?: { refetchIntervalMs?: number | false }
) {
  // in_stock (Joel 2026-08-06): el pool de Caja solo baja lo VENDIBLE
  // (~1.5k en vez de ~14k → carga mucho más rápida). La búsqueda server-side
  // (useProductsSearchQuery) y el fallback del escáner NO lo mandan — un SKU
  // agotado se sigue encontrando y recibe "Stock insuficiente"/"Agregar
  // stock" en vez de "Sin coincidencias".
  const params: GetProductsParams = { active: true, sort: 'top', in_stock: true, ...(storeId ? { store_id: storeId, include_unassigned: true } : {}) }
  return useQuery({
    queryKey: [...queryKeys.products.all, 'light', 'top', params],
    queryFn: () => getProductsLight({ ...params, per_page: TOP_PAGE_SIZE, page: 1 } as Parameters<typeof getProductsLight>[0]),
    // Polling casi-live opcional (Joel 2026-06-12): en Caja se prende SOLO
    // mientras el modal de catálogo está abierto — el cajero ve productos/
    // tomos nuevos creados en otra máquina sin refrescar.
    refetchInterval: options?.refetchIntervalMs || false,
    staleTime: CATALOG_STALE_MS,
    gcTime: ONE_DAY_MS,
    refetchOnWindowFocus: true,
    // refetchOnMount default (true): cuando ProductsPage crea/edita/borra
    // un producto e invalida el cache, al volver a Caja se hace refetch
    // automático y el cajero ve los productos nuevos sin recargar.
    // Al volver la red se vuelve a pedir: lo vendido mientras no había conexión
    // dejaba agotados a la vista (2026-12-03).
    refetchOnReconnect: true,
  })
}

/**
 * Búsqueda server-side de productos. Devuelve hasta 20 matches del backend
 * usando el scope `search()` de Laravel (busca en name + sku + barcode).
 *
 * Solo se activa cuando hay un search term >= 2 chars. Para cadenas cortas
 * o vacías el componente debería usar el cache local de useProductsLightQuery.
 */
export function useProductsSearchQuery(search: string, storeId?: number | null, options?: { enabled?: boolean }) {
  const trimmed = search.trim()
  const isLong = trimmed.length >= 2
  return useQuery({
    queryKey: [...queryKeys.products.all, 'light', 'search', trimmed, storeId ?? null],
    queryFn: () => getProductsLight({
      search: trimmed,
      per_page: 20,
      active: true,
      ...(storeId ? { store_id: storeId, include_unassigned: true } : {}),
    } as Parameters<typeof getProductsLight>[0]),
    enabled: isLong && (options?.enabled ?? true),
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: true,
  })
}

/**
 * Política VIGENTE (promos, precios, flags de pago) de los productos que ya
 * están en el carrito.
 *
 * El pool de Caja es `?sort=top` paginado a 200 — un ORDER BY, no un filtro.
 * Un producto de poca venta cae fuera, y ahí el snapshot congelado de la línea
 * no tenía contra qué compararse: seguía calculando con una promo borrada y el
 * checkout lo rechazaba sin salida (bug de Joel, 2026-07-19). Con ?ids= se
 * piden exactamente los del carrito.
 *
 * La key cuelga de `queryKeys.products.all`, así que toda invalidación de
 * productos que ya existe (incluida la del tab de Promos) la alcanza.
 */
export function useCartProductsPolicyQuery(productIds: readonly string[], storeId?: number | null) {
  const ids = [...productIds].sort().join(',')
  return useQuery({
    queryKey: [...queryKeys.products.all, 'light', 'cart', ids, storeId ?? null],
    queryFn: () => getProductsLight({
      ids,
      active: true,
      ...(storeId ? { store_id: storeId, include_unassigned: true } : {}),
    } as Parameters<typeof getProductsLight>[0]),
    enabled: ids.length > 0,
    // Más fresco que el pool (5 min): estos son los productos que el cajero
    // está a punto de cobrar, y un dato viejo aquí lo atora en el checkout.
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    refetchOnWindowFocus: true,
  })
}

/**
 * Infinite scroll query — para el modal de catálogo completo. Useful cuando
 * el cajero quiere ver más productos sin escribir búsqueda. Cada página
 * trae 120 productos. fetchNextPage se llama cuando el scroll llega al
 * final.
 */
export function useProductsInfiniteQuery(storeId?: number | null, options?: { enabled?: boolean }) {
  const params: GetProductsParams = { active: true, ...(storeId ? { store_id: storeId, include_unassigned: true } : {}) }
  return useInfiniteQuery<PaginatedResponse<ProductLight>, Error>({
    queryKey: [...queryKeys.products.all, 'light', 'infinite', params],
    queryFn: ({ pageParam = 1 }) =>
      getProductsLight({ ...params, per_page: 120, page: pageParam as number } as Parameters<typeof getProductsLight>[0]),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      const next = (lastPage.current_page ?? 1) + 1
      return next <= (lastPage.last_page ?? 1) ? next : undefined
    },
    staleTime: ONE_DAY_MS,
    gcTime: ONE_DAY_MS,
    refetchOnWindowFocus: false, // Sin auto-recarga (Joel 2026-10-02): carga al entrar y con «Actualizar».
    // refetchOnMount default (true) — ver useProductsLightQuery.
    refetchOnReconnect: false,
    enabled: options?.enabled ?? true,
  })
}

/**
 * Hook util que dispara prefetch progresivo de páginas 2..N en background.
 * Usar dentro de SellPage después de que useProductsLightQuery termine la
 * primera carga. Cada página se programa con setTimeout escalonado para no
 * saturar el backend ni la UI, y dentro usa requestIdleCallback para
 * arrancar solo cuando el browser está idle.
 */
export function useBackgroundProductsPrefetch(enabled: boolean, storeId?: number | null) {
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!enabled) return
    const timeouts: ReturnType<typeof setTimeout>[] = []
    const idleHandles: number[] = []

    const schedulePage = (page: number, delayMs: number) => {
      const t = setTimeout(() => {
        const idle = (window as unknown as { requestIdleCallback?: (cb: () => void) => number }).requestIdleCallback
        const run = () => {
          void queryClient.prefetchQuery({
            queryKey: [...queryKeys.products.all, 'light', 'bg', page, storeId ?? null],
            queryFn: () => getProductsLight({
              active: true, sort: 'top', per_page: TOP_PAGE_SIZE, page,
              ...(storeId ? { store_id: storeId, include_unassigned: true } : {}),
            } as Parameters<typeof getProductsLight>[0]),
            staleTime: ONE_DAY_MS,
            gcTime: ONE_DAY_MS,
          })
        }
        if (typeof idle === 'function') {
          idleHandles.push(idle(run))
        } else {
          run()
        }
      }, delayMs)
      timeouts.push(t)
    }

    for (let p = 2; p <= BACKGROUND_PAGES + 1; p++) {
      schedulePage(p, (p - 1) * 1500)
    }

    return () => {
      timeouts.forEach(clearTimeout)
      const cancelIdle = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback
      if (typeof cancelIdle === 'function') idleHandles.forEach(cancelIdle)
    }
  }, [enabled, queryClient])
}
