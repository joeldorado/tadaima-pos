import { apiClient } from './client'
import type { BundleKind } from './types'

/**
 * Paquetes (2026-10-07): combos de 2+ productos con precio y código propios.
 *
 * Un paquete ES un renglón de `products` con `product_type = 'bundle'`, así que
 * se vende en Caja como cualquier producto y su foto se maneja con
 * `uploadProductImage()` / `removeProductImage()` de products.ts.
 *
 * Paquetes virtuales (2026-12-09): el paquete NO tiene stock propio. Venderlo
 * descuenta sus piezas de Exhibición; cuántos se pueden vender en una tienda
 * (`availability[].sellable`) lo calcula el backend con el stock de las piezas.
 * Ya no se arman ni desarman (esos endpoints responden 422).
 */

/** Movimiento del historial viejo (antes del 2026-12-09): se armaron o se desarmaron paquetes. */
export type BundleAssemblyType = 'armado' | 'desarmado'

/** Niveles de precio del paquete (mismos 5 niveles que un producto normal). */
export interface BundlePrices {
  price_1: number | null
  price_2: number | null
  price_3: number | null
  price_4: number | null
  price_5: number | null
}

/** Un producto que compone el paquete y cuántas piezas lleva. */
export interface BundleComponent {
  product_id: number
  name: string
  sku: string
  quantity: number
  /** Orden de captura (1-based), para mostrar la lista como se armó. */
  position: number
  image: string | null
  price_1: number | null
  /** Solo viaja si el usuario puede ver costos. */
  cost?: number | null
  /** true si el componente tiene costo capturado (> 0). Todos los roles lo ven. */
  has_cost?: boolean
}

/** Disponibilidad de UN componente en una tienda (para la columna "limita"). */
export interface BundleComponentAvailability {
  product_id: number
  name: string
  sku: string
  /** Piezas que el paquete necesita de este producto. */
  quantity: number
  stock_exhibicion: number
  stock_bodega: number
  /** Paquetes que alcanzan con lo que hay en Exhibición (lo vendible). */
  max_from_exhibicion: number
  /** Paquetes que alcanzarían si se pasa a Exhibición lo de Bodega. */
  max_from_combined: number
  /** true = este producto es el que limita lo que se puede vender. */
  limiting: boolean
}

/** Cuántos paquetes se pueden vender en una tienda (sale de sus piezas en Exhibición). */
export interface BundleStoreAvailability {
  store_id: number
  store_name: string
  has_bodega: boolean
  /** Paquetes que se pueden vender hoy en Caja con las piezas de Exhibición. */
  sellable: number
  /** Compatibilidad (app móvil): igual a `sellable`. */
  stock_exhibicion: number
  /** Compatibilidad: siempre 0 (el paquete no tiene stock propio). */
  stock_bodega: number
  /** Compatibilidad: igual a `sellable`. */
  max_buildable: number
  warning?: string | null
  components: BundleComponentAvailability[]
}

export interface BundleImage {
  id: number
  image_path: string
  url: string
  sort_order: number
}

export interface Bundle {
  id: number
  product_type: 'bundle'
  /** 'product' = paquete de productos (PAQ-), 'manga' = paquete de tomos (PAQT-). */
  bundle_kind: BundleKind
  name: string
  sku: string
  barcode: string | null
  description: string | null
  active: boolean
  catalog_visible: boolean
  /** Solo viaja si el usuario puede ver costos. */
  cost?: number | null
  prices: BundlePrices
  /** Primera imagen (URL lista para <img>), null = sin foto. */
  image: string | null
  images: BundleImage[]
  components_count: number
  /** Suma de precio_1 × cantidad de los componentes: referencia para el ahorro. */
  suggested_price_sum: number
  components: BundleComponent[]
  /** Paquetes que se pueden vender: suma de `availability[].sellable`. */
  stock_total: number
  /** Compatibilidad: siempre false (la composición se cambia cuando sea). */
  composition_locked: boolean
  availability: BundleStoreAvailability[]
  created_at: string
  updated_at: string
}

/** Detalle de un componente dentro de un movimiento de armado/desarmado. */
export interface BundleAssemblyComponent {
  product_id: number
  name: string
  sku: string
  qty_per_bundle: number
  total_qty: number
  /** Armado: piezas que salieron de Exhibición / Bodega. */
  from_store_qty?: number
  from_bodega_qty?: number
  /** Desarmado: a dónde regresaron las piezas. */
  to_warehouse?: 'store' | 'bodega'
  unit_cost?: number | null
}

export interface BundleAssembly {
  id: number
  type: BundleAssemblyType
  quantity: number
  store: { id: number; name: string } | null
  warehouse: { id: number; name: string; type: string } | null
  user: { id: number; name: string } | null
  notes: string | null
  components: BundleAssemblyComponent[]
  created_at: string
}

