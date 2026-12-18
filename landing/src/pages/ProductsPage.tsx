import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type { CSSProperties } from "react";
import {
  Search, Plus,
  Package, AlertTriangle,
  DollarSign, Scan,
  Warehouse, CheckCircle2,
  X, Save,
  BookOpen, TrendingUp,
  MessageCircle,
  Upload, Camera, Loader2,
  ArrowUp, ArrowDown, ArrowUpDown,
  Trash2, Pencil, PackageX, TicketPercent,
  ChevronDown, SlidersHorizontal, FolderX,
  History, PackagePlus,
} from "lucide-react";
import { useActiveStore } from "@/contexts/StoreContext";
import { useAuth } from "@tadaima/auth";
import { promoDetailLabel, promoShortLabel } from "@/lib/promoLabel";
import { isAdmin as isAdminRole, isManager as isManagerRole, canDeleteProducts } from "@/lib/permisos";
import { CategoryMultiPicker } from "@/components/products/CategoryMultiPicker";
import { joinCategoryNames } from "@/lib/categoryPicker";
import { toast } from "sonner";
import { getMangas, createProduct, updateProduct, uploadProductImage, removeProductImage, getInventory, updateInventory, getPrice, sendStockAlert, getCategories, getSuppliers, createSupplier, attachPromotionProducts } from "@tadaima/api";
import type { ApiError } from "@tadaima/api";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { useProductsQuery, useProductStatsQuery, type ProductsCatalogFilter, type ProductsSortOption } from "@/hooks/queries/useProducts";
import { useMangasQuery, effectiveMangaSearch, MANGAS_DEFAULT_PAGE_SIZE } from "@/hooks/queries/useMangas";
import { useCategoriesQuery } from "@/hooks/queries/useCategories";
import { ProductsSkeleton } from "@/components/products/ProductsSkeleton";
import { TablePaginationFooter } from "@/components/products/TablePaginationFooter";
import { paginationRangeLabel } from "@/lib/paginationLabel";
import { useStoresQuery } from "@/hooks/queries/useStores";
import { useWarehousesQuery } from "@/hooks/queries/useWarehouses";
import { queryKeys } from "@/lib/queryKeys";
import { invalidateStockQueries } from "@/lib/stockCaches";
import { changedStockEdits, type StockEdit } from "@/lib/stockEdits";
import { incomingHitBySave, stockRaiseConfirmMessage } from "@/lib/transferAlerts";
import { useIncomingTransfers } from "@/hooks/useIncomingTransfers";
import { IncomingTransferNotice } from "@/components/inventory/IncomingTransferNotice";
import { generateBarcode, generatePlaceholderSku } from "@/lib/barcode";
import { isSkuMatch } from "@/lib/productCode";
import { isPreloadCreate, preloadNotice, preloadedLabel, priceRequirementMessage, productFormRequirements } from "@/lib/preload";
import { useCodeLookup } from "@/hooks/useCodeLookup";
import { DuplicateCodeNotice } from "@/components/products/DuplicateCodeNotice";
import { useFormDraft, draftKeyFor, clearFormDraftStorage, isEmptyDraft } from "@/hooks/useFormDraft";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { useStockLiveRefresh } from "@/hooks/useStockLiveRefresh";
import { saveDraftFiles, loadDraftFiles, clearDraftFiles } from "@/lib/draftFiles";
import { warehouseTypeLabel } from "@/lib/warehouse";
import { PRICE_FORM_LABELS, PRICE_LEVEL_LABELS, PRICE_LEVEL_COLORS, PRICE_LEVEL_RGB } from "@/lib/priceLevels";

function formatApiError(err: unknown, fallback: string): { title: string; detail: string } {
  const apiErr = err as ApiError;
  if (apiErr?.errors && typeof apiErr.errors === "object") {
    const detail = Object.entries(apiErr.errors)
      .map(([field, msgs]) => `${field}: ${msgs.join(", ")}`)
      .join("\n");
    if (detail) return { title: apiErr.message || fallback, detail };
  }
  return { title: fallback, detail: apiErr?.message ?? "" };
}
import { ProductTypeSelectorModal } from "@/components/products/ProductTypeSelectorModal";
import { StoreStockBreakdown } from "@/components/inventory/StoreStockBreakdown";
import { StockHistoryModal } from "@/components/inventory/StockHistoryModal";
import { MangaBatchModal } from "@/components/products/MangaBatchModal";
import { MangaEditModal } from "@/components/products/MangaEditModal";
import { DeleteProductModal } from "@/components/products/DeleteProductModal";
import { QuickStockModal } from "@/components/products/QuickStockModal";
import { MissingCostModal } from "@/components/products/MissingCostModal";
import { ProductPromotionsTab } from "@/components/products/ProductPromotionsTab";
import type { Product, Manga } from "@tadaima/api";
import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  flexRender,
  createColumnHelper,
} from '@tanstack/react-table';
import type { SortingState, PaginationState } from '@tanstack/react-table';

// ─── Paleta Tadaima (Coherencia con SellPage) ──────────────────────────────────
const T = {
  bgGrad: "var(--td-page-bg)",
  glass: {
    background: "var(--td-panel-bg)",
    backdropFilter: "blur(28px) saturate(160%)",
    WebkitBackdropFilter: "blur(28px) saturate(160%)",
    border: "1px solid var(--td-panel-border)",
    boxShadow: "0 8px 32px rgba(0,0,0,0.18), inset 0 1px 0 rgba(255,255,255,0.04)",
  } as CSSProperties,
  glassMd: {
    background: "var(--td-card-bg)",
    backdropFilter: "blur(20px)",
    WebkitBackdropFilter: "blur(20px)",
    border: "1px solid var(--td-card-border)",
    boxShadow: "0 4px 16px rgba(0,0,0,0.12)",
  } as CSSProperties,
  textPrimary: "var(--td-text-hi)",
  textSecondary: "var(--td-text-md)",
  textMuted: "var(--td-text-lo)",
  redBright: "#FF4422",
  redGlow: "rgba(204,34,0,0.45)",
  btnRed: {
    background: "linear-gradient(135deg, #CC2200 0%, #FF4422 100%)",
    borderRadius: "9999px",
    border: "1px solid rgba(255,120,90,0.3)",
    boxShadow: "0 0 28px rgba(204,34,0,0.45), 0 6px 18px rgba(0,0,0,0.4), inset 0 1px 0 rgba(255,180,160,0.25)",
    color: "#ffffff",
  } as CSSProperties,
  chipActive: {
    background: "linear-gradient(135deg, #CC2200, #FF4422)",
    border: "1px solid rgba(255,120,90,0.4)",
    boxShadow: "0 0 16px rgba(204,34,0,0.35), inset 0 1px 0 rgba(255,160,140,0.2)",
    color: "#fff",
  } as CSSProperties,
  chipInactive: {
    background: "var(--td-panel-bg)",
    border: "1px solid var(--td-panel-border)",
    color: "var(--td-text-lo)",
  } as CSSProperties,
  input: {
    background: "var(--td-input-bg)",
    backdropFilter: "blur(12px)",
    WebkitBackdropFilter: "blur(12px)",
    border: "1px solid var(--td-input-border)",
    boxShadow: "inset 0 1px 2px rgba(0,0,0,0.08)",
    color: "var(--td-input-text)",
  } as CSSProperties,
};

const PRODUCT_THEME = {
  surfaceSoft: "var(--td-surface-soft)",
  surfaceMuted: "var(--td-surface-muted)",
  surfaceStrong: "var(--td-surface-strong)",
  surfaceStronger: "var(--td-surface-stronger)",
  tableHead: "var(--td-table-head-bg)",
  tableFoot: "var(--td-table-foot-bg)",
  borderSubtle: "1px solid var(--td-card-border)",
  borderPanel: "1px solid var(--td-panel-border)",
};

const SECONDARY_BUTTON = {
  color: T.textSecondary,
  background: PRODUCT_THEME.surfaceMuted,
  border: PRODUCT_THEME.borderSubtle,
} as CSSProperties;

// ─── Tipos ────────────────────────────────────────────────────────────────────
type TipoProducto = "normal" | "libro" | "unico" | "temporal";
type EtiquetaProducto = "en bodega" | "dañado" | "preventa";

interface StockDetallado {
  bodega: number;
  danado: number;
  preventa: number; // Unidades reservadas para preventa
  tienda: number;
  enCamino: number; // Unidades solicitadas pero no recibidas
}

interface StockUbicacion {
  warehouseId?: number; // backend warehouse id — undefined for optimistic/legacy rows
  ubicacion: string;
  quantity: number; // source of truth from backend inventory.quantity
  total: number;
  disponibleVenta: number;
  comprometido: number;
  detalle: StockDetallado;
  stock: number;
}

interface Producto {
  id: number;
  nombre: string;
  sku: string;
  barcode?: string;
  /** Nombres de TODAS sus categorías unidos con " · " (display). */
  categoria: string;
  /** Ids de sus categorías (fuente de verdad para editar; categorías múltiples 2026-08-17). */
  categoryIds: number[];
  proveedor: string;
  tipo: TipoProducto;
  desactivado: boolean;
  costo: number; // Solo admin
  precioA: number; // Default
  precioB?: number;
  precioC?: number;
  precioD?: number;
  precioE?: number;
  porcentajeLibro?: number; // Para tipo libro
  imagen: string;
  imageIds: number[];
  imagenesAdicionales?: string[];
  stockUbicaciones: StockUbicacion[];
  etiquetas: EtiquetaProducto[];
  almacenistaVeCosto?: boolean;
  soloEfectivo?: boolean;
  allowCash: boolean;
  allowCard: boolean;
  ventasTotales: number;
  esUnico?: boolean; // No se puede resurtir, no aparece en bajo stock
  visible_en_catalogo?: boolean;
  // false = sin inventario en la tienda activa ("No asignado" → agregar stock).
  // Solo viene con store_id; default true para la vista global admin.
  isAssigned?: boolean;
  /** Precargado rápido (2026-12-04): fecha y quién lo precargó; null = normal. */
  preloadedAt?: string | null;
  preloadedByName?: string | null;
  /** Promos NxM vigentes (embed del backend) — para el badge y filtro "Con promo". */
  promos?: { id: number; name: string; type?: string; buyN: number | null; payM: number | null; minQty?: number | null; discountPerUnit?: number | null; priceMode?: string | null; specialValue?: number | null; endsAt: string | null }[];
}

const fmt = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: 0 }).format(n);

// Adapta Product (API) → Producto (UI local).
function apiProductToProducto(p: Product): Producto {
  const precioB = getPrice(p, 2)
  const precioC = getPrice(p, 3)
  const precioD = getPrice(p, 4)
  const precioE = getPrice(p, 5)
  return {
    id: p.id,
    nombre: p.name,
    sku: p.sku,
    barcode: p.barcode ?? undefined,
    categoria: joinCategoryNames(
      (p.categories ?? (p.category ? [p.category] : [])).map(c => c.name),
      p.category_id !== null && !p.category && !p.categories ? String(p.category_id) : '',
    ),
    categoryIds: (p.categories ?? (p.category ? [p.category] : [])).map(c => c.id),
    proveedor: p.supplier?.name ?? '',
    tipo: 'normal',
    desactivado: !p.active,
    costo: p.cost,
    precioA: getPrice(p, 1),
    ...(precioB > 0 ? { precioB } : {}),
    ...(precioC > 0 ? { precioC } : {}),
    ...(precioD > 0 ? { precioD } : {}),
    ...(precioE > 0 ? { precioE } : {}),
    imagen: p.images[0]?.url ?? '',
    imageIds: p.images.map(img => img.id),
    stockUbicaciones: [],
    etiquetas: [],
    ventasTotales: 0,
    allowCash: p.allow_cash ?? true,
    allowCard: p.allow_card ?? true,
    isAssigned: p.is_assigned ?? true,
    preloadedAt: p.preloaded_at ?? null,
    preloadedByName: p.preloaded_by_name ?? null,
    promos: (p.active_promotions ?? []).map(pr => ({
      id: pr.id, name: pr.name, ...(pr.type ? { type: pr.type } : {}),
      buyN: pr.buy_n, payM: pr.pay_m,
      minQty: pr.min_qty ?? null, discountPerUnit: pr.discount_per_unit ?? null,
      priceMode: pr.price_mode ?? null, specialValue: pr.special_value ?? null,
      endsAt: pr.ends_at ?? null,
    })),
  }
}

/**
 * Flecha de orden en el encabezado de las tablas. Ordenada: píldora roja con
 * flecha blanca (en la tienda "apenas se veía" la de 11 px). Sin ordenar: el
 * ícono doble, más claro, para que se note que la columna se puede ordenar.
 */
function SortIndicator({ sorted }: { sorted: false | 'asc' | 'desc' }) {
  if (!sorted) {
    return <ArrowUpDown size={14} strokeWidth={2.5} aria-hidden style={{ opacity: 0.55 }} />;
  }
  const Icon = sorted === 'asc' ? ArrowUp : ArrowDown;
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: 20, height: 20, background: T.redBright, color: '#ffffff', boxShadow: `0 0 10px ${T.redGlow}` }}
      aria-label={sorted === 'asc' ? 'Orden ascendente' : 'Orden descendente'}
    >
      <Icon size={14} strokeWidth={3} aria-hidden />
    </span>
  );
}

function ProductThumb({ src, alt }: { src: string; alt: string }) {
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => { setFailed(false); }, [src]);
  if (failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      className="w-10 h-10 rounded-xl object-cover shrink-0"
      style={{ minWidth: 40 }}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}

function DetailChip({ children }: { children: React.ReactNode }) {
  return (
    <span
      className="px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider"
      style={{ background: PRODUCT_THEME.surfaceSoft, color: T.textSecondary, border: PRODUCT_THEME.borderSubtle }}
    >
      {children}
    </span>
  );
}

function DetailField({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>{label}</p>
      <div className="rounded-2xl px-4 py-3" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle, color: T.textPrimary }}>
        {value}
      </div>
    </div>
  );
}

/**
 * SKU normal, o badge ámbar si es un placeholder (`PEND-...`, generado
 * automáticamente cuando el alta se guardó sin SKU conocido — 2026-08-04).
 * Recuerda al equipo reemplazarlo cuando llegue el producto físico.
 */
function SkuLabel({ sku, className, style }: { sku: string; className?: string; style?: React.CSSProperties }) {
  if (!sku.startsWith("PEND-")) {
    return <p className={className} style={style}>{sku}</p>;
  }
  return (
    <p className={className} style={{ ...style, color: "#F59E0B" }} title="SKU temporal — actualízalo cuando llegue el producto">
      ⏳ {sku}
    </p>
  );
}

