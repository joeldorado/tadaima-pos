// ─── Tipos de producto ───────────────────────────────────────────────────────
/**
 * `products.product_type`: 'product' (genérico), 'manga' (tomo, módulo Tomos)
 * o 'bundle' (Paquete: combo de productos con stock propio — ver bundles.ts).
 */
export type ProductType = 'product' | 'manga' | 'bundle'

/**
 * Tipo de paquete (2026-11-30): 'product' = paquete de productos (PAQ-0001),
 * 'manga' = paquete de tomos (PAQT-0001). No se revuelven. Solo viaja en paquetes.
 */
export type BundleKind = 'product' | 'manga'

// ─── Auth ─────────────────────────────────────────────────────────────────────

export interface User {
  id: number
  name: string
  email: string
  phone: string | null
  active: boolean
  can_view_cost: boolean
  /** Permite editar la tienda online (catálogo) sin ser admin. Lo activa el admin en Permisos. */
  can_edit_catalog: boolean
  /** Gestionar promos NxM (default true; el admin lo revoca en Permisos). */
  can_manage_promos?: boolean
  /**
   * Password en claro — SOLO presente cuando el que consulta es admin (copia
   * reversible). undefined para no-admin; null si el usuario no tiene copia
   * (creado antes del cambio → hay que resetear su contraseña para capturarla).
   */
  password_plain?: string | null
  company_id: number | null
  store_id: number | null
  /** Loaded when store relation is eager-loaded (login / me) */
  store: { id: number; name: string } | null
  /** Role names from model_has_roles — e.g. ["admin"] */
  roles: string[]
  /** Foto de perfil. URL absoluta lista para <img src>. null = usa iniciales. */
  avatar_url: string | null
  created_at: string
}

export interface AuthResponse {
  token: string
  user: User
}

// ─── Products ─────────────────────────────────────────────────────────────────

export interface Product {
  id: number
  name: string
  sku: string
  barcode: string | null
  description: string | null
  cost: number
  active: boolean
  /** @deprecated compat: = la primera de `categories` (caché). Usa `categories`. */
  category_id: number | null
  /** @deprecated compat: = la primera de `categories`. Usa `categories`. */
  category: { id: number; name: string } | null
  /** Todas las categorías del producto (N:N, todas iguales — 2026-08-17). Opcional: tolera API vieja. */
  categories?: Array<{ id: number; name: string }>
  /** Proveedor del producto. null = sin proveedor asignado. */
  supplier_id: number | null
  supplier: { id: number; name: string } | null
  /** Prices nested object — always present (nulls when not set) */
  prices: {
    price_1: number | null
    price_2: number | null
    price_3: number | null
    price_4: number | null
    price_5: number | null
  }
  allow_cash: boolean
  allow_card: boolean
  /** Sum of all warehouse quantities (precomputed by backend via withSum) */
  stock_total: number
  /** Stock en Exhibición (front, vendible en Caja). Solo con ?store_id. */
  stock_exhibicion?: number
  /** Stock en Bodega (backstock atrás, no vendible). Solo con ?store_id. */
  stock_bodega?: number
  /**
   * Solo con ?store_id. false = sin inventario en esta tienda ("No asignado").
   * undefined en la vista global.
   */
  is_assigned?: boolean
  images: Array<{ id: number; image_path: string; url: string; sort_order: number }>
  /** Discriminador producto normal vs tomo de librería (default 'product'). */
  product_type?: ProductType
  /** Solo en paquetes: de productos o de tomos (2026-11-30). */
  bundle_kind?: BundleKind
  /**
   * Precargado rápido (2026-12-04): fecha en que el admin lo dio de alta con lo
   * mínimo. null = producto normal o ya completado (stock + precio).
   */
  preloaded_at?: string | null
  /** Quién lo precargó. */
  preloaded_by_name?: string | null
  /** Promos NxM VIGENTES (Fase 3) — el motor de Caja elige la mejor por línea. */
  active_promotions?: ActiveProductPromotion[]
  created_at: string
  updated_at: string
}

/**
 * Campos del MAYOREO (2026-07-23): "desde min_qty piezas, −discount_per_unit a
 * CADA una". El slug del tipo sigue siendo 'qty_discount' — lo que cambió es la
 * matemática, que antes era por grupos con escalones (`tiers`, ya retirado del
 * payload).
 */
export interface MayoreoFields {
  /** Desde cuántas piezas aplica (>= 2). */
  min_qty?: number | null
  /** Cuánto se le descuenta a cada pieza. */
  discount_per_unit?: number | null
}

/** Tipos de promo: 2x1 · mayoreo · precio especial (2026-11-15). */
export type PromoType = 'nxm' | 'qty_discount' | 'special_price'

/** Precio especial: precio final fijo por pieza o % de descuento. */
export type PromoPriceMode = 'fixed' | 'percent'

/**
 * Campos del PRECIO ESPECIAL (2026-11-15): desde 1 pieza, a cada pieza.
 * 'fixed' → special_value = precio final por pieza ($350);
 * 'percent' → special_value = % de descuento (1–99).
 */
export interface SpecialPriceFields {
  price_mode?: PromoPriceMode | null
  special_value?: number | null
}

/**
 * Restricción de método de pago de la PROMO (2026-07-24). Si el método de cobro
 * no le sirve, BLOQUEA el cobro igual que la restricción del producto — no
 * "se cae el descuento". Default true en ambos.
 */
export interface PromoPaymentFlags {
  allow_cash?: boolean
  allow_card?: boolean
}