/** GET /bundles/{id}: el paquete + su historial de movimientos. */
export interface BundleDetail extends Bundle {
  assemblies: BundleAssembly[]
}

export interface BundleComponentInput {
  product_id: number
  quantity: number
}

/** Precio normal obligatorio; los demás niveles opcionales (null = sin ese nivel). */
export interface BundlePricesInput {
  price_1: number
  price_2: number | null
  price_3: number | null
  price_4: number | null
  price_5: number | null
}

export interface BundleInput {
  name: string
  description: string | null
  /** Omitido = 'product'. Fijo al crear: no se cambia después (2026-11-30). */
  bundle_kind?: BundleKind
  /** Omitido = el server genera uno (PAQ-0001… o PAQT-0001… para tomos). */
  sku?: string
  /** Omitido = sin código de barras (se puede generar uno EAN-13 interno). */
  barcode?: string
  prices: BundlePricesInput
  components: BundleComponentInput[]
  active?: boolean
  catalog_visible?: boolean
}

/** POST /bundles/preview: cuántos se podrían vender ANTES de guardar el paquete. */
export interface BundlePreview {
  components: Array<{
    product_id: number
    name: string
    sku: string
    quantity: number
    price_1: number | null
    cost?: number | null
  }>
  suggested_price_sum: number
  cost_sum?: number | null
  availability: BundleStoreAvailability[]
}

export interface GetBundlesParams {
  /** Acota stock/disponibilidad a esa tienda (gerente/cajero: la suya). */
  store_id?: number
  search?: string
  active?: boolean
  /** Pestaña Productos / Tomos (2026-11-30). Omitido = todos. */
  bundle_kind?: BundleKind
  page?: number
  per_page?: number
}

export interface BundlesPage {
  data: Bundle[]
  pagination: { total: number; per_page: number; current_page: number; last_page: number }
}

export interface GetBundleAssembliesParams {
  store_id?: number
  page?: number
  per_page?: number
}

export interface BundleAssembliesPage {
  data: BundleAssembly[]
  pagination: { total: number; per_page: number; current_page: number; last_page: number }
}

/** Tope por defecto: la pantalla de Paquetes carga todo de un golpe (son pocos). */
const DEFAULT_PER_PAGE = 200

/**
 * Lista de paquetes. Sin `page` se piden hasta 200 (la pantalla muestra todos;
 * la paginación existe para la app móvil y el crecimiento futuro).
 */
export async function getBundles(params?: GetBundlesParams): Promise<BundlesPage> {
  const response = await apiClient.get<BundlesPage>('/bundles', {
    params: { per_page: DEFAULT_PER_PAGE, ...params },
  })
  return response.data
}

/** Detalle con historial. `storeId` acota la disponibilidad a esa tienda. */
export async function getBundle(id: number, storeId?: number | null): Promise<BundleDetail> {
  const response = await apiClient.get<BundleDetail>(`/bundles/${id}`, {
    params: storeId != null ? { store_id: storeId } : {},
  })
  return response.data
}

export async function createBundle(input: BundleInput): Promise<Bundle> {
  const response = await apiClient.post<Bundle>('/bundles', input)
  return response.data
}

/** Edición parcial. La composición se puede cambiar siempre (las ventas guardan lo que sacaron). */
export async function updateBundle(id: number, input: Partial<BundleInput>): Promise<Bundle> {
  const response = await apiClient.put<Bundle>(`/bundles/${id}`, input)
  return response.data
}

/** Borra el paquete (las piezas no se tocan; las ventas quedan). */
export async function deleteBundle(id: number): Promise<void> {
  await apiClient.delete(`/bundles/${id}`)
}

/**
 * Vista previa ANTES de guardar: precios sugeridos y cuántos se podrían vender
 * por tienda con esa lista de componentes.
 */
export async function previewBundle(
  components: BundleComponentInput[],
  storeId?: number | null,
  bundleKind?: BundleKind,
): Promise<BundlePreview> {
  const response = await apiClient.post<BundlePreview>('/bundles/preview', {
    components,
    ...(storeId != null ? { store_id: storeId } : {}),
    ...(bundleKind ? { bundle_kind: bundleKind } : {}),
  })
  return response.data
}

/** Historial paginado de los armados/desarmados viejos (antes del 2026-12-09). */
export async function getBundleAssemblies(
  id: number,
  params?: GetBundleAssembliesParams,
): Promise<BundleAssembliesPage> {
  const response = await apiClient.get<BundleAssembliesPage>(`/bundles/${id}/assemblies`, { params })
  return response.data
}