function ProductDetailModal({
  product,
  stock,
  storeLabel,
  onClose,
  onNotify,
  canNotify,
  sending,
  notified,
  canViewCost,
  highlightStoreId,
}: {
  product: Producto;
  stock: number;
  storeLabel: string;
  onClose: () => void;
  onNotify: () => void;
  canNotify: boolean;
  sending: boolean;
  notified: boolean;
  canViewCost: boolean;
  highlightStoreId?: number | null;
}) {
  const priceRows = [
    { level: "a", price: product.precioA },
    { level: "b", price: product.precioB },
    { level: "c", price: product.precioC },
    { level: "d", price: product.precioD },
    { level: "e", price: product.precioE },
  ].filter((row): row is { level: "a" | "b" | "c" | "d" | "e"; price: number } => Number(row.price) > 0);
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />
      {historyOpen && (
        <StockHistoryModal productId={product.id} productName={product.nombre} sku={product.sku || null} onClose={() => setHistoryOpen(false)} />
      )}
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-[32px] flex flex-col" style={T.glass}>
        <div className="p-6 flex items-center justify-between gap-4" style={{ borderBottom: PRODUCT_THEME.borderPanel }}>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: T.redBright }}>Detalle de producto</p>
            <h2 className="text-xl font-black truncate" style={{ color: T.textPrimary }}>{product.nombre}</h2>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              <DetailChip>{product.sku || 'Sin código'}</DetailChip>
              {product.categoria && <DetailChip>{product.categoria}</DetailChip>}
              <DetailChip>{storeLabel}: {stock}</DetailChip>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl transition-colors" style={SECONDARY_BUTTON}>
            <X size={20} style={{ color: T.textSecondary }} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <div className="flex flex-col md:flex-row gap-6">
            <div className="w-40 h-40 rounded-[28px] overflow-hidden shrink-0 flex items-center justify-center" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
              {product.imagen ? (
                <img src={product.imagen} alt={product.nombre} className="w-full h-full object-cover" />
              ) : (
                <Package size={36} style={{ color: T.textMuted }} />
              )}
            </div>
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4">
              <DetailField label="Nombre" value={
                <span className="flex flex-col items-start gap-1">
                  <span className="text-sm font-bold">{product.nombre}</span>
                  {product.preloadedAt && <PreloadedBadge item={{ preloaded_at: product.preloadedAt, preloaded_by_name: product.preloadedByName ?? null }} />}
                </span>
              } />
              <DetailField label="Código" value={<span className="text-sm font-mono">{product.sku || "—"}</span>} />
              <DetailField label="Categoría" value={<span className="text-sm">{product.categoria || "Sin categoría"}</span>} />
              <DetailField label="Proveedor" value={<span className="text-sm">{product.proveedor || "Sin proveedor"}</span>} />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>
                Niveles de precio
              </p>
              <span className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: T.textMuted }}>
                {priceRows.length === 1 ? "1 nivel activo" : `${priceRows.length} niveles activos`}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {priceRows.map(({ level, price }) => {
                const rgb = PRICE_LEVEL_RGB[level];
                return (
                  <div
                    key={`detail-${product.id}-${level}`}
                    className="rounded-[24px] px-4 py-3.5"
                    style={{
                      background: `rgba(${rgb},0.10)`,
                      border: `1px solid rgba(${rgb},0.30)`,
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)",
                    }}
                  >
                    <div className="flex items-end justify-between gap-4">
                      <div className="min-w-0">
                        <p
                          className="text-[11px] font-black uppercase tracking-[0.16em] mb-1"
                          style={{ color: `rgba(${rgb},0.92)` }}
                        >
                          {PRICE_LEVEL_LABELS[level]}
                        </p>
                        <p className="text-[10px] font-bold uppercase tracking-[0.12em]" style={{ color: T.textMuted }}>
                          Precio de venta
                        </p>
                      </div>
                      <span
                        className="text-[2rem] leading-none font-black tabular-nums shrink-0"
                        style={{ color: PRICE_LEVEL_COLORS[level] }}
                      >
                        {fmt(price)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {canViewCost && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <DetailField
                label="Costo real"
                value={<span className="text-lg font-black" style={{ color: "#FFAA00" }}>{product.costo ? fmt(product.costo) : "Sin costo"}</span>}
              />
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <DetailField
              label="Métodos de pago"
              value={(
                <div className="flex items-center gap-2 flex-wrap">
                  {product.allowCash && <DetailChip>Efectivo</DetailChip>}
                  {product.allowCard && <DetailChip>Tarjeta</DetailChip>}
                  {!product.allowCash && !product.allowCard && <span className="text-sm">Sin métodos configurados</span>}
                </div>
              )}
            />
            <DetailField
              label="Pieza única"
              value={<span className="text-sm font-bold">{product.esUnico ? "Sí" : "No"}</span>}
            />
            <DetailField
              label="Stock de tienda"
              value={<span className="text-lg font-black" style={{ color: stock <= 0 ? T.redBright : stock <= 10 ? "#FFAA00" : T.textPrimary }}>{stock}</span>}
            />
            <DetailField
              label="Estado"
              value={<span className="text-sm font-bold">{stock <= 0 ? "Agotado" : stock <= 10 ? "Por agotarse" : "Disponible"}</span>}
            />
          </div>

          {/* Existencias en otras tiendas (gerente/cajero ven dónde hay stock). */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest mb-3" style={{ color: T.textMuted }}>Stock por tienda</p>
            <StoreStockBreakdown productId={product.id} highlightStoreId={highlightStoreId} />
          </div>
        </div>

        <div className="p-6 flex items-center justify-between gap-3" style={{ borderTop: PRODUCT_THEME.borderPanel }}>
          <p className="text-xs" style={{ color: T.textMuted }}>
            {canNotify ? "Puedes avisar al gerente/admin cuando el stock esté por agotarse." : "Vista solo lectura."}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setHistoryOpen(true)}
              className="px-4 py-2 rounded-2xl text-sm font-bold flex items-center gap-2"
              style={{ ...T.glassMd, color: T.textSecondary }}
              title="Entradas y salidas de stock de tu tienda"
            >
              <History size={15} /> Historial
            </button>
            <button onClick={onClose} className="px-4 py-2 rounded-2xl text-sm font-bold" style={{ ...T.glassMd, color: T.textSecondary }}>
              Cerrar
            </button>
            {canNotify && (
              <button
                onClick={onNotify}
                disabled={sending}
                className="px-4 py-2 rounded-2xl text-sm font-bold flex items-center gap-2 disabled:opacity-50"
                style={notified
                  ? { background: "linear-gradient(135deg, #15803d 0%, #22c55e 100%)", borderRadius: "16px", border: "1px solid rgba(134,239,172,0.35)", color: "#fff" }
                  : T.btnRed}
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <AlertTriangle size={15} />}
                {notified ? "Avisado" : "Notificar stock"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MangaDetailModal({
  manga,
  storeLabel,
  onClose,
  onNotify,
  canNotify,
  sending,
  notified,
  canViewCost,
  highlightStoreId,
}: {
  manga: Manga;
  storeLabel: string;
  onClose: () => void;
  onNotify: () => void;
  canNotify: boolean;
  sending: boolean;
  notified: boolean;
  canViewCost: boolean;
  highlightStoreId?: number | null;
}) {
  const stock = manga.stock ?? 0;
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={onClose} />
      {historyOpen && (
        <StockHistoryModal productId={manga.id} productName={manga.name} sku={manga.code || null} onClose={() => setHistoryOpen(false)} />
      )}
      <div className="relative w-full max-w-3xl max-h-[90vh] overflow-hidden rounded-[32px] flex flex-col" style={T.glass}>
        <div className="p-6 flex items-center justify-between gap-4" style={{ borderBottom: PRODUCT_THEME.borderPanel }}>
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: T.redBright }}>Detalle de tomo</p>
            <h2 className="text-xl font-black truncate" style={{ color: T.textPrimary }}>{manga.name}</h2>
            <div className="flex items-center gap-2 mt-2 flex-wrap">
              {manga.code && <DetailChip>{manga.code}</DetailChip>}
              {manga.editorial && <DetailChip>{manga.editorial}</DetailChip>}
              <DetailChip>{storeLabel}: {stock}</DetailChip>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl transition-colors" style={SECONDARY_BUTTON}>
            <X size={20} style={{ color: T.textSecondary }} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          <div className="flex flex-col md:flex-row gap-6">
            <div className="w-40 h-40 rounded-[28px] overflow-hidden shrink-0 flex items-center justify-center" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
              {manga.image_url ? (
                <img src={manga.image_url} alt={manga.name} className="w-full h-full object-cover" />
              ) : (
                <BookOpen size={36} style={{ color: T.textMuted }} />
              )}
            </div>
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 gap-4">
              <DetailField label="Nombre" value={
                <span className="flex flex-col items-start gap-1">
                  <span className="text-sm font-bold">{manga.name}</span>
                  {manga.preloaded_at && <PreloadedBadge item={manga} />}
                </span>
              } />
              <DetailField label="Código" value={<span className="text-sm font-mono">{manga.code || "—"}</span>} />
              <DetailField label="Editorial" value={<span className="text-sm">{manga.editorial || "Sin editorial"}</span>} />
              <DetailField label="Género" value={<span className="text-sm">{manga.genre || "Sin género"}</span>} />
              <DetailField label="Detalle del tomo" value={<span className="text-sm">{manga.volume_number ? `Volumen ${manga.volume_number}` : "Sin volumen registrado"}</span>} />
              <DetailField label="Estado" value={<span className="text-sm font-bold">{stock <= 0 ? "Agotado" : stock <= 10 ? "Por agotarse" : "Disponible"}</span>} />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <DetailField label="Precio público" value={<span className="text-lg font-black" style={{ color: "#00CC66" }}>{fmt(manga.public_price)}</span>} />
            <DetailField label="Stock de tienda" value={<span className="text-lg font-black" style={{ color: stock <= 0 ? T.redBright : stock <= 10 ? "#FFAA00" : T.textPrimary }}>{stock}</span>} />
            <DetailField label="Activo" value={<span className="text-sm font-bold">{manga.active ? "Sí" : "No"}</span>} />
          </div>

          {canViewCost && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <DetailField
                label="Costo real"
                value={<span className="text-lg font-black" style={{ color: "#FFAA00" }}>{manga.cost ? fmt(manga.cost) : "Sin costo"}</span>}
              />
              <DetailField
                label="Margen %"
                value={<span className="text-sm font-bold">{manga.profit_margin_percent ? `${manga.profit_margin_percent}%` : "—"}</span>}
              />
            </div>
          )}

          {/* Existencias en otras tiendas. */}
          <div>
            <p className="text-[10px] font-black uppercase tracking-widest mb-3" style={{ color: T.textMuted }}>Stock por tienda</p>
            <StoreStockBreakdown productId={manga.id} highlightStoreId={highlightStoreId} />
          </div>
        </div>

        <div className="p-6 flex items-center justify-between gap-3" style={{ borderTop: PRODUCT_THEME.borderPanel }}>
          <p className="text-xs" style={{ color: T.textMuted }}>
            {canNotify ? "Puedes avisar al gerente/admin cuando este tomo se esté agotando." : "Vista solo lectura."}
          </p>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setHistoryOpen(true)}
              className="px-4 py-2 rounded-2xl text-sm font-bold flex items-center gap-2"
              style={{ ...T.glassMd, color: T.textSecondary }}
              title="Entradas y salidas de stock de tu tienda"
            >
              <History size={15} /> Historial
            </button>
            <button onClick={onClose} className="px-4 py-2 rounded-2xl text-sm font-bold" style={{ ...T.glassMd, color: T.textSecondary }}>
              Cerrar
            </button>
            {canNotify && (
              <button
                onClick={onNotify}
                disabled={sending}
                className="px-4 py-2 rounded-2xl text-sm font-bold flex items-center gap-2 disabled:opacity-50"
                style={notified
                  ? { background: "linear-gradient(135deg, #15803d 0%, #22c55e 100%)", borderRadius: "16px", border: "1px solid rgba(134,239,172,0.35)", color: "#fff" }
                  : T.btnRed}
              >
                {sending ? <Loader2 size={15} className="animate-spin" /> : <AlertTriangle size={15} />}
                {notified ? "Avisado" : "Notificar stock"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const columnHelper = createColumnHelper<Producto>();
const mangaColumnHelper = createColumnHelper<Manga>();

// ─── Componente Modal de Producto ──────────────────────────────────────────────
/** Alta de producto vacía (también define "no hay borrador", 2026-09-30). */
const EMPTY_NEW_PRODUCT: Partial<Producto> = {
  nombre: "", sku: "", categoria: "", categoryIds: [], proveedor: "",
  tipo: "normal", desactivado: false, costo: 0, precioA: 0, precioB: 0, precioC: 0, precioD: 0, precioE: 0,
  stockUbicaciones: [],
  etiquetas: ["en bodega"], imagen: "", imageIds: [],
  ventasTotales: 0,
  allowCash: true,
  allowCard: true,
};

type ProductDraft = { formData: Omit<Partial<Producto>, "imagen">; pendingPromoIds: number[] };

const EMPTY_PRODUCT_DRAFT: ProductDraft = (() => {
  const { imagen: _imagen, ...formData } = EMPTY_NEW_PRODUCT;
  return { formData, pendingPromoIds: [] };
})();

/** Borrador del alta de producto de ESTE usuario (datos + foto). */
const PRODUCT_DRAFT_BASE = "tadaima-product-draft";
const productDraftKey = (userId: number | string | null | undefined) => draftKeyFor(PRODUCT_DRAFT_BASE, userId);

/** Se llama en cuanto el producto se CREA (antes de subir foto/inventario/promos). */
function clearProductDraft(userId: number | string | null | undefined): void {
  const key = productDraftKey(userId);
  clearFormDraftStorage(key);
  void clearDraftFiles(key);
}

function ProductModal({
  onClose,
  onSave,
  onDelete,
  product,
  isAdmin,
  canViewCost,
  canManage,
  canDelete = false,
  proveedores,
  onAddProveedor,
  locations = [],
  onOpenExisting,
  onOpenExistingManga,
  onOpenStock,
  stacked = false,
}: {
  onClose: () => void;
  // Promise<void> (2026-08-04): el modal espera la confirmación del padre
  // antes de cerrarse — si el guardado falla (SKU duplicado, etc.) el modal
  // se queda abierto con los datos intactos en vez de perderlos.
  /**
   * `stockEdits`: solo los almacenes que el usuario cambió (edición).
   * `onStockSent(saved)`: el padre avisa cuando YA mandó el stock al servidor
   * y cuántos almacenes sí se guardaron (aunque después falle otra cosa).
   */
  onSave: (
    p: Producto,
    imageFile?: File,
    pendingPromoIds?: number[],
    stockEdits?: StockEdit[],
    onStockSent?: (saved: number) => void,
  ) => Promise<void>;
  onDelete?: (p: Producto) => void;
  product?: Producto;
  isAdmin: boolean;
  canViewCost: boolean;
  canManage: boolean;
  /** Eliminar producto (admin o gerente con permiso de costo). */
  canDelete?: boolean;
  proveedores: string[];
  onAddProveedor: (p: string) => void;
  locations: {warehouseId: number, name: string, store: string, storeId: number | null, type: 'central' | 'store' | 'bodega'}[];
  /** Alta con código repetido → abrir ESE producto en edición (Joel 2026-09-25). */
  onOpenExisting?: (p: Product) => void;
  /** Si el código es de un TOMO, se edita en su propio modal (2026-11-23). */
  onOpenExistingManga?: (p: Product) => void;
  /** Tomo o producto precargado con el código → "Cambiar existencia" (QuickStockModal). */
  onOpenStock?: (p: Product) => void;
  /** Abierto encima de otro modal (alta de tomos): sube de capa. */
  stacked?: boolean;
}) {
  // Borrador en localStorage (Joel 2026-08-05): protege lo capturado si algo
  // interrumpe la sesión ANTES de guardar — solo en alta. Desde 2026-09-30
  // sobrevive a cerrar el modal (solo se borra al crear o con "Limpiar
  // datos"), es por usuario y la foto va aparte en IndexedDB (lib/draftFiles).
  const { user: draftUser } = useAuth();
  // Traslados pendientes que traen este producto hacia la tienda: aviso para
  // no sumar a mano lo que entra con «Recibir» (lib/transferAlerts).
  const incoming = useIncomingTransfers(product?.id);
  const draftKey = productDraftKey(draftUser?.id);
  const { draft, saveDraft, clearDraft, pauseDraft, resumeDraft } = useFormDraft<ProductDraft>({
    key: draftKey,
    legacyKey: PRODUCT_DRAFT_BASE,
    emptyValue: EMPTY_PRODUCT_DRAFT,
    enabled: !product,
  });

  const [formData, setFormData] = useState<Partial<Producto>>(() => {
    if (product) {
      // Sincronizar ubicaciones: Si hay nuevas ubicaciones que el producto no tiene, agregarlas con stock 0
      const existingUbicaciones = product.stockUbicaciones?.map(u => u.ubicacion) || [];
      const newUbicaciones = locations.filter(l => !existingUbicaciones.includes(l.name));

      const updatedStockUbicaciones = [
        ...(product.stockUbicaciones || []),
        ...newUbicaciones.map(l => ({
          warehouseId: l.warehouseId,
          ubicacion: l.name, quantity: 0, stock: 0, total: 0, comprometido: 0, disponibleVenta: 0,
          detalle: { bodega: 0, tienda: 0, danado: 0, preventa: 0, enCamino: 0 }
        }))
      ];

      return { ...product, stockUbicaciones: updatedStockUbicaciones };
    }

    if (draft) return { imagen: "", imageIds: [], ...draft.formData };

    // Nuevo producto — empieza sin ubicaciones; el usuario las agrega desde el tab Inventario
    return { ...EMPTY_NEW_PRODUCT };
  });

  const [activeTab, setActiveTab] = useState<"general" | "precios" | "inventario" | "promociones">("general");
  const [imageFile, setImageFile] = useState<File | null>(null);
  // Producto NUEVO sin guardar: el tab de Promos bufferea aquí las promos
  // elegidas y handleSaveProduct las asigna después del create (2026-07-25).
  const [pendingPromoIds, setPendingPromoIds] = useState<number[]>(() => (!product && draft ? draft.pendingPromoIds : []));

  // Lector de códigos (fix 2026-10-02): en tienda escaneaban en "Nuevo Producto"
  // y no salía nada — el modal abre con el foco en <body> y, a diferencia de
  // Caja, aquí nadie escuchaba el lector. Ahora el escaneo REEMPLAZA el SKU
  // (también el que restauró el borrador) esté donde esté el cursor.
  const skuInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  useBarcodeScanner({
    enabled: activeTab === "general",
    onScan: code => {
      setFormData(prev => ({ ...prev, sku: code.trim() }));
      if (!formData.nombre?.trim()) nameInputRef.current?.focus();
    },
  });
  // Alta: el cursor arranca en SKU con lo restaurado seleccionado, para que
  // escribir o escanear lo reemplace en vez de pegarse al final.
  useEffect(() => {
    if (product) return;
    skuInputRef.current?.focus();
    skuInputRef.current?.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (draft) toast.info("Se restauró lo que tenías capturado. Usa \"Limpiar datos\" para empezar de cero.", { id: "draft-restored" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (product) return;
    const { imagen: _imagen, ...rest } = formData;
    saveDraft({ formData: rest, pendingPromoIds });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData, pendingPromoIds, product]);

  // Foto del borrador (IndexedDB): se restaura al abrir y se guarda al cambiar.
  // `photoReady` evita que el guardado inicial (sin foto) borre la guardada
  // antes de leerla.
  const [photoReady, setPhotoReady] = useState(!!product);
  useEffect(() => {
    if (product) return;
    let alive = true;
    void loadDraftFiles(draftKey).then(files => {
      if (!alive) return;
      const blob = files?.image;
      if (blob instanceof Blob) {
        const file = blob instanceof File ? blob : new File([blob], "foto", { type: blob.type });
        setImageFile(file);
        setFormData(prev => ({ ...prev, imagen: URL.createObjectURL(file) }));
      }
      setPhotoReady(true);
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (product || !photoReady) return;
    void saveDraftFiles(draftKey, imageFile ? { image: imageFile } : {});
  }, [imageFile, photoReady, product, draftKey]);

  // "Limpiar datos" con confirmación en el mismo botón (2 clics).
  const [confirmClear, setConfirmClear] = useState(false);
  useEffect(() => {
    if (!confirmClear) return;
    const t = window.setTimeout(() => setConfirmClear(false), 4000);
    return () => window.clearTimeout(t);
  }, [confirmClear]);
  const hasCapture = !product && (() => {
    if (imageFile !== null) return true;
    const { imagen: _imagen, ...rest } = formData;
    return !isEmptyDraft<ProductDraft>({ formData: rest, pendingPromoIds }, EMPTY_PRODUCT_DRAFT);
  })();
  const clearCapture = () => {
    clearDraft();
    void clearDraftFiles(draftKey);
    setFormData({ ...EMPTY_NEW_PRODUCT });
    setPendingPromoIds([]);
    setImageFile(null);
    setActiveTab("general");
    setConfirmClear(false);
    toast.success("Datos limpiados.");
  };
  const [isDragging, setIsDragging] = useState(false);
  // Mientras el padre confirma con el backend — bloquea Guardar/Cancelar/X
  // para que no se cierre el modal a medio guardar (2026-08-04).
  const [saving, setSaving] = useState(false);

  // ¿El código ya existe? (Joel 2026-09-25 — el sistema viejo preguntaba "Ya
  // existe artículo con código X, ¿desea modificarlo?"). Se consulta al
  // backend con debounce mientras escriben/escanean; en edición se excluye
  // el propio producto.
  const { duplicates, skuTaken } = useCodeLookup(formData.sku, { excludeId: product?.id ?? null });

  const openExisting = (p: Product) => {
    // El borrador NO se borra (2026-09-30): solo al crear o con "Limpiar datos".
    onOpenExisting?.(p);
  };
  // Aplica un archivo de imagen al formulario. Compartido por el <input file>
  // (click) y el drop (drag & drop) para no duplicar la lógica.
  const applyImageFile = (file: File | undefined | null): void => {
    if (!file || !file.type.startsWith('image/')) return;
    setImageFile(file);
    const url = URL.createObjectURL(file);
    setFormData(prev => ({ ...prev, imagen: url }));
  };
  // El inventario GUARDADO (lo que hay en el backend al abrir): referencia
  // fija para los deltas "antes → ahora", el Restablecer y el backup — sin
  // esto, mover un número por accidente y guardar perdía el valor original
  // sin dejar rastro (pedido Joel 2026-07-24).
  const originalQtyRef = useRef<Map<number, number>>(new Map());
  // Tick para re-render cuando el original llega async (el ref no re-renderiza).
  const [origLoaded, setOrigLoaded] = useState(false);
  // Sin el inventario cargado NO se manda stock al guardar (2026-12-07): antes
  // los campos arrancaban en 0 y, con conexión lenta o si la carga fallaba,
  // guardar ponía 0 en todos los almacenes.
  const [invLoadFailed, setInvLoadFailed] = useState(false);
  // Se incrementa para volver a pedir el inventario (reintentar, o cuando el
  // servidor rechazó un stock que ya había cambiado).
  const [invReload, setInvReload] = useState(0);
  // Cantidad del control "Mover piezas" por tienda (key = storeId).
  const [moveQty, setMoveQty] = useState<Record<string, string>>({});

  // Load real inventory quantities from backend when editing an existing product
  useEffect(() => {
    if (!product) return
    setOrigLoaded(false);
    setInvLoadFailed(false);
    void getInventory({ product_id: product.id }).then(items => {
      const orig = new Map<number, number>();
      for (const i of items) orig.set(i.warehouse_id, i.quantity);
      originalQtyRef.current = orig;
      setOrigLoaded(true);
      setFormData(prev => ({
        ...prev,
        stockUbicaciones: (prev.stockUbicaciones ?? []).map(loc => {
          if (loc.warehouseId === undefined) return loc
          const inv = items.find(i => i.warehouse_id === loc.warehouseId)
          if (!inv) return loc
          const qty = inv.quantity
          return {
            ...loc,
            quantity: qty,
            stock: qty,
            total: qty,
            disponibleVenta: qty,
            detalle: { bodega: qty, tienda: 0, danado: 0, preventa: 0, enCamino: 0 },
          }
        }),
      }))
    }).catch(() => { setInvLoadFailed(true); })
  }, [product?.id, invReload])

  // Precargado rápido (2026-12-04): el admin guarda con nombre y precio o
  // costo, sin stock; los demás roles con lo de siempre. Reglas en lib/preload.
  const formStock = (formData.stockUbicaciones ?? []).reduce((sum, loc) => sum + (loc.quantity ?? 0), 0);
  const requirements = productFormRequirements({
    isAdmin,
    isEdit: !!product,
    name: formData.nombre,
    price: formData.precioA,
    cost: formData.costo,
    locationsCount: (formData.stockUbicaciones ?? []).length,
  });
  const preloadHint = product ? null : preloadNotice({ isAdmin, price: formData.precioA, totalStock: formStock });

  const handleSave = async () => {
    if (!requirements.nameOk) {
      toast.error("El nombre del producto es requerido");
      setActiveTab("general");
      return;
    }
    if (!requirements.priceOk) {
      toast.error(priceRequirementMessage(isAdmin));
      setActiveTab("precios");
      return;
    }
    if (!requirements.inventoryOk) {
      toast.error("Agrega al menos una ubicación de inventario");
      setActiveTab("inventario");
      return;
    }
    if (!formData.allowCash && !formData.allowCard) {
      toast.error("El producto debe aceptar al menos un método de pago (efectivo o tarjeta)");
      setActiveTab("precios");
      return;
    }
    // SKU repetido: el backend lo rechaza (único). Mejor decir cuál es aquí.
    if (skuTaken) {
      toast.error(`Ese código ya es de «${duplicates.find(d => isSkuMatch(d, formData.sku))?.name ?? "otro producto"}»`, {
        description: product ? "Usa otro código." : "Usa otro código o edita ese producto desde el aviso.",
      });
      setActiveTab("general");
      return;
    }
    // BACKUP de inventario (Joel 2026-07-24): si este guardado CAMBIA
    // existencias de un producto existente, se guarda cómo estaban ANTES —
    // un solo slot, para poder "regresar como estaba" tras un accidente.
    // Se escribe DESPUÉS de guardar (abajo): si el servidor rechaza el stock,
    // el letrero «el guardado anterior cambió el inventario» no debe salir.
    const inventoryBackup = product && origLoaded
      ? {
          productId: product.id,
          productName: formData.nombre ?? "",
          at: Date.now(),
          values: [...originalQtyRef.current.entries()].map(([warehouseId, qty]) => ({ warehouseId, qty })),
        }
      : null;

    // Alta remota sin SKU conocido (reporte de cliente 2026-08-04): el
    // campo sigue siendo obligatorio en el backend, pero nunca debe
    // bloquear el guardado — se asigna un placeholder distinguible
    // (badge ámbar en la tabla) y el equipo lo reemplaza cuando llegue el
    // producto físico con su código real.
    let sku = formData.sku?.trim() ?? "";
    if (!sku) {
      sku = generatePlaceholderSku();
      toast.info("Se generó un SKU temporal — edítalo cuando conozcas el código real.");
    }

    // Stock: solo viaja el almacén que el usuario cambió, con lo que la
    // pantalla veía (lib/stockEdits). Sin inventario cargado no viaja nada.
    const stockEdits = product && origLoaded
      ? changedStockEdits(originalQtyRef.current, formData.stockUbicaciones ?? [])
      : [];
    // Sube stock con un traslado en camino hacia esa tienda: se pregunta
    // antes, porque sumarlo aquí y luego dar «Recibir» lo cuenta dos veces.
    const incomingHits = incomingHitBySave(incoming, stockEdits, warehouseId =>
      locations.find(loc => loc.warehouseId === warehouseId)?.storeId);
    if (incomingHits.length > 0 && !window.confirm(stockRaiseConfirmMessage(formData.nombre || product?.nombre || "Este producto", incomingHits))) return;

    setSaving(true);
    // Mientras se guarda no se escribe el borrador: si el padre cierra el
    // modal a media creación, no se reescribe lo que ya se creó.
    pauseDraft();
    // El respaldo de «Regresar a como estaba» se escribe en cuanto algún
    // almacén SÍ se guardó, aunque el resto del guardado falle después.
    let stockSent = false;
    const onStockSent = (saved: number): void => {
      stockSent = true;
      if (inventoryBackup && saved > 0) {
        localStorage.setItem("tadaima-inv-backup", JSON.stringify(inventoryBackup));
      }
    };
    try {
      await onSave({ ...formData, sku, id: formData.id || Date.now() } as Producto, imageFile ?? undefined, pendingPromoIds, stockEdits, onStockSent);
      clearDraft();
      if (!product) void clearDraftFiles(draftKey);
    } catch {
      // El padre ya mostró el toast de error — no cerramos el modal ni
      // limpiamos formData, así el usuario corrige y reintenta sin perder
      // lo que capturó (antes el modal se cerraba de golpe y se perdía todo).
      // Tampoco se limpia el borrador — es justo el caso que protege.
      resumeDraft();
      // Si el stock YA viajó al servidor, se vuelve a pedir el inventario para
      // que los campos muestren lo que de verdad quedó guardado (p. ej. el
      // servidor rechazó un stock que cambió con el modal abierto). Si falló
      // algo ANTES de mandarlo, lo que el usuario tecleó se queda como está.
      if (product && stockSent) setInvReload(n => n + 1);
    } finally {
      setSaving(false);
    }
  };

  // Cerrar (Cancelar/X/fondo) YA NO borra el borrador (Joel 2026-09-30): si
  // cerraron por error, al reabrir siguen donde iban. Se borra al crear o
  // con "Limpiar datos". Bloqueado mientras se guarda.
  const handleDismiss = () => {
    if (saving) return;
    onClose();
  };

  return (
    <div className={`fixed inset-0 ${stacked ? "z-[110]" : "z-[100]"} flex items-center justify-center p-4`}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={handleDismiss} />
      
      <div 
        className="relative w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-[32px] flex flex-col shadow-2xl"
        style={T.glass}
      >
        <div className="p-6 flex items-center justify-between" style={{ borderBottom: PRODUCT_THEME.borderPanel }}>
          <div>
            <h2 className="text-xl font-black" style={{ color: T.textPrimary }}>
              {product ? "Editar Producto" : "Nuevo Producto"}
            </h2>
            <p className="text-xs" style={{ color: T.textSecondary }}>Configuración detallada de catálogo</p>
          </div>
          <button onClick={handleDismiss} disabled={saving} className="p-2 rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed" style={SECONDARY_BUTTON}>
            <X size={20} style={{ color: T.textSecondary }} />
          </button>
        </div>

        {/* Required checklist */}
        {!product && (() => {
          const checks = [
            { label: "Nombre", done: requirements.nameOk },
            { label: isAdmin ? "Precio o costo" : "Precio Normal", done: requirements.priceOk },
            { label: isAdmin ? "Inventario (opcional)" : "Inventario", done: (formData.stockUbicaciones ?? []).length > 0 },
          ];
          return (
            <div className="px-6 py-2.5 flex items-center gap-5" style={{ borderBottom: PRODUCT_THEME.borderSubtle, background: PRODUCT_THEME.surfaceMuted }}>
              {checks.map(item => (
                <div key={item.label} className="flex items-center gap-1.5">
                  {item.done
                    ? <CheckCircle2 size={11} style={{ color: "#4ade80" }} />
                    : <div className="w-2.5 h-2.5 rounded-full border" style={{ borderColor: T.textMuted }} />
                  }
                  <span style={{
                    fontSize: 10, fontWeight: 600,
                    color: item.done ? T.textMuted : T.textSecondary,
                    textDecoration: item.done ? "line-through" : "none",
                  }}>
                    {item.label}
                  </span>
                </div>
              ))}
            </div>
          );
        })()}

        {(() => {
          const generalOk = requirements.nameOk;
          const preciosOk = requirements.priceOk;
          const inventarioOk = requirements.inventoryOk;
          const tabValid: Record<string, boolean> = { general: generalOk, precios: preciosOk, inventario: inventarioOk, promociones: true };
          return (
            <div className="flex px-6 pt-4 gap-4">
              {([
                { id: "general", label: "General", icon: Package },
                { id: "precios", label: "Precios", icon: DollarSign },
                { id: "inventario", label: "Inventario", icon: Warehouse },
                { id: "promociones", label: "Promos", icon: TicketPercent }
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all relative"
                  style={activeTab === tab.id ? T.chipActive : { color: T.textMuted }}
                >
                  <tab.icon size={14} />
                  {tab.label}
                  {!tabValid[tab.id] && (
                    <span
                      className="ml-0.5 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wide"
                      style={{ background: "rgba(224,34,26,0.18)", color: "#FF6644" }}
                    >
                      req
                    </span>
                  )}
                </button>
              ))}
            </div>
          );
        })()}

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {activeTab === "general" && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row gap-6">
                <div
                  className="w-36 h-36 rounded-[28px] overflow-hidden shrink-0 border-2 border-dashed flex flex-col items-center justify-center relative group transition-all hover:border-red-500/40 shadow-inner"
                  style={{ background: PRODUCT_THEME.surfaceMuted, borderColor: isDragging ? T.redBright : "var(--td-card-border)", aspectRatio: "1/1", transform: isDragging ? "scale(1.03)" : undefined }}
                  onDragOver={(e) => { e.preventDefault(); if (!isDragging) setIsDragging(true); }}
                  onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
                  onDrop={(e) => { e.preventDefault(); setIsDragging(false); applyImageFile(e.dataTransfer.files?.[0]); }}
                >
                  {formData.imagen ? (
                    <>
                      <img src={formData.imagen} alt="Preview" className="absolute inset-0 w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-2">
                        <Camera size={24} className="text-white" />
                        <span className="text-[8px] font-black uppercase tracking-widest text-white">Cambiar</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2 transition-colors" style={{ color: T.textMuted }}>
                      <div className="w-10 h-10 rounded-full flex items-center justify-center mb-1" style={{ background: PRODUCT_THEME.surfaceSoft }}>
                        <Upload size={20} />
                      </div>
                      <span className="text-[9px] font-black uppercase tracking-widest text-center">Subir<br/>Imagen</span>
                    </div>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    style={{ fontSize: 0 }}
                    onChange={(e) => applyImageFile(e.target.files?.[0])}
                  />
                </div>

                <div className="flex-1 space-y-4">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>Nombre del Producto</label>
                    <input 
                      ref={nameInputRef}
                      type="text" value={formData.nombre} 
                      onChange={e => setFormData({...formData, nombre: e.target.value})}
                      className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                      placeholder="Ej. Funko Pop Goku SSJ"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>SKU / Código</label>
                      <div className="relative group">
                        <input 
                          ref={skuInputRef}
                          type="text" value={formData.sku} 
                          onChange={e => setFormData({...formData, sku: e.target.value})}
                          className="w-full pl-4 pr-12 py-3 rounded-2xl outline-none uppercase"
                          style={duplicates.length > 0 ? { ...T.input, borderColor: "rgba(245,158,11,0.7)" } : T.input}
                          placeholder="ESCANEÉ O ESCRIBA"
                        />
                        <button
                          type="button"
                          title="Generar código (sin lector)"
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-xl hover:text-red-500 hover:bg-red-500/10 transition-all"
                          style={{ color: T.textMuted }}
                          onClick={() => setFormData({ ...formData, sku: generateBarcode() })}
                        >
                          <Scan size={18} />
                        </button>
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>
                        Categorías <span className="normal-case tracking-normal font-bold" style={{ color: T.textMuted }}>(una o varias)</span>
                      </label>
                      {/* Categorías múltiples (2026-08-17): chips + buscador + crear inline.
                          `categoria` (nombres) se recalcula al guardar; la verdad es categoryIds. */}
                      <CategoryMultiPicker
                        value={formData.categoryIds ?? []}
                        onChange={ids => setFormData({ ...formData, categoryIds: ids })}
                        disabled={saving}
                      />
                    </div>
                  </div>
                  {duplicates.length > 0 && (
                    <DuplicateCodeNotice
                      matches={duplicates}
                      code={formData.sku ?? ""}
                      mode={product ? "edit" : "create"}
                      canEdit={canManage}
                      {...(onOpenExisting ? { onEditProduct: openExisting } : {})}
                      {...(onOpenExistingManga ? { onEditManga: onOpenExistingManga } : {})}
                      {...(onOpenStock ? { onOpenStock } : {})}
                      fmt={fmt}
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>Proveedor</label>
                  <div className="flex gap-2">
                    <select 
                      value={formData.proveedor} 
                      onChange={e => setFormData({...formData, proveedor: e.target.value})}
                      className="flex-1 px-4 py-3 rounded-2xl outline-none appearance-none" style={T.input}
                    >
                      <option value="">Elige proveedor</option>
                      {proveedores.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                    <button 
                      type="button"
                      onClick={() => {
                        const newProv = prompt("Ingrese el nombre del nuevo proveedor:");
                        if (newProv) {
                          onAddProveedor(newProv);
                          setFormData({...formData, proveedor: newProv});
                        }
                      }}
                      className="p-3 rounded-2xl transition-all shrink-0"
                      style={SECONDARY_BUTTON}
                    >
                      <Plus size={18} style={{ color: T.redBright }} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === "precios" && (
            <div className="space-y-6">
              {canViewCost && (
                <div className="grid grid-cols-2 gap-4 p-4 rounded-2xl" style={{ background: PRODUCT_THEME.surfaceSoft, border: PRODUCT_THEME.borderSubtle }}>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-black uppercase tracking-widest ml-1 flex items-center gap-1" style={{ color: T.redBright }}>
                      <CheckCircle2 size={10} /> Costo Real
                    </label>
                    <input
                      type="number" value={formData.costo || ''}
                      placeholder="0"
                      onChange={e => setFormData({...formData, costo: parseFloat(e.target.value) || 0})}
                      className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                    />
                  </div>
                  {formData.tipo === "libro" && (
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>Porcentaje de Ganancia</label>
                      <input 
                        type="number" value={formData.porcentajeLibro}
                        onChange={e => {
                          const pct = parseFloat(e.target.value);
                          const cost = formData.costo || 0;
                          setFormData({...formData, porcentajeLibro: pct, precioA: cost * (1 + pct/100)});
                        }}
                        className="w-full px-4 py-3 rounded-2xl outline-none border border-amber-500/30" style={T.input}
                        placeholder="%"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Niveles de precio: 3 principales (Normal/Socio/Mayorista) en el
                  primer row, D/E en el segundo. 5 en un row quedaban apretados. */}
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>{PRICE_FORM_LABELS[0]}</label>
                  <input
                    type="number" value={formData.precioA || ''}
                    placeholder="0"
                    onChange={e => setFormData({...formData, precioA: parseFloat(e.target.value) || 0})}
                    className="w-full px-4 py-3 rounded-2xl outline-none font-black" style={{ ...T.input, color: T.redBright }}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>{PRICE_FORM_LABELS[1]}</label>
                  <input
                    type="number" value={formData.precioB || ''}
                    placeholder="0"
                    onChange={e => setFormData({...formData, precioB: parseFloat(e.target.value) || 0})}
                    className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>{PRICE_FORM_LABELS[2]}</label>
                  <input
                    type="number" value={formData.precioC || ''}
                    placeholder="0"
                    onChange={e => setFormData({...formData, precioC: parseFloat(e.target.value) || 0})}
                    className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>{PRICE_FORM_LABELS[3]}</label>
                  <input
                    type="number" value={formData.precioD || ''}
                    placeholder="0"
                    onChange={e => setFormData({...formData, precioD: parseFloat(e.target.value) || 0})}
                    className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>{PRICE_FORM_LABELS[4]}</label>
                  <input
                    type="number" value={formData.precioE || ''}
                    placeholder="0"
                    onChange={e => setFormData({...formData, precioE: parseFloat(e.target.value) || 0})}
                    className="w-full px-4 py-3 rounded-2xl outline-none" style={T.input}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 p-4 rounded-2xl" style={{ background: PRODUCT_THEME.surfaceSoft, border: PRODUCT_THEME.borderSubtle }}>
                <p className="text-[9px] font-black uppercase tracking-widest opacity-50">Métodos de pago aceptados</p>
                <div className="flex items-center gap-6 flex-wrap">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox" checked={formData.allowCash ?? true}
                      onChange={e => setFormData({ ...formData, allowCash: e.target.checked })}
                      className="w-4 h-4 accent-green-500"
                    />
                    <span className="text-xs font-bold" style={{ color: T.textPrimary }}>Efectivo</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox" checked={formData.allowCard ?? true}
                      onChange={e => setFormData({ ...formData, allowCard: e.target.checked })}
                      className="w-4 h-4 accent-blue-500"
                    />
                    <span className="text-xs font-bold" style={{ color: T.textPrimary }}>Tarjeta</span>
                  </label>
                  {!formData.allowCash && !formData.allowCard && (
                    <span className="text-[10px] font-bold text-red-400">Selecciona al menos uno</span>
                  )}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="checkbox" checked={formData.esUnico}
                    onChange={e => setFormData({ ...formData, esUnico: e.target.checked })}
                    className="w-4 h-4 accent-amber-500"
                  />
                  <span className="text-xs font-bold" style={{ color: T.textPrimary }}>Pieza Única (No Resurtible)</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === "promociones" && (
            <ProductPromotionsTab
              productId={product?.id ?? null}
              pendingPromoIds={pendingPromoIds}
              onPendingPromosChange={setPendingPromoIds}
            />
          )}

          {activeTab === "inventario" && (() => {
            const assigned = formData.stockUbicaciones ?? [];

            // Lo GUARDADO en el backend (referencia fija para deltas/restaurar).
            const origQty = (wid: number): number => originalQtyRef.current.get(wid) ?? 0;
            const curQty = (wid: number): number => {
              const e = assigned.find(u => u.warehouseId === wid);
              return e ? (e.quantity ?? e.stock ?? 0) : 0;
            };
            // Los deltas/mover/restablecer solo tienen sentido editando un
            // producto existente CON el original ya cargado.
            const trackChanges = !!product && origLoaded;
            // Editando sin el inventario cargado: los campos no se tocan y al
            // guardar no viaja stock.
            const inventoryLocked = !!product && !origLoaded;

            // Backup del guardado anterior (un slot): permite "regresar como
            // estaba" si el último guardado movió inventario por accidente.
            interface InvBackup { productId: number; at: number; values: Array<{ warehouseId: number; qty: number }> }
            let backup: InvBackup | null = null;
            try {
              const raw = localStorage.getItem("tadaima-inv-backup");
              if (raw) {
                const parsed = JSON.parse(raw) as InvBackup;
                if (parsed && parsed.productId === product?.id) backup = parsed;
              }
            } catch { /* backup corrupto → se ignora */ }

            // Cantidad actual de un almacén ('' = sin asignar → placeholder 0).
            const qtyStr = (warehouseId: number): string => {
              const e = assigned.find(u => u.warehouseId === warehouseId);
              return e ? String(e.quantity ?? e.stock ?? 0) : "";
            };
            // Escribe/actualiza/borra la existencia de un almacén en stockUbicaciones.
            const setQty = (loc: { warehouseId: number; name: string }, raw: string) => {
              setFormData(prev => {
                const list = prev.stockUbicaciones ?? [];
                const idx = list.findIndex(u => u.warehouseId === loc.warehouseId);
                if (raw === "") return idx === -1 ? prev : { ...prev, stockUbicaciones: list.filter((_, i) => i !== idx) };
                const val = Math.max(0, parseInt(raw) || 0);
                const entry: StockUbicacion = {
                  warehouseId: loc.warehouseId, ubicacion: loc.name,
                  quantity: val, stock: val, total: val, comprometido: 0, disponibleVenta: val,
                  detalle: { bodega: val, tienda: 0, danado: 0, preventa: 0, enCamino: 0 },
                };
                if (idx === -1) return { ...prev, stockUbicaciones: [...list, entry] };
                const next = [...list]; next[idx] = { ...next[idx]!, ...entry };
                return { ...prev, stockUbicaciones: next };
              });
            };

            // Piso primero, luego Bodega, luego Central.
            const TYPE_ORDER: Record<string, number> = { store: 0, bodega: 1, central: 2 };
            const slotLabel = (t: string) => t === "store" ? "Piso" : t === "bodega" ? "Bodega" : "Central";
            const accentOf = (t: string) => t === "bodega"
              ? { fg: "#D97706", bg: "rgba(245,158,11,0.08)", br: "rgba(245,158,11,0.28)" }
              : t === "central"
              ? { fg: "#60A5FA", bg: "rgba(96,165,250,0.08)", br: "rgba(96,165,250,0.28)" }
              : { fg: "#10b981", bg: "rgba(16,185,129,0.08)", br: "rgba(16,185,129,0.28)" };

            // Agrupar por tienda (Piso + Bodega juntos); central/sin-tienda al final.
            const byStore = new Map<string, { storeName: string; list: typeof locations }>();
            const central: typeof locations = [];
            for (const l of locations) {
              if (l.type === "central" || l.storeId == null) { central.push(l); continue; }
              const key = String(l.storeId);
              if (!byStore.has(key)) byStore.set(key, { storeName: l.store || `Tienda ${l.storeId}`, list: [] });
              byStore.get(key)!.list.push(l);
            }
            const storeCards = Array.from(byStore.entries());

            const renderSlot = (loc: typeof locations[number]) => {
              const a = accentOf(loc.type);
              const orig = origQty(loc.warehouseId);
              const cur = curQty(loc.warehouseId);
              const diff = cur - orig;
              return (
                <div key={loc.warehouseId} style={{ flex: 1, minWidth: 120, display: "flex", flexDirection: "column", gap: 7, padding: "11px 13px", borderRadius: 14, background: a.bg, border: `1px solid ${a.br}` }}>
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ fontSize: 11, fontWeight: 900, color: a.fg, textTransform: "uppercase", letterSpacing: "0.06em" }}>{slotLabel(loc.type)}</span>
                    {/* Lo guardado SIEMPRE visible — el ancla que no se pierde. */}
                    {trackChanges && (
                      <span style={{ fontSize: 9, fontWeight: 800, color: T.textMuted }} title="Existencia guardada en el sistema">
                        guardado: {orig}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number" min={0}
                      value={inventoryLocked ? "" : qtyStr(loc.warehouseId)}
                      placeholder={inventoryLocked ? "…" : "0"}
                      disabled={inventoryLocked}
                      onChange={e => setQty(loc, e.target.value)}
                      className="w-full px-2 py-2 rounded-xl text-center outline-none font-black text-base"
                      style={T.input}
                    />
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: "0.06em" }}>uds</span>
                  </div>
                  {/* Delta en vivo: qué le hiciste a ESTE slot vs lo guardado. */}
                  {trackChanges && diff !== 0 && (
                    <span style={{ fontSize: 10, fontWeight: 900, color: diff > 0 ? "#34d399" : "#FBBF24" }}>
                      antes {orig} → {cur} ({diff > 0 ? `+${diff}` : diff})
                    </span>
                  )}
                </div>
              );
            };

            return (
              <div className="space-y-4">
                <label className="text-[10px] font-black uppercase tracking-widest ml-1" style={{ color: T.textMuted }}>
                  Existencias por Tienda · Piso y Bodega
                </label>

                <IncomingTransferNotice transfers={incoming} showStore={storeCards.length > 1} />

                {inventoryLocked && (
                  <div role="status" className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 flex-wrap"
                    style={invLoadFailed
                      ? { background: "rgba(251,191,36,0.10)", border: "1px solid rgba(251,191,36,0.4)" }
                      : { background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
                    <span className="text-[11px] font-bold min-w-0" style={{ color: invLoadFailed ? "#FBBF24" : T.textMuted }}>
                      {invLoadFailed
                        ? "No se pudieron cargar las existencias. Si guardas ahora, el stock no cambia."
                        : "Cargando existencias…"}
                    </span>
                    {invLoadFailed && (
                      <button
                        type="button"
                        onClick={() => setInvReload(n => n + 1)}
                        className="shrink-0 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-wider"
                        style={{ background: "rgba(251,191,36,0.14)", border: "1px solid rgba(251,191,36,0.45)", color: "#FBBF24", cursor: "pointer" }}
                      >
                        Reintentar
                      </button>
                    )}
                  </div>
                )}

                {/* No warehouses at all */}
                {locations.length === 0 && (
                  <div className="flex flex-col items-center gap-2 py-8 rounded-2xl" style={{ background: PRODUCT_THEME.surfaceMuted, border: `1px dashed var(--td-card-border)` }}>
                    <Warehouse size={28} style={{ color: T.textMuted }} />
                    <p className="text-xs text-center" style={{ color: T.textMuted }}>
                      No hay almacenes ni tiendas configurados.<br />
                      <span style={{ color: T.textMuted }}>Ve a <strong>Tiendas</strong> para crear uno primero.</span>
                    </p>
                  </div>
                )}

                {/* Required warning for new product */}
                {!product && assigned.length === 0 && locations.length > 0 && (
                  isAdmin ? (
                    <p className="text-[11px] px-1" style={{ color: PRELOADED_COLOR }}>
                      Opcional — sin stock se guarda como precargado y la tienda lo completa cuando llegue.
                    </p>
                  ) : (
                    <p className="text-[11px] px-1" style={{ color: "rgba(255,100,70,0.7)" }}>
                      * Requerido — captura stock en al menos un almacén.
                    </p>
                  )
                )}

                {/* Backup del guardado anterior: regresar como estaba (una vez). */}
                {trackChanges && backup && (
                  <div className="flex items-center justify-between gap-3 rounded-2xl px-4 py-3 flex-wrap"
                    style={{ background: "rgba(96,165,250,0.08)", border: "1px solid rgba(96,165,250,0.3)" }}>
                    <span className="text-[11px] font-bold min-w-0" style={{ color: "#93C5FD" }}>
                      El guardado anterior cambió el inventario
                      {" "}({new Date(backup.at).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}).
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        // Rellena los INPUTS con los valores previos — el cambio
                        // solo se hace real al presionar "Guardar Cambios".
                        // Solo los almacenes que el respaldo trae: los demás
                        // se quedan como están (antes se ponían en 0).
                        const prev = new Map((backup?.values ?? []).map(v => [v.warehouseId, v.qty]));
                        for (const loc of locations) {
                          const qty = prev.get(loc.warehouseId);
                          if (qty !== undefined) setQty(loc, String(qty));
                        }
                        toast.success("Inventario anterior cargado — revisa y presiona Guardar Cambios");
                      }}
                      className="shrink-0 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-wider"
                      style={{ background: "rgba(96,165,250,0.14)", border: "1px solid rgba(96,165,250,0.45)", color: "#93C5FD", cursor: "pointer" }}
                    >
                      Regresar a como estaba
                    </button>
                  </div>
                )}

                {/* Una tarjeta por tienda: Piso | Bodega conectados */}
                {storeCards.map(([storeKey, card]) => {
                  const slots = card.list.slice().sort((a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9));
                  const origTotal = slots.reduce((s, l) => s + origQty(l.warehouseId), 0);
                  const curTotal  = slots.reduce((s, l) => s + curQty(l.warehouseId), 0);
                  const totalDiff = curTotal - origTotal;
                  const anyChanged = trackChanges && slots.some(l => curQty(l.warehouseId) !== origQty(l.warehouseId));
                  const piso   = slots.find(l => l.type === "store");
                  const bodega = slots.find(l => l.type === "bodega");
                  const mQty = Math.max(0, parseInt(moveQty[storeKey] ?? "") || 0);
                  // Mover = misma cantidad sale de un lado y entra al otro: el
                  // TOTAL no cambia — la operación segura que no pierde piezas.
                  const mover = (desde: typeof piso, hacia: typeof piso) => {
                    if (!desde || !hacia || mQty <= 0) return;
                    const disponible = curQty(desde.warehouseId);
                    const n = Math.min(mQty, disponible);
                    if (n <= 0) { toast.error(`No hay piezas en ${slotLabel(desde.type)} para mover`); return; }
                    setQty(desde, String(disponible - n));
                    setQty(hacia, String(curQty(hacia.warehouseId) + n));
                  };
                  return (
                    <div key={storeKey} className="rounded-2xl p-3" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
                      <div className="flex items-center gap-2 mb-2.5 px-1 flex-wrap">
                        <div className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0" style={{ background: PRODUCT_THEME.surfaceSoft }}>
                          <Warehouse size={12} style={{ color: T.textSecondary }} />
                        </div>
                        <p className="text-sm font-black" style={{ color: T.textPrimary }}>{card.storeName}</p>
                        {/* Semáforo del TOTAL: mover es seguro; cambiar el total
                            (agregar/quitar piezas) se anuncia para que un dedazo
                            no pase desapercibido al Guardar. */}
                        {anyChanged && (
                          <span className="ml-auto rounded-lg px-2 py-1 text-[9px] font-black uppercase tracking-wider"
                            style={totalDiff === 0
                              ? { background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)", color: "#34d399" }
                              : { background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.4)", color: "#FBBF24" }}>
                            {totalDiff === 0
                              ? "Solo moviste piezas — total igual"
                              : `Total ${origTotal} → ${curTotal} (${totalDiff > 0 ? "agregas" : "quitas"} ${Math.abs(totalDiff)})`}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2.5">
                        {slots.map(renderSlot)}
                      </div>
                      {/* Mover entre Piso y Bodega sin tocar el total + Restablecer. */}
                      {trackChanges && (piso && bodega ? (
                        <div className="flex items-center gap-2 mt-2.5 px-1 flex-wrap">
                          <span className="text-[9px] font-black uppercase tracking-wider" style={{ color: T.textMuted }}>Mover</span>
                          <input
                            type="number" min={1}
                            value={moveQty[storeKey] ?? ""}
                            onChange={e => setMoveQty(prev => ({ ...prev, [storeKey]: e.target.value }))}
                            placeholder="0"
                            className="w-16 px-2 py-1.5 rounded-lg text-center outline-none font-black text-sm"
                            style={T.input}
                          />
                          <button type="button" onClick={() => mover(bodega, piso)}
                            className="rounded-lg px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider"
                            style={{ background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.3)", color: "#34d399", cursor: "pointer" }}
                            title="Pasar piezas de Bodega a Piso (el total no cambia)">
                            Bodega → Piso
                          </button>
                          <button type="button" onClick={() => mover(piso, bodega)}
                            className="rounded-lg px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider"
                            style={{ background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.3)", color: "#D97706", cursor: "pointer" }}
                            title="Pasar piezas de Piso a Bodega (el total no cambia)">
                            Piso → Bodega
                          </button>
                          {anyChanged && (
                            <button type="button"
                              onClick={() => { for (const l of slots) setQty(l, String(origQty(l.warehouseId))); }}
                              className="ml-auto rounded-lg px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider"
                              style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: T.textSecondary, cursor: "pointer" }}
                              title="Volver a los números guardados (sin guardar todavía)">
                              Restablecer
                            </button>
                          )}
                        </div>
                      ) : anyChanged && (
                        <div className="flex justify-end mt-2.5 px-1">
                          <button type="button"
                            onClick={() => { for (const l of slots) setQty(l, String(origQty(l.warehouseId))); }}
                            className="rounded-lg px-2.5 py-1.5 text-[9px] font-black uppercase tracking-wider"
                            style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: T.textSecondary, cursor: "pointer" }}>
                            Restablecer
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })}

                {/* Almacenes sin tienda (central/legacy) */}
                {central.length > 0 && (
                  <div className="rounded-2xl p-3" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
                    <p className="text-[10px] font-black uppercase tracking-widest mb-2.5 px-1" style={{ color: T.textMuted }}>Otros almacenes</p>
                    <div className="flex flex-wrap gap-2.5">
                      {central.map(renderSlot)}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        {activeTab === "promociones" && product ? (
          /* Tab Promos en EDICIÓN: las promos se guardan al instante con su
             propio botón ("Crear promo" / pausar / eliminar) — mostrar aquí
             "Guardar Cambios" confundía (guardaba el PRODUCTO, no la promo). */
          <div className="p-6 flex items-center justify-between gap-4" style={{ borderTop: PRODUCT_THEME.borderPanel }}>
            <span className="text-xs font-bold text-gray-500">
              Las promociones se guardan al instante con su propio botón — aquí no hay nada más que guardar.
            </span>
            <button
              onClick={handleDismiss}
              className="px-8 py-2.5 rounded-full text-sm font-bold transition-all"
              style={SECONDARY_BUTTON}
            >
              Cerrar
            </button>
          </div>
        ) : (
        <>
        {preloadHint && (
          <div
            className="mx-6 mb-3 flex items-center gap-2 rounded-2xl px-4 py-2.5 text-[11px] font-bold"
            style={{ background: `${PRELOADED_COLOR}14`, border: `1px solid ${PRELOADED_COLOR}55`, color: PRELOADED_COLOR }}
            data-testid="preload-notice"
          >
            <PackagePlus size={14} className="shrink-0" />
            {preloadHint}
          </div>
        )}
        <div className="p-6 flex items-center justify-between gap-4" style={{ borderTop: PRODUCT_THEME.borderPanel }}>
           {canManage && product ? (
             <div className="flex items-center gap-2">
               <input
                  type="checkbox" checked={formData.desactivado}
                  onChange={e => setFormData({...formData, desactivado: e.target.checked})}
                  className="w-4 h-4 accent-gray-500"
                />
                <span className="text-xs font-bold text-gray-500">Desactivar Producto (Baja)</span>
             </div>
           ) : !product && hasCapture ? (
             <button
               type="button"
               data-testid="draft-clear"
               onClick={() => (confirmClear ? clearCapture() : setConfirmClear(true))}
               disabled={saving}
               className="flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold transition-all disabled:opacity-40"
               style={confirmClear
                 ? { background: "rgba(239,68,68,0.15)", border: "1px solid rgba(239,68,68,0.5)", color: "#ef4444" }
                 : SECONDARY_BUTTON}
               title="Borra lo capturado y la foto guardada de esta alta"
             >
               <Trash2 size={14} /> {confirmClear ? "¿Borrar todo? Sí, limpiar" : "Limpiar datos"}
             </button>
           ) : <div />}
           <div className="flex gap-3">
             {canDelete && product && (
               <button
                 onClick={() => onDelete?.(formData as Producto)}
                 className="px-5 py-2.5 rounded-full text-sm font-bold transition-all border border-red-500/30 hover:bg-red-500/10"
                 style={{ color: '#ef4444' }}
               >
                 Eliminar
               </button>
             )}
             <button
              onClick={handleDismiss}
              disabled={saving}
              className="px-6 py-2.5 rounded-full text-sm font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed"
              style={SECONDARY_BUTTON}
            >
              Cancelar
            </button>
            {(() => {
              const canSave = !saving && requirements.canSave;
              return (
                <button
                  onClick={() => void handleSave()}
                  disabled={!canSave}
                  className="flex items-center gap-2 px-8 py-2.5 text-sm font-bold transition-all shadow-lg shadow-red-500/20"
                  style={{
                    ...T.btnRed,
                    opacity: canSave ? 1 : 0.4,
                    cursor: canSave ? "pointer" : "not-allowed",
                    transform: "none",
                  }}
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  {saving ? "Guardando…" : "Guardar Cambios"}
                </button>
              );
            })()}
           </div>
        </div>
        </>
        )}
      </div>
    </div>
  );
}

// ─── Dropdown de filtros del header ──────────────────────────────────────────
// Reemplaza la fila de chips que se amontonaba (8 hijos sin wrap — reporte de
// Joel 2026-08-04). "Productos sin Costo" queda FUERA, siempre visible; aquí
// viven los demás. Los contadores vienen de /products/stats (catálogo REAL).
const FILTER_META: Record<Exclude<ProductsCatalogFilter, null>, { label: string; color: string; icon: React.ComponentType<{ size?: number | string }> }> = {
  low_stock:    { label: "Por agotarse",  color: "#F59E0B", icon: AlertTriangle },
  out_of_stock: { label: "Agotados",      color: "#EF4444", icon: PackageX },
  promos:       { label: "Promos",        color: "#34d399", icon: TicketPercent },
  top:          { label: "Más vendidos",  color: "#AA66FF", icon: TrendingUp },
  // Sin NINGUNA categoría (Joel 2026-08-18): tras categorías múltiples el
  // equipo depura el catálogo — este chip lista lo que falta clasificar.
  no_category:  { label: "Sin categoría", color: "#38BDF8", icon: FolderX },
  // Precargado rápido (2026-12-04): lo que el admin dio de alta con lo mínimo
  // y la tienda aún no completa (stock y precio).
  preloaded:    { label: "Precargados",   color: "#FB923C", icon: PackagePlus },
};

/** Color de la marca «Precargado» (chip y etiqueta del renglón). */
const PRELOADED_COLOR = FILTER_META.preloaded.color;

/** Etiqueta «Precargado · por Pier» del renglón; nada si el producto es normal. */
function PreloadedBadge({ item, compact = false }: {
  item: { preloaded_at?: string | null; preloaded_by_name?: string | null };
  compact?: boolean;
}) {
  const label = preloadedLabel(item);
  if (!label) return null;
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md font-black uppercase tracking-wide whitespace-nowrap"
      style={{ fontSize: 9, background: `${PRELOADED_COLOR}22`, color: PRELOADED_COLOR, border: `1px solid ${PRELOADED_COLOR}55` }}
      title={`${label}. Falta completarlo cuando llegue la mercancía.`}
      data-testid="preloaded-badge"
    >
      <PackagePlus size={10} />
      {compact ? "Precargado" : label}
    </span>
  );
}

function FilterDropdown({ activeFilter, onSelect, isProductos, canViewCost, counts, storeName }: {
  activeFilter: ProductsCatalogFilter;
  onSelect: (f: ProductsCatalogFilter) => void;
  isProductos: boolean;
  canViewCost: boolean;
  /** Contadores reales de stats (null = cargando). */
  counts: { low: number | null; out: number | null; promos: number | null; noCategory: number | null; preloaded: number | null };
  storeName?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const active = activeFilter ? FILTER_META[activeFilter] : null;
  const scopeHint = storeName
    ? `en ${storeName}`
    : "en todas las tiendas (elige una tienda para ver el detalle por sucursal)";

  const items: { key: Exclude<ProductsCatalogFilter, null>; count: number | null; show: boolean; title: string }[] = [
    { key: "low_stock", count: counts.low, show: true, title: `Con stock 1–10 ${scopeHint}` },
    { key: "out_of_stock", count: counts.out, show: true, title: `Sin stock ${scopeHint}` },
    { key: "promos", count: counts.promos, show: isProductos, title: "Productos con promoción vigente" },
    { key: "top", count: null, show: isProductos && canViewCost, title: "Top 50 más vendidos (últimos 30 días)" },
    { key: "no_category", count: counts.noCategory, show: true, title: "Sin ninguna categoría asignada (catálogo completo)" },
    { key: "preloaded", count: counts.preloaded, show: true, title: "Dados de alta con lo mínimo: falta completarlos cuando llegue la mercancía" },
  ];

  const pick = (f: ProductsCatalogFilter) => { onSelect(f); setOpen(false); };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        onClick={() => setOpen(v => !v)}
        className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black transition-all hover:scale-[1.02] active:scale-95"
        data-testid="filter-dropdown"
        style={active
          ? { background: `${active.color}1f`, border: `1px solid ${active.color}80`, color: active.color }
          : { background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: T.textSecondary }}
        title="Filtros del catálogo"
      >
        {active ? <active.icon size={13} /> : <SlidersHorizontal size={13} />}
        {active ? active.label : "Filtros"}
        <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 150ms ease" }} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-2 z-[120] min-w-[230px] rounded-2xl p-1.5 shadow-2xl"
          style={{ background: "var(--td-popup-bg, var(--td-panel-bg))", border: "1px solid var(--td-card-border)" }}
        >
          <button
            onClick={() => pick(null)}
            disabled={!activeFilter}
            data-testid="filter-clear"
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black transition-colors disabled:opacity-40 hover:bg-white/5"
            style={{ color: T.textSecondary }}
          >
            <X size={13} />
            Ver todos
          </button>
          <div className="my-1" style={{ borderTop: "1px solid var(--td-card-border)" }} />
          {items.filter(i => i.show).map(({ key, count, title }) => {
            const meta = FILTER_META[key];
            const isActive = activeFilter === key;
            const disabled = count === 0;
            return (
              <button
                key={key}
                onClick={() => pick(isActive ? null : key)}
                disabled={disabled}
                {...(key === "promos" ? { "data-testid": "filter-promos" } : {})}
                {...(key === "no_category" ? { "data-testid": "filter-no-category" } : {})}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black transition-colors disabled:opacity-40 hover:bg-white/5"
                style={{ color: meta.color, background: isActive ? `${meta.color}1a` : undefined }}
                title={title}
              >
                <meta.icon size={13} />
                <span className="flex-1 text-left">{meta.label}</span>
                {count !== null && (
                  <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black text-white" style={{ background: meta.color }}>
                    {count.toLocaleString("es-MX")}
                  </span>
                )}
                {isActive && <CheckCircle2 size={13} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Dropdown de orden (2026-10-10) ──────────────────────────────────────────
// Independiente del FilterDropdown: ahí se elige QUÉ productos se ven, aquí
// en QUÉ ORDEN. "Más vendidos" (chip top) fija su propio orden server-side y
// pisa cualquier opción de aquí (ver isTop en buildProductsListParams), así
// que el botón se deshabilita mientras ese chip esté activo.
const SORT_META: Record<Exclude<ProductsSortOption, null>, { label: string; icon: React.ComponentType<{ size?: number | string }> }> = {
  stock_desc: { label: "Stock: mayor a menor", icon: ArrowDown },
  stock_asc:  { label: "Stock: menor a mayor", icon: ArrowUp },
  price_desc: { label: "Precio: mayor a menor", icon: ArrowDown },
  price_asc:  { label: "Precio: menor a mayor", icon: ArrowUp },
  newest:     { label: "Recientes primero", icon: ArrowDown },
  oldest:     { label: "Antiguos primero", icon: ArrowUp },
};
const SORT_GROUPS: { title: string; options: Exclude<ProductsSortOption, null>[] }[] = [
  { title: "Stock", options: ["stock_desc", "stock_asc"] },
  { title: "Precio", options: ["price_desc", "price_asc"] },
  { title: "Fecha de alta", options: ["newest", "oldest"] },
];

function SortDropdown({ sortBy, onSelect, disabled }: {
  sortBy: ProductsSortOption;
  onSelect: (s: ProductsSortOption) => void;
  /** true mientras el chip "Más vendidos" esté activo (pisa el orden). */
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const active = sortBy ? SORT_META[sortBy] : null;
  const pick = (s: ProductsSortOption) => { onSelect(s); setOpen(false); };

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        onClick={() => !disabled && setOpen(v => !v)}
        disabled={disabled}
        className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black transition-all hover:scale-[1.02] active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
        data-testid="sort-dropdown"
        style={active
          ? { background: "rgba(68,153,255,0.12)", border: "1px solid rgba(68,153,255,0.5)", color: "#4499FF" }
          : { background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: T.textSecondary }}
        title={disabled ? "No disponible con «Más vendidos» activo" : "Ordenar catálogo"}
      >
        {active ? <active.icon size={13} /> : <ArrowUpDown size={13} />}
        {active ? active.label : "Ordenar"}
        <ChevronDown size={13} style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 150ms ease" }} />
      </button>

      {open && (
        <div
          className="absolute right-0 top-full mt-2 z-[120] min-w-[230px] rounded-2xl p-1.5 shadow-2xl"
          style={{ background: "var(--td-popup-bg, var(--td-panel-bg))", border: "1px solid var(--td-card-border)" }}
        >
          <button
            onClick={() => pick(null)}
            disabled={!sortBy}
            data-testid="sort-clear"
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black transition-colors disabled:opacity-40 hover:bg-white/5"
            style={{ color: T.textSecondary }}
          >
            <X size={13} />
            Orden por defecto
          </button>
          {SORT_GROUPS.map(group => (
            <div key={group.title}>
              <div className="my-1" style={{ borderTop: "1px solid var(--td-card-border)" }} />
              <p className="px-3 pt-1.5 pb-0.5 text-[9px] font-black uppercase tracking-widest" style={{ color: T.textMuted }}>
                {group.title}
              </p>
              {group.options.map(key => {
                const meta = SORT_META[key];
                const isActive = sortBy === key;
                return (
                  <button
                    key={key}
                    onClick={() => pick(isActive ? null : key)}
                    data-testid={`sort-${key}`}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-black transition-colors hover:bg-white/5"
                    style={{ color: isActive ? "#4499FF" : T.textPrimary, background: isActive ? "rgba(68,153,255,0.1)" : undefined }}
                  >
                    <meta.icon size={13} />
                    <span className="flex-1 text-left">{meta.label}</span>
                    {isActive && <CheckCircle2 size={13} />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── App Principal ────────────────────────────────────────────────────────────
export function ProductsPage() {
  const [pageSection, setPageSection] = useState<'productos' | 'tomos'>('productos');
  const [search, setSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [categorySearch, setCategorySearch] = useState("");
  // Dropdown de categoría abierto con el listado completo al hacer clic
  // (2026-10-10), no solo al escribir — antes había que teclear para verlo.
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const categoryDropdownRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!categoryDropdownOpen) return;
    const onDown = (e: MouseEvent) => {
      if (categoryDropdownRef.current && !categoryDropdownRef.current.contains(e.target as Node)) {
        setCategoryDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [categoryDropdownOpen]);
  const [selectedStoreId, setSelectedStoreId] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"grid" | "list">(
    () => (localStorage.getItem('tadaima-products-view') ?? 'list') as "grid" | "list"
  );
  // Modal rápido de stock por tienda (productos o tomos/mangas).
  const [stockModalProduct, setStockModalProduct] = useState<{ id: number; name: string; kind?: "product" | "manga" } | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 20 });
  const [mangaSearch, setMangaSearch] = useState('');
  const [mangaSorting, setMangaSorting] = useState<SortingState>([]);
  const [mangaPagination, setMangaPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: MANGAS_DEFAULT_PAGE_SIZE });
  
  const { refreshProductCount } = useActiveStore();
  const { user } = useAuth();
  const isAdmin     = isAdminRole(user?.roles);
  const isGerente   = isManagerRole(user?.roles);
  // Admin (admin/owner/super_admin/dueño) siempre ve costos.
  // Gerente/cajero solo si admin les activó el flag desde Inicio → Permisos.
  const canViewCost = isAdmin || !!user?.can_view_cost;
  // gerente puede ver/usar la mayoría del panel pero sin costos reales
  const canManage   = isAdmin || isGerente;
  // Cajero puede dar de alta productos nuevos, pero no editar existentes ni borrar
  const canEdit     = canManage; // admin + gerente
  // Eliminar = permiso de ver costo (Joel 2026-08-17): admin, o gerente con
  // can_view_cost (Mario). "Borrar TODO" (mata historial) sigue solo admin.
  const canDelete   = canDeleteProducts(user?.roles, canViewCost);
  const canNotify   = !isAdmin && !!user?.store_id;

  // Cajero/no-admin: forzar filtro a su tienda asignada (no debe ver productos de otras sucursales)
  useEffect(() => {
    if (!user) return;
    if (!isAdmin && user.store_id != null && selectedStoreId !== user.store_id) {
      setSelectedStoreId(user.store_id);
    }
  }, [user, isAdmin]);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Producto | undefined>(undefined);
  const [showTypeSelector, setShowTypeSelector] = useState(false);
  const [showMangaModal, setShowMangaModal] = useState(false);
  const [editingManga, setEditingManga] = useState<Manga | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Producto | null>(null);
  const [viewingManga, setViewingManga] = useState<Manga | null>(null);
  const [alertingKey, setAlertingKey] = useState<string | null>(null);
  const [notifiedKeys, setNotifiedKeys] = useState<Record<string, boolean>>({});
  // Chip de filtro activo — UNO a la vez (2026-08-04: server-side; antes eran
  // 4 booleanos que se apagaban a mano entre sí y "Quitar Filtro" olvidaba
  // apagar Promos). Las constantes derivadas conservan los nombres históricos
  // para no tocar los ~20 sitios de lectura.
  const [activeFilter, setActiveFilter] = useState<ProductsCatalogFilter>(null);
  // Orden de la lista (2026-10-10) — independiente del chip de filtro.
  const [sortBy, setSortBy] = useState<ProductsSortOption>(null);
  const showTopSellers = activeFilter === 'top';
  const showLowStock = activeFilter === 'low_stock';
  const showOutStock = activeFilter === 'out_of_stock';
  const showPromos = activeFilter === 'promos';
  const showNoCategory = activeFilter === 'no_category';
  // Modal "Productos sin Costo": tabla editable para capturar el costo real
  // rápido (reemplaza el viejo filtro in-grid showNoCost).
  const [showMissingCost, setShowMissingCost] = useState(false);
  const [selectedForWhatsapp, setSelectedForWhatsapp] = useState<number[]>([]);

  const queryClient = useQueryClient();
  // Sin auto-recarga (Joel 2026-10-02): carga al entrar y con «Actualizar».
  // Excepción (2026-12-17): con stock en vivo, un aviso de la tienda vuelve a
  // pedir la lista y los contadores que están en pantalla, máx. cada 10 s.
  useStockLiveRefresh(pageSection === 'tomos' ? 'mangas' : 'products');
  // Búsqueda SERVER-SIDE (2026-08-03): con el catálogo Macro (~14k) la página
  // default de 100 ya no es "todos". El término viaja al backend con debounce
  // (300ms) y busca sobre TODO el catálogo; el filtro client-side de abajo
  // sigue aplicando sobre lo que regresa (categoría, etc.).
  const [serverSearch, setServerSearch] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setServerSearch(search), 300);
    return () => window.clearTimeout(t);
  }, [search]);
  // Modo admin (2026-08-04): paginación + filtros server-side. El backend
  // devuelve { items, pagination } con el TOTAL real (~14k) — la tabla pide
  // página por página en vez de cargar solo la primera y mentir en los
  // contadores. El chip activo viaja como filtro SQL y combina por AND con
  // búsqueda/tienda.
  const productsQuery = useProductsQuery(selectedStoreId, {
    search: serverSearch,
    withMeta: true,
    type: 'product',
    filter: activeFilter,
    sortBy,
    threshold: 10,
    page: pagination.pageIndex + 1,
    perPage: pagination.pageSize,
    categoryId: selectedCategoryId,
  });
  const { data: categoriesData } = useCategoriesQuery();
  // Contadores REALES del catálogo completo (GET /products/stats) para los
  // chips — independientes de la página cargada. En el tab Tomos cuentan
  // mangas; en Productos, productos normales.
  const statsQuery = useProductStatsQuery({
    storeId: selectedStoreId,
    type: pageSection === 'tomos' ? 'manga' : 'product',
  });
  const stats = statsQuery.data;
  const totalProducts = productsQuery.data?.total ?? 0;
  const serverLastPage = productsQuery.data?.last_page ?? 1;
  // Cambiar búsqueda/filtro/tienda invalida la página actual (con
  // manualPagination + autoResetPageIndex:false nadie más la regresa a 1).
  useEffect(() => {
    setPagination(p => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [serverSearch, activeFilter, sortBy, selectedStoreId, selectedCategoryId]);
  // Librerías: se cargan al entrar a su tab, PERO también en background una vez
  // que el catálogo de productos terminó de cargar → al dar clic en "Tomos" ya
  // están en cache (instantáneo). El spinner de tomos sigue gateado a su tab,
  // así que el prefetch no muestra "Cargando" en la vista de productos.
  // Mismo patrón server-side para tomos (~3k tras el import Macro).
  const [serverMangaSearch, setServerMangaSearch] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setServerMangaSearch(mangaSearch), 300);
    return () => window.clearTimeout(t);
  }, [mangaSearch]);
  // Paginación + chips SERVER-SIDE también en Tomos (2026-10-12, bug de
  // tienda "no despliega todos los mangas"): antes se pedía UNA página (50) y
  // los chips/contador/paginador trabajaban en el navegador sobre esas filas,
  // así que el badge decía 2,206 agotados y la tabla enseñaba unos cuantos.
  const mangasQuery = useMangasQuery(selectedStoreId, {
    enabled: pageSection === 'tomos' || productsQuery.isSuccess,
    search: serverMangaSearch,
    filter: activeFilter,
    threshold: 10,
    page: mangaPagination.pageIndex + 1,
    perPage: mangaPagination.pageSize,
  });
  const totalMangas = mangasQuery.data?.total ?? 0;
  const mangaLastPage = mangasQuery.data?.last_page ?? 1;
  // Igual que en Productos: cambiar búsqueda/chip/tienda regresa a la página 1
  // (con manualPagination nadie más lo hace y la tabla quedaba vacía). Usa el
  // término que de verdad viaja al server: teclear 1 caracter no mueve nada.
  const mangaServerTerm = effectiveMangaSearch(serverMangaSearch);
  useEffect(() => {
    setMangaPagination(p => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  }, [mangaServerTerm, activeFilter, selectedStoreId]);
  // Si la página actual dejó de existir (se borró el último tomo de la última
  // página, o alguien vendió/ajustó y el chip ya tiene menos), cae a la última
  // que sí hay en vez de quedarse en una página vacía.
  const mangaServerLastPage = mangasQuery.isPlaceholderData ? null : (mangasQuery.data?.last_page ?? null);
  useEffect(() => {
    if (mangaServerLastPage === null) return;
    const lastIndex = Math.max(0, mangaServerLastPage - 1);
    setMangaPagination(p => (p.pageIndex > lastIndex ? { ...p, pageIndex: lastIndex } : p));
  }, [mangaServerLastPage]);
  const storesQuery = useStoresQuery({ active: true, enabled: isAdmin });
  const warehousesQuery = useWarehousesQuery({ active: true });

  // Categorías y proveedores desde el backend (antes hardcodeados). Esto
  // evita que aparezcan opciones que el usuario nunca creó y asegura que las
  // recién creadas se reflejen tras invalidar.
  const categoriesQuery = useQuery({
    queryKey: ['categories'],
    queryFn: () => getCategories(),
    staleTime: 5 * 60_000,
  });
  const suppliersQuery = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => getSuppliers(),
    staleTime: 5 * 60_000,
  });
  // Categorías: el modal usa CategoryMultiPicker (ids, categorías múltiples
  // 2026-08-17); aquí solo se mantiene la query viva para el picker/caché.
  void categoriesQuery.data;
  const proveedores = (suppliersQuery.data ?? []).map(s => s.name);
  const proveedorIdByName = useMemo(
    () => new Map((suppliersQuery.data ?? []).map(s => [s.name, s.id] as [string, number])),
    [suppliersQuery.data]
  );

  const handleAddProveedor = useCallback(async (name: string): Promise<void> => {
    try {
      await createSupplier({ name });
      await queryClient.invalidateQueries({ queryKey: ['suppliers'] });
    } catch (err: unknown) {
      const msg = (err as { message?: string }).message ?? 'No se pudo crear el proveedor';
      toast.error(msg);
    }
  }, [queryClient]);

  const products = useMemo(
    // GET /products devuelve TODO (incluye mangas — la Caja los necesita).
    // El tab "Productos" solo muestra los normales; los tomos viven en su
    // tab "Tomos / Manga". Sin este filtro un tomo recién creado aparecía
    // duplicado como producto normal (QA Joel 2026-06-11).
    () => (productsQuery.data?.data ?? [])
      .filter(p => (p.product_type ?? 'product') !== 'manga')
      .map(apiProductToProducto),
    [productsQuery.data]
  );
  const stockMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of productsQuery.data?.data ?? []) map.set(p.id, p.stock_total);
    return map;
  }, [productsQuery.data]);
  // Desglose Exhibición/Bodega — solo viene cuando la query está scopeada a una
  // tienda (selectedStoreId != null). Exhibición = vendible en Caja; Bodega = atrás.
  const exhibicionMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of productsQuery.data?.data ?? []) if (p.stock_exhibicion != null) map.set(p.id, p.stock_exhibicion);
    return map;
  }, [productsQuery.data]);
  const bodegaMap = useMemo(() => {
    const map = new Map<number, number>();
    for (const p of productsQuery.data?.data ?? []) if (p.stock_bodega != null) map.set(p.id, p.stock_bodega);
    return map;
  }, [productsQuery.data]);
  const mangas = useMemo(() => mangasQuery.data?.data ?? [], [mangasQuery.data]);
  const stores = storesQuery.data ?? [];
  const locations = useMemo(
    () => (warehousesQuery.data ?? [])
      // RBAC: gerente/cajero solo ve y edita inventario de las bodegas de su
      // tienda. Antes el modal Editar Producto le mostraba el stock de todas
      // las sucursales (bug QA Web 5).
      .filter(w => isAdmin || w.store?.id === user?.store_id)
      .map(w => ({
        warehouseId: w.id,
        name: w.name,
        store: w.store?.name ?? '',
        storeId: w.store?.id ?? null,
        type: w.type,
      })),
    [warehousesQuery.data, isAdmin, user?.store_id]
  );
  const loading = productsQuery.isPending;
  const mangasLoading = pageSection === 'tomos' && mangasQuery.isPending;
  const apiError = productsQuery.error
    ? ((productsQuery.error as { message?: string }).message ?? 'Error al cargar productos')
    : null;

  const invalidateProducts = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.products.all }),
    [queryClient]
  );
  const invalidateMangas = useCallback(
    () => queryClient.invalidateQueries({ queryKey: queryKeys.mangas.all }),
    [queryClient]
  );

  // Aviso "este código ya existe" (alta de producto y de tomos, 2026-11-23):
  // un TOMO se abre en su propio modal. El lookup trae un Product; el modal de
  // tomo necesita el Manga, así que se busca por código y se toma el mismo id.
  const openExistingManga = useCallback(async (p: Product) => {
    try {
      const found = (await getMangas({ search: p.sku, per_page: 200 })).find(m => m.id === p.id);
      if (!found) {
        toast.error(`No se encontró el tomo «${p.name}» para editarlo.`, { description: "Búscalo en la pestaña Tomos." });
        return;
      }
      setEditingManga(found);
    } catch (err: unknown) {
      toast.error("No se pudo abrir el tomo.", { description: (err as { message?: string })?.message ?? "Revisa tu conexión." });
    }
  }, []);
  const openExistingMangaStock = useCallback((p: Product) => {
    // También productos: un precargado ofrece "Cambiar existencia" (2026-12-04).
    setStockModalProduct({ id: p.id, name: p.name, kind: p.product_type === "manga" ? "manga" : "product" });
  }, []);
  const openExistingProduct = useCallback((p: Product) => {
    setEditingProduct(apiProductToProducto(p));
    setIsModalOpen(true);
  }, []);

  /** Resuelve (o crea on-the-fly) el id del proveedor desde el nombre. */
  const resolveSupplierId = async (nombre: string): Promise<number | null> => {
    const name = (nombre ?? '').trim();
    if (!name) return null;
    const existing = proveedorIdByName.get(name);
    if (existing !== undefined) return existing;
    try {
      const created = await createSupplier({ name });
      void queryClient.invalidateQueries({ queryKey: ['suppliers'] });
      return created.id;
    } catch {
      return null;
    }
  };

  const handleSaveProduct = async (
    p: Producto,
    imageFile?: File,
    pendingPromoIds?: number[],
    stockEdits: StockEdit[] = [],
    onStockSent?: (saved: number) => void,
  ): Promise<void> => {
    // Alta vs edición según el modal abierto, NO según la página cargada
    // (2026-09-25): un producto abierto desde el aviso de código repetido casi
    // nunca está en la página actual y se iba por la rama de alta (422).
    const isNew = editingProduct === undefined;

    // El modal SOLO se cierra tras confirmar con el backend (2026-08-04 —
    // antes se cerraba aquí, síncrono, antes de saber si el guardado iba a
    // funcionar; si el backend rechazaba (p.ej. SKU vacío/duplicado) el
    // modal ya no existía y se perdía todo lo capturado). Cada rama hace
    // throw en su catch para que ProductModal sepa que falló y no cierre.

    // Resuelve (o crea on-the-fly) los ids de categoría y proveedor desde el
    // nombre — robusto contra la carrera de timing del "+" recién tecleado.
    // Categorías múltiples (2026-08-17): el modal manda ids (picker); el
    // proveedor sigue por nombre (resolveSupplierId crea on-the-fly).
    const supplierId = await resolveSupplierId(p.proveedor);
    const categoryIds = Array.from(new Set((p.categoryIds ?? []).map(Number).filter(n => Number.isFinite(n) && n > 0)));

    if (isNew) {
      // Toast persistente mientras se crea.
      const creatingToastId = toast.loading(`Creando "${p.nombre}"…`);
      // Precargado rápido (2026-12-04): alta del admin sin stock o sin precio.
      // El servidor ignora la marca si quien la manda no es admin.
      const preloaded = isPreloadCreate({
        isAdmin,
        price: p.precioA,
        totalStock: p.stockUbicaciones.reduce((sum, loc) => sum + (loc.quantity ?? 0), 0),
      });
      try {
        const created = await createProduct({
          name: p.nombre,
          sku: p.sku,
          cost: p.costo,
          active: !p.desactivado,
          allow_cash: p.allowCash,
          allow_card: p.allowCard,
          category_ids: categoryIds,
          supplier_id: supplierId,
          prices: {
            // Sin Precio Normal (precargado con solo costo) no viaja en 0.
            ...(p.precioA > 0 ? { price_1: p.precioA } : {}),
            ...(p.precioB !== undefined && p.precioB > 0 ? { price_2: p.precioB } : {}),
            ...(p.precioC !== undefined && p.precioC > 0 ? { price_3: p.precioC } : {}),
            ...(p.precioD !== undefined && p.precioD > 0 ? { price_4: p.precioD } : {}),
            ...(p.precioE !== undefined && p.precioE > 0 ? { price_5: p.precioE } : {}),
          },
          ...(preloaded ? { preloaded: true } : {}),
        });
        // El backend ya confirmó el producto: se borra su borrador YA (antes
        // de foto/inventario/promos) para que reabrir "Alta de Producto" en
        // ese hueco no muestre lo recién creado y se duplique (2026-09-30).
        clearProductDraft(user?.id);
        // El backend ya confirmó el producto — ahora sí se cierra el modal.
        setIsModalOpen(false);
        setEditingProduct(undefined);

        if (imageFile) {
          await uploadProductImage(created.id, imageFile).catch(() => {
            toast.error('Producto creado, pero no se pudo subir la imagen.');
          });
        }
        // Save inventory per warehouse now that we have the real product id
        const assignments = p.stockUbicaciones.filter(
          loc => loc.warehouseId !== undefined && loc.warehouseId > 0
        );
        await Promise.allSettled(
          assignments.map(loc =>
            updateInventory(created.id, loc.warehouseId!, {
              quantity: loc.quantity ?? 0,
            })
          )
        );
        // Promos elegidas con el producto AÚN sin guardar (buffer del tab de
        // Promos): asignarlas ahora que existe el id real. Error por promo como
        // toast individual — el producto NO se revierte.
        for (const promoId of pendingPromoIds ?? []) {
          await attachPromotionProducts(promoId, [created.id]).catch((err: unknown) => {
            const msg = (err as { message?: string }).message ?? 'conflicto con otra promo';
            toast.error(`Producto creado, pero una promo no se pudo asignar: ${msg}`);
          });
        }
        if (pendingPromoIds?.length) {
          void queryClient.invalidateQueries({ queryKey: queryKeys.promotions.all });
        }
        void refreshProductCount();
        // Esperar la invalidación (refetch de queries activas) antes del toast
        // de éxito: cuando sale el ✓ el registro ya está visible en la tabla
        // y en el catálogo de Caja (comparten el prefijo products.all).
        await invalidateProducts();
        toast.success(`Producto "${p.nombre}" creado`, { id: creatingToastId });
      } catch (err: unknown) {
        const { title, detail } = formatApiError(err, 'No se pudo crear el producto');
        toast.error(title, { id: creatingToastId, description: detail || undefined, duration: 8000 });
        void invalidateProducts();
        throw err;
      }
    } else {
      // Inventario (2026-12-07): solo los almacenes que el usuario cambió, y
      // cada uno con lo que la pantalla veía (`expected`). Antes viajaban
      // TODOS con el número cargado al abrir y un guardado de precio pisaba la
      // venta o el traslado que hubiera entrado mientras tanto. Se espera la
      // respuesta antes de decir «actualizado» (y un precargado necesita el
      // stock ANTES que los datos para que el servidor quite la marca).
      const stockResults = await Promise.allSettled(stockEdits.map(edit =>
        updateInventory(p.id, edit.warehouseId, { quantity: edit.quantity, expected: edit.expected })));
      const stockFailures = stockResults.flatMap((result, i) => {
        if (result.status !== "rejected") return [];
        const edit = stockEdits[i];
        const where = p.stockUbicaciones.find(loc => loc.warehouseId === edit?.warehouseId)?.ubicacion ?? "un almacén";
        const msg = (result.reason as { message?: string } | null)?.message ?? "Error al actualizar stock";
        return [{ where, msg }];
      });
      const stockFailed = stockFailures.length > 0;
      if (stockEdits.length > 0) onStockSent?.(stockEdits.length - stockFailures.length);
      // Un aviso por almacén, con el motivo a la vista (sin un «actualizado»
      // verde encima que lo tape).
      const reportStockFailures = (suffix: string): void => {
        for (const failure of stockFailures) {
          toast.error(`Stock no actualizado en ${failure.where}`, {
            description: `${failure.msg}${suffix}`,
            duration: 15000,
          });
        }
      };
      // Refrescar cuando el stock YA se guardó: si no, Caja y la tabla se
      // quedan con el número viejo.
      if (stockEdits.length > 0) void invalidateStockQueries(queryClient);

      // Persist product field changes to backend
      try {
        await updateProduct(p.id, {
          name: p.nombre,
          sku: p.sku,
          cost: p.costo,
          active: !p.desactivado,
          allow_cash: p.allowCash,
          allow_card: p.allowCard,
          category_ids: categoryIds,
          supplier_id: supplierId,
          prices: {
            price_1: p.precioA,
            ...(p.precioB !== undefined && p.precioB > 0 ? { price_2: p.precioB } : {}),
            ...(p.precioC !== undefined && p.precioC > 0 ? { price_3: p.precioC } : {}),
            ...(p.precioD !== undefined && p.precioD > 0 ? { price_4: p.precioD } : {}),
            ...(p.precioE !== undefined && p.precioE > 0 ? { price_5: p.precioE } : {}),
          },
        });
        // Con stock sin guardar el modal se queda abierto (abajo) para que el
        // usuario vea las existencias reales y decida.
        if (!stockFailed) {
          setIsModalOpen(false);
          setEditingProduct(undefined);
        }
        reportStockFailures(" Lo demás sí se guardó.");
        const notifySaved = (): void => {
          if (!stockFailed) toast.success(`Producto "${p.nombre}" actualizado`);
        };

        if (imageFile) {
          // Delete existing images before uploading the new one
          await Promise.allSettled(p.imageIds.map(id => removeProductImage(p.id, id)));
          void uploadProductImage(p.id, imageFile)
            .then(notifySaved)
            .catch(() => { toast.error('Producto actualizado, pero no se pudo subir la imagen.'); })
            .finally(() => void invalidateProducts());
        } else {
          void invalidateProducts();
          notifySaved();
        }
      } catch (err: unknown) {
        const msg = (err as { message?: string }).message ?? 'Error al actualizar producto';
        toast.error(msg);
        reportStockFailures("");
        void invalidateProducts();
        throw err;
      }
      // El modal no se cierra: recarga el inventario y deja corregir.
      if (stockFailed) throw new Error("stock-not-saved");
    }
  };

  const [deleteTarget, setDeleteTarget] = React.useState<Producto | null>(null);
  // El modo (soft/force), la vista previa y el borrado viven en DeleteProductModal (2026-10-09).

  const handleToggleWhatsappSelection = (id: number) => {
    setSelectedForWhatsapp(prev => 
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  const sendWhatsappReport = () => {
    if (selectedForWhatsapp.length === 0) return;
    const selectedProds = products.filter(p => selectedForWhatsapp.includes(p.id));
    let message = "Hola Administrador, los siguientes productos tienen bajo stock y necesitan resurtirse:\n\n";
    selectedProds.forEach(p => {
      const stock = getTotalStock(p.id);
      message += `• ${p.nombre} (SKU: ${p.sku}) - Stock: ${stock} pzas\n`;
    });
    
    const encodedMessage = encodeURIComponent(message);
    window.open(`https://wa.me/?text=${encodedMessage}`, '_blank');
  };

  const handleEdit = useCallback((p: Producto) => {
    setEditingProduct(p);
    setIsModalOpen(true);
  }, []);

  const storeLabel = useMemo(() => {
    if (selectedStoreId) {
      return stores.find(s => s.id === selectedStoreId)?.name ?? 'Tienda';
    }
    return user?.store?.name ?? 'Tu tienda';
  }, [selectedStoreId, stores, user?.store?.name]);

  const handleNotify = useCallback(async (
    productId: number,
    stock: number,
    kind: "product" | "manga",
    label: string,
  ) => {
    if (!canNotify) return;

    const key = `${kind}:${productId}`;
    setAlertingKey(key);
    try {
      const result = await sendStockAlert({ product_id: productId, stock, kind });
      setNotifiedKeys(prev => ({ ...prev, [key]: true }));
      window.dispatchEvent(new Event("tadaima:notifications-changed"));
      toast.success(
        result.created_or_updated > 1
          ? `Aviso actualizado para ${result.created_or_updated} destinatarios.`
          : `Aviso enviado por ${label}.`,
      );
    } catch (err: unknown) {
      const msg = (err as { message?: string }).message ?? 'No se pudo enviar el aviso de stock.';
      toast.error(msg);
    } finally {
      setAlertingKey(null);
    }
  }, [canNotify]);

  const openProductDetails = useCallback((p: Producto) => {
    setViewingProduct(p);
  }, []);

  const openMangaDetails = useCallback((m: Manga) => {
    setViewingManga(m);
  }, []);

  const handleCreateNew = useCallback(() => {
    setShowTypeSelector(true);
  }, []);

  const handleViewMode = useCallback((mode: "grid" | "list") => {
    setViewMode(mode);
    localStorage.setItem('tadaima-products-view', mode);
  }, []);

  // Single source of truth for stock — reads from inventory API, NOT from stockUbicaciones
  const getTotalStock = useCallback((productId: number): number => {
    return stockMap.get(productId) ?? 0;
  }, [stockMap]);

  const columns = useMemo(() => [
    columnHelper.accessor('nombre', {
      header: 'Producto',
      cell: info => {
        const img = info.row.original.imagen;
        const promo = info.row.original.promos?.[0];
        return (
          <div className="flex items-center gap-3">
            {img && <ProductThumb src={img} alt={info.getValue()} />}
            <div className="min-w-0">
              <p className="text-sm font-bold truncate max-w-[200px]" style={{ color: T.textPrimary }}>{info.getValue()}</p>
              <SkuLabel sku={info.row.original.sku} className="text-[10px] font-mono" style={{ color: T.textMuted }} />
              {info.row.original.preloadedAt && (
                <div className="mt-0.5">
                  <PreloadedBadge item={{ preloaded_at: info.row.original.preloadedAt, preloaded_by_name: info.row.original.preloadedByName ?? null }} />
                </div>
              )}
              {/* Badge de promo vigente con fecha fin (QA Joel 2026-07-17) */}
              {promo && (
                <span
                  className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wide"
                  style={{ color: "#34d399", background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.35)" }}
                  title={`${promo.name} · ${promoDetailLabel({ type: promo.type, buy_n: promo.buyN, pay_m: promo.payM, min_qty: promo.minQty, discount_per_unit: promo.discountPerUnit, price_mode: promo.priceMode, special_value: promo.specialValue })}`}
                >
                  <TicketPercent size={9} />
                  {promoShortLabel({ type: promo.type, buy_n: promo.buyN, pay_m: promo.payM, min_qty: promo.minQty, discount_per_unit: promo.discountPerUnit, price_mode: promo.priceMode, special_value: promo.specialValue })}
                  {promo.endsAt
                    ? ` · hasta ${new Date(promo.endsAt).toLocaleDateString("es-MX", { day: "2-digit", month: "short" })}`
                    : " · sin vencimiento"}
                </span>
              )}
            </div>
          </div>
        );
      },
    }),
    columnHelper.accessor('precioA', {
      header: 'Precio',
      // Sin precio (precargado con solo costo) no se pinta «$0»: no se vende.
      cell: info => info.getValue() > 0
        ? <span className="text-sm font-black" style={{ color: '#00CC66' }}>{fmt(info.getValue())}</span>
        : <span className="text-[11px] font-black" style={{ color: PRELOADED_COLOR }} title="No se puede vender hasta que tenga precio">Sin precio</span>,
    }),
    // Desglose Exhibición/Bodega — solo cuando hay una tienda en scope (gerente/
    // cajero, o admin con tienda filtrada). Exhibición = vendible en Caja.
    ...(selectedStoreId !== null ? [
      columnHelper.display({
        id: 'exhibicion',
        header: 'Exhibición',
        cell: info => {
          const val = exhibicionMap.get(info.row.original.id) ?? 0;
          return (
            <span className="text-sm font-black" style={{ color: val <= 0 ? T.redBright : '#00CC66' }}
              title="Vendible en Caja (front de la tienda)">{val}</span>
          );
        },
      }),
      columnHelper.display({
        id: 'bodega',
        header: 'Bodega',
        cell: info => {
          const val = bodegaMap.get(info.row.original.id) ?? 0;
          return (
            <span className="text-sm font-black" style={{ color: val > 0 ? '#F59E0B' : T.textMuted }}
              title="Backstock atrás (no vendible — muévelo a Exhibición)">{val}</span>
          );
        },
      }),
    ] : []),
    columnHelper.accessor(
      row => getTotalStock(row.id),
      {
        id: 'stock',
        header: selectedStoreId !== null ? 'Stock (suma)' : 'Stock Total',
        cell: info => {
          // No asignado a esta tienda (sin inventario) → badge ámbar en vez de "0".
          // La sucursal le agrega stock con el botón "Agregar stock".
          if (selectedStoreId !== null && info.row.original.isAssigned === false) {
            return (
              <span className="text-[9px] font-black px-2 py-0.5 rounded-full whitespace-nowrap"
                style={{ color: '#F59E0B', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)' }}
                title="Este producto no tiene inventario en esta tienda — agrégale stock">
                No asignado
              </span>
            );
          }
          const val    = info.getValue() as number;
          const unico  = info.row.original.esUnico;
          const low    = val <= 10;
          const empty  = val <= 0;

          let color = T.textPrimary;
          if (empty)              color = T.redBright;
          else if (low && !unico) color = T.redBright;
          else if (low &&  unico) color = '#FFAA00';

          return (
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black" style={{ color }}>{val}</span>
              {low && !empty && unico  && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ color: '#FFAA00', background: 'rgba(255,170,0,0.12)', border: '1px solid rgba(255,170,0,0.25)' }}>único</span>}
              {low && !empty && !unico && <AlertTriangle size={11} color={T.redBright} />}
            </div>
          );
        },
      }
    ),
    // Desglose por tienda — solo cuando admin ve "Todas las tiendas".
    // Para gerente/cajero o admin con tienda filtrada no aparece (sería redundante).
    ...(isAdmin && selectedStoreId === null ? [
      columnHelper.display({
        id: 'porTienda',
        header: 'Por tienda',
        cell: info => {
          const ubicaciones = (info.row.original.stockUbicaciones ?? [])
            .filter(u => u.ubicacion); // skip placeholders sin nombre
          if (ubicaciones.length === 0) {
            return <span className="text-[10px] font-bold" style={{ color: T.textMuted }}>—</span>;
          }
          return (
            <div className="flex flex-wrap gap-1.5 max-w-[280px]">
              {ubicaciones.map((u, idx) => {
                const qty = u.quantity ?? 0;
                const isOut = qty === 0;
                const isLow = qty > 0 && qty <= 10;
                const color = isOut ? T.redBright : isLow ? '#FFAA00' : '#00CC66';
                const bg = isOut ? 'rgba(204,34,0,0.12)' : isLow ? 'rgba(255,170,0,0.10)' : 'rgba(0,180,90,0.10)';
                return (
                  <div
                    key={`${u.warehouseId ?? idx}-${u.ubicacion}`}
                    className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-black"
                    style={{ background: bg, border: `1px solid ${color}33`, color }}
                    title={`${u.ubicacion}: ${qty} unidades`}
                  >
                    <span style={{ opacity: 0.7, fontWeight: 700 }}>{u.ubicacion.replace(/^Tienda\s+\d+\s*[—-]?\s*/i, '')}</span>
                    <span>{qty}</span>
                  </div>
                );
              })}
            </div>
          );
        },
      }),
    ] : []),
    columnHelper.accessor(
      row => {
        if (row.desactivado) return 'inactivo';
        if (selectedStoreId !== null && row.isAssigned === false) return 'no_asignado';
        const stock = getTotalStock(row.id);
        if (stock <= 0) return 'sin_stock';
        if (stock <= 10 && !row.esUnico) return 'bajo_stock';
        if (stock <= 10 &&  row.esUnico) return 'unico_bajo';
        return 'activo';
      },
      {
        id: 'estado',
        header: 'Estado',
        cell: info => {
          const val = info.getValue() as string;
          const cfg = {
            activo:     { label: 'Activo',       color: '#00CC66',   bg: 'rgba(0,180,90,0.15)'   },
            inactivo:   { label: 'Inactivo',      color: T.textMuted, bg: PRODUCT_THEME.surfaceSoft },
            no_asignado:{ label: 'No asignado',   color: '#F59E0B',   bg: 'rgba(245,158,11,0.12)' },
            sin_stock:  { label: 'Sin Stock',     color: T.redBright, bg: 'rgba(204,34,0,0.15)'   },
            bajo_stock: { label: 'Bajo Stock',    color: T.redBright, bg: 'rgba(204,34,0,0.12)'   },
            unico_bajo: { label: 'Único — agotándose', color: '#FFAA00', bg: 'rgba(255,170,0,0.1)' },
          } as const;
          const s = cfg[val as keyof typeof cfg] ?? cfg.activo;
          return (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-black whitespace-nowrap" style={{ color: s.color, background: s.bg }}>
              {s.label}
            </span>
          );
        },
      }
    ),
    columnHelper.display({
      id: 'acciones',
      header: '',
      enableSorting: false,
      cell: info => {
        const p = info.row.original;
        const stock = getTotalStock(p.id);

        if (canEdit) {
          return (
            <div className="flex items-center gap-2 justify-end">
              {!isAdmin && (
                <button
                  onClick={e => { e.stopPropagation(); void handleNotify(p.id, stock, "product", p.nombre); }}
                  className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all flex items-center gap-1.5"
                  style={notifiedKeys[`product:${p.id}`]
                    ? { color: "#22c55e", border: "1px solid rgba(34,197,94,0.35)", background: "rgba(34,197,94,0.10)" }
                    : SECONDARY_BUTTON}
                  title="Notificar stock bajo"
                >
                  {alertingKey === `product:${p.id}` ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
                  {notifiedKeys[`product:${p.id}`] ? "Avisado" : "Avisar"}
                </button>
              )}
              <button
                onClick={e => { e.stopPropagation(); setStockModalProduct({ id: p.id, name: p.nombre }); }}
                className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all hover:bg-emerald-500/10 hover:text-emerald-300 flex items-center gap-1.5"
                style={p.isAssigned === false
                  ? { color: '#F59E0B', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.10)' }
                  : SECONDARY_BUTTON}
                title={p.isAssigned === false ? "Agregar stock a esta tienda" : "Editar stock por tienda"}
              >
                <Warehouse size={11} />
                {p.isAssigned === false ? "Agregar stock" : "Stock"}
              </button>
              <button
                onClick={e => { e.stopPropagation(); handleEdit(p); }}
                className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
                style={SECONDARY_BUTTON}
              >
                Editar
              </button>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-2 justify-end">
            <button
              onClick={e => { e.stopPropagation(); openProductDetails(p); }}
              className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
              style={SECONDARY_BUTTON}
            >
              Ver
            </button>
            {/* Precargado: el cajero le pone existencias cuando llega (su tienda). */}
            {p.preloadedAt && (
              <button
                onClick={e => { e.stopPropagation(); setStockModalProduct({ id: p.id, name: p.nombre }); }}
                className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all flex items-center gap-1.5"
                style={{ color: PRELOADED_COLOR, border: `1px solid ${PRELOADED_COLOR}55`, background: `${PRELOADED_COLOR}1a` }}
                title="Ya llegó: ponle existencias en tu tienda"
                data-testid="preloaded-stock"
              >
                <Warehouse size={11} />
                Stock
              </button>
            )}
            {canNotify && (
              <button
                onClick={e => { e.stopPropagation(); void handleNotify(p.id, stock, "product", p.nombre); }}
                className="px-3 py-1.5 rounded-xl text-[10px] font-black transition-all flex items-center gap-1.5"
                style={notifiedKeys[`product:${p.id}`]
                  ? { color: "#22c55e", border: "1px solid rgba(34,197,94,0.35)", background: "rgba(34,197,94,0.10)" }
                  : SECONDARY_BUTTON}
              >
                {alertingKey === `product:${p.id}` ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
                {notifiedKeys[`product:${p.id}`] ? "Avisado" : "Avisar"}
              </button>
            )}
          </div>
        );
      },
    }),
  ], [handleEdit, getTotalStock, canEdit, isAdmin, selectedStoreId, exhibicionMap, bodegaMap, canNotify, handleNotify, openProductDetails, alertingKey, notifiedKeys]);


  // Memoize filtered so the array reference is stable between renders that don't change
  // the filter state. Without this, every render creates a new array reference →
  // TanStack table re-renders de más.
  //
  // 2026-08-04: los chips y la categoría filtran en el SERVER (el dataset ya
  // llega filtrado y además COMBINA con la búsqueda — antes los early-returns
  // ignoraban el texto). Aquí solo queda el refinamiento client-side de
  // términos de 1 caracter, que no viajan al backend.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || serverSearch.trim().length >= 2) return products;
    return products.filter(p =>
      // Match por nombre, SKU o código de barras — el scanner USB teclea el
      // valor en este input y matcheamos contra los 3 campos.
      p.nombre.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      (p.barcode ?? '').toLowerCase().includes(q)
    );
  }, [products, search, serverSearch]);

  // ─── TanStack Table (lista mode) ─────────────────────────────────────────────
  // manualPagination: la tabla muestra la página que mandó el server tal cual;
  // pageCount viene del meta real (~14k / pageSize). El sort client-side sigue
  // aplicando sobre la página visible.
  const table = useReactTable({
    data: filtered,
    columns,
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    autoResetPageIndex: false,
    manualPagination: true,
    pageCount: showTopSellers ? 1 : serverLastPage,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  // ─── Manga / Tomos table ───────────────────────────────────────────────────
  const mangaColumns = useMemo(() => [
    mangaColumnHelper.accessor('name', {
      header: 'Serie',
      cell: info => {
        const m = info.row.original;
        return (
          <div className="flex items-center gap-3">
            {m.image_url ? (
              <img
                src={m.image_url}
                alt={m.name}
                className="shrink-0 w-10 h-10 rounded-xl object-cover"
                style={{ minWidth: 40, border: PRODUCT_THEME.borderSubtle }}
                onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
              />
            ) : (
              <div className="shrink-0 w-10 h-10 rounded-xl flex flex-col items-center justify-center" style={{ background: 'linear-gradient(135deg,#990000,#CC2200)', minWidth: 40 }}>
                {m.volume_number != null ? (
                  <>
                    <span style={{ fontSize: 7, fontWeight: 700, color: 'rgba(255,255,255,0.78)', lineHeight: 1 }}>VOL</span>
                    <span style={{ fontSize: 13, fontWeight: 900, color: '#fff', lineHeight: 1.1 }}>{m.volume_number}</span>
                  </>
                ) : (
                  <BookOpen size={14} color="rgba(255,255,255,0.7)" />
                )}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <p className="text-sm font-bold truncate max-w-[180px]" style={{ color: T.textPrimary }}>{info.getValue()}</p>
                {m.volume_number != null && (
                  <span
                    className="text-[9px] font-black px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      background: 'rgba(204,34,0,0.15)',
                      color: '#FF6644',
                      border: '1px solid rgba(204,34,0,0.3)',
                      letterSpacing: '0.04em',
                    }}
                  >
                    Vol. {m.volume_number}
                  </span>
                )}
              </div>
              {m.code && <p className="text-[10px] font-mono mt-0.5" style={{ color: T.textMuted }}>{m.code}</p>}
              {m.preloaded_at && <div className="mt-0.5"><PreloadedBadge item={m} /></div>}
            </div>
          </div>
        );
      },
    }),
    mangaColumnHelper.accessor('editorial', {
      header: 'Editorial',
      cell: info => <span className="text-xs" style={{ color: T.textSecondary }}>{info.getValue() ?? '—'}</span>,
    }),
    mangaColumnHelper.accessor('genre', {
      header: 'Género',
      cell: info => info.getValue()
        ? <span className="px-2.5 py-1 rounded-full text-[10px] font-black" style={{ background: 'rgba(204,34,0,0.1)', color: T.redBright }}>{info.getValue()}</span>
        : <span style={{ color: T.textMuted }}>—</span>,
    }),
    mangaColumnHelper.accessor('public_price', {
      header: 'Precio',
      cell: info => <span className="text-sm font-black" style={{ color: '#00CC66' }}>{fmt(info.getValue())}</span>,
    }),
    ...(canViewCost ? [mangaColumnHelper.accessor('cost', {
      header: 'Costo',
      cell: info => <span className="text-sm font-bold" style={{ color: T.textSecondary }}>{fmt(info.getValue())}</span>,
    })] : []),
    mangaColumnHelper.accessor('stock', {
      header: 'Stock',
      cell: info => {
        // No asignado a esta tienda (sin inventario) → badge ámbar.
        if (info.row.original.is_assigned === false) {
          return (
            <span className="text-[9px] font-black px-2 py-0.5 rounded-full whitespace-nowrap"
              style={{ color: '#F59E0B', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.3)' }}
              title="Sin inventario en esta tienda — agrégale stock">
              No asignado
            </span>
          );
        }
        const val = info.getValue();
        const empty = val <= 0;
        const low   = val > 0 && val <= 5;
        return (
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-black" style={{ color: empty ? T.redBright : low ? '#FFAA00' : T.textPrimary }}>{val}</span>
            {low  && <AlertTriangle size={11} color="#FFAA00" />}
            {empty && <AlertTriangle size={11} color={T.redBright} />}
          </div>
        );
      },
    }),
    mangaColumnHelper.accessor('active', {
      header: 'Estado',
      cell: info => {
        const active = info.getValue();
        return (
          <span className="px-2.5 py-1 rounded-full text-[10px] font-black" style={{ color: active ? '#00CC66' : T.textMuted, background: active ? 'rgba(0,180,90,0.15)' : PRODUCT_THEME.surfaceSoft }}>
            {active ? 'Activo' : 'Inactivo'}
          </span>
        );
      },
    }),
    mangaColumnHelper.display({
      id: 'acciones',
      header: '',
      cell: info => {
        const m = info.row.original;
        const stock = m.stock ?? 0;

        if (canEdit) {
          return (
            <div className="flex items-center gap-2 justify-end">
              {!isAdmin && (
                <button
                  onClick={e => { e.stopPropagation(); void handleNotify(m.id, stock, "manga", m.name); }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
                  style={notifiedKeys[`manga:${m.id}`]
                    ? { color: "#22c55e", border: "1px solid rgba(34,197,94,0.35)", background: "rgba(34,197,94,0.10)" }
                    : SECONDARY_BUTTON}
                  title="Notificar stock bajo"
                >
                  {alertingKey === `manga:${m.id}` ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
                  {notifiedKeys[`manga:${m.id}`] ? "Avisado" : "Avisar"}
                </button>
              )}
              <button
                onClick={e => { e.stopPropagation(); setStockModalProduct({ id: m.id, name: `${m.name}${m.volume_number != null ? ` Vol. ${m.volume_number}` : ""}`, kind: "manga" }); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all hover:bg-emerald-500/10 hover:text-emerald-300"
                style={m.is_assigned === false
                  ? { color: '#F59E0B', border: '1px solid rgba(245,158,11,0.35)', background: 'rgba(245,158,11,0.10)' }
                  : SECONDARY_BUTTON}
                title={m.is_assigned === false ? "Agregar stock a esta tienda" : "Editar stock por tienda"}
              >
                <Warehouse size={11} />
                {m.is_assigned === false ? "Agregar stock" : "Stock"}
              </button>
              <button
                onClick={e => { e.stopPropagation(); setEditingManga(m); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
                style={SECONDARY_BUTTON}
                title="Editar tomo"
              >
                <Pencil size={11} />
                Editar
              </button>
            </div>
          );
        }

        return (
          <div className="flex items-center gap-2 justify-end">
            <button
              onClick={e => { e.stopPropagation(); openMangaDetails(m); }}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
              style={SECONDARY_BUTTON}
            >
              Ver
            </button>
            {m.preloaded_at && (
              <button
                onClick={e => { e.stopPropagation(); setStockModalProduct({ id: m.id, name: `${m.name}${m.volume_number != null ? ` Vol. ${m.volume_number}` : ""}`, kind: "manga" }); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
                style={{ color: PRELOADED_COLOR, border: `1px solid ${PRELOADED_COLOR}55`, background: `${PRELOADED_COLOR}1a` }}
                title="Ya llegó: ponle existencias en tu tienda"
                data-testid="preloaded-stock"
              >
                <Warehouse size={11} />
                Stock
              </button>
            )}
            {canNotify && (
              <button
                onClick={e => { e.stopPropagation(); void handleNotify(m.id, stock, "manga", m.name); }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[10px] font-black transition-all"
                style={notifiedKeys[`manga:${m.id}`]
                  ? { color: "#22c55e", border: "1px solid rgba(34,197,94,0.35)", background: "rgba(34,197,94,0.10)" }
                  : SECONDARY_BUTTON}
              >
                {alertingKey === `manga:${m.id}` ? <Loader2 size={11} className="animate-spin" /> : <AlertTriangle size={11} />}
                {notifiedKeys[`manga:${m.id}`] ? "Avisado" : "Avisar"}
              </button>
            )}
          </div>
        );
      },
    }),
  ], [canViewCost, canEdit, isAdmin, canNotify, handleNotify, openMangaDetails, alertingKey, notifiedKeys]);

  // 2026-10-12: los chips (Por agotarse / Agotados / Sin categoría) y la
  // búsqueda filtran en el SERVER — `mangas` ya es la página filtrada y el
  // total viene aparte. Aquí NO se vuelve a filtrar: antes se re-filtraba la
  // respuesta por nombre/editorial/género/código y un tomo encontrado por SKU
  // desaparecía si además tenía código de barras, y cualquier filtro local
  // deja el contador («N tomos») sin cuadrar con las filas.
  //
  // manualPagination: la tabla pinta la página que mandó el server tal cual;
  // pageCount viene del total real. El sort por columna sigue siendo sobre la
  // página visible (igual que en Productos).
  const mangaTable = useReactTable({
    data: mangas,
    columns: mangaColumns,
    state: { sorting: mangaSorting, pagination: mangaPagination },
    onSortingChange: setMangaSorting,
    onPaginationChange: setMangaPagination,
    autoResetPageIndex: false,
    manualPagination: true,
    pageCount: mangaLastPage,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  // ── Footer de paginación SERVER-SIDE — compartido por Tabla y Cuadrícula.
  // "Mostrando X–Y de N" usa el total real del meta (~14k), no lo cargado.
  const paginationFooter = (
    <TablePaginationFooter
      label={showTopSellers
        ? `Top ${filtered.length} más vendidos (últimos 30 días)`
        : paginationRangeLabel({
            pageIndex: pagination.pageIndex,
            pageSize: pagination.pageSize,
            rowsOnPage: filtered.length,
            total: totalProducts,
            pageCount: table.getPageCount(),
          })}
      isFetching={productsQuery.isFetching}
      pageIndex={pagination.pageIndex}
      pageCount={table.getPageCount()}
      pageSize={pagination.pageSize}
      onPageChange={pageIndex => setPagination(p => ({ ...p, pageIndex }))}
      // Cambiar el tamaño regresa a la página 1 — el índice viejo puede
      // quedar fuera de rango con el tamaño nuevo (server-side).
      onPageSizeChange={pageSize => setPagination({ pageIndex: 0, pageSize })}
    />
  );

  // Tabla de tomos vacía: distingue búsqueda, chip sin resultados y catálogo vacío.
  const mangaChipLabel = (showLowStock || showOutStock || showNoCategory || activeFilter === 'preloaded') && activeFilter
    ? FILTER_META[activeFilter].label
    : null;
  // Un error de red NO es "no hay tomos": con el chip «Agotados» eso le
  // aseguraría al gerente que nada está agotado.
  const mangaEmptyMessage = mangasQuery.isError
    ? 'No se pudieron cargar los tomos. Pulsa «Actualizar» para reintentar.'
    : mangaServerTerm
      ? 'Sin resultados para esa búsqueda.'
      : mangaChipLabel
        ? `No hay tomos en «${mangaChipLabel}».`
        : 'No hay tomos registrados aún.';

  // Mismo pie para Tomos, con el total real de GET /mangas.
  const mangaPaginationFooter = (
    <TablePaginationFooter
      label={paginationRangeLabel({
        pageIndex: mangaPagination.pageIndex,
        pageSize: mangaPagination.pageSize,
        rowsOnPage: mangas.length,
        total: totalMangas,
        pageCount: mangaLastPage,
      })}
      isFetching={mangasQuery.isFetching}
      pageIndex={mangaPagination.pageIndex}
      pageCount={mangaLastPage}
      pageSize={mangaPagination.pageSize}
      onPageChange={pageIndex => setMangaPagination(p => ({ ...p, pageIndex }))}
      onPageSizeChange={pageSize => setMangaPagination({ pageIndex: 0, pageSize })}
    />
  );

  if (loading) {
    return <ProductsSkeleton viewMode={viewMode} bgGrad={T.bgGrad} />;
  }

  return (
    <div className="min-h-screen p-6 md:p-8" style={{ background: T.bgGrad }}>
      {apiError !== null && (
        <div className="mb-4 px-4 py-3 rounded-lg bg-red-900/60 border border-red-500/40 text-red-300 text-sm font-medium">
          Error al cargar productos: {apiError}
        </div>
      )}
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-black tracking-tight" style={{ color: T.textPrimary }}>
              Almacén <span style={{ color: T.redBright }}>Tadaima</span>
            </h1>
            <div className="flex p-1 rounded-xl ml-2 shadow-inner" style={{ background: PRODUCT_THEME.surfaceStrong, border: PRODUCT_THEME.borderSubtle }}>
              <span className={`px-3 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider ${canManage ? 'bg-red-600 text-white shadow-lg' : ''}`} style={!canManage ? { color: T.textMuted } : undefined}>
                {canManage ? (isGerente ? "Gerente" : "Admin") : "Almacén"}
              </span>
            </div>
          </div>
          <p className="text-sm mt-1" style={{ color: T.textSecondary }}>Gestión multi-ubicación y catálogo avanzado</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* "Productos sin Costo" SIEMPRE visible y FUERA del dropdown (Joel
              2026-08-04): es la métrica que el equipo persigue mientras captura
              los costos del import Macro. Contador REAL de /products/stats —
              antes contaba solo los ~100 cargados (decía 84 y son ~13.9k). */}
          {canViewCost && pageSection === 'productos' && (() => {
            const noCostCount = stats?.sin_costo;
            const statsLoading = noCostCount === undefined && statsQuery.isPending;
            const hasMissingCost = (noCostCount ?? 0) > 0;
            return (
              <button
                onClick={() => { if (hasMissingCost) setShowMissingCost(true); }}
                disabled={!hasMissingCost}
                className="flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-black transition-all hover:scale-[1.02] active:scale-95 shrink-0"
                style={{
                  background: hasMissingCost ? "rgba(239,68,68,0.10)" : "var(--td-card-bg)",
                  border: `1px solid ${hasMissingCost ? "rgba(239,68,68,0.4)" : "var(--td-card-border)"}`,
                  color: hasMissingCost ? "#EF4444" : T.textMuted,
                  cursor: hasMissingCost ? "pointer" : "default",
                  opacity: hasMissingCost || statsLoading ? 1 : 0.55,
                }}
                title={hasMissingCost
                  ? "Productos sin costo real registrado (catálogo completo) — clic para capturarlos"
                  : "Todos los productos tienen costo real"}
              >
                <DollarSign size={13} />
                Productos sin Costo
                <span
                  className="px-1.5 py-0.5 rounded-full text-[10px] font-black"
                  style={{
                    background: hasMissingCost ? "#EF4444" : "var(--td-input-bg)",
                    color: hasMissingCost ? "#fff" : T.textMuted,
                  }}
                >{statsLoading ? "…" : (noCostCount ?? 0).toLocaleString("es-MX")}</span>
              </button>
            );
          })()}

          {/* Los demás filtros viven en el dropdown (la fila de 8 chips se
              amontonaba). Contadores reales de stats; en el tab Tomos cuentan
              tomos (stats con type=manga). */}
          {/* Filtro de categoría — solo en tab Productos (tomos no lo usan) */}
          {pageSection === 'productos' && (() => {
            const allCategories = categoriesData ?? [];
            const selectedCat = allCategories.find(c => c.id === selectedCategoryId);
            const filtered = allCategories.filter(c =>
              c.name.toLowerCase().includes(categorySearch.toLowerCase())
            );
            return (
              <div className="relative shrink-0">
                {selectedCat ? (
                  <button
                    onClick={() => { setSelectedCategoryId(null); setCategorySearch(""); }}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-2xl text-xs font-black transition-all hover:scale-[1.02] active:scale-95"
                    style={{
                      background: "rgba(139,92,246,0.12)",
                      border: "1px solid rgba(139,92,246,0.4)",
                      color: "#A78BFA",
                    }}
                  >
                    <BookOpen size={12} />
                    {selectedCat.name}
                    <X size={11} />
                  </button>
                ) : (
                  <div className="relative" ref={categoryDropdownRef}>
                    <input
                      type="text"
                      placeholder="Categoría…"
                      value={categorySearch}
                      onFocus={() => setCategoryDropdownOpen(true)}
                      onChange={e => { setCategorySearch(e.target.value); setCategoryDropdownOpen(true); }}
                      className="pl-3 pr-8 py-2 rounded-2xl text-xs font-semibold outline-none w-32 transition-all"
                      style={{
                        background: "var(--td-input-bg)",
                        border: "1px solid var(--td-input-border)",
                        color: T.textPrimary,
                      }}
                    />
                    <BookOpen size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: T.textMuted }} />
                    {categoryDropdownOpen && (
                      <div
                        className="absolute left-0 top-full mt-1 z-50 rounded-xl overflow-hidden shadow-xl min-w-[180px] max-h-52 overflow-y-auto"
                        style={{ background: "var(--td-panel-bg)", border: "1px solid var(--td-panel-border)" }}
                      >
                        {filtered.length === 0 ? (
                          <p className="px-3 py-3 text-xs" style={{ color: T.textMuted }}>Sin resultados</p>
                        ) : filtered.map(cat => (
                          <button
                            key={cat.id}
                            onClick={() => { setSelectedCategoryId(cat.id); setCategorySearch(""); setCategoryDropdownOpen(false); }}
                            className="w-full text-left px-3 py-2 text-xs font-semibold hover:bg-white/5 transition-colors"
                            style={{ color: T.textPrimary }}
                          >
                            {cat.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          <FilterDropdown
            activeFilter={activeFilter}
            onSelect={f => { setActiveFilter(f); if (f !== 'low_stock') setSelectedForWhatsapp([]); }}
            isProductos={pageSection === 'productos'}
            canViewCost={canViewCost}
            counts={{
              low: stats?.por_agotarse ?? null,
              out: stats?.agotados ?? null,
              promos: stats?.con_promo ?? null,
              noCategory: stats?.sin_categoria ?? null,
              preloaded: stats?.precargados ?? null,
            }}
            storeName={selectedStoreId ? (stores.find(s => s.id === selectedStoreId)?.name ?? null) : null}
          />

          {pageSection === 'productos' && (
            <SortDropdown sortBy={sortBy} onSelect={setSortBy} disabled={showTopSellers} />
          )}

          {/* Valor invertido = Σ costo × stock del catálogo COMPLETO (stats). */}
          {canViewCost && pageSection === 'productos' && (
            <div className="flex flex-col items-end shrink-0">
              <p className="text-[9px] font-black uppercase tracking-wider" style={{ color: T.textMuted }}>Valor invertido</p>
              <p className="text-sm font-black" style={{ color: "#00CC66" }}>
                {stats?.valor_invertido !== undefined ? fmt(stats.valor_invertido) : "…"}
              </p>
            </div>
          )}
          <button
            onClick={handleCreateNew}
            data-tour="products-new"
            className="flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold transition-all hover:scale-[1.02] active:scale-95 shadow-xl shadow-red-500/20 shrink-0"
            style={T.btnRed}
          >
            <Plus size={16} />
            Alta de Producto
          </button>
        </div>
      </div>

      {/* Page section tabs: Productos | Tomos + store filter */}
      <div className="flex items-center gap-2 mb-5">
        {([
          { id: 'productos' as const, label: 'Productos', icon: Package },
          { id: 'tomos' as const,    label: 'Tomos / Manga Nacional', icon: BookOpen },
        ]).map(s => (
          <button
            key={s.id}
            onClick={() => {
              setPageSection(s.id);
              if (s.id === 'tomos' && mangas.length === 0) void invalidateMangas();
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-2xl text-sm font-bold transition-all"
            style={pageSection === s.id ? T.chipActive : { ...T.glassMd, color: T.textMuted }}
          >
            <s.icon size={15} />
            {s.label}
          </button>
        ))}
        {isAdmin && stores.length > 0 && (
          <select
            value={selectedStoreId ?? ''}
            onChange={e => setSelectedStoreId(e.target.value ? Number(e.target.value) : null)}
            className="ml-auto px-4 py-2.5 rounded-2xl text-sm font-bold outline-none shrink-0 transition-all focus:ring-1 focus:ring-red-500/30"
            style={{ ...T.input, minWidth: '160px' }}
          >
            <option value="">Todas las tiendas</option>
            {stores.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}
      </div>

      {pageSection === 'productos' && <>
      {/* Search + view toggle. Input scanner-ready: auto-focus al entrar, Enter
          limpia para preparar el siguiente escaneo, match contra nombre/SKU/barcode. */}
      <div className="flex flex-col md:flex-row items-center gap-4 mb-4">
        <div className="relative flex-1 w-full">
          <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: T.textMuted }} />
          <input
            type="text"
            data-tour="products-search"
            placeholder="Escanea o busca · nombre, SKU o código de barras"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={e => {
              // Enter del scanner: NO borrar (antes se vaciaba el input y daba
              // sensación de "regresa todos"). Flush inmediato del debounce (el
              // scanner teclea + Enter en <300ms, no espera). El toast "no se
              // encontró" solo cuando el SERVER ya respondió para este término
              // — antes se disparaba en falso mientras llegaba el resultado.
              // Limpieza explícita: tecla Escape o botón ✕.
              if (e.key === "Enter") {
                const term = search.trim();
                setServerSearch(term);
                if (term && filtered.length === 0 && serverSearch === term && !productsQuery.isFetching) {
                  toast.warning(`No se encontró "${term}"`);
                }
              }
              if (e.key === "Escape") setSearch("");
            }}
            autoFocus
            className="w-full pl-11 pr-4 py-3 rounded-2xl text-sm outline-none transition-all focus:ring-1 focus:ring-red-500/30 shadow-inner"
            style={T.input}
          />
        </div>
        <div className="flex p-1 rounded-2xl shrink-0" style={{ background: PRODUCT_THEME.surfaceMuted, border: PRODUCT_THEME.borderSubtle }}>
          {(["list", "grid"] as const).map((mode) => (
            <button
              key={mode}
              onClick={() => handleViewMode(mode)}
              className="px-5 py-2 rounded-xl text-xs font-bold transition-all"
              style={viewMode === mode ? T.chipActive : { color: T.textMuted }}
            >
              {mode === "list" ? "Tabla" : "Cuadrícula"}
            </button>
          ))}
        </div>
      </div>

      {/* Result label + active filter chip */}
      <div className="flex items-center gap-3 mb-4">
        <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: T.textMuted }}>
          {/* Total REAL del server para el filtro activo (meta.total) — ya no
              el largo de la página cargada. */}
          {showTopSellers
            ? `Top 50 Más Vendidos`
            : `${totalProducts.toLocaleString("es-MX")} ${showOutStock ? "Agotados" : showLowStock ? "Por Agotarse" : showPromos ? "Con Promo" : showNoCategory ? "Sin Categoría" : "Productos"}`}
        </p>
        {selectedStoreId && (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider border" style={{ background: 'rgba(204,34,0,0.08)', border: '1px solid rgba(204,34,0,0.2)', color: T.redBright }}>
            {stores.find(s => s.id === selectedStoreId)?.name ?? 'Tienda'}
          </div>
        )}
        {activeFilter !== null && (
          <div className="flex items-center gap-3">
            <button
              // Un solo estado → apaga CUALQUIER filtro (el viejo botón olvidaba Promos).
              onClick={() => { setActiveFilter(null); setSelectedForWhatsapp([]); }}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-wider bg-red-500/10 text-red-500 hover:bg-red-500/20 transition-all border border-red-500/20"
            >
              <X size={10} /> Quitar Filtro
            </button>
            {showLowStock && selectedForWhatsapp.length > 0 && (
              <button
                onClick={sendWhatsappReport}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-green-500 text-white hover:bg-green-600 transition-all shadow-lg shadow-green-500/20"
              >
                <MessageCircle size={12} /> WhatsApp ({selectedForWhatsapp.length})
              </button>
            )}
          </div>
        )}
      </div>

      {viewMode === "grid" ? (<>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-6">
          {filtered.map((p) => {
            const totalStock = getTotalStock(p.id);
            const totalComprometido = 0; // committed stock not available from inventory API yet
            const disponible = totalStock - totalComprometido;
            const priceRows = [
              { level: "a", price: p.precioA },
              { level: "b", price: p.precioB },
              { level: "c", price: p.precioC },
              { level: "d", price: p.precioD },
              { level: "e", price: p.precioE },
            ].filter((row): row is { level: "a" | "b" | "c" | "d" | "e"; price: number } => Number(row.price) > 0);
            const priceCount = priceRows.length;
            const lowStock = disponible > 0 && disponible <= 10 && !p.esUnico;
            const unicoLow = disponible > 0 && disponible <= 10 && p.esUnico;

            return (
              <div
                key={p.id}
                onClick={() => {
                  if (showLowStock) return handleToggleWhatsappSelection(p.id);
                  if (canEdit) return handleEdit(p);
                  return openProductDetails(p);
                }}
                className={`group relative rounded-[32px] overflow-hidden transition-all hover:translate-y-[-6px] cursor-pointer ${p.desactivado ? 'grayscale opacity-60' : ''} ${showLowStock && selectedForWhatsapp.includes(p.id) ? 'ring-4 ring-green-500' : ''}`}
                style={T.glassMd}
              >
                {/* Botón Stock — flotante, solo visible en hover. Detiene propagación
                    para que no abra el modal de edición completo. */}
                {canEdit && !showLowStock && (
                  <button
                    onClick={e => { e.stopPropagation(); setStockModalProduct({ id: p.id, name: p.nombre }); }}
                    className={`absolute bottom-2 left-2 z-20 flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${p.isAssigned === false ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}
                    style={p.isAssigned === false
                      ? { background: "rgba(245,158,11,0.9)", color: "#fff", border: "1px solid rgba(245,158,11,0.5)" }
                      : { background: "rgba(16,185,129,0.85)", color: "#fff", border: "1px solid rgba(16,185,129,0.4)" }}
                    title={p.isAssigned === false ? "Agregar stock a esta tienda" : "Editar stock por tienda"}
                  >
                    <Warehouse size={11} />
                    {p.isAssigned === false ? "Agregar stock" : "Stock"}
                  </button>
                )}
                {p.imagen ? (
                  /* ── Con imagen ── */
                  <>
                    <div className="aspect-square relative overflow-hidden bg-black/20">
                      <img
                        src={p.imagen}
                        alt={p.nombre}
                        className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-110"
                        onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-transparent opacity-60" />
                      <div className="absolute top-2 left-2 flex flex-col items-start gap-1 z-10">
                        {p.soloEfectivo && <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#D97706] text-white">Solo Efectivo</span>}
                      </div>
                      <div className="absolute top-2 right-2 flex flex-col items-end gap-1 z-10">
                        {p.isAssigned === false ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black text-white" style={{ background: 'rgba(245,158,11,0.9)' }}>No asignado</span>
                        ) : (<>
                          {disponible > 0 && (
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black text-white ${lowStock ? 'bg-red-600/90' : unicoLow ? 'bg-[#D97706]' : 'bg-black/65 backdrop-blur-md'}`}>
                              {disponible} disp.
                            </span>
                          )}
                          {unicoLow && <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#D97706]/80 text-white">único</span>}
                          {disponible <= 0 && !p.esUnico && <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-600/90 text-white">Sin Stock</span>}
                        </>)}
                      </div>
                    </div>
                    <div className="p-4 pt-3 flex flex-col gap-3">
                      <SkuLabel sku={p.sku} className="text-[10px] font-black uppercase tracking-widest mb-1" style={{ color: T.textMuted }} />
                      {p.preloadedAt && <PreloadedBadge compact item={{ preloaded_at: p.preloadedAt, preloaded_by_name: p.preloadedByName ?? null }} />}
                      <h3 className="font-black text-base leading-snug line-clamp-2 min-h-[2.75rem]" style={{ color: T.textPrimary }}>{p.nombre}</h3>
                      <div className="flex flex-col gap-2">
                        {priceRows.map(({ level, price }) => {
                          const rgb = PRICE_LEVEL_RGB[level];
                          return (
                            <div
                              key={`${p.id}-${level}`}
                              className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5"
                              style={{
                                background: `rgba(${rgb},0.10)`,
                                border: `1px solid rgba(${rgb},0.30)`,
                              }}
                            >
                              <span
                                className="text-[11px] font-black uppercase tracking-[0.14em]"
                                style={{ color: `rgba(${rgb},0.92)` }}
                              >
                                {PRICE_LEVEL_LABELS[level]}
                              </span>
                              <span className="text-[1.9rem] leading-none font-black tabular-nums" style={{ color: PRICE_LEVEL_COLORS[level] }}>
                                {fmt(price)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <div className="flex items-center justify-between pt-3" style={{ borderTop: PRODUCT_THEME.borderSubtle }}>
                        <div className="flex flex-wrap gap-1.5">
                          {priceCount > 1 && <span className="px-2 py-0.5 rounded-full text-[10px] font-black" style={{ border: PRODUCT_THEME.borderSubtle, color: T.textMuted, background: PRODUCT_THEME.surfaceSoft }}>{priceCount} precios</span>}
                          {p.categoria && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold truncate max-w-[120px]" style={{ border: PRODUCT_THEME.borderSubtle, color: T.textSecondary, background: PRODUCT_THEME.surfaceSoft }}>{p.categoria}</span>}
                        </div>
                        <div className="px-3 py-1 rounded-full text-[11px] font-black" style={{ background: lowStock ? T.redBright : unicoLow ? '#D97706' : "rgba(30,120,60,0.8)", color: "#fff" }}>{disponible} disp.</div>
                      </div>
                    </div>
                  </>
                ) : (
                  /* ── Sin imagen — layout compacto ── */
                  <div className="p-4 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <SkuLabel sku={p.sku} className="text-[10px] font-black uppercase tracking-widest mb-0.5" style={{ color: T.textMuted }} />
                        {p.preloadedAt && <PreloadedBadge compact item={{ preloaded_at: p.preloadedAt, preloaded_by_name: p.preloadedByName ?? null }} />}
                        <h3 className="font-black text-base leading-snug line-clamp-3" style={{ color: T.textPrimary }}>{p.nombre}</h3>
                      </div>
                      <div className="flex flex-col items-end gap-0.5 shrink-0">
                        <div className="px-2.5 py-1 rounded-full text-[10px] font-black" style={{ background: p.isAssigned === false ? "rgba(245,158,11,0.9)" : disponible <= 0 ? T.redBright : lowStock ? T.redBright : unicoLow ? "#D97706" : "rgba(30,120,60,0.8)", color: "#fff" }}>
                          {p.isAssigned === false ? "No asignado" : disponible <= 0 ? "Sin stock" : `${disponible} disp.`}
                        </div>
                        {unicoLow && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full" style={{ color: '#FFAA00', background: 'rgba(255,170,0,0.12)', border: '1px solid rgba(255,170,0,0.25)' }}>único</span>}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {p.soloEfectivo && <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-[#D97706]/20 text-[#D97706]">Solo Efectivo</span>}
                      {priceCount > 1 && <span className="px-2 py-0.5 rounded-full text-[10px] font-black" style={{ border: PRODUCT_THEME.borderSubtle, color: T.textMuted, background: PRODUCT_THEME.surfaceSoft }}>{priceCount} precios</span>}
                    </div>
                    <div className="flex flex-col gap-2">
                      {priceRows.map(({ level, price }) => {
                        const rgb = PRICE_LEVEL_RGB[level];
                        return (
                          <div
                            key={`${p.id}-${level}`}
                            className="flex items-center justify-between gap-3 rounded-2xl px-3 py-2.5"
                            style={{
                              background: `rgba(${rgb},0.10)`,
                              border: `1px solid rgba(${rgb},0.30)`,
                            }}
                          >
                            <span
                              className="text-[11px] font-black uppercase tracking-[0.14em]"
                              style={{ color: `rgba(${rgb},0.92)` }}
                            >
                              {PRICE_LEVEL_LABELS[level]}
                            </span>
                            <span className="text-[1.55rem] leading-none font-black tabular-nums" style={{ color: PRICE_LEVEL_COLORS[level] }}>
                              {fmt(price)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between pt-2" style={{ borderTop: PRODUCT_THEME.borderSubtle }}>
                      {p.categoria ? <span className="text-[10px] font-bold truncate max-w-[120px]" style={{ color: T.textMuted }}>{p.categoria}</span> : <span />}
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em]" style={{ color: T.textMuted }}>
                        {priceCount === 1 ? "1 precio" : `${priceCount} precios`}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {/* La Cuadrícula también pagina (server-side) — mismo footer que la tabla. */}
        <div className="mt-4 rounded-[24px] overflow-hidden" style={T.glassMd}>
          {paginationFooter}
        </div>
      </>) : (
        <div className="rounded-[32px] overflow-hidden shadow-2xl flex flex-col" style={T.glass}>
          {/* ── Table con sticky header. maxHeight calc para que el body
              scrollee dentro del card sin empujar paginación abajo. ── */}
          <div className="overflow-auto" style={{ maxHeight: "calc(100vh - 320px)" }}>
            <table className="w-full text-left border-collapse">
              <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
                {table.getHeaderGroups().map(headerGroup => (
                  <tr key={headerGroup.id} style={{ borderBottom: PRODUCT_THEME.borderSubtle, background: PRODUCT_THEME.tableHead }}>
                    {headerGroup.headers.map(header => (
                      <th
                        key={header.id}
                        className="px-6 py-5 text-[10px] font-black uppercase tracking-widest select-none whitespace-nowrap"
                        style={{
                          color: header.column.getIsSorted() ? T.textPrimary : T.textMuted,
                          cursor: header.column.getCanSort() ? 'pointer' : 'default',
                          background: PRODUCT_THEME.tableHead,
                        }}
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <div className="flex items-center gap-1.5">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {header.column.getCanSort() && <SortIndicator sorted={header.column.getIsSorted()} />}
                        </div>
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length} className="px-6 py-16 text-center text-sm" style={{ color: T.textMuted }}>
                      {productsQuery.isFetching ? (
                        <span className="inline-flex items-center gap-2">
                          <Loader2 size={14} className="animate-spin" />
                          Actualizando catálogo…
                        </span>
                      ) : (
                        'No hay productos que coincidan con el filtro.'
                      )}
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map(row => (
                    <tr
                      key={row.id}
                      onClick={canEdit ? () => handleEdit(row.original) : () => openProductDetails(row.original)}
                      className="group transition-colors cursor-pointer"
                      style={{ borderBottom: PRODUCT_THEME.borderSubtle }}
                    >
                      {row.getVisibleCells().map(cell => (
                        <td key={cell.id} className="px-6 py-4">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* ── Pagination (server-side, compartida con Cuadrícula) ── */}
          {paginationFooter}
        </div>
      )}

      {deleteTarget && (
        <DeleteProductModal
          kind="product"
          isAdmin={isAdmin}
          product={{ id: deleteTarget.id, name: deleteTarget.nombre, sku: deleteTarget.sku || null }}
          onClose={() => setDeleteTarget(null)}
          onDeleted={(mode) => {
            void invalidateProducts();
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
            setIsModalOpen(false);
            setEditingProduct(undefined);
            setDeleteTarget(null);
            toast.success(mode === "force"
              ? 'Producto y sus apartados eliminados. Las ventas quedan en el historial.'
              : 'Producto eliminado. Sus ventas quedan en el historial y reportes.');
            void refreshProductCount();
          }}
        />
      )}

      </>}

      {/* ── Tomos / Manga section ──────────────────────────────────────── */}
      {pageSection === 'tomos' && (
        <>
          {/* Tomos header row */}
          <div className="flex items-center justify-between mb-4">
            {/* Total REAL del servidor (con chip/búsqueda/tienda aplicados), no las filas cargadas. */}
            <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: T.textMuted }}>
              {mangasQuery.isError && !mangasQuery.data
                ? 'Tomos sin cargar'
                : `${totalMangas.toLocaleString("es-MX")} tomo${totalMangas !== 1 ? 's' : ''}`}
            </p>
            {canEdit && (
              <button
                onClick={() => setShowMangaModal(true)}
                className="flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-bold transition-all hover:scale-[1.02] active:scale-95 shadow-xl shadow-red-500/20"
                style={T.btnRed}
              >
                <Plus size={15} />
                Alta de Tomos
              </button>
            )}
          </div>

          {/* Search bar — scanner-ready: enfoca al entrar y Enter limpia para
              el siguiente escaneo. Match contra serie/editorial/género/ISBN/barcode. */}
          <div className="flex flex-col md:flex-row items-center gap-4 mb-4">
            <div className="relative flex-1 w-full">
              <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: T.textMuted }} />
              <input
                type="text"
                placeholder="Escanea o busca · serie, editorial, género, ISBN"
                value={mangaSearch}
                onChange={e => setMangaSearch(e.target.value)}
                onKeyDown={e => {
                  // Enter NO borra (antes vaciaba y daba sensación de "regresa
                  // todos"). Flush del debounce server-side; el toast solo
                  // cuando el server ya respondió para este término.
                  if (e.key === "Enter") {
                    const term = mangaSearch.trim();
                    setServerMangaSearch(term);
                    if (term && mangas.length === 0 && serverMangaSearch === term && !mangasQuery.isFetching) {
                      toast.warning(`No se encontró "${term}"`);
                    }
                  }
                  if (e.key === "Escape") setMangaSearch("");
                }}
                autoFocus
                className="w-full pl-11 pr-4 py-3 rounded-2xl text-sm outline-none transition-all focus:ring-1 focus:ring-red-500/30 shadow-inner"
                style={T.input}
              />
            </div>
          </div>

          {mangasLoading ? (
            <div className="flex items-center justify-center py-16 gap-3">
              <Loader2 size={20} className="animate-spin" style={{ color: T.redBright }} />
              <span className="text-sm" style={{ color: T.textMuted }}>Cargando tomos…</span>
            </div>
          ) : (
            <div className="rounded-[32px] overflow-hidden shadow-2xl flex flex-col" style={T.glass}>
              <div className="overflow-auto" style={{ maxHeight: "calc(100vh - 320px)" }}>
                <table className="w-full text-left border-collapse">
                  <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
                    {mangaTable.getHeaderGroups().map(hg => (
                      <tr key={hg.id} style={{ borderBottom: PRODUCT_THEME.borderSubtle, background: PRODUCT_THEME.tableHead }}>
                        {hg.headers.map(header => (
                          <th
                            key={header.id}
                            className="px-6 py-5 text-[10px] font-black uppercase tracking-widest select-none whitespace-nowrap"
                            style={{ color: header.column.getIsSorted() ? T.textPrimary : T.textMuted, cursor: header.column.getCanSort() ? 'pointer' : 'default', background: PRODUCT_THEME.tableHead }}
                            onClick={header.column.getToggleSortingHandler()}
                          >
                            <div className="flex items-center gap-1.5">
                              {flexRender(header.column.columnDef.header, header.getContext())}
                              {header.column.getCanSort() && <SortIndicator sorted={header.column.getIsSorted()} />}
                            </div>
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {mangaTable.getRowModel().rows.length === 0 ? (
                      <tr>
                        <td colSpan={mangaColumns.length} className="px-6 py-16 text-center text-sm" style={{ color: T.textMuted }}>
                          {mangasQuery.isFetching ? (
                            <span className="inline-flex items-center gap-2">
                              <Loader2 size={14} className="animate-spin" />
                              Actualizando tomos…
                            </span>
                          ) : mangaEmptyMessage}
                        </td>
                      </tr>
                    ) : (
                      mangaTable.getRowModel().rows.map(row => (
                        <tr
                          key={row.id}
                          className="group transition-colors cursor-pointer"
                          style={{ borderBottom: PRODUCT_THEME.borderSubtle }}
                          onClick={() => canEdit ? setEditingManga(row.original) : openMangaDetails(row.original)}
                        >
                          {row.getVisibleCells().map(cell => (
                            <td key={cell.id} className="px-6 py-4">
                              {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </td>
                          ))}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {mangaPaginationFooter}
            </div>
          )}
        </>
      )}

      {showTypeSelector && (
        <ProductTypeSelectorModal
          onClose={() => setShowTypeSelector(false)}
          onSelectNormal={() => {
            setShowTypeSelector(false);
            setEditingProduct(undefined);
            setIsModalOpen(true);
          }}
          onSelectManga={() => {
            setShowTypeSelector(false);
            setShowMangaModal(true);
          }}
        />
      )}

      {isModalOpen && (
        <ProductModal
          isAdmin={isAdmin}
          canViewCost={canViewCost}
          canManage={canManage}
          canDelete={canDelete}
          onClose={() => { setIsModalOpen(false); setEditingProduct(undefined); }}
          key={editingProduct?.id ?? 'new'}
          onSave={handleSaveProduct}
          onOpenExisting={(p) => setEditingProduct(apiProductToProducto(p))}
          onOpenExistingManga={(p) => { void openExistingManga(p); }}
          onOpenStock={openExistingMangaStock}
          stacked={showMangaModal}
          onDelete={(p) => setDeleteTarget(p)}
          {...(editingProduct !== undefined ? { product: editingProduct } : {})}
          proveedores={proveedores}
          onAddProveedor={(p) => { void handleAddProveedor(p); }}
          locations={locations}
        />
      )}

      {viewingProduct && (
        <ProductDetailModal
          product={viewingProduct}
          stock={getTotalStock(viewingProduct.id)}
          storeLabel={storeLabel}
          canViewCost={canViewCost}
          highlightStoreId={user?.store_id}
          onClose={() => setViewingProduct(null)}
          canNotify={canNotify}
          sending={alertingKey === `product:${viewingProduct.id}`}
          notified={!!notifiedKeys[`product:${viewingProduct.id}`]}
          onNotify={() => void handleNotify(viewingProduct.id, getTotalStock(viewingProduct.id), "product", viewingProduct.nombre)}
        />
      )}

      {showMangaModal && (
        <MangaBatchModal
          onClose={() => setShowMangaModal(false)}
          onSuccess={() => {
            // Post-unificación: los mangas viven en `products` con type='manga'.
            // Invalidamos AMBOS caches: el legacy de mangas (tab Tomos) y el de
            // products (Caja/scan/catálogo lo necesitan para ver el manga nuevo).
            void invalidateMangas();
            void invalidateProducts();
            toast.success('Tomos registrados correctamente');
            setPageSection('tomos');
          }}
          locations={locations}
          canViewCost={canViewCost}
          canManage={canManage}
          onOpenExistingManga={(p) => { void openExistingManga(p); }}
          onOpenStock={openExistingMangaStock}
          onOpenExistingProduct={openExistingProduct}
        />
      )}

      {viewingManga && (
        <MangaDetailModal
          manga={viewingManga}
          storeLabel={storeLabel}
          canViewCost={canViewCost}
          highlightStoreId={user?.store_id}
          onClose={() => setViewingManga(null)}
          canNotify={canNotify}
          sending={alertingKey === `manga:${viewingManga.id}`}
          notified={!!notifiedKeys[`manga:${viewingManga.id}`]}
          onNotify={() => void handleNotify(viewingManga.id, viewingManga.stock ?? 0, "manga", viewingManga.name)}
        />
      )}

      {editingManga && (
        <MangaEditModal
          manga={editingManga}
          key={editingManga.id}
          stacked={showMangaModal || isModalOpen}
          canDelete={canDelete}
          onClose={() => setEditingManga(null)}
          onSuccess={_updated => {
            void invalidateMangas();
            void invalidateProducts();
            setEditingManga(null);
            toast.success('Tomo actualizado.');
          }}
          onDeleted={() => {
            void invalidateMangas();
            void invalidateProducts();
            void queryClient.invalidateQueries({ queryKey: queryKeys.inventory.all });
            setEditingManga(null);
            toast.success('Tomo eliminado.');
          }}
          canViewCost={canViewCost}
          isAdmin={isAdmin}
          locations={locations}
        />
      )}

      {/* Modal rápido de stock por tienda (productos o tomos/mangas). */}
      {stockModalProduct && (
        <QuickStockModal
          productId={stockModalProduct.id}
          productName={stockModalProduct.name}
          kind={stockModalProduct.kind ?? "product"}
          onClose={() => setStockModalProduct(null)}
        />
      )}

      {/* Server-fed (2026-08-04): el modal pide los sin-costo al backend por
          lotes de 50 con su propia búsqueda — alcanza los ~13.9k del catálogo,
          no solo la página cargada de la tabla. */}
      {showMissingCost && canViewCost && (
        <MissingCostModal
          storeId={selectedStoreId}
          isAdmin={isAdmin}
          stores={stores}
          canEdit={canEdit}
          fmt={fmt}
          onClose={() => setShowMissingCost(false)}
        />
      )}

    </div>
  );
}