/** Promo vigente tal como viaja en el payload de producto (Caja). */
export interface ActiveProductPromotion extends MayoreoFields, SpecialPriceFields, PromoPaymentFlags {
  id: number
  name: string
  /** 'nxm' (2x1, usa buy_n/pay_m) | 'qty_discount' = mayoreo | 'special_price'. */
  type?: PromoType
  buy_n: number | null
  pay_m: number | null
  priority: number
  /** null = todas las tiendas; con valor = solo esa sucursal (scoping 2026-07-16). */
  store_id?: number | null
  /** Fin de vigencia (ISO) — null = sin vencimiento. Para badges "hasta {fecha}". */
  ends_at?: string | null
}

/** Promo completa (CRUD del editor de producto — incluye pausadas/vencidas). */
export interface ProductPromotion extends MayoreoFields, SpecialPriceFields, PromoPaymentFlags {
  id: number
  product_id: number
  /** null = todas las tiendas; con valor = solo esa sucursal. */
  store_id?: number | null
  name: string
  type?: PromoType
  buy_n: number | null
  pay_m: number | null
  starts_at: string | null
  ends_at: string | null
  status: 'active' | 'paused' | 'expired'
  priority: number
  created_at?: string
  updated_at?: string
}

/**
 * Promo GENERAL (2026-07-25): la promoción es entidad propia — nace en el menú
 * Promos (con 0 productos es legal) y se ASIGNA a 1..N productos. Misma forma
 * que ProductPromotion pero SIN product_id requerido (quedó como puntero
 * legacy del shim anidado).
 */
export interface Promotion extends MayoreoFields, SpecialPriceFields, PromoPaymentFlags {
  id: number
  /** Puntero legacy del shim /products/{id}/promotions — null en promos nuevas. */
  product_id?: number | null
  /** null = todas las tiendas; con valor = solo esa sucursal. */
  store_id?: number | null
  name: string
  type?: PromoType
  buy_n: number | null
  pay_m: number | null
  starts_at: string | null
  ends_at: string | null
  status: 'active' | 'paused' | 'expired'
  priority: number
  /** Productos asignados — solo cuando el endpoint los embebe (lista/detalle). */
  products?: { id: number; name: string }[]
  products_count?: number
  created_at?: string
  updated_at?: string
}

export interface CreateProductInput {
  name: string
  sku: string
  cost?: number
  active?: boolean
  allow_cash?: boolean
  allow_card?: boolean
  /** @deprecated compat: usa category_ids. Si se manda solo, equivale a [category_id]. */
  category_id?: number | null
  /** Categorías múltiples (2026-08-17). Reemplaza el set completo; [] = sin categoría. */
  category_ids?: number[]
  supplier_id?: number | null
  prices?: {
    price_1?: number
    price_2?: number
    price_3?: number
    price_4?: number
    price_5?: number
  }
  /** Precargado rápido (2026-12-04): solo cuenta si lo manda un admin. */
  preloaded?: boolean
}

export interface UpdateProductInput {
  name?: string
  sku?: string
  barcode?: string
  description?: string
  cost?: number
  active?: boolean
  allow_cash?: boolean
  allow_card?: boolean
  /** @deprecated compat: usa category_ids. Si se manda solo, equivale a [category_id]. */
  category_id?: number | null
  /** Categorías múltiples (2026-08-17). Reemplaza el set completo; [] = sin categoría. */
  category_ids?: number[]
  supplier_id?: number | null
  prices?: {
    price_1?: number
    price_2?: number
    price_3?: number
    price_4?: number
    price_5?: number
  }
}

// ─── Stores & Warehouses ──────────────────────────────────────────────────────

export interface Store {
  id: number
  company_id: number
  name: string
  address: string | null
  phone: string | null
  email: string | null
  manager_id: number | null
  active: boolean
}

export interface Warehouse {
  id: number
  company_id: number
  store_id: number | null
  name: string
  type: 'central' | 'store' | 'bodega'
  description: string | null
  active: boolean
  store: { id: number; name: string } | null
}

// ─── Inventory ────────────────────────────────────────────────────────────────

export interface InventoryItem {
  id: number
  product_id: number
  warehouse_id: number
  quantity: number
  warehouse: {
    id: number
    name: string
    type: 'central' | 'store' | 'bodega'
    store: { id: number; name: string; phone: string | null } | null
  } | null
}

export interface UpdateInventoryInput {
  quantity: number
  notes?: string
  /**
   * Stock que la pantalla mostraba al cargar. Si el stock real ya es otro, el
   * servidor responde 422 con `errors.code = ['STOCK_CHANGED']` y no lo pisa.
   */
  expected?: number
}

// ─── Pagination ───────────────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[]
  current_page: number
  last_page: number
  per_page: number
  total: number
}

// ─── Customers ───────────────────────────────────────────────────────────────

export interface Customer {
  id: number
  external_member_id: string | null
  name: string
  phone: string | null
  email: string | null
  address: string | null
  notes: string | null
  loyalty_tier: string | null
  /** Alias de loyalty_tier — el backend siempre lo incluye */
  tier: string
  points: number
  credit_balance: number
  /**
   * Snapshot del socio Tadaima (Supabase, solo lectura). `member_level` es el
   * nivel de membresía (ej. "b"), distinto del `tier` de gamificación. Opcionales
   * porque las filas viejas cacheadas en IndexedDB pueden no traerlos.
   */
  member_status?: string | null
  member_level?: string | null
  member_expires_at?: string | null
  member_debt?: number | null
  member_synced_at?: string | null
  created_at: string
  updated_at: string
}

export interface CreateCustomerInput {
  name: string
  phone?: string
  email?: string
  address?: string
  notes?: string
  external_member_id?: string
  loyalty_tier?: string
  // Snapshot del socio Tadaima al importarlo de Supabase. Opcionales simples
  // (sin `| null`) para encajar con el idiom `ext.x ?? undefined`.
  member_status?: string
  member_level?: string
  member_expires_at?: string
  member_debt?: number
}

