import { apiClient } from './client'

// ─── Types ────────────────────────────────────────────────────────────────────

export interface SalesReport {
  period: { from: string; to: string }
  summary: {
    total_count: number
    total_revenue: number
    total_discount: number
    /** Σ aumentos de precio por línea (2026-09-29). */
    total_surcharge?: number
    total_commission: number
  }
  pre_sale_summary: { total_count: number; total_amount: number }
  by_payment_method: Array<{ payment_method: string; count: number; amount: number }>
  by_day: Array<{ date: string; count: number; amount: number }>
  pre_sale_by_day: Array<{ date: string; count: number; amount: number }>
  by_store: Array<{ store_id: number; store: string; count: number; amount: number }> | null
}

export interface InventoryReportItem {
  product: { id: number; name: string; sku: string }
  warehouse: { id: number; name: string; store: string | null }
  quantity: number
}

export interface InventoryReport {
  filters: {
    warehouse_id: number | null
    store_id: number | null
    low_stock: boolean
    threshold: number
  }
  summary: { total_skus: number; total_quantity: number }
  data: InventoryReportItem[]
}

export interface TopProductsReportItem {
  id: number
  name: string
  sku: string
  type: 'product' | 'manga'
  image_url: string
  unit_price: number
  /** Solo llega a admin o a quien tiene can_view_cost (el backend lo omite). */
  unit_cost?: number
  times_sold: number
  total_quantity: number
  total_revenue: number
  /** Renglón de piezas regaladas ($0, 2026-10-31): va aparte de las vendidas. */
  is_gift?: boolean
}

export interface TopProductsReport {
  period: { from: string; to: string }
  data: TopProductsReportItem[]
}

export interface CustomersReportItem {
  id: number
  name: string
  phone: string | null
  total_purchases: number
  total_spent: number
  credit_balance: number
}

export interface CustomersReport {
  period: { from: string; to: string }
  data: CustomersReportItem[]
}

// ─── Endpoints ────────────────────────────────────────────────────────────────

export interface ReportDateParams {
  from?: string
  to?: string
  /**
   * Fechas sueltas (no consecutivas), opcional — pestaña Ventas de Reportes.
   * Cuando viene, gana sobre from/to. Se manda como string "a,b,c" (no array)
   * para no depender de cómo axios serialice arrays en la query string; el
   * backend acepta ambas formas (`DateRange::parseDatesParam`).
   */
  dates?: string
  store_id?: number
}

export async function getSalesReport(params?: ReportDateParams & { user_id?: number }): Promise<SalesReport> {
  const response = await apiClient.get<SalesReport>('/reports/sales', { params })
  return response.data
}

export async function getInventoryReport(params?: {
  warehouse_id?: number
  store_id?: number
  low_stock?: boolean
  threshold?: number
}): Promise<InventoryReport> {
  const response = await apiClient.get<InventoryReport>('/reports/inventory', { params })
  return response.data
}

export async function getTopProductsReport(params?: ReportDateParams & {
  limit?: number
  search?: string
  category_id?: number
  item_type?: 'product' | 'manga' | 'all'
  sort_by?: 'name' | 'unit_price' | 'total_quantity' | 'total_revenue' | 'utilidad' | 'unit_cost'
  sort_dir?: 'asc' | 'desc'
  store_id?: number
}): Promise<TopProductsReport> {
  const response = await apiClient.get<TopProductsReport>('/reports/top-products', { params })
  return response.data
}

export async function getCustomersReport(params?: ReportDateParams & { limit?: number }): Promise<CustomersReport> {
  const response = await apiClient.get<CustomersReport>('/reports/customers', { params })
  return response.data
}

// ─── Corte de Caja ────────────────────────────────────────────────────────────

