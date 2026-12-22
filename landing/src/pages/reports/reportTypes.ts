// Tipos compartidos por los generadores de reporte (Excel y PDF), extraídos de
// ReportsPage.tsx para poder separar la lógica de exportación en archivos aparte.
import type { InventoryReport, TopProductsReport, CustomersReport, Store as StoreType, SupplyMovementRecord, IncomeMovementRecord, ProductType, BundleKind } from "@tadaima/api";

export type TabId = "ventas" | "inventario" | "productos" | "clientes";

export interface GroupedProduct {
  /** number = product_id vivo; "del:{nombre}" = producto eliminado del catálogo (agrupa por snapshot). */
  id: number | string;
  name: string;
  sku: string;
  sales_count: number;
  total_quantity: number;
  total_revenue: number;
  returned_quantity?: number;
  returned_revenue?: number;
  payment_breakdown: { [method: string]: { qty: number; revenue: number } };
  price_breakdown: { [price: number]: number };
  total_cost: number;
  total_profit: number;
  /** Split por costo: producto base (para reagrupar variantes del mismo producto). */
  base_product_id?: number | string;
  /** Split por costo: costo unitario de ESTE renglón (para etiquetar en Excel/PDF). */
  cost_tag?: number;
  /** true si el producto base tiene >1 costo distinto en el rango. */
  show_cost_tag?: boolean;
  pre_sale_apartado?: number;
  pre_sale_deuda?: number;
  /** Costo real (snapshot) de los items de preventa del rango, incluye anticipos.
   *  Informativo: NO entra a total_cost/total_profit (la utilidad se reconoce al entregar). */
  pre_sale_costo_real?: number;
  /** Costo a mostrar en Preventas: entregada → costo real; en abono → costo real − abono. */
  pre_sale_costo_neto?: number;
  /** Utilidad a mostrar en Preventas: entregada → pactado − costo; en abono → el abono. */
  pre_sale_utilidad?: number;
  commission_amount?: number;
  product_type?: ProductType;
  /** Solo paquetes (2026-11-30): 'manga' = paquete de tomos → va en Manga Nacional (`isTomoLine`). */
  bundle_kind?: BundleKind | null;
  /** Descuentos v2: total descontado por PROMO (NxM/mayoreo) del producto en el rango. */
  promo_total?: number;
  /** Descuentos v2: total descontado por DESCUENTO MANUAL del producto en el rango. */
  manual_total?: number;
  /** Monto descontado POR CADA promo, separado por método real ({ efectivo, tarjeta }). */
  promo_breakdown?: Record<string, { cash: number; card: number }>;
  /** Ídem descuento manual por motivo. */
  discount_breakdown?: Record<string, { cash: number; card: number }>;
  /** Aumento de precio (2026-09-29): total cobrado de más en el rango. */
  surcharge_total?: number;
  /** Aumento por motivo, separado por método real ({ efectivo, tarjeta }). */
  surcharge_breakdown?: Record<string, { cash: number; card: number }>;
  /** Detalle de cada aumento (auditoría: quién, cuándo, por qué). */
  surcharge_entries?: SurchargeEntry[];
  /** Detalle de cada descuento/promo por ticket (tablas X.1 del Excel). */
  discount_entries?: AdjustmentEntry[];
  /** Renglón «(Regalo)»: $0 de venta y costo a propósito — no es «sin costo». */
  is_gift?: boolean;
  /** Categorías del producto, en orden (las mismas de Productos — 2026-10-03). */
  categories?: string[];
  /** Grupo del reporte: la primera categoría, "Sin categoría" o "Preventas". */
  category?: string;
}

/** Forma de pago de la venta: decide en qué tabla del Excel cae un ajuste. */
export type BenefitBucket = "cash" | "card" | "transfer";

/** Ajuste de un ticket (descuento/promo o aumento) para las tablas de auditoría. */
export interface AdjustmentEntry {
  /** Solo descuentos: promo automática vs descuento manual del cajero. */
  kind?: "promo" | "manual";
  /** Método principal de la venta (el pago más grande). */
  bucket: BenefitBucket;
  sale_id: number;
  date: string;
  cashier: string;
  reason: string;
  note: string | null;
  quantity: number;
  amount: number;
}