export interface UpdateCustomerInput {
  name?: string
  phone?: string
  email?: string
  address?: string
  notes?: string
}

export interface GetCustomersParams {
  search?: string
  page?: number
  per_page?: number
}

// ─── Sales (detail) ───────────────────────────────────────────────────────────

export interface SaleItemDetail {
  id: number
  /** NULL cuando el producto fue ELIMINADO del catálogo (nullOnDelete). */
  product_id: number | null
  /**
   * Snapshot de identidad al momento del checkout (2026-08-18, espíritu
   * ADR-015 como `cost`): si el producto se borra después, la línea conserva
   * su nombre/SKU. Preferir estos sobre `product.name/sku` para pintar.
   * NULL solo en líneas huérfanas pre-migración (producto ya borrado antes).
   */
  product_name?: string | null
  product_sku?: string | null
  /**
   * Imagen de la línea (2026-10-10, mismo espíritu que product_name/sku):
   * congelada al checkout. Preferir sobre `product.image`/catálogo en vivo.
   */
  product_image?: string | null
  /** true = la línea vendió un producto que YA NO existe en el catálogo. */
  product_deleted?: boolean
  quantity: number
  price: number
  total: number
  /**
   * Descuentos v2 — beneficio POR LÍNEA. NULL/0 en ventas legacy (pre-Fase 1).
   * `total` sigue siendo BRUTO (qty×price); el neto = total − discount_amount.
   * El ticket/historial branchean: algún item con benefit_type → render v2;
   * si no y sales.discount > 0 → render legacy "Promo (X%)".
   */
  benefit_type?: 'discount' | 'promo' | null
  discount_kind?: 'fixed' | 'percent' | null
  discount_basis?: 'unit' | 'line' | null
  discount_value?: number | null
  discount_amount?: number
  discount_reason?: string | null
  discount_note?: string | null
  promo_name?: string | null
  promo_free_qty?: number | null
  /** Snapshot directo del monto promo de la línea (2026-07-20). Ventas viejas: null → derivar promo_free_qty × price. */
  promo_amount?: number | null
  /**
   * Aumento de precio por línea (2026-09-29). Neto de la línea =
   * total − discount_amount + surcharge_amount. 0/null en ventas sin aumento.
   */
  surcharge_kind?: 'fixed' | 'percent' | null
  surcharge_basis?: 'unit' | 'line' | null
  surcharge_value?: number | null
  surcharge_amount?: number
  surcharge_reason?: string | null
  surcharge_note?: string | null
  /** Comentario corto del cajero en la línea (2026-10-03). Recordatorio interno: no se imprime en el ticket. */
  comment?: string | null
  /**
   * Regalo (2026-10-31): la línea va en price/total/cost = 0. `gift.list_price`
   * es el precio de catálogo regalado; `gift.unit_cost` (costo real) solo con
   * permiso de ver costos.
   */
  is_gift?: boolean
  gift?: { list_price: number; unit_cost: number | null; note: string | null; given_by?: string | null } | null
  /**
   * Cost snapshot al momento EXACTO del checkout. Solo viene cuando el caller
   * es admin (security gate en `SaleItemResource`). NULL para ventas pre-
   * migración cost_at_sale (2026-05-22). Esta es la verdad histórica:
   * inmutable después del INSERT, no muta cuando admin re-precia productos.
   */
  cost?: number | null
  /**
   * Legacy `product.cost` actual del producto. Solo admin lo ve. Solo se usa
   * como fallback cuando `item.cost` es NULL (ventas pre-migración) — para
   * ventas nuevas SIEMPRE preferir `item.cost`.
   */
  product: {
    id: number; name: string; sku: string; cost?: number | null; product_type?: ProductType
    /** Solo en paquetes: 'manga' = paquete de tomos (va con Manga Nacional en reportes). */
    bundle_kind?: BundleKind | null
    /** Nombres de sus categorías en orden (solo en el listado `GET /sales`, para reportes). */
    categories?: string[]
    /** Primera imagen del producto, snapshot de la venta (2026-10-10). */
    image?: string | null
  } | null
  created_at: string
}

export interface SalePaymentDetail {
  id: number
  payment_method_id: number
  terminal_id: number | null
  amount: number
  commission_amount: number
  payment_method: { id: number; name: string } | null
  created_at: string
}

