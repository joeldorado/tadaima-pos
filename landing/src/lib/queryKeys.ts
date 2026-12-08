export const queryKeys = {
  // Actividad del sistema (solo admin, 2026-10-29): feed + resumen con los
  // mismos filtros. Sin polling: carga al entrar y con «Actualizar».
  activity: {
    all: ['activity'] as const,
    list: (params?: Record<string, unknown>) => ['activity', 'list', params ?? {}] as const,
    summary: (params?: Record<string, unknown>) => ['activity', 'summary', params ?? {}] as const,
  },
  products: {
    all: ['products'] as const,
    list: (params?: Record<string, unknown>) => ['products', 'list', params ?? {}] as const,
    detail: (id: number) => ['products', 'detail', id] as const,
    // Contadores agregados (GET /products/stats). Bajo la raíz ['products']
    // a propósito: toda invalidación de products.all (crear/editar/borrar,
    // promos, costos) refresca también los contadores.
    stats: (params?: Record<string, unknown>) => ['products', 'stats', params ?? {}] as const,
  },
  // Promos GENERALES (2026-07-25): lista de gestión (PromosPage / tab picker).
  // OJO: al mutar promos invalida TAMBIÉN queryKeys.products.all — las promos
  // vigentes viajan embebidas en los productos y Caja se entera por ahí.
  promotions: {
    all: ['promotions'] as const,
    admin: () => ['promotions', 'admin'] as const,
  },
  // Paquetes (2026-10-07): combos con stock propio por tienda. Al armar/
  // desarmar invalida TAMBIÉN products.all, inventory.all y mangas.all — las
  // piezas salen/regresan de Exhibición/Bodega y Caja y Productos lo ven ahí.
  bundles: {
    all: ['bundles'] as const,
    list: (params?: Record<string, unknown>) => ['bundles', 'list', params ?? {}] as const,
    detail: (id: number, storeId?: number | null) => ['bundles', 'detail', id, storeId ?? 'all'] as const,
    preview: (signature: string) => ['bundles', 'preview', signature] as const,
  },
  customers: {
    all: ['customers'] as const,
    list: (params?: Record<string, unknown>) => ['customers', 'list', params ?? {}] as const,
    detail: (id: number) => ['customers', 'detail', id] as const,
  },
  stores: {
    all: ['stores'] as const,
    list: () => ['stores', 'list'] as const,
  },
  categories: {
    all: ['categories'] as const,
    list: () => ['categories', 'list'] as const,
  },
  suppliers: {
    all: ['suppliers'] as const,
    list: () => ['suppliers', 'list'] as const,
  },
  reports: {
    all: ['reports'] as const,
    sales: (params?: Record<string, unknown>) => ['reports', 'sales', params ?? {}] as const,
    inventory: (params?: Record<string, unknown>) => ['reports', 'inventory', params ?? {}] as const,
    cash: (params?: Record<string, unknown>) => ['reports', 'cash', params ?? {}] as const,
    preSales: (params?: Record<string, unknown>) => ['reports', 'pre-sales', params ?? {}] as const,
    customers: (params?: Record<string, unknown>) => ['reports', 'customers', params ?? {}] as const,
    topProducts: (params?: Record<string, unknown>) => ['reports', 'top-products', params ?? {}] as const,
  },
  transfers: {
    all: ['transfers'] as const,
    list: (params?: Record<string, unknown>) => ['transfers', 'list', params ?? {}] as const,
    /** Traslados pendientes hacia la tienda con este producto (aviso al subir stock). */
    incoming: (productId: number) => ['transfers', 'incoming', productId] as const,
  },
  supplies: {
    all: ['supplies'] as const,
    list: (params?: Record<string, unknown>) => ['supplies', 'list', params ?? {}] as const,
    movements: (params?: Record<string, unknown>) => ['supplies', 'movements', params ?? {}] as const,
    report: (params?: Record<string, unknown>) => ['supplies', 'report', params ?? {}] as const,
  },
  income: {
    all: ['income'] as const,
    movements: (params?: Record<string, unknown>) => ['income', 'movements', params ?? {}] as const,
  },
  inventory: {
    all: ['inventory'] as const,
    byProduct: (productId: number) => ['inventory', 'byProduct', productId] as const,
  },
  salesDrafts: {
    all: ['salesDrafts'] as const,
    reservedStock: (storeId?: number | null) => ['salesDrafts', 'reservedStock', storeId ?? 0] as const,
    expiring: () => ['salesDrafts', 'expiring'] as const,
  },
  preSaleCatalogs: {
    all: ['preSaleCatalogs'] as const,
    list: (params?: Record<string, unknown>) => ['preSaleCatalogs', 'list', params ?? {}] as const,
  },
  preSaleOrders: {
    all: ['preSaleOrders'] as const,
    list: (params?: Record<string, unknown>) => ['preSaleOrders', 'list', params ?? {}] as const,
  },
  sales: {
    all: ['sales'] as const,
    list: (params?: Record<string, unknown>) => ['sales', 'list', params ?? {}] as const,
  },
  users: {
    all: ['users'] as const,
    list: () => ['users', 'list'] as const,
  },
  roles: {
    all: ['roles'] as const,
    list: () => ['roles', 'list'] as const,
  },
  paymentMethods: {
    all: ['paymentMethods'] as const,
    list: () => ['paymentMethods', 'list'] as const,
  },
  systemSettings: {
    all: ['systemSettings'] as const,
    map: () => ['systemSettings', 'map'] as const,
    exchangeRate: () => ['systemSettings', 'exchangeRate'] as const,
  },
  mangas: {
    all: ['mangas'] as const,
    list: (params?: Record<string, unknown>) => ['mangas', 'list', params ?? {}] as const,
    // Página del tab Tomos con paginación server-side (2026-10-12): guarda
    // { data, total, last_page } y no el arreglo plano de `list` — key aparte
    // para que un caché viejo persistido en IndexedDB nunca se lea con la
    // forma nueva.
    page: (params?: Record<string, unknown>) => ['mangas', 'page', params ?? {}] as const,
  },
  notifications: {
    all: ['notifications'] as const,
    list: (params?: { unread_only?: boolean }) => ['notifications', 'list', params ?? {}] as const,
  },
  // TadaimaUS — tienda US en USD (módulo admin). Listings y pedidos cuelgan
  // de la misma raíz para poder invalidar todo el módulo de un golpe;
  // newCount alimenta el badge rojo del aside en AdminPage (refetch 60s).
  usStore: {
    all: ['usStore'] as const,
    listings: (params?: Record<string, unknown>) => ['usStore', 'listings', params ?? {}] as const,
    orders: (params?: Record<string, unknown>) => ['usStore', 'orders', params ?? {}] as const,
    newCount: () => ['usStore', 'newCount'] as const,
    leads: (params?: Record<string, unknown>) => ['usStore', 'leads', params ?? {}] as const,
  },
  // Historial del día — sales + presales agregados, scope por tienda.
  // Cache persistente (IndexedDB) para que la apertura del modal sea instantánea
  // y un refetch en background traiga lo nuevo tras cada checkout/cancelación.
  historial: {
    all: ['historial'] as const,
    // La fecha LOCAL va en la key: al cruzar la medianoche la key cambia y se
    // refetchea solo, sin que el cache persistido (IndexedDB) del día anterior
    // —típicamente vacío— enmascare las ventas del día nuevo. Bug 2026-06-04:
    // abrir caja de noche + vender pasada la medianoche dejaba la venta
    // "invisible" en el historial del día anterior cacheado.
    today: (storeId?: number | null, date?: string) =>
      ['historial', 'today', storeId ?? 0, date ?? ''] as const,
  },
} as const