export interface SurchargeEntry extends AdjustmentEntry {
  catalog_price: number;
}

export interface ReportPaymentBreakdown {
  total: number;
  card: number;
  cash: number;
  deposits: number;
  usd: number;
  transactionCount: number;
}

/** Un renglón de la tabla de Preventas: un producto agrupado por ESTADO
 *  (liquidada = entregada, o apartada = en abono). Cada producto puede generar
 *  hasta 2 renglones (uno por estado). */
export interface PresaleRow {
  productId: number;
  /** Nombre con sufijo " (Liquidada)" / " (Apartada)". */
  name: string;
  entregado: boolean;
  qty: number;
  apartado: number;
  deuda: number;
  pactado: number;
  costoReal: number;
  /** Costo a mostrar (modelo dueño): liquidada → costo real − abonos previos;
   *  apartada → = la venta del mes (netea, para que la utilidad sea $0). */
  costoNeto: number;
  /** Utilidad (modelo dueño): apartada → $0 (el abono no es utilidad);
   *  liquidada → Venta − Costo (= margen real reconocido al entregar). */
  utilidad: number;
  /**
   * Comisión de terminal de los pagos con Tarjeta en el rango (2026-11-23,
   * preventa con Tarjeta autorizada por Pier). La absorbe la tienda. 0 si no
   * hubo pagos con terminal. `utilidad` NO la resta: la resta la tabla de Tarjeta.
   */
  comision?: number;
}

/** Método del pago que generó el renglón de folio (decide en qué bloque cae). */
export type PresaleFolioMethod = "cash" | "card" | "transfer" | "other";

/**
 * Un renglón de Preventas POR FOLIO (pestaña "Preventas" rediseñada, 2026-10-09):
 * un producto de un folio, por CADA pago suyo dentro del rango (un folio tiene
 * como máximo 2: apartado y liquidación, nunca intermedios). Agrupado por
 * producto y, dentro de cada producto, ordenado por el método DE ESE pago
 * (Efectivo → Tarjeta → Transferencia).
 */
export interface PresaleFolioRow {
  productId: number;
  productName: string;
  folio: string;
  cliente: string;
  total: number;
  anticipo: number;
  pendiente: number;
  estado: "Apartada" | "Liquidada";
  tienda: string;
  fecha: string;
  method: PresaleFolioMethod;
}

/** Todo lo que los generadores de Excel/PDF necesitan del componente ReportsPage. */
export interface ReportExportParams {
  presaleRows: PresaleRow[];
  /** Preventas por folio para la pestaña "Preventas" (agrupada por producto y método). */
  presaleFolioRows: PresaleFolioRow[];
  /** Preventas desglosadas por método (abono/liquidación), para la tabla
   *  que vive dentro de cada pestaña Efectivo/Tarjeta/Transferencias. */
  presaleRowsByMethod: { cash: PresaleRow[]; card: PresaleRow[]; transfer: PresaleRow[] };
  groupedProducts: GroupedProduct[];
  regularProducts: GroupedProduct[];
  tomoProducts: GroupedProduct[];
  paymentBreakdown: ReportPaymentBreakdown;
  invReport: InventoryReport | null;
  topReport: TopProductsReport | null;
  custReport: CustomersReport | null;
  from: string;
  to: string;
  today: string;
  activeTab: TabId;
  canViewCost: boolean;
  ivaRate: number;
  effectiveStoreId: number | null;
  selectedUserId: number | null;
  stores: StoreType[];
  users: { id: number; name: string }[];
  /** Compras de insumos del rango (egresos) para la tabla 5. EGRESOS. */
  supplyMovements: SupplyMovementRecord[];
  /** Ingresos del rango (entrada de dinero) para la tabla 6. INGRESOS. */
  incomeMovements: IncomeMovementRecord[];
  /** Sufijo del nombre de archivo (p.ej. "turno" / "tienda" desde el corte). */
  fileSuffix?: string;
  /** Título del Excel (por defecto "TADAIMA - REPORTE DE AUDITORÍA Y VENTAS"). */
  title?: string;
  /** Texto del periodo en el encabezado (por defecto las fechas from/to). */
  periodLabel?: string;
}