export interface SaleDetail {
  id: number
  store_id: number | null
  /** Caja (sesión) donde se cobró. */
  register_session_id?: number | null
  /** 'open' | 'closed' — "Corregir pago" solo con la caja abierta (o admin). */
  register_session_status?: 'open' | 'closed' | null
  user_id: number | null
  customer_id: number | null
  draft_id: number | null
  subtotal: number
  discount: number
  /** Σ aumentos de precio por línea (2026-09-29). total = subtotal − discount + surcharge. */
  surcharge?: number
  total: number
  commission_amount: number
  /** Dólares físicos recibidos en esta venta (null si no entraron USD). */
  cash_received_usd?: number | null
  /** Tipo de cambio USD→MXN usado al cobrar (snapshot). */
  exchange_rate?: number | null
  /** Efectivo total entregado por el cliente en MXN (incluye USD ya convertido a TC). Null si no fue en efectivo. */
  cash_received?: number | null
  /** Cambio devuelto en MXN (snapshot). Null si no hubo efectivo. */
  change_amount?: number | null
  status: string
  /** ADR-016 — 'none' | 'partial' | 'full'. Indica si la venta tuvo cancelaciones. */
  cancellation_status?: 'none' | 'partial' | 'full'
  last_cancelled_at?: string | null
  /**
   * ADR-016 — monto reversado por cancelaciones (suma de amount_refunded).
   * SIMBÓLICO: la venta se edita in-place así que `total` YA lo descuenta;
   * mostrar en rojo (−$X) pero NUNCA restarlo de agregados.
   */
  cancelled_amount?: number
  /** Snapshot de los items cancelados (qty/precio al momento de cancelar). */
  cancelled_items?: Array<{
    product_id?: number | null
    name: string
    sku: string | null
    quantity: number
    /** Alias de quantity que lee el Reporte de Ruben (fallback a quantity). */
    qty_cancelled?: number
    price: number
    /** Lo DEVUELTO por la línea. Desde 2026-09-29 es neto (bruto − descuento + aumento). */
    line_total: number
    /** Desglose del reembolso (2026-09-29). null en cancelaciones anteriores. */
    gross_total?: number | null
    discount_cancelled?: number | null
    surcharge_cancelled?: number | null
    /** La línea cancelada era un regalo ($0, 2026-10-31). */
    is_gift?: boolean
    /** cost_at_sale del item cancelado (snapshot ADR-015). Solo para admin/can_view_cost; null si no. */
    cost?: number | null
    product_type?: ProductType
    bundle_kind?: BundleKind | null
    /** Categorías del producto, en orden (2026-10-03, para agrupar el reporte). */
    categories?: string[]
  }>
  customer: { id: number; name: string; tier: string | null } | null
  /** Usuario que registró la venta (cajero/gerente/admin). Eager-loaded por SalesController. */
  user: { id: number; name: string } | null
  items: SaleItemDetail[]
  payments: SalePaymentDetail[]
  /**
   * Preventas creadas en la misma transacción del checkout (cobro mixto:
   * regular + anticipo nuevo). El ticket es padre, estas son hijas. Permite
   * mostrar UN solo registro con todo el desglose en SalesPage / historial.
   * Eager-loaded por SalesController vía `preSaleOrders.items.catalog`.
   */
  pre_sale_orders?: Array<{
    id: number
    code: string
    status: string
    total: number
    paid_amount: number
    balance: number
    items: Array<{
      id: number
      product_id: number | null
      quantity: number
      unit_price: number
      /** Neto (precio × piezas − descuento manual, 2026-11-16). */
      subtotal?: number
      discount_amount?: number
      price_level: number
      status: string
      catalog: { id: number; product_name: string } | null
    }>
  }>
  sold_at: string
  created_at: string
}

export interface GetSalesParams {
  store_id?: number
  /** Filtrar por cajero — admin/gerente pueden, cajero queda forzado a su id. */
  user_id?: number
  /**
   * Reporte de toda la tienda desde el corte: el cajero deja de estar forzado a
   * sus ventas (sigue anclado a su tienda). Sin esto, el Historial no cambia.
   */
  whole_store?: boolean
  from?: string
  to?: string
  /** Fechas sueltas (no consecutivas), opcional, "a,b,c" — gana sobre from/to. */
  dates?: string
  status?: string
  per_page?: number
  page?: number
}

// ─── Drafts ───────────────────────────────────────────────────────────────────

export interface Draft {
  id: number
  status: 'open' | 'suspended' | 'completed' | 'cancelled'
  /** Subtotal calculado en backend (suma de items.total). Solo presente si items se cargaron. */
  subtotal?: number | null
  items_count?: number | null
  /** Presente cuando GET /sales-drafts/{id} (show) eager-carga items.product. */
  items?: DraftItem[]
  expires_at?: string | null
  warned_at?: string | null
  created_at: string
}

export type DraftPriceLevel = 'a' | 'b' | 'c'

export interface AddDraftItemInput {
  product_id: number
  quantity: number
  price: number
  price_level: DraftPriceLevel
}

export interface UpdateDraftItemInput {
  quantity: number
  price: number
  price_level: DraftPriceLevel
}

export interface DraftItem {
  id: number
  draft_id: number
  product_id: number
  quantity: number
  price: number
  price_level: DraftPriceLevel
}

// ─── Sales ────────────────────────────────────────────────────────────────────

export interface SalePayment {
  /** ID from payment_methods table: 1=Efectivo, 2=Tarjeta débito, 3=Tarjeta crédito, 4=Transferencia */
  payment_method_id: number
  amount: number
  terminal_id?: number
}

/**
 * Checkout payload. Soporta dos modos (ADR-014):
 *   A) Legacy: `draft_id` apunta a un draft ya creado en backend con items.
 *   B) Direct: `items` + `store_id` + `register_session_id` (+ `customer_id`)
 *      cuando el carrito vive solo en frontend hasta el cobro.
 */
/**
 * Descuento por línea (Descuentos v2). El cliente manda tipo/base/valor +
 * motivo; el MONTO lo recomputa el backend (SaleCalculator) — nunca se envía
 * un monto pre-calculado.
 */