export interface CashSessionReport {
  id: number
  register: { id: number; name: string }
  store: { id: number; name: string } | null
  user: { id: number; name: string }
  status: 'open' | 'closed'
  opened_at: string
  closed_at: string | null
  opening_cash: number
  closing_cash: number | null
  total_entradas: number
  total_salidas: number
  total_ajustes: number
  /** Insumos comprados con efectivo de esta caja (ya incluidos en total_salidas — informativo). */
  total_supplies?: number
  supplies_count?: number
  /** Ventas del turno sin filtrar por método: efectivo, tarjeta, etc. */
  total_sales: number
  /** Parte de las ventas que sí entró físicamente a caja (solo efectivo/dólares). */
  total_cash_sales: number
  /** Cobrado con tarjeta (ventas + preventas) — fuera del cajón, informativo. */
  total_card?: number
  /** Cobrado por transferencia u otros métodos no-efectivo no-tarjeta — fuera del cajón. */
  total_transfer?: number
  /** Dólares físicos recibidos en el turno (informativo; el MXN ya va en las ventas). */
  total_usd_received: number
  /** Anticipos/liquidaciones de preventa cobrados en la ventana del corte. */
  total_pre_sale_payments: number
  /** Parte de las preventas cobradas que sí entró a caja (no tarjeta). */
  total_cash_pre_sale_payments: number
  /** Dinero físico esperado por cobros (ventas + preventas no-tarjeta) — BRUTO, incluye canceladas. Usado internamente en expected_cash. */
  cash_collected: number
  /** Efectivo neto del turno (cash_collected − efectivo de ventas canceladas). Usar para mostrar en "Cobrado en el turno". */
  cash_collected_net?: number
  /** Efectivo devuelto por cancelaciones de este turno. */
  cash_refunded?: number
  sales_count: number
  expected_cash: number
  /** closing_cash - expected_cash. null si caja aún abierta. */
  difference: number | null
  // ── Desglose por moneda (2026-07-30) ──────────────────────────────────────
  /** Pesos equivalentes de los dólares recibidos (Σ usd × tc por venta), ya incluidos en expected_cash. */
  usd_mxn_equiv?: number
  /** Pesos físicos esperados en el cajón (expected_cash − usd_mxn_equiv). */
  expected_cash_mxn?: number
  /** Dólares físicos esperados en el cajón (Σ cash_received_usd). */
  expected_usd?: number
  /** Dólares contados al cierre. null = no se capturaron (corte legacy). */
  closing_cash_usd?: number | null
  /** closing_cash − expected_cash_mxn. Solo si se capturaron dólares. */
  difference_mxn?: number | null
  /** closing_cash_usd − expected_usd. Solo si se capturaron dólares. */
  difference_usd?: number | null
}

export interface CashReport {
  period: { from: string; to: string }
  summary: {
    total_sessions: number
    total_sales: number
    total_cash_collected: number
    total_card?: number
    total_transfer?: number
    total_pre_sale_payments: number
    total_usd_received: number
    total_entradas: number
    total_salidas: number
  }
  sessions: CashSessionReport[]
}

export async function getCashReport(params?: ReportDateParams & { register_id?: number; user_id?: number }): Promise<CashReport> {
  const response = await apiClient.get<CashReport>('/reports/cash', { params })
  return response.data
}

// ─── Desglose de un corte (tickets + preventa + movimientos) ────────────────

export interface CashTicketItem {
  name: string
  sku: string | null
  quantity: number
  price: number
  /** Bruto (qty × precio). */
  total: number
  /** Neto de la línea (2026-09-29): total − discount_amount + surcharge_amount. */
  discount_amount?: number
  surcharge_amount?: number
  net?: number
  /** Regalo (2026-10-31): la línea va en $0. */
  is_gift?: boolean
}

export interface CashTicket {
  id: number
  sold_at: string | null
  cashier: string | null
  customer: string | null
  status: string
  cancellation_status: string | null
  subtotal: number
  discount: number
  /** Σ aumentos de precio (2026-09-29). */
  surcharge?: number
  total: number
  /** Efectivo total recibido en MXN (incluye los USD ya convertidos). */
  cash_received?: number | null
  change_amount?: number | null
  /** Dólares físicos recibidos en esta venta (desglose USD del corte). */
  cash_received_usd?: number | null
  /** TC snapshot de la venta. */
  exchange_rate?: number | null
  items: CashTicketItem[]
  payments: { method: string; amount: number }[]
}

export interface CashSessionDetail {
  session: {
    id: number
    register: string | null
    store: string | null
    user: string | null
    status: string
    opened_at: string | null
    closed_at: string | null
    opening_cash: number
    closing_cash: number | null
  }
  tickets: CashTicket[]
  pre_sale_payments: CashPreSalePayment[]
  movements: { id: number; type: string; amount: number; description: string | null; created_at: string }[]
  /** Compras de insumos de la sesión (drill-down; su salida ya viene en movements). */
  supply_purchases?: { id: number; name: string; category: string | null; quantity: number; amount: number; note: string | null; created_at: string }[]
}

/** Anticipo o liquidación de preventa cobrado en el corte. */
export interface CashPreSalePayment {
  id: number
  folio: string
  status: string
  method: string
  amount: number
  created_at: string
  /**
   * Efectivo del ticket (2026-12-07): dólares + pesos y cambio. Solo en el pago
   * que lo guarda (una mesa solo con preventa); null en los demás.
   */
  cash_received_usd?: number | null
  exchange_rate?: number | null
  cash_received?: number | null
  change_amount?: number | null
  /**
   * Devuelto por una cancelación o una reversa de entrega (2026-12-07). Sigue
   * contando en el esperado de este corte; su salida viene en `movements`.
   */
  reverted?: boolean
}

/** GET /reports/cash/{sessionId}/detail — desglose completo del corte. */
export async function getCashSessionDetail(sessionId: number): Promise<CashSessionDetail> {
  const response = await apiClient.get<CashSessionDetail>(`/reports/cash/${sessionId}/detail`)
  return response.data
}