export interface SaleLineDiscountInput {
  kind: 'fixed' | 'percent'
  basis: 'unit' | 'line'
  value: number
  reason: 'danado' | 'caducidad' | 'exhibicion' | 'cortesia' | 'otro'
  note?: string
}
/** Aumento de precio por línea (2026-09-29). Excluyente con line_discount. */
export interface SaleLineSurchargeInput {
  kind: 'fixed' | 'percent'
  basis: 'unit' | 'line'
  value: number
  reason: 'precio_especial' | 'escasez' | 'envio' | 'otro'
  note?: string
}
export interface SaleDirectItem {
  product_id: number
  quantity: number
  price: number
  price_level?: 'a' | 'b' | 'c'
  /** Mercancía dañada → precio manual permitido fuera del catálogo. */
  is_damaged?: boolean
  /** Descuento por línea (requiere calc_version: 2 en el input). */
  line_discount?: SaleLineDiscountInput
  /** Aumento de precio por línea (requiere calc_version: 2). */
  line_surcharge?: SaleLineSurchargeInput
  /** El cajero renunció a la promo de esta línea (2026-07-24). */
  skip_promotion?: boolean
  /** Comentario corto de la línea (máx. 80; requiere calc_version: 2). No toca montos. */
  comment?: string
  /**
   * Regalo (2026-10-31; requiere calc_version: 2): `price` va con el precio de
   * catálogo y el server guarda la línea en $0 con costo 0.
   */
  is_gift?: boolean
  /** Nota opcional del regalo (máx. 80). */
  gift_note?: string
}
export interface CreateSaleInput {
  draft_id?: number
  /** Legacy (pre-Descuentos v2). PROHIBIDO cuando calc_version = 2. */
  discount?: number
  /** 2 = Descuentos v2: el backend recomputa beneficios por línea server-side. */
  calc_version?: 2
  payments: SalePayment[]
  // Modo B (direct checkout)
  items?: SaleDirectItem[]
  store_id?: number
  register_session_id?: number
  customer_id?: number | null
  /** Dólares físicos recibidos en esta venta (informativo; el MXN ya va en payments). */
  cash_received_usd?: number
  /** Tipo de cambio USD→MXN usado al cobrar (snapshot). */
  exchange_rate?: number
  /** Efectivo total entregado en MXN (incluye USD ya convertido a TC). Informativo para ticket/Historial. */
  cash_received?: number
  /** Cambio devuelto en MXN. Informativo para ticket/Historial. */
  change_amount?: number
}

export interface Sale {
  id: number
  draft_id: number
  total: number
  status: 'completed'
  created_at: string
}

/**
 * Cobro mixto de Caja (2026-11-17): `POST /sales/mixed`. Una mesa que mezcla
 * preventa y venta se cobra en UNA operación; si algo falla no se guarda nada.
 * Tiene que viajar `liquidation` o `new_order` (una venta sola es `POST /sales`).
 */
/**
 * Un pago de un cobro de preventa (2026-11-23, autorizado por Pier): Tarjeta con
 * su terminal o una de las dos partes de un Mixto (cualquier par de efectivo,
 * tarjeta y transferencia desde 2026-11-28; la terminal solo en la tarjeta).
 */
export interface PreSalePaymentInput {
  amount: number
  payment_method_id: number
  /** Solo con Tarjeta: la comisión la absorbe la tienda (se guarda para reportes). */
  terminal_id?: number
}

/**
 * Efectivo que entregó el cliente en el ticket (2026-12-07): dólares + pesos y
 * el cambio, en MXN salvo `cash_received_usd`. Mismos campos que una venta. Los
 * dólares son del TICKET: viajan en un solo bloque (la venta si la mesa la
 * tiene; si no, la liquidación del folio; si no, el anticipo) y solo con
 * Efectivo (nunca en Mixto).
 */
export interface CashReceivedInput {
  /** Dólares físicos recibidos. */
  cash_received_usd?: number
  /** Tipo de cambio USD→MXN usado (obligatorio con dólares). */
  exchange_rate?: number
  /** Efectivo total entregado en MXN (incluye los dólares × TC). */
  cash_received?: number
  /** Cambio devuelto en pesos. */
  change_amount?: number
}

export interface MixedCheckoutInput {
  store_id: number
  register_session_id: number
  /** Obligatorio si viaja `new_order`. */
  customer_id?: number
  /** Folio cargado que se entrega: partidas de hoy, su cobro y sus descuentos. */
  liquidation?: CashReceivedInput & {
    pre_sale_order_id: number
    /** Obligatorio aquí (en `PATCH …/status` es opcional): las piezas que se entregan hoy. */
    item_ids: number[]
    payment?: { amount: number; payment_method_id?: number }
    /** Cobro en lista (Tarjeta con terminal o Mixto, máx. 2). Manda sobre `payment`. */
    payments?: PreSalePaymentInput[]
    item_discounts?: PreSaleItemDiscountInput[]
    notes?: string
  }
  /** Venta regular de la mesa (siempre con el recálculo del servidor). */
  sale?: {
    calc_version: 2
    items: SaleDirectItem[]
    payments: SalePayment[]
    cash_received_usd?: number
    exchange_rate?: number
    cash_received?: number
    change_amount?: number
  }
  /** Preventa nueva de la misma mesa; el servidor la liga a la venta. */
  new_order?: CashReceivedInput & {
    items: CreatePreSaleOrderInput['items']
    advance_amount?: number
    payment_method_id?: number
    /** Anticipo en lista (Tarjeta con terminal o Mixto, máx. 2). */
    payments?: PreSalePaymentInput[]
    notes?: string
  }
}

export interface MixedCheckoutResult {
  sale: SaleDetail | null
  /** El folio como quedó: `ready` si fue entrega parcial, `delivered` si cerró. Null sin `liquidation`. */
  delivered_order: PreSaleOrder | null
  new_order: PreSaleOrder | null
}

/** `errors.code[0]` de `POST /sales/mixed` cuando el folio ya no se puede entregar. */
export const MIXED_CHECKOUT_FOLIO_CODES = {
  alreadyDelivered: 'PRESALE_ORDER_ALREADY_DELIVERED',
  notReady: 'PRESALE_ORDER_NOT_READY',
  /** El folio solo se recoge en la tienda donde se apartó (regla de Pier, 2026-11-18). */
  wrongStore: 'PRESALE_ORDER_WRONG_STORE',
} as const

// ─── Layaways (Apartados) ─────────────────────────────────────────────────────

export type LayawayStatus = 'active' | 'paid' | 'delivered' | 'cancelled' | 'expired'

export interface LayawayPayment {
  id: number
  layaway_id: number
  amount: number
  payment_method_id: number | null
  payment_method: { id: number; name: string } | null
  notes: string | null
  created_at: string | null
}

export interface LayawayLog {
  id: number
  layaway_id: number
  action: string
  user_id: number
  notes: string | null
  created_at: string
}

export interface Layaway {
  id: number
  code: string
  store_id: number
  user_id: number
  customer_id: number
  product_id: number
  warehouse_id: number | null
  quantity: number
  price: number
  total: number
  down_payment: number
  status: LayawayStatus
  expires_at: string | null
  notes: string | null
  created_at: string
  updated_at: string
  /** Computed — present when payments relation is loaded */
  paid_amount: number | null
  balance: number | null
  product: { id: number; name: string; sku: string } | null
  customer: { id: number; name: string; phone: string | null; email: string | null } | null
  payments: LayawayPayment[] | null
  logs: LayawayLog[] | null
}

export interface LayawayListResponse {
  data: Layaway[]
  pagination: {
    total: number
    per_page: number
    current_page: number
    last_page: number
  }
}

export interface CreateLayawayPayload {
  store_id: number
  customer_id: number
  product_id: number
  warehouse_id?: number
  quantity?: number
  price?: number
  down_payment: number
  payment_method_id?: number
  expires_at?: string
  notes?: string
}

export interface UpdateLayawayPayload {
  notes?: string
  expires_at?: string | null
}

export interface AddLayawayPaymentPayload {
  amount: number
  payment_method_id?: number
  notes?: string
}

export interface LayawayPaymentResponse {
  payment: LayawayPayment
  paid_amount: number
  balance: number
  status: LayawayStatus
}

// ─── Points / Loyalty ────────────────────────────────────────────────────────

export interface PointTransaction {
  id: number
  customer_id: number
  points: number
  reason: string
  reference_type: 'pre_sale' | 'sale'
  reference_id: number
  created_at: string
}

export interface AwardPointsInput {
  customer_id: number
  amount: number
  reason: string
  reference_type: 'pre_sale' | 'sale'
  reference_id: number
}

export interface AwardPointsResult {
  customer_id: number
  points_awarded: number
  new_total: number
}

// ─── External Card Lookup (stub for Tadaima loyalty integration) ──────────────

export interface ExternalCardLookup {
  external_member_id: string
  name: string
  email: string
  phone: string | null
  estatus?: string | null
  vigencia?: string | null
  nivel?: string | null
  /** Adeudo del socio (reservado — Supabase aún no lo expone). */
  debt?: number | null
}

// ─── Notifications ────────────────────────────────────────────────────────────

export interface Notification {
  id: number
  user_id: number
  type: 'presale_ready' | string
  reference_id: number | null
  message: string
  read_at: string | null
  created_at: string
}

export interface SendStockAlertInput {
  product_id: number
  stock: number
  kind?: 'product' | 'manga'
}

export interface SendStockAlertResult {
  created_or_updated: number
  recipients: Array<{
    notification_id: number
    user_id: number
    user_name: string
  }>
}

// ─── Pre-Sale Phase 2 inputs ──────────────────────────────────────────────────

export interface AssignInventoryInput {
  quantities: Array<{ store_id: number; quantity: number }>
  pickup_deadline: string
  arrival_date?: string
}

export interface CreateProductFromPreSaleInput {
  sku: string
  name?: string
  cost?: number
  category_id?: number
  price_1: number
  price_2?: number
  price_3?: number
  price_4?: number
  price_5?: number
  warehouse_quantities: Array<{ warehouse_id: number; quantity: number }>
}

export interface ExpireToInventoryInput {
  warehouse_id: number
}

// ─── Pre-Sale Catalogs (nuevo esquema) ───────────────────────────────────────

export type PreSaleCatalogStatus = 'draft' | 'published' | 'arrived' | 'closed' | 'cancelled' | 'completed'

export interface PreSaleCatalogStoreLimit {
  store_id: number
  limit_qty: number
}

export interface PreSaleCatalog {
  id: number
  status: PreSaleCatalogStatus
  product_name: string
  image_path: string | null
  image_url?: string | null
  store_limits?: PreSaleCatalogStoreLimit[]
  cost: number | null
  /** Si el catálogo tiene costo real capturado (> 0). No expone el monto:
   *  lo ven todos los roles, a diferencia de `cost` (admin / can_view_cost). */
  has_real_cost: boolean
  margin_percent: number | null
  price_1: number | null
  price_2: number | null
  price_3: number | null
  price_4: number | null
  price_5: number | null
  advance_payment: number
  preorder_limit: number | null
  /** Límite de unidades POR CLIENTE en este catálogo (null = sin límite). */
  limit_per_customer: number | null
  arrival_date: string | null
  pickup_deadline: string | null
  created_at: string
  updated_at: string
  category: { id: number; name: string } | null
  supplier: { id: number; name: string } | null
  product: { id: number; name: string } | null
  created_by: { id: number; name: string } | null
  /** Computed — requires orderItems relation loaded */
  reserved_count: number | null
  /**
   * Reservados agrupados por tienda. Permite calcular "disponible en mi tienda"
   * cuando el catálogo usa store_limits. Map: `{ store_id: cantidad }`.
   */
  reserved_by_store?: Record<string, number>

  /** All non-cancelled orders — never decreases after liquidation */
  sold_count: number | null
  /** Orders already delivered/liquidated */
  delivered_count: number | null
  /**
   * Entregados (liquidados) agrupados por tienda — espejo de reserved_by_store.
   * Permite mostrar "Liquidados" solo de la tienda del gerente. `{ store_id: cantidad }`.
   */
  delivered_by_store?: Record<string, number>
}

export interface PreSaleCatalogListResponse {
  data: PreSaleCatalog[]
  pagination: {
    total: number
    per_page: number
    current_page: number
    last_page: number
  }
}

export interface CreatePreSaleCatalogInput {
  product_name: string
  category_id?: number
  supplier_id?: number
  product_id?: number
  cost?: number
  margin_percent?: number
  price_1: number
  price_2?: number
  price_3?: number
  price_4?: number
  price_5?: number
  advance_payment?: number
  preorder_limit?: number
  limit_per_customer?: number | null
  arrival_date?: string
  pickup_deadline?: string
  status?: 'draft' | 'published'
}

export interface UpdatePreSaleCatalogInput {
  product_name?: string
  category_id?: number | null
  supplier_id?: number | null
  product_id?: number | null
  cost?: number | null
  margin_percent?: number | null
  price_1?: number
  price_2?: number | null
  price_3?: number | null
  price_4?: number | null
  price_5?: number | null
  advance_payment?: number | null
  preorder_limit?: number | null
  limit_per_customer?: number | null
  arrival_date?: string | null
  pickup_deadline?: string | null
  /** Unidades por tienda. El backend scopea al gerente (solo SU tienda se
   *  reemplaza; las demás se preservan) — ver syncStoreLimits/storeLimitScope. */
  store_limits?: { store_id: number; limit_qty: number }[]
}

/** Conteos de la vista previa de "Cancelar catálogo" (GET cancel-preview). */
export interface CatalogCancelCounts {
  to_cancel: number
  with_money: number
}

export interface UpdatePreSaleCatalogStatusInput {
  status: PreSaleCatalogStatus
  /**
   * Solo para `cancelled` (2026-10-09): lo que el usuario vio en la vista
   * previa. Si entraron folios o cobros mientras revisaba, el backend no cancela.
   */
  expected?: CatalogCancelCounts
}

export interface GetPreSaleCatalogsParams {
  status?: PreSaleCatalogStatus
  category_id?: number
  supplier_id?: number
  per_page?: number
  page?: number
}

// ─── Pre-Sale Orders / Folios (nuevo esquema) ─────────────────────────────────

export type PreSaleOrderStatus = 'pending' | 'ready' | 'delivered' | 'expired' | 'cancelled'

export interface PreSaleOrderItem {
  id: number
  pre_sale_catalog_id: number
  product_id: number | null
  quantity: number
  price_level: number
  unit_price: number
  /** Neto de la partida: precio × piezas − su descuento manual (2026-11-16). */
  subtotal: number
  /** Bruto (precio × piezas), sin descuento. */
  gross_total?: number
  /** Descuento manual que se le puso al entregarla (2026-11-16). 0 = sin descuento. */
  discount_amount?: number
  discount_kind?: 'fixed' | 'percent' | null
  discount_basis?: 'unit' | 'line' | null
  discount_value?: number | null
  discount_reason?: 'danado' | 'caducidad' | 'exhibicion' | 'cortesia' | 'otro' | null
  discount_note?: string | null
  status: 'pending' | 'delivered'
  delivered_at: string | null
  /** Entrega (visita) en la que el cliente se llevó la partida. Null en pendientes y en folios anteriores a 2026-11-13. */
  delivery_id?: number | null
  /** Pago que liquidó esa entrega (null si fue sin cobro). El reporte reparte ese pago primero a sus partidas. */
  delivery_payment_id?: number | null
  created_at: string
  /** Costo snapshot (ADR-015). Solo admin (null para gerente/cajero). Para utilidad real de preventas. */
  cost?: number | null
  /** Si la partida tiene costo real capturado (> 0). No expone el monto:
   *  lo ven todos los roles, a diferencia de `cost`. */
  has_real_cost?: boolean
  catalog: { id: number; product_name: string; image_path: string | null; status: PreSaleCatalogStatus | null; pickup_deadline: string | null } | null
  product_type?: ProductType
}

export interface PreSaleOrderPayment {
  id: number
  amount: number
  notes: string | null
  created_at: string
  payment_method: { id: number; name: string } | null
  cashier: { id: number; name: string } | null
  /** Desde 2026-11-23 (preventa con Tarjeta y Mixto). */
  payment_method_id?: number | null
  terminal_id?: number | null
  /** Comisión de la terminal: la absorbe la tienda. */
  commission_amount?: number
  /** Entrega que liquidó este pago; en Mixto son dos pagos con la misma entrega. */
  delivery_id?: number | null
  /**
   * Efectivo del ticket (2026-12-07): solo en el pago que lo guarda; null en los
   * demás y en los pagos anteriores.
   */
  cash_received_usd?: number | null
  exchange_rate?: number | null
  cash_received?: number | null
  change_amount?: number | null
}

export interface PreSaleOrderLog {
  id: number
  from_status: PreSaleOrderStatus | null
  to_status: PreSaleOrderStatus
  notes: string | null
  created_at: string
  user: { id: number; name: string } | null
}

export interface PreSaleOrder {
  id: number
  code: string
  status: PreSaleOrderStatus
  /** ADR-016 — 'none' | 'partial' | 'full'. Indica si tuvo cancelaciones/rollback. */
  cancellation_status?: 'none' | 'partial' | 'full'
  last_cancelled_at?: string | null
  linked_sale_id: number | null
  pickup_deadline: string | null
  notes: string | null
  created_at: string
  updated_at: string
  store: { id: number; name: string } | null
  user: { id: number; name: string } | null
  customer: { id: number; name: string; email: string | null; phone: string | null } | null
  /** Present when items relation is loaded */
  items: PreSaleOrderItem[] | null
  /** Present when payments relation is loaded */
  payments: PreSaleOrderPayment[] | null
  /** Computed — requires items relation */
  total: number | null
  /** Computed — requires payments relation */
  paid_amount: number | null
  /** Computed — requires both relations */
  balance: number | null
  /** Suma reversada por cancelaciones (ADR-016). Presente si la relación se cargó. */
  cancelled_amount?: number | null
}

export interface PreSaleOrderListResponse {
  data: PreSaleOrder[]
  pagination: {
    total: number
    per_page: number
    current_page: number
    last_page: number
  }
}

export interface GetPreSaleOrdersParams {
  store_id?: number
  customer_id?: number
  catalog_id?: number
  status?: PreSaleOrderStatus | string  // supports CSV e.g. "pending,ready"
  code?: string
  from?: string
  to?: string
  /** Filtra folios con al menos un PAGO (anticipo/liquidación) en el rango —
   *  por fecha de pago, no de creación. Lo usa el Reporte para contar las
   *  liquidaciones del día aunque el folio se haya creado antes. */
  payment_from?: string
  payment_to?: string
  /** Fechas sueltas (no consecutivas) de pago, "a,b,c" — gana sobre payment_from/to. */
  payment_dates?: string
  /** Solo folios del usuario actual (creados o cobrados por él). Lo usa la Lista
   *  de Ventas del cajero para ver solo lo suyo. Opt-in (Caja no lo manda). */
  mine?: boolean
  per_page?: number
  page?: number
}

export interface CreatePreSaleOrderInput extends CashReceivedInput {
  store_id: number
  customer_id: number
  items: Array<{
    catalog_id: number
    quantity: number
    price_level: 1 | 2 | 3 | 4 | 5
  }>
  advance_amount?: number
  payment_method_id?: number
  /** Anticipo en lista (Tarjeta con terminal o Mixto, máx. 2; 2026-11-23). Manda sobre advance_amount. */
  payments?: PreSalePaymentInput[]
  linked_sale_id?: number
  notes?: string
}

export interface AddPreSaleOrderPaymentInput {
  amount: number
  payment_method_id?: number
  notes?: string
}

export interface UpdatePreSaleOrderStatusInput extends CashReceivedInput {
  status: 'ready' | 'delivered' | 'expired' | 'cancelled'
  pickup_deadline?: string
  notes?: string
  /**
   * Entrega elegida (solo con `status: 'delivered'`, 2026-11-13): las partidas
   * que el cliente se lleva hoy. Sin esto se entregan todas las que ya llegaron.
   */
  item_ids?: number[]
  /** Cobro de esa entrega, en la misma llamada (si falla la entrega, el pago no queda). */
  payment?: { amount: number; payment_method_id?: number }
  /** Cobro en lista (Tarjeta con terminal o Mixto, máx. 2; 2026-11-23). Manda sobre `payment`. */
  payments?: PreSalePaymentInput[]
  /**
   * Descuento manual por pieza (2026-11-16): solo de partidas de `item_ids`.
   * El servidor calcula el monto y lo topa en lo que le falta pagar a la pieza.
   */
  item_discounts?: PreSaleItemDiscountInput[]
}

/** Descuento manual de una partida de preventa al liquidar (mismo shape que `line_discount` de una venta). */
export interface PreSaleItemDiscountInput {
  item_id: number
  kind: 'fixed' | 'percent'
  basis: 'unit' | 'line'
  value: number
  reason: 'danado' | 'caducidad' | 'exhibicion' | 'cortesia' | 'otro'
  note?: string
}

// ─── Manga / Librería ─────────────────────────────────────────────────────────

export interface Manga {
  id: number
  name: string
  /** Categorías múltiples (2026-08-17). Opcional: tolera API vieja. */
  categories?: Array<{ id: number; name: string }>
  category_id?: number | null
  volume_number: number | null
  editorial: string | null
  code: string | null
  genre: string | null
  public_price: number
  /** Ausente sin permiso de ver costos; null si el tomo no tiene costo. */
  profit_margin_percent?: number | null
  cost: number
  active: boolean
  price_1: number | null
  price_2: number | null
  price_3: number | null
  price_4: number | null
  price_5: number | null
  stock: number
  /**
   * Solo con ?store_id. false = sin inventario en esta tienda ("No asignado").
   * undefined en la vista global.
   */
  is_assigned?: boolean
  image_url: string | null
  /** Precargado rápido (2026-12-04): ver Product.preloaded_at. */
  preloaded_at?: string | null
  preloaded_by_name?: string | null
  created_at: string
  updated_at: string
}

export interface MangaInventoryItem {
  id: number
  manga_id: number
  warehouse_id: number
  quantity: number
  warehouse: {
    id: number
    name: string
    type: 'central' | 'store' | 'bodega'
    store: { id: number; name: string; phone: string | null } | null
  } | null
}

export interface CreateMangaInput {
  name: string
  /** Categorías múltiples (2026-08-17). */
  category_ids?: number[]
  volume_number?: number | null
  editorial?: string | null
  code?: string | null
  genre?: string | null
  public_price: number
  profit_margin_percent: number
  active?: boolean
  price_1?: number | null
  price_2?: number | null
  price_3?: number | null
  price_4?: number | null
  price_5?: number | null
  stock?: number
  /** Precargado rápido (2026-12-04): solo cuenta si lo manda un admin. */
  preloaded?: boolean
}

export interface UpdateMangaInput {
  name?: string
  /** Categorías múltiples (2026-08-17). Reemplaza el set completo. */
  category_ids?: number[]
  volume_number?: number | null
  editorial?: string | null
  code?: string | null
  genre?: string | null
  public_price?: number
  profit_margin_percent?: number
  active?: boolean
  price_1?: number | null
  price_2?: number | null
  price_3?: number | null
  price_4?: number | null
  price_5?: number | null
}

// ─── API Error ────────────────────────────────────────────────────────────────

export interface ApiError {
  message: string
  errors?: Record<string, string[]>
}
