import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import {
  Search, ShoppingBag, X, Plus, Minus, Check, SlidersHorizontal,
  ScanLine, Zap, Loader2, Settings2, Smartphone,
  AlertTriangle, ArrowLeftRight, Maximize2, Minimize2, Rows3, LayoutGrid,
  Tag, Gift, ChevronDown, ChevronUp, ChevronRight, ChevronLeft, ArrowLeft, CreditCard, DollarSign,
  Users, UserPlus, User, Phone, AlertCircle,
  Mail,
  TriangleAlert, PackageX, Bookmark, Calendar, PackageCheck, ClipboardList, Banknote,
  Truck, CheckCircle2, Printer, History, RefreshCw, RotateCcw,
  Trash2, XCircle, Clock, Bell, Scissors, MoreVertical, MessageSquare,
  Split,
} from "lucide-react";
import type { Product, PriceLevel } from "@/types/pos";
import { toCartProduct } from "@/lib/productAdapter";
import { applyFreshStock, buildStockIndex, syncCartStock } from "@/lib/cajaStock";
import { ImageWithFallback } from "@/components/figma/ImageWithFallback";
import { UserAvatar } from "@/components/UserAvatar";
import { ProductCatalogModal } from "@/components/ProductCatalogModal";
import { QuickStockModal } from "@/components/products/QuickStockModal";
import { BundleBadge } from "@/components/bundles/BundleBadge";
import { BUNDLE_STOCK_FROM_PIECES } from "@/components/bundles/bundleTokens";
import { hasKnownPieces, missingPieceName, pieceShortage, pieceShortageMessage } from "@/lib/bundleCartStock";
import { PreSaleDifusionPanel } from "@/components/presales/PreSaleDifusionPanel";
import { CameraScannerModal } from "@/components/CameraScannerModal";
import { useBarcodeScanner } from "@/hooks/useBarcodeScanner";
import { classifyCashEnter, looksLikeProductCode } from "@/lib/scanGuards";
import { useViewportMaxHeight } from "@/hooks/useViewportMaxHeight";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { PaymentRestrictionBadge, getPayRestriction } from "@/components/ui/PaymentRestrictionBadge";
import { SingleDatePicker } from "@/components/ui/SingleDatePicker";
import { toast } from "sonner";
import { getDraft, createDraft, addDraftItem, updateDraftItem, removeDraftItem, cancelDraft, createSale, getPrice, openSession, forceCloseSession, getActiveSession, createLayaway, getCustomers, createCustomer, refreshMember, searchExternalCustomers, lookupCardCode, getInventory, getPreSaleCatalogs, getPreSaleOrder, createPreSaleOrder, createMixedCheckout, getPreSaleOrders, getSales, getProductsLight, getCategories, storageUrl, sendPreSaleAssignAlert, getCatalogCustomerUsage } from "@tadaima/api";
import type { OpenSessionConflict } from "@tadaima/api";
import type { CashSessionReport } from "@tadaima/api";
import { CashCloseSummaryModal } from "@/components/cash/CashCloseSummaryModal";
import { CloseCashModal } from "@/components/cash/CloseCashModal";
import { UsdCalculatorModal } from "@/components/sell/UsdCalculatorModal";
import { PayLogPanel } from "@/components/sell/PayLogPanel";
import { HistorialList } from "@/components/sell/HistorialList";
import { OtherSalesDock } from "@/components/sell/OtherSalesDock";
import { pushPayEntry, removePayEntry, type PayLogEntry } from "@/lib/payLog";
import { dispatchTicket, warmUpTicketPrinting } from "@/lib/ticketPrint";
import { useLayoutChrome } from "@/contexts/LayoutChromeContext";
import { CortesModal } from "@/components/cash/CortesModal";
import { PrinterConfigModal } from "@/components/cash/PrinterConfigModal";
import { OpenSessionConflictModal } from "@/components/cash/OpenSessionConflictModal";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useProductsLightQuery, useProductsSearchQuery, useCartProductsPolicyQuery } from "@/hooks/queries/useProducts";
import { buildPolicyIndex, syncCartWithCatalog } from "@/lib/cartSync";
// ADR-014: useReservedStockQuery removido — carrito client-side, sin polling.
import { usePaymentMethodsQuery } from "@/hooks/queries/usePaymentMethods";
import { useTerminalsQuery } from "@/hooks/queries/useTerminals";
import { useActiveSessionQuery, useCashRegistersQuery, useActiveSessionsQuery } from "@/hooks/queries/useCashSession";
import { useOnlineUsersQuery } from "@/hooks/queries/useUsers";
import { useExchangeRateQuery } from "@/hooks/queries/useSystemSettings";
import { usePreSaleCatalogsQuery, usePreSaleOrdersQuery } from "@/hooks/queries/usePreSales";
import { useCustomersAllQuery } from "@/hooks/queries/useCustomers";
import { useTodayHistorialQuery } from "@/hooks/queries/useHistorial";
import { promoDetailLabel, promoShortLabel } from "@/lib/promoLabel";
import { queryKeys } from "@/lib/queryKeys";
import { prependSaleToSalesCaches, prependPreSaleOrderToCaches, patchPreSaleOrderInCaches, decrementProductStockInCaches, invalidateAfterSale } from "@/lib/optimisticSale";
import { getTodayLocal, toLocalYmd, BUSINESS_TZ } from "@/lib/date";
import { isValidEmail, isValidPhone } from "@/lib/validation";
import { PRICE_LEVEL_LABELS, PRICE_LEVEL_COLORS, PRICE_LEVEL_RGB } from "@/lib/priceLevels";
import type { CashSession, CashRegisterInfo, PaymentMethod as ApiPaymentMethod, PreSaleCatalog, PreSaleOrder, PreSaleOrderItem, SaleDetail, Terminal, ExternalCardLookup } from "@tadaima/api";
import { buildPaymentSummary, buildPresalePaymentSummary } from "@/lib/paymentSummary";
import { HISTORIAL_METHOD_OPTIONS, historialEntryMatchesPaymentFilter, type HistorialMethodFilter } from "@/lib/paymentFilter";
import { ticketTime } from "@/lib/historialGroups";
import {
  DEFAULT_MIX_PAIR,
  MIX_METHOD_IDS,
  MIX_PAIRS,
  capturedMethodOf,
  computeMixedSplit,
  mixAmounts,
  mixedBreakdown,
  mixedPayments,
  mixHasCard,
  mixHasCash,
  mixPairLabel,
  mixtoTablePayment,
  normalizeMixPair,
  paymentSides,
  paysWithCard,
  restMethodOf,
  sameMixPair,
  type MixPair,
} from "@/lib/mixedPayment";
import { readFavoritePayment, saveFavoritePayment, startingPayment, toggleFavorite, withFavoriteTerminal, type StartingPayment } from "@/lib/favoritePaymentMethod";
import { buildPromoPaymentAlert, clearDismissedForMesa, promoPoolLineIds } from "@/lib/promoPaymentAlert";
import { computeLoadedFolioChargeAmount, computeRegularChargeAmount, discountPct } from "@/lib/promo";
import { newLineId, recalculateSale, type LineDiscount, type LineSurcharge } from "@/lib/saleCalc";
import { acceptsNewUnits, applyLineAdjustment, lineAdjustmentOf, removeLineAdjustment, type LineAdjustment } from "@/lib/lineAdjustments";
import { finalPriceLine } from "@/lib/ticketLines";
import { LineDiscountModal } from "@/components/sell/LineDiscountModal";
import { LineCommentModal } from "@/components/sell/LineCommentModal";
import { LineGiftModal } from "@/components/sell/LineGiftModal";
import { GIFT_COLOR } from "@/lib/giftLine";
import { PromoPaymentAlertModal } from "@/components/sell/PromoPaymentAlertModal";
import { withLineComment } from "@/lib/lineComment";
import { methodForcesNormalPrice, repriceForSocio, repriceOnPaymentChange, socioBadge, socioOptionNote } from "@/lib/socioPrice";
import { hasSalePrice, NO_SALE_PRICE_MESSAGE } from "@/lib/preload";
import { buildMixedCheckout, buildSaleDirectItems, cashFieldsOf, findMesaWithFolio, folioWrongStoreMessage, staleFolioError, unloadFolioFromMesa } from "@/lib/mixedCheckout";
import { DISCOUNT_REASON_LABELS, SURCHARGE_REASON_LABELS } from "@/lib/discountReasons";
import type { HistorialEntry } from "@/hooks/queries/useHistorial";
import { useCartDraftStore } from "@/stores/cartDraftStore";
import { useActiveStore } from "@/contexts/StoreContext";
import { useAuth } from "@tadaima/auth";
import { isAdmin as isAdminRole } from "@/lib/permisos";
import { cartUnitLimit, storeAvailability } from "@/lib/presaleAvailability";
import { chargeForLoadedLines, presaleDeliveryCharge } from "@/lib/presaleAllocation";
import { canRevertPresaleDelivery } from "@/lib/presaleLastDelivery";
import { formatPresaleDate, formatPresaleTime, presaleDeliveryInfo } from "@/lib/presaleDeliveryDate";
import { presaleGrossUnitPrice, presaleLineBreakdown, presaleLineCharge, presaleLineDiscount } from "@/lib/presaleDiscount";
import { CancelTicketModal } from "@/components/cancel/CancelTicketModal";
import { CorrectPaymentModal } from "@/components/sales/CorrectPaymentModal";
import { motion as Motion, AnimatePresence } from "motion/react";

// API_BASE removed — using @tadaima/api (Laravel backend)

// Logo de Tadaima para el ticket, como data URI. Se incrusta inline en la ventana
// de impresión: el CSP (img-src 'self' data:) lo permite y, al ir embebido, no
// depende de la red ni del origen opaco about:blank de la ventana → imprime
// confiable. Se carga una sola vez y se cachea a nivel módulo. Reusa el patrón de
// ReportsPage (fetch → blob → readAsDataURL).
let ticketLogoDataUrl: string | null = null;
async function loadTicketLogo(): Promise<string | null> {
  if (ticketLogoDataUrl) return ticketLogoDataUrl;
  try {
    const res = await fetch("/tadaima-logo.jpeg");
    if (!res.ok) return null;
    const blob = await res.blob();
    ticketLogoDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("logo read error"));
      reader.readAsDataURL(blob);
    });
    return ticketLogoDataUrl;
  } catch {
    return null;
  }
}

// ─── Types ────────────────────────────────────────────────────────────────────
// `Product` y `PriceLevel` viven en @/types/pos para que el adaptador y el
// sincronizador del carrito (lib puro, testeable) los puedan importar.
// "Mixto" = pago dividido en dos métodos en la misma venta (Joel 2026-08-05,
// patrón split-por-monto; cualquier par de Efectivo, Tarjeta y Transferencia
// desde 2026-11-28): el cajero captura un monto y el otro método es el resto.
// Ver lib/mixedPayment.ts. También en preventas desde 2026-11-23.
type PaymentMethod = "Efectivo" | "Dólares" | "Tarjeta" | "Transferencia" | "Mixto";

interface Customer {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  points?: number;
  external_member_id?: string;
  // Snapshot de socio Tadaima — define el estatus y el precio socio en Caja.
  member_status?: string | null;
  member_level?: string | null;
  member_expires_at?: string | null;
  member_debt?: number | null;
}

interface CartItem {
  /** Identidad estable de la LÍNEA (no del producto). Permite que el mismo
   *  producto exista en 2+ líneas (ej. split por descuento de unidades dañadas)
   *  y que los mutadores (+/−, borrar, nivel) apunten a la línea exacta.
   *  Descuentos v2, Joel 2026-07-14. */
  lineId: string;
  /** Descuento manual de ESTA línea (Descuentos v2). El monto se recomputa
   *  siempre vía recalculateSale — aquí solo vive la captura del cajero. */
  discount?: LineDiscount;
  /** Aumento de precio de ESTA línea (2026-09-29). Excluyente con `discount`;
   *  el monto lo recomputa recalculateSale (y el server al cobrar). */
  surcharge?: LineSurcharge;
  /** El cajero renunció a la promo de esta línea a propósito (2026-07-24).
   *  Es la salida cuando la promo restringe el método de pago: sin esto, ese
   *  producto simplemente no se le puede vender al cliente. */
  skipPromo?: boolean;
  /** Comentario corto del cajero en ESTA línea (2026-10-03): recordatorio que se
   *  ve junto al nombre y se guarda con la venta. No toca montos ni el ticket. */
  comment?: string;
  /** Regalo (2026-10-31): la línea se cobra en $0 y su costo en la venta es 0
   *  (el del inventario no cambia). Excluyente con descuento/aumento. */
  isGift?: boolean;
  /** Nota opcional del regalo («cliente frecuente»). */
  giftNote?: string;
  /** lineId de la línea origen cuando esta línea nació de un split por
   *  descuento parcial. Solo carrito (permite merge-back); NO viaja al backend. */
  parentLineId?: string;
  product: Product;
  quantity: number;
  priceLevel: PriceLevel;
  isDamaged?: boolean;
  damagedPrice?: number;
  depositAmount?: number;
  isFromPreSale?: boolean;
  preSaleOrderItemId?: number; // id del PreSaleOrderItem en backend
  preSaleItemDelivered?: boolean;
  /** Lo que falta por cobrar de esta partida del folio cargado (entrega parcial,
   *  2026-11-13). Quitar la línea = «no se entrega hoy» y baja el cobro. */
  preSalePending?: number;
  /** Precio pactado por pieza de la partida del folio (bruto). Base del
   *  descuento manual al liquidar (2026-11-16, lib/presaleDiscount.ts). */
  preSaleUnitPrice?: number;
  sellingCatalogId?: number; // ID del PreSaleCatalog que se está reservando
  unitLimit?: number; // límite de unidades por cliente (catálogo.limit_per_customer)
  syncError?: boolean; // true si addDraftItem/updateDraftItem falló — bloquea checkout
}

/**
 * Corre lo que solo adorna la pantalla DESPUÉS de que el servidor ya guardó un
 * cobro (cachés optimistas). Si algo de eso falla, el cobro sigue su camino:
 * limpiar el carrito e imprimir el ticket. Sin esto, un error ahí dejaba el
 * carrito lleno con el cobro ya hecho y el cajero podía cobrarlo otra vez. La
 * invalidación de queries de después trae el dato real del servidor.
 */
function afterChargeSaved(run: () => void): void {
  try {
    run();
  } catch {
    // Solo era el caché: el refetch lo corrige.
  }
}

/** Historial sin data todavía: referencia estable (ver historialEntries). */
const EMPTY_HISTORIAL: HistorialEntry[] = [];

/**
 * Cobro de liquidación de las partidas de un folio que siguen en el carrito.
 * Un carrito guardado antes de la entrega parcial no trae `preSalePending`:
 * cae a precio × cantidad, que era el saldo prorrateado de esa línea.
 */
function presaleLoadedCharge(lines: readonly CartItem[], oldDebt: number): number {
  // Cada partida cobra lo que le falta menos su descuento manual (2026-11-16).
  return chargeForLoadedLines(
    lines.map(i => presaleLineCharge(i, (i.product.price_a || 0) * i.quantity)),
    oldDebt,
  );
}

interface Mesa {
  id: string;
  name: string;
  items: CartItem[];
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  /** true = el cliente asignado es socio Tadaima (external_member_id) → etiqueta. */
  customerIsSocio?: boolean;
  /** true = socio Tadaima ACTIVO/elegible → aplica precio socio (b). Joel 2026-06-25. */
  customerSocioEligible?: boolean;
  isNewCustomer?: boolean;
  paymentMethod: PaymentMethod;
  isPreventa: boolean;
  depositAmount: number;
  selectedTerminalId?: number | undefined;
  // La tienda SIEMPRE absorbe la comisión de tarjeta — campo conservado
  // por compatibilidad con código viejo, pero ya no se usa en cálculos.
  absorbCommission?: boolean;
  loadedPreSaleOrderId?: number; // folio de preventa cargado para liquidar en caja
  loadedPreSaleOrderCode?: string; // código PREV-XXXXX del folio cargado, para ticket
  /** Saldo de piezas ya entregadas que nunca se cobró (folios viejos): se cobra
   *  completo en la siguiente entrega, junto con lo de las piezas de hoy. */
  loadedPreSaleOldDebt?: number | undefined;
  // Lo que el cliente entregó en esta caja. Persiste por mesa: al cambiar entre
  // Caja 1/2/3 cada una recuerda su propio efectivo recibido (fix 2026-05-27).
  cashReceived?: string;
  // Dólares físicos recibidos (input híbrido). Reemplaza al método "Dólares"
  // del dropdown — el cobro siempre es Efectivo, y el cajero declara cuántos
  // USD entraron físicamente para calcular el faltante en pesos.
  cashReceivedUsd?: string;
  // Monto CAPTURADO cuando paymentMethod === "Mixto" (split por monto): la
  // tarjeta si va en el par, si no la transferencia; el otro método es
  // total − transferAmount. El nombre es de cuando Mixto era solo efectivo +
  // transferencia (se conserva por los carritos guardados). Se limpia al salir de Mixto.
  transferAmount?: string;
  // Qué dos métodos lleva el Mixto (2026-11-28). Sin valor = Efectivo + Transferencia.
  mixPair?: MixPair | undefined;
  // true cuando el cajero activó "+ Dólares" en esta mesa. Default false → cada
  // venta nueva inicia en pesos (decisión Joel 2026-05-28).
  usdPrimaryMode?: boolean;
  // true cuando los dólares tecleados YA se recibieron físicamente. Mientras es
  // false, cashReceivedUsd es una SIMULACIÓN ("¿cuánto sería en dólares?"): se
  // muestra la conversión pero NO cuenta como recibido ni viaja al checkout.
  // Antes no existía este estado y el monto quedaba vivo desde que se tecleaba —
  // sin forma de deshacer si el cliente decía "mejor no" (Joel 2026-07-23).
  usdApplied?: boolean;
  // Log de pagos visible por mesa (ventanita flotante, Joel 2026-07-30): lo
  // que el cliente fue entregando ("Billete +$200", "Dólares US$15"). Se
  // limpia al cobrar. Solo UI — nada de esto viaja al backend.
  payLog?: PayLogEntry[];
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency", currency: "MXN",
    minimumFractionDigits: 0, maximumFractionDigits: 0,
  }).format(n || 0);

// Pesos con sufijo "MXN" — para el panel de cobro, donde conviven con US$ y el
// cajero necesita distinguir la moneda de un vistazo (Joel 2026-06-29).
const fmtMXN = (n: number) => `${fmt(n)} MXN`;

/** Toast ámbar de "algo cambió, revísalo" — no es un error, es un aviso. */
const AMBER_TOAST = {
  background: '#1a1400',
  color: '#fbbf24',
  border: '1px solid #78350f',
  borderRadius: '16px',
} as const;

const fmtUSD = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: 2,
  }).format(n || 0);

// ─── Elegibilidad de socio Tadaima para precio socio ────────────────────────────
// Joel 2026-06-25: el descuento de socio SOLO se quita si el socio está INACTIVO.
// La vigencia y el adeudo quedan disponibles pero apagados — para activarlos a
// futuro basta poner el flag en true (único punto a tocar).
const SOCIO_ELIGIBILITY = { checkExpiry: false, checkDebt: false };

function isSocioEligible(c: {
  member_status?: string | null | undefined;
  member_expires_at?: string | null | undefined;
  member_debt?: number | null | undefined;
}): boolean {
  if ((c.member_status ?? "").toUpperCase() !== "ACTIVO") return false;
  if (SOCIO_ELIGIBILITY.checkExpiry && c.member_expires_at) {
    const d = new Date(c.member_expires_at);
    if (!isNaN(d.getTime()) && d < new Date(new Date().toDateString())) return false;
  }
  if (SOCIO_ELIGIBILITY.checkDebt && (c.member_debt ?? 0) > 0) return false;
  return true;
}

/** Elegibilidad a partir de un socio fresco de Supabase (ExternalCardLookup). */
function isExtEligible(e: ExternalCardLookup): boolean {
  return isSocioEligible({
    member_status: e.estatus,
    member_expires_at: e.vigencia,
    member_debt: e.debt,
  });
}

/** Color + texto del estatus de socio para los badges de Caja. */
function socioStatusMeta(status?: string | null): { color: string; label: string } {
  if (!status) return { color: "#9CA3AF", label: "Socio Tadaima" };
  return status.toUpperCase() === "ACTIVO"
    ? { color: "#10b981", label: "Socio · Activo" }
    : { color: "#EF4444", label: "Socio · Inactivo" };
}

/** Pill de estatus de socio (para que el cajero distinga socio/normal y activo/inactivo). */
function SocioPill({ status }: { status?: string | null | undefined }) {
  const { color, label } = socioStatusMeta(status);
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 4, marginTop: 4,
      padding: "2px 8px", borderRadius: 999, fontSize: 9, fontWeight: 900,
      textTransform: "uppercase", letterSpacing: "0.08em",
      background: `${color}22`, color, border: `1px solid ${color}66`,
    }}>
      {label}
    </span>
  );
}

/** ¿Los flags del PRODUCTO bloquean alguno de los lados del cobro (tarjeta / efectivo)? */
function productBlocksSides(item: CartItem, sides: { card: boolean; cash: boolean }): boolean {
  return (sides.card && item.product.allow_card === false) || (sides.cash && item.product.allow_cash === false);
}

function getItemPrice(item: CartItem): number {
  const { product: p, priceLevel } = item;
  let base = p.price_a || 0;
  if (priceLevel === "b" && p.price_b) base = p.price_b;
  if (priceLevel === "c" && p.price_c) base = p.price_c;
  if (priceLevel === "d" && p.price_d) base = p.price_d;
  if (priceLevel === "e" && p.price_e) base = p.price_e;
  if (item.isDamaged && item.damagedPrice !== undefined && item.damagedPrice >= 0) {
    return item.damagedPrice;
  }
  return base;
}

function getPriceLevels(p: Product) {
  const levels: { level: PriceLevel; label: string; price: number }[] = [
    { level: "a", label: PRICE_LEVEL_LABELS.a, price: p.price_a || 0 },
  ];
  if (p.price_b && p.price_b > 0) levels.push({ level: "b", label: PRICE_LEVEL_LABELS.b, price: p.price_b });
  if (p.price_c && p.price_c > 0) levels.push({ level: "c", label: PRICE_LEVEL_LABELS.c, price: p.price_c });
  if (p.price_d && p.price_d > 0) levels.push({ level: "d", label: PRICE_LEVEL_LABELS.d, price: p.price_d });
  if (p.price_e && p.price_e > 0) levels.push({ level: "e", label: PRICE_LEVEL_LABELS.e, price: p.price_e });
  return levels;
}

function countPrices(p: Product): number {
  let n = 1;
  if (p.price_b && p.price_b > 0) n++;
  if (p.price_c && p.price_c > 0) n++;
  if (p.price_d && p.price_d > 0) n++;
  if (p.price_e && p.price_e > 0) n++;
  return n;
}

function toArray<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

// ─── Normalizador de producto ─────────────────────────────────────────────────
function normalizeProduct(raw: any): Product {
  let stock: number | undefined;
  let stock_details = { tienda: 0, bodega: 0, preventa: 0, dañado: 0 };

  if (Array.isArray(raw.stockUbicaciones) && raw.stockUbicaciones.length > 0) {
    stock = raw.stockUbicaciones.reduce(
      (s: number, u: any) => s + (u.detalle?.tienda ?? u.detalle?.disponibleVenta ?? 0),
      0
    );
    raw.stockUbicaciones.forEach((u: any) => {
      stock_details.tienda   += (u.detalle?.tienda ?? u.detalle?.disponibleVenta ?? 0);
      stock_details.bodega   += (u.detalle?.bodega ?? 0);
      stock_details.preventa += (u.detalle?.preventa ?? 0);
      stock_details.dañado   += (u.detalle?.dañado ?? u.detalle?.danado ?? 0);
    });
  } else if (typeof raw.stock === "number") {
    stock = raw.stock;
    stock_details.tienda = raw.stock;
  }

  return {
    id:                   raw.id,
    name:                 raw.nombre       ?? raw.name       ?? "",
    sku:                  raw.sku          ?? "",
    category:             raw.categoria    ?? raw.category   ?? "",
    // Categorías múltiples (2026-08-17): pasa la lista si viene (adapter).
    ...(Array.isArray(raw.categories) && raw.categories.length > 0 ? { categories: raw.categories as string[] } : {}),
    image:                raw.imagen       ?? raw.image      ?? "",
    price_a:              raw.precioA      ?? raw.price_a    ?? 0,
    price_b:              raw.precioB      ?? raw.price_b,
    price_c:              raw.precioC      ?? raw.price_c,
    stock,
    stock_damaged:        stock_details.dañado,
    stock_details,
    active:               raw.desactivado  !== undefined ? !raw.desactivado : (raw.active ?? true),
    // `soloEfectivo`/`payment_restriction` son la forma legacy de decir
    // allow_card=false. Se normaliza AQUÍ, en la frontera, para que adentro
    // exista una sola verdad: los dos flags (2026-07-24).
    allow_cash:           raw.allow_cash ?? raw.allowCash ?? true,
    allow_card:           (raw.soloEfectivo || raw.payment_restriction === "cash_only")
                            ? false
                            : (raw.allow_card ?? raw.allowCard ?? true),
  };
}

let _mc = 2;
// Tab 1 → "Caja Principal" (el turno del cajero), tabs 2..5 → "Venta N"
// (ventas paralelas para atender múltiples clientes a la vez).
const mesaLabel = (n: number): string => (n === 1 ? "Caja Principal" : `Venta ${n}`);
// `start` = método con el que arranca (el favorito del cajero, o Efectivo).
const makeMesa = (n?: number, start: StartingPayment = startingPayment(null)): Mesa => {
  const num = n !== undefined ? n : _mc++;
  return {
    id: `mesa-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name: mesaLabel(num),
    items: [],
    paymentMethod: start.paymentMethod,
    selectedTerminalId: start.selectedTerminalId,
    isPreventa: false,
    depositAmount: 0,
    absorbCommission: true, // tienda siempre absorbe — nunca se cobra al cliente
    cashReceived: "",
    cashReceivedUsd: "",
    transferAmount: "",
    mixPair: undefined,
    usdPrimaryMode: false,
    usdApplied: false,
  };
};

// ─── Design tokens ─────────────────────────────────────────────────────────────
const BG     = "var(--td-page-bg)";
const PANEL  = "var(--td-panel-bg)";
const BORDER = "1px solid var(--td-panel-border)";
/** Pausa (ms) tras la cual se olvidan las teclas capturadas en "Pesos recibidos". */
const CASH_KEYS_RESET_MS = 800;
const RED    = "var(--td-red)";
const CARD   = "var(--td-card-bg)";
const CARD_B = "1px solid var(--td-card-border)";
const SOFT   = "var(--td-surface-soft)";
const MUTED  = "var(--td-surface-muted)";
const STRONG = "var(--td-surface-strong)";
const THI    = "var(--td-text-hi)";
const TMD    = "var(--td-text-md)";
const TLO    = "var(--td-text-lo)";

// ─── Component ────────────────────────────────────────────────────────────────
export function SellPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  // Usa el helper central: antes `includes("admin")` no detectaba
  // super_admin/owner/dueño y un dueño no veía el panel de cambiar tienda.
  const isAdmin = isAdminRole(user?.roles);
  const { activeStore, stores, setActiveStore, isLoading: storeLoading } = useActiveStore();

  // Método de pago favorito del cajero en esta PC (2026-10-09): cada venta y
  // mesa nueva arranca con él. Ver lib/favoritePaymentMethod.ts. Se lee al
  // montar: ProtectedRoute garantiza `user` y cambiar de usuario pasa por
  // /login (Caja se desmonta), así que no hace falta re-leerlo.
  const [favoritePayment, setFavoritePayment] = useState(() => readFavoritePayment(user?.id));

  const draftStore = useCartDraftStore();
  // Hidratar mesas desde snapshot persistido (sobrevive navegación entre páginas).
  // Si el snapshot está vacío/corrupto, arrancar con una mesa nueva.
  const initialMesas = useRef<Mesa[]>(
    (() => {
      const snap = draftStore.mesasSnapshot;
      if (Array.isArray(snap) && snap.length > 0) {
        // Normaliza labels antiguos ("Caja 1..5") al nuevo esquema
        // ("Caja Principal" / "Venta 2..5"). Asigna lineId a items de snapshots
        // previos a Descuentos v2 (carritos persistidos sin lineId).
        // Las mesas vacías (sin preventa ni folio) arrancan en el favorito; las
        // que traen productos conservan el método que ya tenían.
        return (snap as Mesa[]).map((m, idx) => {
          const items = (m.items ?? []).map(i => (i.lineId ? i : { ...i, lineId: newLineId() }));
          const isBlank = items.length === 0 && !m.isPreventa && m.loadedPreSaleOrderId == null;
          return {
            ...m,
            ...(isBlank ? startingPayment(favoritePayment) : {}),
            name: mesaLabel(idx + 1),
            items,
          };
        });
      }
      return [makeMesa(1, startingPayment(favoritePayment))];
    })()
  );
  const initialActiveId = useRef<string>(
    draftStore.activeMesaIdSnapshot ?? initialMesas.current[0].id
  );
  // Prevents concurrent createDraft calls for the same mesa
  const pendingDraftRef = useRef<Record<string, Promise<number>>>({});
  // Trackea addDraftItem en vuelo por mesa+producto. changeQty espera estos antes
  // de leer el itemId — evita el toast "Sincronizando…" cuando el usuario clickea
  // "+" rápido tras agregar el producto (race entre optimistic UI y respuesta server).
  const pendingItemAddRef = useRef<Record<string, Promise<number>>>({});
  // Prevents double-submit on checkout
  const isCheckoutLockedRef = useRef(false);

  const queryClient = useQueryClient();
  // Estados de modal declarados ANTES de las queries para condicionar el
  // polling (Joel 2026-06-12): el cajero solo pollea catálogo/preventas
  // mientras la ventana correspondiente está ABIERTA — al cerrarla se apaga.
  const [showCatalog, setShowCatalog] = useState(false);
  // Producto "no asignado" en Caja → el cajero le agrega stock con QuickStockModal
  // (scopeado a su tienda). Al guardar, invalida products → pasa a vendible.
  const [stockModalProduct, setStockModalProduct] = useState<{ id: number; name: string; kind?: "product" | "manga" } | null>(null);
  const [showPreSalesModal, setShowPreSalesModal] = useState(false);
  const LIVE_POLL_MS = 20_000;
  // IMPORTANTE: pasar activeStore.id para que el endpoint retorne stock POR TIENDA.
  // Sin esto, `stock_total` viene global (sumando todas las tiendas) y el cajero ve
  // 10 unidades en el catálogo cuando en su tienda hay 0 — al cobrar el backend
  // rechaza con "Stock insuficiente: Disponible 0".
  const productsQuery       = useProductsLightQuery(activeStore?.id, {
    refetchIntervalMs: showCatalog ? LIVE_POLL_MS : false,
  });
  // Decisión 2026-05-28 (Joel): quitado el prefetch agresivo de páginas 2..6
  // (`useBackgroundProductsPrefetch`). Antes traía 1000 productos extra al
  // abrir caja. Ahora solo top-200 + búsqueda server-side bajo demanda.
  // Invalidaciones tras venta refrescan cache automáticamente en bg.
  const paymentMethodsQuery = usePaymentMethodsQuery({ active: true });

  // Preventas cacheadas con React Query — antes openPreSalesModal hacía 2 fetches
  // cada vez que el cajero clickeaba "Preventas". Ahora se cargan una vez (al
  // montar SellPage) y se mantienen en cache. Botón "Actualizar" del SellPage
  // y handleOpenCash invalidan para forzar refetch.
  const preSaleCatalogsQuery = usePreSaleCatalogsQuery(
    { status: 'published', per_page: 200 },
    { refetchIntervalMs: showPreSalesModal ? LIVE_POLL_MS : false },
  );
  const preSaleOrdersQuery   = usePreSaleOrdersQuery(
    { per_page: 200 },
    { refetchIntervalMs: showPreSalesModal ? LIVE_POLL_MS : false },
  );

  // Clientes locales cacheados 1h. Filtro local instantáneo, Supabase como fallback.
  const customersAllQuery = useCustomersAllQuery(500);
  const allLocalCustomers = customersAllQuery.data ?? [];

  // Adapter: raw API → Customer del UI. Memoizado para no recrear array en cada render.
  const localCustomersUi: Customer[] = useMemo(() =>
    allLocalCustomers.map(c => ({
      id: String(c.id),
      name: c.name,
      phone: c.phone ?? undefined,
      email: c.email ?? undefined,
      points: c.points,
      external_member_id: c.external_member_id ?? undefined,
      member_status: c.member_status ?? undefined,
      member_level: c.member_level ?? undefined,
      member_expires_at: c.member_expires_at ?? undefined,
      member_debt: c.member_debt ?? undefined,
    })),
  [allLocalCustomers]);

  // Filtro client-side por nombre/teléfono/correo/external_member_id.
  const filterLocalCustomers = useCallback((q: string): Customer[] => {
    const term = q.trim().toLowerCase();
    if (!term) return localCustomersUi.slice(0, 50);
    return localCustomersUi.filter(c =>
      c.name.toLowerCase().includes(term) ||
      (c.phone ?? "").toLowerCase().includes(term) ||
      (c.email ?? "").toLowerCase().includes(term) ||
      (c.external_member_id ?? "").toLowerCase().includes(term)
    );
  }, [localCustomersUi]);
  const terminalsQuery      = useTerminalsQuery(
    activeStore?.id ? { store_id: activeStore.id, active: true } : undefined,
    { enabled: !!activeStore?.id }
  );
  const activeSessionQuery  = useActiveSessionQuery();
  const cashSession: CashSession | null = activeSessionQuery.data ?? null;
  // Caja abierta de un día anterior: el cajero la dejó sin cortar (caso real
  // 2026-06-29: abierta desde el 25). Comparamos el día local del negocio
  // (Tijuana) de la apertura contra hoy; si es anterior, mostramos un aviso
  // proactivo arriba de la barra de Caja para que haga el corte.
  const openedYmd = cashSession?.opened_at ? toLocalYmd(new Date(cashSession.opened_at)) : null;
  const isStaleSession = !!openedYmd && openedYmd < getTodayLocal();
  // Bloqueo de venta (espejo del guard backend CASH_SESSION_STALE): día-negocio
  // anterior Y 12h+ desde apertura. La doble regla deja vivir turnos que cruzan
  // medianoche (abrió 8pm, cobra 1am → "ayer" pero solo 5h → NO bloquea).
  const STALE_BLOCK_HOURS = 12;
  const isBlockedStaleSession = isStaleSession && !!cashSession?.opened_at &&
    (Date.now() - new Date(cashSession.opened_at).getTime()) >= STALE_BLOCK_HOURS * 3600_000;
  const cashRegistersQuery  = useCashRegistersQuery(activeStore?.id, { enabled: !cashSession });
  const cashRegisters: CashRegisterInfo[] = cashRegistersQuery.data ?? [];
  // Sesiones abiertas en la tienda activa — solo el admin las muestra en la
  // pantalla "Caja cerrada" para saber quién está activo (cajero o gerente).
  const activeSessionsQuery = useActiveSessionsQuery(activeStore?.id ?? null, {
    enabled: !cashSession && !!activeStore?.id && isAdmin,
  });
  const activeSessionsInStore = activeSessionsQuery.data ?? [];

  // Sesiones abiertas TODAS las tiendas — admin las usa en el selector de
  // tienda para ver de un vistazo cuántos cajeros están activos en cada
  // sucursal antes de elegir. Solo se activa cuando admin aún no eligió tienda.
  const allActiveSessionsQuery = useActiveSessionsQuery(null, {
    enabled: !activeStore && isAdmin,
  });
  const allActiveSessions = allActiveSessionsQuery.data ?? [];
  // Map store_id -> { count, names[] } para renderizar badges + tooltip
  const activeSessionsByStore = useMemo(() => {
    const m = new Map<number, { count: number; sessions: typeof allActiveSessions }>();
    for (const s of allActiveSessions) {
      if (!s.store_id) continue;
      const entry = m.get(s.store_id) ?? { count: 0, sessions: [] };
      entry.count++;
      entry.sessions.push(s);
      m.set(s.store_id, entry);
    }
    return m;
  }, [allActiveSessions]);

  // Usuarios conectados (last_seen_at < 2 min) en TODAS las tiendas — admin
  // los usa en el selector para distinguir "logueado pero sin caja" de "caja
  // abierta vendiendo". Mismo query también se reusa en la pantalla Caja cerrada.
  const allOnlineUsersQuery = useOnlineUsersQuery(null, {
    enabled: !activeStore && isAdmin,
  });
  const allOnlineUsers = allOnlineUsersQuery.data ?? [];
  const onlineByStore = useMemo(() => {
    const m = new Map<number, typeof allOnlineUsers>();
    for (const u of allOnlineUsers) {
      if (!u.store_id) continue;
      const arr = m.get(u.store_id) ?? [];
      arr.push(u);
      m.set(u.store_id, arr);
    }
    return m;
  }, [allOnlineUsers]);

  // Usuarios conectados de la tienda activa — para mostrar en "Caja cerrada"
  // junto a las sesiones abiertas.
  const onlineUsersInStoreQuery = useOnlineUsersQuery(activeStore?.id ?? null, {
    enabled: !cashSession && !!activeStore?.id && isAdmin,
  });
  const onlineUsersInStore = onlineUsersInStoreQuery.data ?? [];
  const paymentMethods: ApiPaymentMethod[] = paymentMethodsQuery.data ?? [];
  const terminals: Terminal[] = terminalsQuery.data ?? [];

  // id → nombre de categoría: el payload light solo trae category_id y los
  // chips del catálogo salían como números (Joel 2026-08-03). 80 filas, cache 24h.
  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    queryFn: () => getCategories(),
    staleTime: 5 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });
  const categoryNames = useMemo(
    () => new Map((categoriesQuery.data ?? []).map(c => [c.id, c.name])),
    [categoriesQuery.data]
  );

  const topProducts: Product[] = useMemo(
    () => (productsQuery.data?.data ?? []).filter(p => p.active).map(p => toCartProduct(p, categoryNames)),
    [productsQuery.data, categoryNames]
  );

  const [showOpenCashModal, setShowOpenCashModal] = useState(false);
  const [openCashRegisterId, setOpenCashRegisterId] = useState<number | "">("");
  const [openCashAmount, setOpenCashAmount] = useState("");
  const [openingCash, setOpeningCash]       = useState(false);
  // Conflicto al abrir caja (existing session bloquea). UI muestra modal apropiado.
  const [openSessionConflict, setOpenSessionConflict] = useState<OpenSessionConflict | null>(null);
  const [resolvingConflict, setResolvingConflict] = useState(false);
  const [showCloseCashModal, setShowCloseCashModal] = useState(false);
  // Cuando se cierra caja exitosamente, se llena con el reporte de corte y
  // se muestra el modal de resumen. null = cerrado.
  const [cashCloseSummary, setCashCloseSummary] = useState<CashSessionReport | null>(null);
  const [customers, setCustomers]     = useState<Customer[]>([]);
  const loading = productsQuery.isPending;

  useEffect(() => {
    if (productsQuery.error) {
      const msg = (productsQuery.error as { message?: string }).message ?? "Error al cargar productos";
      toast.error(msg);
    }
  }, [productsQuery.error]);

  useEffect(() => {
    if (terminalsQuery.error) toast.error("Error al cargar terminales");
  }, [terminalsQuery.error]);

  // Precalienta la impresión silenciosa al entrar a Caja (conexión QZ +
  // verificación de impresora): al cobrar solo queda firmar e imprimir y el
  // ticket sale casi inmediato (Joel 2026-08-31). No-op sin config QZ.
  useEffect(() => {
    warmUpTicketPrinting();
  }, []);

  // Auto-select first available cash register when registers load
  useEffect(() => {
    if (!cashSession && cashRegisters[0] && openCashRegisterId === "") {
      setOpenCashRegisterId(cashRegisters[0].id);
    }
  }, [cashSession, cashRegisters, openCashRegisterId]);
  const [mesas, setMesas]             = useState<Mesa[]>(initialMesas.current);
  const [activeMesaId, setActiveMesaId] = useState(initialActiveId.current);

  // Mover updMesa arriba — necesario para los wrappers per-mesa (cashReceived, etc.)
  // que viven más arriba que su definición original.
  const updMesa = useCallback((id: string, fn: (m: Mesa) => Mesa) =>
    setMesas(prev => prev.map(m => m.id === id ? fn(m) : m)), []);

  // Ref con el snapshot más reciente de mesas. Permite que callbacks async (ej.
  // addToCart después de awaitar un inFlight) lean la qty actual del UI sin
  // depender del closure capturado al inicio de la llamada (que ya está stale).
  const mesasRef = useRef<Mesa[]>(mesas);
  // Resumen para el atajo "Otras ventas". Con el precio real de cada línea
  // (getItemPrice): antes sumaba `i.price`, que las líneas del carrito no traen,
  // y el subtotal salía "$NaN" (2026-10-19).
  const dockSales = useMemo(() => mesas.map(m => ({
    id: m.id,
    name: m.name,
    itemCount: m.items.reduce((s, i) => s + i.quantity, 0),
    subtotal: m.items.reduce((s, i) => s + getItemPrice(i) * i.quantity, 0),
  })), [mesas]);
  useEffect(() => { mesasRef.current = mesas; }, [mesas]);

  // Sincroniza el snapshot de mesas con localStorage en cada cambio.
  // Permite recuperar el carrito al navegar a otra página y volver.
  // Usa getState() en lugar de la instancia subscrita para evitar loop infinito.
  useEffect(() => {
    useCartDraftStore.getState().setMesasSnapshot(mesas, activeMesaId);
  }, [mesas, activeMesaId]);

  const [tc, setTc]           = useState(15.50);
  const [showTc, setShowTc]   = useState(false);
  // Caja responsiva: bajo 768px el panel de cobro pasa a hoja completa que se
  // abre desde una barra inferior fija (TOTAL + COBRAR nunca se ocultan).
  const isNarrow = useMediaQuery("(max-width: 767px)");
  const [payOpen, setPayOpen] = useState(false);
  // Guard $0: confirmación cuando un descuento deja el cobro en $0 (cortesía).
  const [zeroConfirmOpen, setZeroConfirmOpen] = useState(false);
  // Avisos "promo vs método de pago" que el cajero pospuso ("Decidir después").
  const [dismissedPromoAlerts, setDismissedPromoAlerts] = useState<ReadonlySet<string>>(() => new Set());
  const [showTerminalModal, setShowTerminalModal] = useState(false);
  // Para qué se elige la terminal: Tarjeta sola o la parte con tarjeta de un Mixto.
  const [terminalFor, setTerminalFor] = useState<"Tarjeta" | "Mixto">("Tarjeta");
  const openTerminalModal = (target: "Tarjeta" | "Mixto") => {
    setTerminalFor(target);
    setShowTerminalModal(true);
  };
  const [tcDraft, setTcDraft] = useState("15.50");

  // Logo del ticket (data URI) — se precarga al montar para tenerlo listo al imprimir.
  const [ticketLogo, setTicketLogo] = useState<string | null>(ticketLogoDataUrl);
  useEffect(() => { void loadTicketLogo().then(setTicketLogo); }, []);

  const [search, setSearch]         = useState("");
  // Debounce the search so we don't fire a backend request on every keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);
  const productsSearchQuery = useProductsSearchQuery(debouncedSearch, activeStore?.id);

  // Merge top 200 + search results into a single dedupe'd pool. Search results
  // bring in products that aren't in the top — they get filtered locally by
  // `filteredProds` along with the cached ones.
  const pooledProducts: Product[] = useMemo(() => {
    const seen = new Set(topProducts.map(p => p.id));
    const extra: Product[] = (productsSearchQuery.data?.data ?? [])
      .filter(p => p.active && !seen.has(String(p.id)))
      .map(p => toCartProduct(p, categoryNames));
    return extra.length > 0 ? [...topProducts, ...extra] : topProducts;
  }, [topProducts, productsSearchQuery.data, categoryNames]);

  // ── Sincronización del carrito con el catálogo ────────────────────────────
  // Cada línea guarda una COPIA del producto (persistida a localStorage) y
  // hasta 2026-07-19 nada la refrescaba: si el dueño borraba una promo, la
  // línea seguía calculando con la promo muerta, el server la rechazaba al
  // cobrar y el cajero quedaba atorado en bucle. Esto la mantiene al día.
  const cartProductIds = useMemo(
    () => [...new Set(mesas.flatMap(m => m.items.map(i => i.product.id)))].sort(),
    [mesas]
  );
  const cartPolicyQuery = useCartProductsPolicyQuery(cartProductIds, activeStore?.id);

  // Stock de Exhibición más reciente entre las tres consultas (lib/cajaStock.ts).
  // Antes mandaba la lista: un producto que otra caja agotó seguía con stock
  // aunque la búsqueda ya lo trajera en 0 (Macro y Centro, 2026-12-03).
  const freshStockById = useMemo(
    () => buildStockIndex([
      { updatedAt: productsQuery.dataUpdatedAt, items: productsQuery.data?.data ?? [] },
      { updatedAt: productsSearchQuery.dataUpdatedAt, items: productsSearchQuery.data?.data ?? [] },
      { updatedAt: cartPolicyQuery.dataUpdatedAt, items: cartPolicyQuery.data?.data ?? [] },
    ]),
    [
      productsQuery.data, productsQuery.dataUpdatedAt,
      productsSearchQuery.data, productsSearchQuery.dataUpdatedAt,
      cartPolicyQuery.data, cartPolicyQuery.dataUpdatedAt,
    ]
  );
  const products: Product[] = useMemo(
    () => applyFreshStock(pooledProducts, freshStockById) as Product[],
    [pooledProducts, freshStockById]
  );

  // El stock congelado en cada línea del carrito también se pone al día: cada
  // producto que entra al carrito dispara la consulta `?ids=`, así el cajero se
  // entera al agregarlo y no hasta cobrar.
  useEffect(() => {
    if (freshStockById.size === 0) return;
    const result = syncCartStock(mesas, freshStockById);
    if (!result.changed) return;
    setMesas(result.mesas as Mesa[]);
    for (const line of result.short.slice(0, 2)) {
      toast.warning(
        line.available <= 0
          ? `«${line.productName}» ya no tiene stock en Exhibición: se vendió en otra caja.`
          : `De «${line.productName}» solo queda${line.available === 1 ? "" : "n"} ${line.available} en Exhibición y la venta lleva ${line.quantity}.`,
        { id: `cart-stock-${line.lineId}`, duration: 8000, style: AMBER_TOAST }
      );
    }
  }, [freshStockById, mesas]);

  const freshPolicyById = useMemo(
    () => buildPolicyIndex([
      productsQuery.data?.data ?? [],
      productsSearchQuery.data?.data ?? [],
      // Última = gana: es la consulta por id, la más específica y la única que
      // cubre productos fuera del top 200.
      cartPolicyQuery.data?.data ?? [],
    ]),
    [productsQuery.data, productsSearchQuery.data, cartPolicyQuery.data]
  );

  useEffect(() => {
    if (freshPolicyById.size === 0) return;
    // Depende de `mesas` (el estado real), NO de mesasRef: el ref se actualiza
    // en su propio efecto, un commit más tarde, y las 3 queries que alimentan
    // freshPolicyById resuelven en momentos distintos — leyendo el ref, las
    // corridas 2 y 3 veían el carrito viejo y volvían a avisar (QA: 3 toasts
    // idénticos). No hay bucle: escribir `mesas` re-dispara el efecto una vez
    // más, pero esa corrida ya no encuentra nada que cambiar y sale temprano.
    const preview = syncCartWithCatalog(mesas, freshPolicyById);
    if (!preview.changed) return;

    setMesas(preview.mesas as Mesa[]);

    const conPromo  = preview.changes.filter(c => c.promosChanged);
    const conFlags  = preview.changes.filter(c => c.flagsChanged);
    const conPrecio = preview.changes.filter(c => c.priceChanged);

    // Los ids fijos evitan que se apilen copias si el efecto alcanza a correr
    // dos veces: sonner reemplaza el toast en vez de agregar otro.
    if (conPromo.length > 0) {
      toast.info(
        conPromo.length === 1
          ? `Cambiaron las promociones de "${conPromo[0]!.productName}" — revisa el total.`
          : `Actualicé las promociones de ${conPromo.length} productos — revisa el total.`,
        { id: "cart-sync-promos", duration: 6000 }
      );
    }
    if (conFlags.length > 0) {
      // Puede des/bloquear el botón COBRAR bajo los dedos del cajero.
      toast.warning(
        `Cambiaron las restricciones de pago de "${conFlags[0]!.productName}"${conFlags.length > 1 ? ` y ${conFlags.length - 1} más` : ""}.`,
        { id: "cart-sync-flags", duration: 7000, style: AMBER_TOAST }
      );
    }
    for (const c of conPrecio.slice(0, 2)) {
      // El dinero que se mueve solo SIEMPRE se anuncia, línea por línea.
      toast.warning(
        `El precio de "${c.productName}" cambió de ${fmtMXN(c.priceChanged!.from)} a ${fmtMXN(c.priceChanged!.to)}.`,
        { id: `cart-sync-price-${c.lineId}`, duration: 8000, style: AMBER_TOAST }
      );
    }
  }, [freshPolicyById, mesas]);

  // showCatalog se declara arriba (junto a las queries) para condicionar el polling.
  const [selectedCat, setSelectedCat] = useState("Todo");
  // Línea del carrito con el modal de descuento abierto (Descuentos v2).
  const [discountModalLineId, setDiscountModalLineId] = useState<string | null>(null);
  // Comentario por línea (2026-10-03): se abre desde el menú ⋮ o tocando el comentario.
  const [commentModalLineId, setCommentModalLineId] = useState<string | null>(null);
  /** Línea cuyo modal de Regalo está abierto (2026-10-31). */
  const [giftModalLineId, setGiftModalLineId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustDrop, setShowCustDrop]     = useState(false);
  const [requireCustomerFlash, setRequireCustomerFlash] = useState(false);
  const [isRegisteringCustomer, setIsRegisteringCustomer] = useState(false);
  const [extSearchResults, setExtSearchResults] = useState<ExternalCardLookup[]>([]);
  const [isWide, setIsWide]         = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  // cashReceived vive en la mesa activa (ver Mesa.cashReceived) — el wrapper
  // se define más abajo, después de derivar activeMesa.

  // ── Ticket / Historial ────────────────────────────────────────────────
  interface CompletedSaleData {
    id?: number; total: number; paymentMethod: string; customerName?: string;
    /** Promo/descuento aplicado (monto en pesos) y subtotal previo, para el ticket. */
    discountAmount?: number; subtotalBeforeDiscount?: number;
    customerPhone?: string;
    customerEmail?: string;
    items: Array<{
      name: string; quantity: number; price: number;
      /** Importe de la línea cuando no es price × qty exacto (precio final con aumento, 2026-09-29). */
      lineTotal?: number;
      /** Descuentos v2: monto y etiqueta del beneficio de esta línea (p.ej. "Desc. Dañado"). */
      discountAmount?: number; discountLabel?: string;
      /** Regalo (2026-10-31): se imprime «REGALO» y va en $0. */
      isGift?: boolean;
    }>;
    soldAt: string;
    // contexto del punto de venta
    storeName?: string;
    cashierName?: string;
    amountReceived?: number;     // efectivo total ingresado en MXN (incluye USD * tc)
    amountReceivedUsd?: number;  // dólares físicos recibidos (informativo; ya van sumados en amountReceived)
    exchangeRate?: number;       // TC usado al cobrar (snapshot); para reimpresión usa este, no el de hoy
    paymentBreakdown?: Array<{ name: string; amount: number }>; // métodos cuando el cobro fue mixto/dividido
    change?: number;             // cambio devuelto en MXN
    // preventa section (mixed ticket)
    preSaleCode?: string;
    preSaleItems?: Array<{ name: string; quantity: number; unitPrice: number }>;
    preSaleAnticipo?: number;
    preSaleIsLiquidation?: boolean; // true = liquidación de folio existente; false/undefined = anticipo/apartado nuevo
  }
  const PRINT_PREF_KEY = "tadaima_print_pref"; // 'auto' | 'ask' | 'never'
  const [lastCompletedSale, setLastCompletedSale] = useState<CompletedSaleData | null>(null);
  const [showPrintModal, setShowPrintModal]         = useState(false);
  // mesaId de la venta recién cobrada — si es una mesa secundaria (Venta 2..5)
  // se cierra automáticamente al terminar el flujo de impresión. La Caja
  // Principal nunca se cierra. Petición Joel 2026-05-21.
  const [pendingMesaCloseId, setPendingMesaCloseId] = useState<string | null>(null);
  const [printNeverAsk, setPrintNeverAsk]           = useState(false);
  const [showHistorialModal, setShowHistorialModal] = useState(false);
  const [showCortesModal, setShowCortesModal] = useState(false);
  const [showPrinterModal, setShowPrinterModal] = useState(false);
  // Max-height de la lista de tickets del Historial basado en el alto REAL de
  // la pantalla (mide su top vs window.innerHeight) → scroll interno garantizado
  // sin depender de la cadena flex (Joel 2026-06-13).
  const [historialListRef, historialListMaxH] = useViewportMaxHeight(20);
  // Historial del día vía React Query: cacheado + persistido en IndexedDB.
  // Apertura del modal instantánea con la última versión; background refetch
  // tras cada checkout/cancelación gracias a las invalidaciones.
  const historialQuery = useTodayHistorialQuery(activeStore?.id, { enabled: !!user });
  // Sin data aún: el MISMO arreglo vacío en cada render. `?? []` creaba uno nuevo
  // y el efecto del pareo mixto (deps [historialEntries]) se re-disparaba en ciclo.
  const historialEntries: HistorialEntry[] = historialQuery.data ?? EMPTY_HISTORIAL;
  // Spinner grande SOLO en la primera carga sin datos en cache. Si ya hay
  // ventas en memoria, el modal abre instantáneo y el refresco se muestra
  // como un indicador sutil abajo (historialRefreshing).
  const historialLoading = historialQuery.isLoading && historialEntries.length === 0;
  const historialRefreshing = historialQuery.isFetching && historialEntries.length > 0;
  // ADR-016 Fase 1 — filtro del historial. 'all' default; 'cancelled' muestra
  // solo ventas con status='returned' y preventas con status='cancelled'.
  const [historialFilter, setHistorialFilter] = useState<'all' | 'cancelled'>('all');
  // Filtro por método de pago (2026-10-08): la tienda quiere ver "las
  // transferencias de hoy" sin salir de Caja. Mismos criterios que en Ventas
  // (lib/paymentFilter); las preventas se clasifican por cómo se pagó el anticipo.
  const [historialMethod, setHistorialMethod] = useState<HistorialMethodFilter>("all");
  // Buscador del historial full-screen: ticket #, folio, cliente, producto o método.
  const [historialSearch, setHistorialSearch] = useState("");
  const [expandedEntryKey, setExpandedEntryKey]     = useState<string | null>(null);
  // ADR-016 Fase 3 — qué ticket está siendo cancelado (modal)
  const [cancelTarget, setCancelTarget] = useState<
    | { kind: 'sale'; sale: SaleDetail }
    | { kind: 'presale'; order: PreSaleOrder }
    | null
  >(null);
  // "Corregir pago" (2026-09-30): el método de pago se registró mal.
  const [correctPaymentTarget, setCorrectPaymentTarget] = useState<SaleDetail | null>(null);

  // ── Popup asignar cliente (escanear TAD\d+ o botón "Cliente" del toolbar) ──
  // Se abre cuando el scanner detecta un código TAD o cuando el cajero clickea
  // el botón User. Muestra datos del cliente y un solo botón "Asignar". Si la
  // mesa ya tiene cliente asignado, el scanner skipea silenciosamente.
  const [assignCustomerPopup, setAssignCustomerPopup] = useState<{
    mode: 'scan' | 'manual';
    candidate: { type: 'local'; customer: Customer } | { type: 'external'; ext: ExternalCardLookup } | null;
    search: string;
    searching: boolean;
    searchResults: { locales: Customer[]; externos: ExternalCardLookup[] };
    assigning: boolean;
    // Modo "crear nuevo cliente" dentro del popup manual
    createForm: { open: boolean; name: string; phone: string; email: string; saving: boolean };
  } | null>(null);

  // ── Modal acceso rápido a Clientes ──
  // Buscador local + fallback Supabase. Cada fila expande para mostrar ventas
  // y preventas del cliente (lazy fetch on expand para no traer todo al abrir).
  const [showClientsModal, setShowClientsModal]     = useState(false);
  const [clientsSearch, setClientsSearch]           = useState("");
  const [clientsLocal, setClientsLocal]             = useState<Customer[]>([]);
  const [clientsExternal, setClientsExternal]       = useState<ExternalCardLookup[]>([]);
  const [clientsSearching, setClientsSearching]     = useState(false);
  const [expandedClientId, setExpandedClientId]     = useState<number | null>(null);
  const [clientDetail, setClientDetail]             = useState<{ sales: SaleDetail[]; preSales: PreSaleOrder[]; loading: boolean } | null>(null);
  const [addingExternalId, setAddingExternalId]     = useState<string | null>(null);
  // Tracks mixed-checkout pairs: presale order + regular sale created in the same transaction
  const [mixedPairs, setMixedPairs] = useState<Array<{ preSaleOrderId: number; saleId: number }>>([]);

  // Historial: pestaña (Todas/Canceladas) + método de pago (2026-10-08), calculado
  // una vez por render para la fila de filtros (contadores) y para la lista. Va
  // después de `mixedPairs` porque lo usa: el par preventa+venta cobrado junto se
  // pinta como UN bloque (la venta emparejada se salta) y se clasifica por los
  // pagos de los dos.
  const historialView = useMemo(() => {
    const isCancelled = (e: HistorialEntry): boolean => e.type === 'sale'
      ? (e.data.status === 'returned' || e.data.cancellation_status === 'partial')
      : (e.data.status === 'cancelled' || e.data.cancellation_status === 'partial');
    const pairedSaleIds = new Set(mixedPairs.map(p => p.saleId));
    const saleById = new Map<number, SaleDetail>();
    for (const e of historialEntries) {
      if (e.type === 'sale' && e.data.id != null) saleById.set(e.data.id, e.data);
    }
    const pairedSaleFor = (e: HistorialEntry): SaleDetail | undefined => {
      if (e.type !== 'presale') return undefined;
      const pair = mixedPairs.find(p => p.preSaleOrderId === e.data.id);
      return pair ? saleById.get(pair.saleId) : undefined;
    };
    const tabEntries = historialFilter === 'cancelled' ? historialEntries.filter(isCancelled) : historialEntries;
    // Las ventas emparejadas no se cuentan aparte: ya van dentro de su preventa.
    const countable = tabEntries.filter(e => !(e.type === 'sale' && pairedSaleIds.has(e.data.id!)));
    const methodCounts = Object.fromEntries(
      HISTORIAL_METHOD_OPTIONS.map(o => [o.value, countable.filter(e => historialEntryMatchesPaymentFilter(e, o.value, pairedSaleFor(e))).length]),
    ) as Record<HistorialMethodFilter, number>;
    const methodEntries = historialMethod === 'all'
      ? tabEntries
      : tabEntries.filter(e => historialEntryMatchesPaymentFilter(e, historialMethod, pairedSaleFor(e)));
    return { cancelledCount: historialEntries.filter(isCancelled).length, pairedSaleIds, methodCounts, methodEntries };
  }, [historialEntries, mixedPairs, historialFilter, historialMethod]);

  // Lo que pinta la lista del Historial: pestaña + método (historialView), sin
  // las ventas que van dentro de su preventa y con el buscador aplicado (ticket #,
  // folio, cliente, producto, SKU o método de pago).
  const historialVisible = useMemo(() => {
    const { pairedSaleIds, methodEntries } = historialView;
    const q = historialSearch.trim().toLowerCase();
    return methodEntries.filter(e => {
      if (e.type === 'sale' && pairedSaleIds.has(e.data.id!)) return false;
      if (!q) return true;
      if (e.type === 'sale') {
        const sale = e.data;
        return String(sale.id ?? '').includes(q)
          || (sale.customer?.name ?? '').toLowerCase().includes(q)
          || (sale.items ?? []).some(i =>
            (i.product?.name ?? '').toLowerCase().includes(q)
            || (i.product?.sku ?? '').toLowerCase().includes(q))
          || (sale.payments ?? []).some(pay => (pay.payment_method?.name ?? '').toLowerCase().includes(q));
      }
      const o = e.data;
      return (o.code ?? '').toLowerCase().includes(q)
        || (o.customer?.name ?? '').toLowerCase().includes(q)
        || (o.items ?? []).some(i => (i.catalog?.product_name ?? '').toLowerCase().includes(q))
        || (o.payments ?? []).some(pay => (pay.payment_method?.name ?? '').toLowerCase().includes(q));
    });
  }, [historialView, historialSearch]);

  // ── Modal unificado de Preventas ──
  // showPreSalesModal se declara arriba (junto a las queries) para condicionar el polling.
  const [preSalesTab, setPreSalesTab] = useState<'venta' | 'liquidar' | 'completadas' | 'vencidas' | 'difusion'>('venta');
  const [preSaleCatalogs, setPreSaleCatalogs] = useState<PreSaleCatalog[]>([]);
  const [preSaleOrdersPending, setPreSaleOrdersPending] = useState<PreSaleOrder[]>([]);
  const [preSaleOrdersDelivered, setPreSaleOrdersDelivered] = useState<PreSaleOrder[]>([]);
  const [preSaleOrdersExpired, setPreSaleOrdersExpired] = useState<PreSaleOrder[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [pickerSearch, setPickerSearch] = useState("");
  // Aviso "asigna esta preventa a mi tienda" — estado por catálogo para
  // deshabilitar el botón mientras envía y mostrar "Avisado ✓" después.
  const [presaleAlertState, setPresaleAlertState] = useState<Record<number, 'sending' | 'sent'>>({});

  const handlePresaleAssignAlert = async (catalog: PreSaleCatalog) => {
    if (presaleAlertState[catalog.id]) return;
    setPresaleAlertState(prev => ({ ...prev, [catalog.id]: 'sending' }));
    try {
      await sendPreSaleAssignAlert({ catalog_id: catalog.id });
      setPresaleAlertState(prev => ({ ...prev, [catalog.id]: 'sent' }));
      toast.success("Aviso enviado", { description: "Tu gerente y el admin recibirán la solicitud para habilitar esta preventa." });
    } catch (err: unknown) {
      setPresaleAlertState(prev => {
        const { [catalog.id]: _omit, ...rest } = prev;
        return rest;
      });
      toast.error((err as { message?: string })?.message ?? "No se pudo enviar el aviso");
    }
  };

  // ── Búsqueda rápida por folio ──
  const [folioInput, setFolioInput] = useState("");
  const [folioLoading, setFolioLoading] = useState(false);

  // ── Apartar desde POS ──
  const [showApartarModal, setShowApartarModal] = useState(false);
  const [apartarItemIdx, setApartarItemIdx] = useState(0);
  const [apartarDownPayment, setApartarDownPayment] = useState("");
  const [apartarPayMethodId, setApartarPayMethodId] = useState("");
  const [apartarExpiresAt, setApartarExpiresAt] = useState("");
  const [apartarNotes, setApartarNotes] = useState("");
  const [apartarProcessing, setApartarProcessing] = useState(false);

  // ── Escáner (lector USB HID + cámara) ──
  const [showCameraScanner, setShowCameraScanner] = useState(false);

  // Cambiado de HTMLDivElement a HTMLElement porque ahora vive en el sidebar
  // derecho (<aside>) en vez del antiguo footer (<div>). Sigue siendo el ancla
  // del "click fuera" para cerrar el popover del Tipo de Cambio.
  const tcRef              = useRef<HTMLElement>(null);
  const custRef            = useRef<HTMLDivElement>(null);
  const paymentMenuRef     = useRef<HTMLDivElement>(null);
  const [paymentMenuOpen, setPaymentMenuOpen] = useState(false);
  // Opción del dropdown de método de pago sobre la que está el mouse — al hover
  // la fila crece (alto + ícono/texto) para leerla mejor; vuelve a su tamaño al
  // salir (pedido UX Joel).
  const [hoveredPayPm, setHoveredPayPm] = useState<PaymentMethod | null>(null);
  // Catálogos bloqueados por LÍMITE POR CLIENTE para el cliente asignado actual:
  // catalogId → { used, limit }. Se llena cuando el cajero intenta agregar y el
  // cliente ya alcanzó su tope de por vida → la card se deshabilita y muestra el
  // motivo bajo el nombre (más visible que un toast que desaparece). Se limpia
  // solo al cambiar de cliente (useEffect sobre customerId, más abajo).
  const [presaleLimitBlocks, setPresaleLimitBlocks] = useState<Record<number, { used: number; limit: number }>>({});
  // Aviso persistente de límite por cliente, visible en el carrito (bajo el
  // nombre del cliente). A diferencia del toast, NO desaparece: cubre el flujo
  // "agrego preventa → asigno cliente que ya pasó el tope" (donde la asignación
  // se rechaza y antes solo quedaba el toast). Se limpia en cada nuevo intento
  // y al cambiar de cliente.
  const [customerLimitWarning, setCustomerLimitWarning] = useState<string | null>(null);
  const customerSearchRef  = useRef<HTMLInputElement>(null);
  const prodInputRef       = useRef<HTMLInputElement>(null);
  const cashInputRef       = useRef<HTMLInputElement>(null);
  // Teclas capturadas en "Pesos recibidos" (se reinicia tras una pausa): con
  // ellas se reconoce un escaneo que cayó ahí y que el detector no agarró.
  const cashKeysRef        = useRef<{ keys: string; at: number }>({ keys: "", at: 0 });

  // Bug prueba real 2026-09-28: tras agregar o cobrar, el cursor se quedaba
  // en otro lado y había que volver con el mouse al campo de código. En
  // escritorio regresa solo; no se roba si el cajero escribe en otro campo.
  // `selectAll`: deja seleccionado lo que haya en el campo (el código que no se
  // encontró) para que el siguiente escaneo lo REEMPLACE en vez de pegarse al final.
  const focusCodeInput = useCallback((opts?: { selectAll?: boolean }) => {
    if (isNarrow) return;
    requestAnimationFrame(() => {
      const el = prodInputRef.current;
      if (!el) return;
      const active = document.activeElement;
      const typingElsewhere = active instanceof HTMLElement
        && active !== el
        && active !== cashInputRef.current
        && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable);
      if (typingElsewhere) return;
      el.focus();
      if (opts?.selectAll) el.select();
    });
  }, [isNarrow]);
  const trackCashKey = (key: string) => {
    const now = performance.now();
    const prev = now - cashKeysRef.current.at > CASH_KEYS_RESET_MS ? "" : cashKeysRef.current.keys;
    const keys = key === "Backspace" ? prev.slice(0, -1) : key.length === 1 ? prev + key : prev;
    cashKeysRef.current = { keys, at: now };
  };

  // Auto-select store from active session when admin navigates to Caja con
  // sesión ya abierta (stores y session pueden cargar en cualquier orden).
  // IMPORTANTE: solo aplica si la sesión sigue OPEN. Si el admin acaba de
  // cerrar caja (setActiveStore(null) en handleCloseCash), no debemos
  // re-asignar la tienda desde la sesión recién cerrada — el admin necesita
  // ver el selector para elegir otra tienda.
  useEffect(() => {
    if (
      cashSession?.status === 'open' &&
      cashSession.register?.store_id &&
      !activeStore &&
      stores.length > 0
    ) {
      const match = stores.find(s => s.id === cashSession.register!.store_id);
      if (match) setActiveStore(match);
    }
  }, [cashSession, stores, activeStore]);

  // ── Exchange rate (USD→MXN) with live polling.
  // The query polls every 30s. When admin changes the rate from Settings on
  // another device, the cashier sees it within one poll window. We also
  // automatically update the in-use `tc` so that the cart recalculates live —
  // unless the cashier currently has the edit popover open.
  const exchangeRateQuery = useExchangeRateQuery();
  const exchangeRateServer = exchangeRateQuery.data ?? null;
  const lastSyncedRateRef = useRef<number | null>(null);

  useEffect(() => {
    if (exchangeRateServer == null) return;
    // Don't disturb the cashier while they're editing the rate locally.
    if (showTc) return;
    // First sync ever — silent.
    if (lastSyncedRateRef.current === null) {
      setTc(exchangeRateServer);
      setTcDraft(exchangeRateServer.toString());
      lastSyncedRateRef.current = exchangeRateServer;
      return;
    }
    if (Math.abs(exchangeRateServer - lastSyncedRateRef.current) > 0.0001) {
      setTc(exchangeRateServer);
      setTcDraft(exchangeRateServer.toString());
      lastSyncedRateRef.current = exchangeRateServer;
      toast.info(`Tipo de cambio actualizado: $${exchangeRateServer.toFixed(2)}`);
    }
  }, [exchangeRateServer, showTc]);

  // Validate persisted draft IDs on mount — clear stale entries (completed/cancelled/404)
  useEffect(() => {
    const entries = Object.entries(draftStore.draftIds);
    if (entries.length === 0) return;
    void Promise.all(
      entries.map(async ([mesaId, draftId]) => {
        try {
          const draft = await getDraft(draftId);
          if (draft.status !== "open") {
            draftStore.clearDraft(mesaId);
          }
        } catch {
          // Draft not found on server (404) or network error — clear stale entry
          draftStore.clearDraft(mesaId);
        }
      })
    );
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (tcRef.current   && !tcRef.current.contains(e.target as Node))   setShowTc(false);
      if (custRef.current && !custRef.current.contains(e.target as Node)) setShowCustDrop(false);
      if (paymentMenuRef.current && !paymentMenuRef.current.contains(e.target as Node)) { setPaymentMenuOpen(false); setHoveredPayPm(null); }
    };
    document.addEventListener("mousedown", fn);
    return () => document.removeEventListener("mousedown", fn);
  }, []);

  const activeMesa = useMemo(() => mesas.find(m => m.id === activeMesaId) ?? mesas[0], [mesas, activeMesaId]);

  // Al cambiar de cliente (asignar otro, quitar, o saltar de mesa) o de tienda se
  // limpian los bloqueos de límite por cliente: son de ese cliente en esa tienda.
  useEffect(() => {
    setPresaleLimitBlocks({});
    setCustomerLimitWarning(null);
  }, [activeMesa.customerId, activeStore?.id]);

  // cashReceived es por caja: cada mesa guarda lo que el cliente entregó.
  // Antes era un useState global → al saltar entre Caja 1/2/3 se perdía lo
  // ingresado. Ahora persiste mientras la caja siga abierta con esos items.
  const cashReceived = activeMesa.cashReceived ?? "";
  const setCashReceived = useCallback((v: string | ((prev: string) => string)) => {
    updMesa(activeMesa.id, m => ({
      ...m,
      cashReceived: typeof v === 'function' ? (v as (p: string) => string)(m.cashReceived ?? "") : v,
    }));
  }, [activeMesa.id, updMesa]);

  // Input híbrido: dólares físicos recibidos (siempre dentro de Efectivo).
  const cashReceivedUsd = activeMesa.cashReceivedUsd ?? "";
  const setCashReceivedUsd = useCallback((v: string | ((prev: string) => string)) => {
    updMesa(activeMesa.id, m => ({
      ...m,
      cashReceivedUsd: typeof v === 'function' ? (v as (p: string) => string)(m.cashReceivedUsd ?? "") : v,
    }));
  }, [activeMesa.id, updMesa]);

  // Pago Mixto: monto por transferencia (por mesa, igual que cashReceived).
  const transferAmount = activeMesa?.transferAmount ?? "";
  const setTransferAmount = useCallback((v: string) => {
    updMesa(activeMesa?.id ?? "", m => ({ ...m, transferAmount: v }));
  }, [activeMesa?.id, updMesa]);

  // (usdPrimaryMode quedó legacy 2026-07-24: el flujo USD vive en la
  //  CALCULADORA — UsdCalculatorModal — y ya no hay vista de moneda que
  //  alternar. El campo de la mesa muere en silencio, como otros legacy.)
  const [usdCalcOpen, setUsdCalcOpen] = useState(false);

  // Modo Full Caja: el sidebar se oculta vía context del Layout (persistido
  // por dispositivo). Vista compacta del carrito: preferencia local, mismo
  // patrón que tadaima-products-view.
  const { cajaFullscreen, setCajaFullscreen } = useLayoutChrome();
  const [compactCart, setCompactCart] = useState(
    () => localStorage.getItem("tadaima-caja-densidad") === "compacta",
  );

  // Sección "Pagos de esta venta" (Joel 2026-07-30): COLAPSADA por default —
  // solo expandida si el cajero la abrió explícitamente (3ª iteración: expandida
  // por default amontonaba el panel). Se recuerda por dispositivo. El CONTENIDO
  // vive por mesa en activeMesa.payLog.
  const [payLogVisible, setPayLogVisible] = useState(
    () => localStorage.getItem("tadaima-caja-paylog") === "1",
  );
  const togglePayLog = useCallback(() => {
    setPayLogVisible(v => {
      localStorage.setItem("tadaima-caja-paylog", v ? "0" : "1");
      return !v;
    });
  }, []);
  // Registra un evento en el log de pagos de la mesa activa. `amount` = monto
  // reversible al borrar la entrada (billete en MXN, dólares en USD).
  const activeMesaIdForLog = activeMesa?.id;
  const pushPayLog = useCallback((label: string, kind: PayLogEntry["kind"], amount?: number) => {
    if (activeMesaIdForLog == null) return;
    updMesa(activeMesaIdForLog, m => ({ ...m, payLog: pushPayEntry(m.payLog, { label, kind, ...(amount != null ? { amount } : {}) }) }));
  }, [activeMesaIdForLog, updMesa]);

  // Borrar entrada del log (Joel 2026-07-30): además de quitar el renglón,
  // REVIERTE el dinero cuando la entrada es reversible — billete resta su
  // monto del input de pesos; los dólares aplicados se quitan. Capturas
  // absolutas ("Capturado $X") e informativas solo borran el renglón. No se
  // loguea nada nuevo al borrar.
  const handleDeletePayEntry = useCallback((entryId: string) => {
    if (activeMesaIdForLog == null) return;
    updMesa(activeMesaIdForLog, m => {
      const entry = (m.payLog ?? []).find(e => e.id === entryId);
      if (!entry) return m;
      const next: Mesa = { ...m, payLog: removePayEntry(m.payLog, entryId) };
      if (entry.kind === "mxn" && entry.amount != null) {
        const current = parseFloat(m.cashReceived ?? "") || 0;
        const rest = Math.max(0, Math.round((current - entry.amount) * 100) / 100);
        next.cashReceived = rest > 0 ? rest.toString() : "";
      } else if (entry.kind === "usd" && entry.amount != null && m.usdApplied) {
        next.cashReceivedUsd = "";
        next.usdApplied = false;
        // El checkout lee el ref, no el estado — mantenerlo sincronizado igual
        // que hace setUsdApplied.
        usdAppliedRef.current = false;
      }
      return next;
    });
  }, [activeMesaIdForLog, updMesa]);
  // true solo cuando el monto del input de pesos se TECLEÓ (los presets no
  // pasan por onChange) — así el blur no re-loguea lo que ya logueó el preset.
  const cashTypedRef = useRef(false);
  // Mismo patrón para el input de transferencia del pago Mixto.
  const transferTypedRef = useRef(false);

  // Menú ⋮ por línea del carrito (Joel 2026-07-30): Desc./Borrar se esconden
  // en un dropdown para reducir el ancho de la fila. Uno abierto a la vez.
  const [rowMenuLineId, setRowMenuLineId] = useState<string | null>(null);
  useEffect(() => {
    if (!rowMenuLineId) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.("[data-rowmenu]")) setRowMenuLineId(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [rowMenuLineId]);

  // ¿Los dólares tecleados ya se RECIBIERON? false = simulación (no cuentan).
  // El ref existe porque "Enter aplica y cobra" ocurre en el MISMO evento: el
  // updMesa no re-renderiza a tiempo y handleCheckout leería el valor viejo —
  // los snapshots del checkout leen usdAppliedRef, nunca el estado directo.
  const usdApplied = !!activeMesa?.usdApplied;
  const activeMesaIdForUsd = activeMesa?.id;
  const usdAppliedRef = useRef(usdApplied);
  usdAppliedRef.current = usdApplied;
  const setUsdApplied = useCallback((v: boolean) => {
    usdAppliedRef.current = v;
    if (activeMesaIdForUsd == null) return;
    updMesa(activeMesaIdForUsd, m => ({ ...m, usdApplied: v }));
  }, [activeMesaIdForUsd, updMesa]);

  // Una sola vez al hidratar: si la mesa viene con paymentMethod="Dólares"
  // de un snapshot anterior, normaliza a "Efectivo" (Dólares se eliminó del
  // dropdown 2026-05-28 y vive ahora dentro de Efectivo vía cashReceivedUsd).
  useEffect(() => {
    setMesas(prev => {
      const needsFix = prev.some(m => (m.paymentMethod as string) === "Dólares");
      if (!needsFix) return prev;
      return prev.map(m => (m.paymentMethod as string) === "Dólares"
        ? { ...m, paymentMethod: "Efectivo" as PaymentMethod }
        : m);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Clear cash input when cart is emptied
  useEffect(() => {
    if (activeMesa.items.length === 0) setCashReceived("");
  }, [activeMesa.items.length]);

  // Sincronizar el campo de búsqueda de cliente con la caja activa al cambiar de tab
  useEffect(() => {
    setCustomerSearch(activeMesa.customerName || "");
    setShowCustDrop(false);
  }, [activeMesaId]);

  // Live customer search (header preventa). Filtra local del cache RQ instant,
  // si no hay match y query ≥2 chars consulta Supabase como fallback.
  const [headerSearchingExternal, setHeaderSearchingExternal] = useState(false);
  useEffect(() => {
    setExtSearchResults([]);
    const local = filterLocalCustomers(customerSearch);
    setCustomers(local);
    if (local.length > 0 || customerSearch.trim().length < 2) {
      setHeaderSearchingExternal(false);
      return;
    }
    // 0 locales + query específica → consultar Supabase con leyenda visible.
    setHeaderSearchingExternal(true);
    const t = setTimeout(async () => {
      try {
        const exts = await searchExternalCustomers(customerSearch.trim());
        setExtSearchResults(exts);
      } catch {
        // silent
      } finally {
        setHeaderSearchingExternal(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [customerSearch, filterLocalCustomers]);

  // ── Modal Clientes (acceso rápido) ─────────────────────────────────────────
  const openClientsModal = () => {
    setShowClientsModal(true);
    setClientsSearch("");
    setClientsLocal([]);
    setClientsExternal([]);
    setExpandedClientId(null);
    setClientDetail(null);
  };

  // Búsqueda debounced 300ms. Igual que el customerSearch del header de Caja:
  // local primero, si no hay match y la query es ≥2 chars dispara Supabase.
  useEffect(() => {
    if (!showClientsModal) return;
    // Filtro local instantáneo desde el cache RQ.
    const locales = filterLocalCustomers(clientsSearch);
    setClientsLocal(locales);
    setClientsExternal([]);
    if (locales.length > 0 || clientsSearch.trim().length < 2) {
      setClientsSearching(false);
      return;
    }
    // 0 locales + query específica → Supabase con leyenda.
    setClientsSearching(true);
    const t = setTimeout(async () => {
      try {
        const exts = await searchExternalCustomers(clientsSearch.trim());
        setClientsExternal(exts);
      } catch {
        // silent
      } finally {
        setClientsSearching(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [clientsSearch, showClientsModal, filterLocalCustomers]);

  /** Expande un cliente y trae sus ventas + preventas (lazy). */
  const expandClient = async (cust: Customer) => {
    const idNum = Number(cust.id);
    if (expandedClientId === idNum) {
      setExpandedClientId(null);
      setClientDetail(null);
      return;
    }
    setExpandedClientId(idNum);
    setClientDetail({ sales: [], preSales: [], loading: true });
    try {
      const [salesRes, preSalesRes] = await Promise.allSettled([
        getSales({ customer_id: idNum, per_page: 20 } as Parameters<typeof getSales>[0]),
        getPreSaleOrders({ customer_id: idNum, per_page: 20 } as Parameters<typeof getPreSaleOrders>[0]),
      ]);
      setClientDetail({
        sales: salesRes.status === 'fulfilled' ? salesRes.value.data : [],
        preSales: preSalesRes.status === 'fulfilled' ? preSalesRes.value.data : [],
        loading: false,
      });
    } catch {
      setClientDetail({ sales: [], preSales: [], loading: false });
    }
  };

  /** Agrega un cliente externo (Supabase) a la BD local sin asignarlo al carrito. */
  const addExternalToDb = async (ext: ExternalCardLookup) => {
    setAddingExternalId(ext.external_member_id);
    try {
      const newCust = await createCustomer({
        name:               ext.name ?? ext.external_member_id,
        phone:              ext.phone ?? undefined,
        email:              ext.email || undefined,
        external_member_id: ext.external_member_id,
        // ext.nivel ("b") es nivel de membresía, NO el tier de puntos (causa del 422).
        member_status:      ext.estatus  ?? undefined,
        member_level:       ext.nivel    ?? undefined,
        member_expires_at:  ext.vigencia ?? undefined,
      });
      toast.success(`Cliente agregado: ${newCust.name}`);
      // Refresca la lista local mostrándolo arriba.
      setClientsLocal(prev => [{
        id: String(newCust.id), name: newCust.name,
        phone: newCust.phone ?? undefined, email: newCust.email ?? ext.email ?? undefined,
        points: newCust.points, external_member_id: ext.external_member_id,
        member_status: ext.estatus ?? undefined, member_level: ext.nivel ?? undefined,
        member_expires_at: ext.vigencia ?? undefined,
      }, ...prev]);
      setClientsExternal(prev => prev.filter(e => e.external_member_id !== ext.external_member_id));
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
    } catch {
      toast.error("No se pudo agregar al cliente");
    } finally {
      setAddingExternalId(null);
    }
  };

  // ── Popup asignar cliente (TAD scan o botón User toolbar) ──────────────────

  /**
   * Abre el popup en modo "scan": llega un código TAD del scanner. Busca
   * primero en BD local (por external_member_id), si no está consulta Supabase.
   * Si encuentra, muestra tarjeta + botón "Asignar". Si no, toast error.
   */
  const openCustomerScanPopup = async (code: string) => {
    setAssignCustomerPopup({
      mode: 'scan', candidate: null, search: code, searching: true,
      searchResults: { locales: [], externos: [] }, assigning: false,
      createForm: { open: false, name: "", phone: "", email: "", saving: false },
    });
    try {
      // Primero busca local por external_member_id (no recreates cliente existente).
      const localRes = await getCustomers({ search: code, per_page: 5 });
      const localList = Array.isArray(localRes) ? localRes : (localRes as { data: any[] }).data ?? [];
      const localMatch = localList.find((c: any) => c.external_member_id === code);
      if (localMatch) {
        const cust: Customer = {
          id: String(localMatch.id), name: localMatch.name,
          phone: localMatch.phone ?? undefined, email: localMatch.email ?? undefined,
          points: localMatch.points, external_member_id: code,
          member_status: localMatch.member_status ?? undefined,
          member_level: localMatch.member_level ?? undefined,
          member_expires_at: localMatch.member_expires_at ?? undefined,
          member_debt: localMatch.member_debt ?? undefined,
        };
        setAssignCustomerPopup(p => p ? { ...p, candidate: { type: 'local', customer: cust }, searching: false } : null);
        return;
      }
      // No en local → busca Supabase.
      const ext = await lookupCardCode(code);
      if (ext) {
        setAssignCustomerPopup(p => p ? { ...p, candidate: { type: 'external', ext }, searching: false } : null);
      } else {
        toast.error(`Tarjeta ${code} no encontrada en socios Tadaima.`);
        setAssignCustomerPopup(null);
      }
    } catch {
      toast.error("Error al consultar al socio. Reintenta.");
      setAssignCustomerPopup(null);
    }
  };

  /** Abre el popup en modo manual: cajero clickea botón User del toolbar. */
  const openCustomerManualPopup = () => {
    if (activeMesa.customerId) {
      toast.info("Esta venta ya tiene cliente. Quítalo desde el resumen si quieres cambiarlo.");
      return;
    }
    setAssignCustomerPopup({
      mode: 'manual', candidate: null, search: "", searching: false,
      searchResults: { locales: [], externos: [] }, assigning: false,
      createForm: { open: false, name: "", phone: "", email: "", saving: false },
    });
  };

  /** Búsqueda debounced del popup en modo manual. Local instant + Supabase fallback. */
  useEffect(() => {
    if (!assignCustomerPopup || assignCustomerPopup.mode !== 'manual') return;
    const q = assignCustomerPopup.search;
    // Filtro local instantáneo desde el cache RQ.
    const locales = filterLocalCustomers(q);
    setAssignCustomerPopup(p => p ? {
      ...p,
      searchResults: { locales, externos: [] },
      searching: false,
    } : null);

    if (locales.length > 0 || q.trim().length < 2) return;

    // 0 locales + query específica → Supabase con leyenda visible.
    setAssignCustomerPopup(p => p ? { ...p, searching: true } : null);
    const t = setTimeout(async () => {
      try {
        const externos = await searchExternalCustomers(q.trim());
        setAssignCustomerPopup(p => p ? {
          ...p,
          searchResults: { ...p.searchResults, externos },
          searching: false,
        } : null);
      } catch {
        setAssignCustomerPopup(p => p ? { ...p, searching: false } : null);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [assignCustomerPopup?.search, assignCustomerPopup?.mode, filterLocalCustomers]);

  /** Asigna el candidato al mesa actual. Si es externo, primero lo crea en BD. */
  /**
   * Pre-check del límite de preventa POR CLIENTE Y TIENDA: por cada catálogo de
   * preventa en el carrito, consulta cuánto ya tiene ese cliente en esta tienda
   * (identidad amplia en el backend: id/teléfono/socio Tadaima) y avisa si la venta lo
   * pasaría del tope. Devuelve null si todo OK. El backend igual valida al cobrar.
   */
  const checkPreventaCustomerLimit = async (customerId: number): Promise<string | null> => {
    const catalogItems = (activeMesa?.items ?? []).filter(i => i.sellingCatalogId != null);
    if (catalogItems.length === 0) return null;
    const byCatalog = new Map<number, { qty: number; name: string }>();
    for (const it of catalogItems) {
      const cid = it.sellingCatalogId!;
      const e = byCatalog.get(cid) ?? { qty: 0, name: it.product.name };
      e.qty += it.quantity;
      byCatalog.set(cid, e);
    }
    for (const [catalogId, { qty, name }] of byCatalog) {
      try {
        const usage = await getCatalogCustomerUsage(catalogId, customerId, activeStore?.id);
        if (usage.limit != null && usage.used + qty > usage.limit) {
          const left = Math.max(0, usage.limit - usage.used);
          return left > 0
            ? `Este cliente ya tiene ${usage.used} de "${name}" en esta tienda (límite ${usage.limit} por cliente). Solo puede llevar ${left} más.`
            : `Este cliente ya tiene ${usage.used}/${usage.limit} de "${name}" en esta tienda — no se le puede vender más.`;
        }
      } catch {
        // Si la consulta falla no bloqueamos en UI — el backend valida al cobrar.
      }
    }
    return null;
  };

  const confirmAssignCustomer = async (candidate: { type: 'local'; customer: Customer } | { type: 'external'; ext: ExternalCardLookup }) => {
    setAssignCustomerPopup(p => p ? { ...p, assigning: true } : null);
    setCustomerLimitWarning(null);
    try {
      if (candidate.type === 'local') {
        const limitErr = await checkPreventaCustomerLimit(Number(candidate.customer.id));
        if (limitErr) {
          setCustomerLimitWarning(limitErr);
          toast.error(limitErr, { duration: 7000 });
          setAssignCustomerPopup(p => p ? { ...p, assigning: false } : null);
          return;
        }
        // Socio Tadaima: refresca su estatus desde Supabase para decidir el precio
        // con datos al día (el spinner "asignando" cubre la latencia). Si Supabase
        // no responde, se usa el snapshot en cache — nunca bloquea la asignación.
        let cust = candidate.customer;
        if (cust.external_member_id) {
          try {
            const fresh = await refreshMember(Number(cust.id));
            cust = {
              ...cust,
              member_status:     fresh.member_status ?? null,
              member_level:      fresh.member_level ?? null,
              member_expires_at: fresh.member_expires_at ?? null,
              member_debt:       fresh.member_debt ?? null,
            };
            void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
          } catch { /* usa el snapshot en cache */ }
        }
        setCustomer(cust);
        toast.success(`Cliente asignado: ${cust.name}`);
      } else {
        const ext = candidate.ext;
        const newCust = await createCustomer({
          name:               ext.name ?? ext.external_member_id,
          phone:              ext.phone ?? undefined,
          email:              ext.email || undefined,
          external_member_id: ext.external_member_id,
          member_status:      ext.estatus  ?? undefined,
          member_level:       ext.nivel    ?? undefined,
          member_expires_at:  ext.vigencia ?? undefined,
        });
        const limitErr = await checkPreventaCustomerLimit(newCust.id);
        if (limitErr) {
          setCustomerLimitWarning(limitErr);
          toast.error(limitErr, { duration: 7000 });
          setAssignCustomerPopup(p => p ? { ...p, assigning: false } : null);
          return;
        }
        // ext viene fresco de Supabase (búsqueda/scan recién hechos) → su estatus
        // ya es el actual; no hace falta refresh extra.
        const cust: Customer = {
          id: String(newCust.id), name: newCust.name,
          phone: newCust.phone ?? undefined, email: newCust.email ?? ext.email ?? undefined,
          points: newCust.points, external_member_id: ext.external_member_id,
          member_status:     ext.estatus  ?? undefined,
          member_level:      ext.nivel    ?? undefined,
          member_expires_at: ext.vigencia ?? undefined,
          member_debt:       ext.debt     ?? undefined,
        };
        setCustomer(cust);
        toast.success(`Socio Tadaima agregado y asignado: ${newCust.name}`);
        void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      }
      setAssignCustomerPopup(null);
    } catch (err: unknown) {
      // Mostrar el motivo real del backend en vez de un genérico: ayuda a
      // diagnosticar (el upsert por socio ya evita el 422 de reimportación).
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "No se pudo asignar al cliente.";
      toast.error(msg);
      setAssignCustomerPopup(p => p ? { ...p, assigning: false } : null);
    }
  };

  /** Crea un cliente nuevo desde el form inline del popup manual + lo asigna a la mesa. */
  const submitCreateCustomer = async () => {
    const p = assignCustomerPopup;
    if (!p) return;
    const name = p.createForm.name.trim();
    if (!name) {
      toast.error("Nombre requerido");
      return;
    }
    // Mismos regex compartidos que Sucursales/Usuarios (lib/validation.ts) —
    // el label inline ya avisa; esto cubre el submit por Enter.
    const phoneTrim = p.createForm.phone.trim();
    const emailTrim = p.createForm.email.trim();
    if (phoneTrim && !isValidPhone(phoneTrim)) {
      toast.error("Teléfono inválido: deben ser 10 dígitos (ej. 55 1234 5678)");
      return;
    }
    if (emailTrim && !isValidEmail(emailTrim)) {
      toast.error("Correo inválido (ej. cliente@correo.com)");
      return;
    }
    setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, saving: true } } : null);
    try {
      const newCust = await createCustomer({
        name,
        phone: phoneTrim || undefined,
        email: emailTrim || undefined,
      });
      const limitErr = await checkPreventaCustomerLimit(newCust.id);
      if (limitErr) {
        toast.error(limitErr, { duration: 7000 });
        setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, saving: false } } : null);
        return;
      }
      const cust: Customer = {
        id: String(newCust.id), name: newCust.name,
        phone: newCust.phone ?? undefined, email: newCust.email ?? undefined,
        points: newCust.points,
      };
      setCustomer(cust);
      toast.success(`Cliente creado y asignado: ${newCust.name}`);
      void queryClient.invalidateQueries({ queryKey: queryKeys.customers.all });
      setAssignCustomerPopup(null);
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message) : "No se pudo crear el cliente";
      toast.error(msg);
      setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, saving: false } } : null);
    }
  };

  const handleAddExtCust = async (ext: ExternalCardLookup) => {
    try {
      const newCust = await createCustomer({
        name:               ext.name ?? ext.external_member_id,
        phone:              ext.phone ?? undefined,
        email:              ext.email || undefined,
        external_member_id: ext.external_member_id,
        member_status:      ext.estatus  ?? undefined,
        member_level:       ext.nivel    ?? undefined,
        member_expires_at:  ext.vigencia ?? undefined,
      });
      const custObj: Customer = {
        id: String(newCust.id),
        name: newCust.name,
        phone: newCust.phone ?? undefined,
        email: newCust.email ?? ext.email ?? undefined,
        points: newCust.points,
        external_member_id: ext.external_member_id,
        member_status:     ext.estatus  ?? undefined,
        member_level:      ext.nivel    ?? undefined,
        member_expires_at: ext.vigencia ?? undefined,
        member_debt:       ext.debt     ?? undefined,
      };
      setCustomers([custObj]);
      setExtSearchResults([]);
      setCustomer(custObj);
      toast.success(`Socio Tadaima agregado: ${newCust.name}`);
    } catch {
      toast.error("No se pudo agregar al socio");
    }
  };

  const addMesa = () => {
    // La caja main (1ra) es la principal — cada caja extra es una sub-caja para
    // vender a otro cliente. No tiene sentido abrir otra si la actual está vacía.
    if (!activeMesa || activeMesa.items.length === 0) {
      toast.warning("Agrega al menos un producto a la caja actual antes de abrir otra.", {
        icon: <ShoppingBag className="text-amber-500" size={16} />,
        style: { background: '#1a1400', color: '#fbbf24', border: '1px solid #78350f' },
      });
      return;
    }
    const m = makeMesa(undefined, startingPayment(favoritePayment));
    setMesas(prev => [...prev, m]);
    setActiveMesaId(m.id);
  };

  // ─── Stock cross-caja (solo tabs del mismo browser, ADR-014) ────────────────
  // Lee el state local mesas[]. Tabs distintas del mismo browser comparten state
  // vía zustand persist + storage events. Cajeros en máquinas distintas NO se
  // ven entre sí durante el armado — la garantía real ocurre en el backend al
  // detonar el cobro (CheckoutService::reserveStock con lockForUpdate).
  const reservedInOtherMesas = useCallback((productId: string, excludeMesaId: string): number =>
    mesas
      .filter(m => m.id !== excludeMesaId)
      .reduce((s, m) => s + m.items
        .filter(i => i.product.id === productId && i.sellingCatalogId == null && !i.isFromPreSale)
        .reduce((q, i) => q + i.quantity, 0), 0), [mesas]);

  // Stock real disponible para la caja actual = stock total − reservado en otras cajas.
  const availableStockFor = useCallback((product: Product, currentMesaId: string): number | undefined => {
    const total = product.stock_details?.tienda ?? product.stock;
    if (total === undefined) return undefined;
    return Math.max(0, total - reservedInOtherMesas(product.id, currentMesaId));
  }, [reservedInOtherMesas]);

  // Sin piezas en Exhibición en una venta normal (la preventa no usa ese stock).
  const isSoldOutInCaja = (p: Product): boolean =>
    !activeMesa?.isPreventa && p.is_assigned !== false
    && p.stock_details !== undefined && p.stock_details.tienda <= 0;

  // Abre el modal "Agregar stock" para un producto/tomo no asignado a esta tienda.
  // Paquetes (2026-12-09): no tienen stock propio; se vende de sus piezas.
  const openStockFor = (p: Product) => {
    if (p.product_type === "bundle") { toast.info(BUNDLE_STOCK_FROM_PIECES); return; }
    setStockModalProduct({
      id: Number(p.id),
      name: p.name + (p.volume_number != null ? ` Vol. ${p.volume_number}` : ""),
      kind: p.product_type === "manga" ? "manga" : "product",
    });
  };

  const removeMesa = (id: string) => {
    if (mesas.length <= 1) return;
    setMesas(prev => {
      const next = prev.filter(m => m.id !== id);
      if (activeMesaId === id) setActiveMesaId(next[0].id);
      return next;
    });
  };

  /**
   * Agregar producto al carrito (ADR-014: client-authoritative cart).
   * Solo toca el state local `mesas[]` (persiste a localStorage vía zustand
   * snapshot). El backend se entera del carrito al detonar el cobro en
   * handleCheckout, no antes. Resultado: cero requests por click, sin race
   * conditions, multi-tab del mismo browser sigue sincronizando vía
   * BroadcastChannel del zustand persist.
   */
  /**
   * Agregar producto desde SCANNER. Reglas (Joel 2026-05-25):
   *  - Si el producto NO está en venta → crear fila con qty=1.
   *  - Si YA está en venta → NO sumar, NO crear fila duplicada. Toast info.
   *  - El cajero solo puede subir cantidad con +/− manual.
   *
   * Función separada de `addToCart` porque ese sí suma (es el comportamiento
   * normal de clicks en catálogo / preventas / etc).
   */
  const addScanToCart = (product: Product, priceLevel: PriceLevel = "a"): void => {
    const mesaId = activeMesa.id;
    // Sin precio no se vende (precargado con solo costo, 2026-12-04): el
    // servidor también lo rechaza; aquí se avisa antes de armar la venta.
    if (!activeMesa?.isPreventa && !hasSalePrice(product)) {
      toast.error(`${product.name}: ${NO_SALE_PRICE_MESSAGE}`);
      return;
    }
    // Socio Tadaima sin tarjeta → el item entra con precio socio (b).
    if (priceLevel === "a" && activeMesa?.customerSocioEligible && !activeMesa?.isPreventa && !methodForcesNormalPrice(activeMesa?.paymentMethod) && (product.price_b ?? 0) > 0) {
      priceLevel = "b";
    }
    const exists = activeMesa.items.some(i => i.product.id === product.id);
    if (exists) {
      toast.info(`${product.name} ya está en la venta · usa + para sumar`);
      return;
    }
    // Stock guard idéntico al de addToCart, pero antes de mutar.
    if (!activeMesa.isPreventa) {
      // Paquete con sus piezas a la vista: el aviso lo da la pieza que falta (abajo).
      const available = hasKnownPieces(product) ? undefined : availableStockFor(product, mesaId);
      if (available !== undefined && available < 1) {
        const reserved = reservedInOtherMesas(product.id, mesaId);
        toast.error(
          reserved > 0
            ? `Stock insuficiente: 0 disponible(s) (${reserved} reservado(s) en otra caja).`
            : `Stock insuficiente: sin unidades disponibles.`,
        );
        return;
      }
      // Paquetes (2026-12-09): la pieza suelta y la del paquete salen del mismo stock.
      const shortage = pieceShortage(mesas, mesaId, product, 1);
      if (shortage) { toast.error(pieceShortageMessage(shortage)); return; }
    }
    const unitPrice =
      priceLevel === "b" && product.price_b ? product.price_b :
      priceLevel === "c" && product.price_c ? product.price_c :
      priceLevel === "d" && product.price_d ? product.price_d :
      priceLevel === "e" && product.price_e ? product.price_e :
      product.price_a || 0;

    let actuallyAdded = false;
    updMesa(mesaId, m => {
      // Double-check dentro del updater por si hay race condition entre
      // dos escaneos concurrentes que pasaron el primer check.
      if (m.items.some(i => i.product.id === product.id)) return m;
      actuallyAdded = true;
      const newItem = {
        lineId: newLineId(),
        product, quantity: 1, priceLevel,
        ...(m.isPreventa ? { depositAmount: unitPrice } : {}),
      };
      const newItems = [...m.items, newItem];
      // Auto-switch simétrico y CON aviso (2026-07-24): antes esta rama
      // (escaneo) cambiaba el método en silencio, y solo-tarjeta no disparaba
      // nada. Cambiar de método dispara repriceForSocio, o sea mueve precios:
      // hacerlo callado es inaceptable.
      const cambio = autoSwitchMethod(newItems, m.paymentMethod);
      return { ...m, items: newItems, paymentMethod: cambio?.metodo ?? m.paymentMethod };
    });
    if (actuallyAdded) toast.success(`Agregado: ${product.name}`);
  };

  /**
   * Si el carrito quedó con artículos que exigen un método distinto al actual,
   * devuelve a cuál cambiar y avisa NOMBRANDO el producto.
   *
   * Es simétrico a propósito: antes solo miraba "cash_only", así que un
   * producto solo-tarjeta no disparaba nada y el cajero se topaba con el
   * botón gris. Y avisa siempre porque cambiar de método dispara
   * `repriceForSocio` — o sea, mueve precios.
   *
   * Solo mira los flags del PRODUCTO, no los de la promo: la promo depende del
   * cálculo (que aquí todavía no corre) y su bloqueo lo comunica el banner.
   */
  const autoSwitchMethod = (
    items: CartItem[],
    actual: PaymentMethod,
  ): { metodo: PaymentMethod } | null => {
    // Mixto nunca se cambia solo (como siempre): el banner de bloqueo avisa y el
    // cajero decide. Cambiarlo aquí dejaría el par, el monto y la terminal del
    // Mixto colgados en la mesa.
    const esEfectivo = ["Efectivo", "Dólares", "Transferencia"].includes(actual);
    const culpableEfectivo = items.find(i => i.product.allow_card === false || i.sellingCatalogId != null);
    const culpableTarjeta  = items.find(i => i.product.allow_cash === false);

    if (actual === "Tarjeta" && culpableEfectivo) {
      const nombre = culpableEfectivo.product.name;
      toast.info(`Cambié el método a Efectivo: "${nombre}" solo se cobra en efectivo.`, {
        icon: <AlertTriangle className="text-amber-500" size={16} />,
        style: { background: "#1a1400", color: "#fbbf24", border: "1px solid #78350f" },
      });
      return { metodo: "Efectivo" };
    }
    if (esEfectivo && culpableTarjeta && !culpableEfectivo) {
      const nombre = culpableTarjeta.product.name;
      toast.info(`Cambié el método a Tarjeta: "${nombre}" solo se cobra con tarjeta.`, {
        icon: <AlertTriangle className="text-amber-500" size={16} />,
        style: { background: "#1a1400", color: "#fbbf24", border: "1px solid #78350f" },
      });
      return { metodo: "Tarjeta" };
    }
    return null;
  };

  const addToCart = (product: Product, priceLevel: PriceLevel = "a", quantity: number = 1) => {
    const mesaId = activeMesa.id;
    // Sin precio no se vende (ver addScanToCart).
    if (!activeMesa?.isPreventa && !hasSalePrice(product)) {
      toast.error(`${product.name}: ${NO_SALE_PRICE_MESSAGE}`);
      return;
    }
    // Socio Tadaima sin tarjeta → el item entra con precio socio (b), salvo que
    // el cajero haya forzado nivel mayorista (c/d/e) o el producto no tenga
    // precio socio configurado (price_b).
    if (priceLevel === "a" && activeMesa?.customerSocioEligible && !activeMesa?.isPreventa && !methodForcesNormalPrice(activeMesa?.paymentMethod) && (product.price_b ?? 0) > 0) {
      priceLevel = "b";
    }
    // Con Descuentos v2 el mismo producto puede vivir en 2+ líneas (split).
    // Solo se fusiona en una línea "plana" (sin descuento/dañado/preventa/
    // comentario) del mismo nivel; el guard de stock suma TODAS las líneas.
    const isMergeable = (i: CartItem) =>
      i.product.id === product.id && i.priceLevel === priceLevel && acceptsNewUnits(i);
    const productQtyInMesa = activeMesa.items
      .filter(i => i.product.id === product.id)
      .reduce((s, i) => s + i.quantity, 0);
    const newQty = productQtyInMesa + quantity;

    // Stock cross-caja (solo tabs del mismo browser): si otra caja ya tiene
    // este producto en su carrito, no pasarse del stock_total del catálogo.
    if (!activeMesa.isPreventa) {
      const available = hasKnownPieces(product) ? undefined : availableStockFor(product, mesaId);
      if (available !== undefined && newQty > available) {
        const reserved = reservedInOtherMesas(product.id, mesaId);
        toast.error(
          reserved > 0
            ? `Stock insuficiente: ${available} disponible(s) (${reserved} reservado(s) en otra caja).`
            : `Stock insuficiente: solo quedan ${available} disponible(s).`,
        );
        return;
      }
      const shortage = pieceShortage(mesas, mesaId, product, newQty);
      if (shortage) { toast.error(pieceShortageMessage(shortage)); return; }
    }

    const unitPrice =
      priceLevel === "b" && product.price_b ? product.price_b :
      priceLevel === "c" && product.price_c ? product.price_c :
      priceLevel === "d" && product.price_d ? product.price_d :
      priceLevel === "e" && product.price_e ? product.price_e :
      product.price_a || 0;

    updMesa(mesaId, m => {
      const ex = m.items.find(isMergeable);

      if (m.isPreventa) {
        const maxStock = product.stock_details?.preventa;
        if (maxStock !== undefined && ex && ex.quantity + quantity > maxStock) {
          toast.error(`Límite de preventa alcanzado: ${maxStock} unidad(es)`);
          return m;
        }
      }

      const newItems = ex
        ? m.items.map(i => i.lineId === ex.lineId
            ? {
                ...i,
                quantity: i.quantity + quantity,
                ...(m.isPreventa ? { depositAmount: (i.depositAmount ?? 0) + unitPrice * quantity } : {}),
              }
            : i)
        : [...m.items, {
            lineId: newLineId(),
            product, quantity, priceLevel,
            ...(m.isPreventa ? { depositAmount: unitPrice * quantity } : {}),
          }];

      const cambio = autoSwitchMethod(newItems, m.paymentMethod);
      return { ...m, items: newItems, paymentMethod: cambio?.metodo ?? m.paymentMethod };
    });
  };

  /**
   * Quitar producto del carrito (ADR-014: solo state local, sin sync server).
   */
  const removeFromCart = (lineId: string) => {
    const mesaId = activeMesa.id;
    updMesa(mesaId, m => {
      const removed = m.items.find(i => i.lineId === lineId);
      const items = m.items.filter(i => i.lineId !== lineId);
      if (!removed?.isFromPreSale || !m.loadedPreSaleOrderId) return { ...m, items };

      // Partida de un folio cargado: quitarla = «no se entrega hoy». El cobro
      // baja a lo que falta de las partidas que quedan; la que se quita conserva
      // su anticipo y su saldo en el folio. Sin partidas, el folio se descarga.
      const remaining = items.filter(i => i.isFromPreSale);
      if (remaining.length === 0) {
        const { loadedPreSaleOrderId: _orderId, loadedPreSaleOrderCode: _orderCode, ...unloaded } = m;
        return { ...unloaded, items, depositAmount: 0, loadedPreSaleOldDebt: undefined };
      }
      return { ...m, items, depositAmount: presaleLoadedCharge(remaining, m.loadedPreSaleOldDebt ?? 0) };
    });
  };

  /**
   * Cambiar cantidad de un item (+ / − en el carrito). ADR-014: solo state local.
   * Sin más toast "Sincronizando…" porque no hay nada que sincronizar — el server
   * se entera del carrito completo al detonar el cobro.
   */
  const changeQty = (lineId: string, d: number) => {
    const mesaId = activeMesa.id;
    const currentItem = activeMesa.items.find(i => i.lineId === lineId);
    if (!currentItem) return;
    const oldQty = currentItem.quantity;
    const newQty = oldQty + d;

    if (activeMesa.isPreventa) {
      const maxStock = currentItem.product.stock_details?.preventa;
      if (maxStock !== undefined && newQty > maxStock) {
        toast.error(`Límite de preventa: ${maxStock} unidad(es)`);
        return;
      }
    }

    if (d > 0 && currentItem.unitLimit !== undefined && newQty > currentItem.unitLimit) {
      toast.error(`Límite por cliente alcanzado: ${currentItem.unitLimit} unidad(es)`);
      return;
    }

    // Stock cross-tab (mismo browser): respeta lo que tienen otras cajas/mesas locales.
    // Con líneas split del mismo producto, el guard compara la SUMA de todas
    // sus líneas en esta mesa (no solo la línea que se está incrementando).
    if (d > 0 && !activeMesa.isPreventa && currentItem.sellingCatalogId == null && !currentItem.isFromPreSale) {
      const otherLinesQty = activeMesa.items
        .filter(i => i.product.id === currentItem.product.id && i.lineId !== lineId)
        .reduce((s, i) => s + i.quantity, 0);
      const available = hasKnownPieces(currentItem.product) ? undefined : availableStockFor(currentItem.product, mesaId);
      if (available !== undefined && newQty + otherLinesQty > available) {
        const reserved = reservedInOtherMesas(currentItem.product.id, mesaId);
        toast.error(
          reserved > 0
            ? `Stock insuficiente: ${available} disponible(s) (${reserved} reservado(s) en otra caja).`
            : `Stock insuficiente: solo quedan ${available} disponible(s).`,
        );
        return;
      }
      const shortage = pieceShortage(mesas, mesaId, currentItem.product, newQty + otherLinesQty);
      if (shortage) { toast.error(pieceShortageMessage(shortage)); return; }
    }

    const unitPrice = currentItem.depositAmount != null && currentItem.quantity > 0
      ? currentItem.depositAmount / currentItem.quantity
      : getItemPrice(currentItem);

    updMesa(mesaId, m => ({
      ...m,
      items: m.items
        .map(i => i.lineId === lineId
          ? {
              ...i,
              quantity: newQty,
              // Escala el anticipo proporcional cuando aplica:
              //  - modo preventa explícita (m.isPreventa)
              //  - item de catálogo en mixed-cart (sellingCatalogId)
              // Sin la segunda condición, +/- subía qty pero no escalaba
              // el depositAmount del catálogo y el total a cobrar quedaba
              // congelado en el anticipo inicial (bug reportado en QA).
              ...((m.isPreventa || i.sellingCatalogId != null) && i.depositAmount != null
                ? { depositAmount: Math.max(0, unitPrice * newQty) }
                : {}),
            }
          : i)
        .filter(i => i.quantity > 0),
    }));
  };

  const changeDeposit = (val: number) => updMesa(activeMesa.id, m => ({ ...m, depositAmount: val }));

  // El nivel se elige a mano sin candados: a un socio inactivo el cajero puede
  // darle precio Socio (2026-11-18). Lo único automático es el socio ACTIVO.
  const changeLevel = (lineId: string, level: PriceLevel) => {
    updMesa(activeMesa.id, m => ({ ...m, items: m.items.map(i => i.lineId === lineId ? { ...i, priceLevel: level } : i) }));
  };

  const toggleDamaged = (lineId: string) =>
    updMesa(activeMesa.id, m => ({
      ...m,
      items: m.items.map(i => {
        if (i.lineId !== lineId) return i;
        const willBeDamaged = !i.isDamaged;
        if (willBeDamaged && (i.product.stock_damaged ?? 0) <= 0) {
          toast.error("Este producto no tiene unidades dañadas registradas");
          return i;
        }
        // Al activar, pre-carga el precio actual como punto de partida
        const suggestedPrice = (() => {
          let base = i.product.price_a || 0;
          if (i.priceLevel === "b" && i.product.price_b) base = i.product.price_b;
          if (i.priceLevel === "c" && i.product.price_c) base = i.product.price_c;
          return base;
        })();
        // La mercancía dañada no se aumenta (el server lo rechaza): al marcarla
        // se quita el aumento que tuviera la línea.
        const { surcharge: _noSurcharge, ...rest } = i;
        return { ...(willBeDamaged ? rest : i), isDamaged: willBeDamaged, damagedPrice: willBeDamaged ? suggestedPrice : undefined };
      }),
    }));

  const setDamagedPrice = (lineId: string, price: number) =>
    updMesa(activeMesa.id, m => ({
      ...m,
      // round2: el input numérico permite >2 decimales y un precio como 33.335
      // desincroniza el amount del pago (redondeado) vs items[].price (crudo).
      items: m.items.map(i => i.lineId === lineId ? { ...i, damagedPrice: Math.round(Math.max(0, price) * 100) / 100 } : i),
    }));



  const setPayment = (pm: PaymentMethod) => {
    // Log de pagos: deja rastro del cambio de método en la ventanita.
    if (pm !== activeMesa?.paymentMethod) pushPayLog(`Método → ${pm}`, "info");
    // Tarjeta y Transferencia no usan campo de efectivo recibido — limpiarlo para
    // evitar que un monto residual (escrito antes en Dólares/Efectivo) se cuele al
    // ticket como "Recibido $100" cuando realmente se cobró el total con tarjeta.
    if (pm === "Tarjeta" || pm === "Transferencia") {
      setCashReceived("");
    }
    // Mixto no admite dólares (el esperado USD del corte no distingue la
    // porción efectivo) — se limpian por si venían de Efectivo.
    if (pm === "Mixto") {
      setCashReceivedUsd("");
      setUsdApplied(false);
    }
    if (pm === "Tarjeta") {
      openTerminalModal("Tarjeta");
    } else {
      updMesa(activeMesa.id, m => {
        const stayMixto = pm === "Mixto" && m.paymentMethod === "Mixto";
        // Al entrar a Mixto arranca con Efectivo + Transferencia (sin tarjeta);
        // el cajero elige otro par abajo.
        const pair = stayMixto ? normalizeMixPair(m.mixPair) : DEFAULT_MIX_PAIR;
        const withCard = pm === "Mixto" && mixHasCard(pair);
        return {
          ...m,
          paymentMethod: pm,
          selectedTerminalId: withCard ? m.selectedTerminalId : undefined,
          // El monto capturado solo vive mientras el método sea Mixto (y con
          // el mismo par: al entrar a Mixto empieza vacío).
          transferAmount: stayMixto ? (m.transferAmount ?? "") : "",
          mixPair: pm === "Mixto" ? pair : undefined,
          // Solo el socio activo se re-precia; un precio Socio puesto a mano se
          // conserva. Mixto (con o sin tarjeta) no fuerza Normal: solo la Tarjeta sola.
          items: repriceOnPaymentChange(m.items, { socioEligible: !!m.customerSocioEligible, isPreventa: !!m.isPreventa }),
        };
      });
    }
  };

  /**
   * Elige los dos métodos del Mixto (2026-11-28). Con tarjeta se pide la
   * terminal. El precio NO cambia: en Mixto la tarjeta solo es cómo se cobra
   * (Joel 2026-11-28); la Tarjeta sola sigue cobrando Normal.
   */
  const setMixPair = (pair: MixPair) => {
    const current = normalizeMixPair(activeMesa?.mixPair);
    if (sameMixPair(current, pair)) return;
    pushPayLog(`Mixto → ${mixPairLabel(pair)}`, "info");
    const withCard = mixHasCard(pair);
    if (!mixHasCash(pair)) {
      setCashReceived("");
    }
    updMesa(activeMesa.id, m => ({
      ...m,
      mixPair: pair,
      transferAmount: "",
      selectedTerminalId: withCard ? m.selectedTerminalId : undefined,
    }));
    if (withCard && !activeMesa?.selectedTerminalId) openTerminalModal("Mixto");
  };

  // Check de favorito en el menú de método: uno solo; tocar el actual lo quita.
  // No cambia la venta en curso — aplica desde la siguiente.
  const toggleFavoritePayment = (pm: PaymentMethod) => {
    if (pm === "Dólares") return;
    const terminalId = activeMesa?.paymentMethod === "Tarjeta" ? activeMesa.selectedTerminalId : undefined;
    const next = toggleFavorite(favoritePayment, pm, terminalId);
    saveFavoritePayment(user?.id, next);
    setFavoritePayment(next);
    if (next) {
      toast.success(`${pm} quedó como favorito: cada venta nueva arranca así.`, { duration: 3500 });
    } else {
      toast.info("Sin método favorito: cada venta nueva arranca en Efectivo.", { duration: 3500 });
    }
  };

  const selectTerminal = (terminalId: number) => {
    const wasSocio = !!activeMesa?.customerSocioEligible;
    // Terminal de la parte con tarjeta de un Mixto: el método se queda en Mixto.
    if (terminalFor === "Mixto" && activeMesa?.paymentMethod === "Mixto") {
      updMesa(activeMesa.id, m => ({ ...m, selectedTerminalId: terminalId }));
      setShowTerminalModal(false);
      return;
    }
    updMesa(activeMesa.id, m => ({
      ...m,
      paymentMethod: "Tarjeta",
      selectedTerminalId: terminalId,
      transferAmount: "",
      mixPair: undefined,
      // Tarjeta bancaria → precio normal (la tienda absorbe la comisión).
      items: repriceForSocio(m.items, "a"),
    }));
    setShowTerminalModal(false);
    // Favorito = Tarjeta: recuerda la última terminal para la siguiente venta.
    const nextFav = withFavoriteTerminal(favoritePayment, terminalId);
    if (nextFav !== favoritePayment) {
      saveFavoritePayment(user?.id, nextFav);
      setFavoritePayment(nextFav);
    }
    if (wasSocio) {
      toast.info("Con tarjeta se cobra precio normal (la tienda absorbe la comisión).", { duration: 4000 });
    }
  };

  const togglePreventa = () => {
    const turningOn = !activeMesa.isPreventa;
    updMesa(activeMesa.id, m => {
      const nextVal = !m.isPreventa;
      const nextPayment: PaymentMethod = m.paymentMethod;
      // Reset items that don't have preventa stock if turning ON. El cobro de
      // preventa no guarda sale_items: el comentario de la línea se perdería en
      // silencio, así que se limpia aquí (y el menú ⋮ ya no lo ofrece).
      const nextItems = nextVal
        ? m.items
            .filter(i => (i.product.stock_details?.preventa || 0) > 0)
            .map(i => withLineComment(i, ""))
        : m.items;

      return {
        ...m,
        isPreventa: nextVal,
        paymentMethod: nextPayment,
        ...(nextPayment !== "Tarjeta" ? { selectedTerminalId: undefined } : {}),
        depositAmount: 0,
        items: nextItems,
      };
    });
    // Auto-open catalog in preventa mode so user picks products immediately
    if (turningOn) {
      setShowCatalog(true);
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
    }
  };

  // (El descuento global "Promo" fue reemplazado por descuentos POR LÍNEA —
  //  ver applyLineAdjustmentTo/removeLineAdjustmentFrom, Descuentos v2 2026-07-14.)

  const setCustomer = (c: Customer) => {
    const isSocio = !!c.external_member_id;
    const eligible = isSocio && isSocioEligible(c);
    updMesa(activeMesa.id, m => ({
      ...m,
      customerId: c.id,
      customerName: c.name,
      customerPhone: c.phone ?? "",
      customerEmail: c.email ?? "",
      customerIsSocio: isSocio,
      customerSocioEligible: eligible,
      isNewCustomer: false,
      // Socio Tadaima ACTIVO → precio socio (salvo tarjeta o preventa). Socio
      // inactivo entra a precio normal; el cajero puede ponerle Socio a mano.
      items: repriceForSocio(m.items, (eligible && !methodForcesNormalPrice(m.paymentMethod) && !m.isPreventa) ? "b" : "a"),
    }));
    setCustomerSearch(c.name);
    setShowCustDrop(false);
    if (isSocio && !eligible) {
      toast.info("Socio inactivo: se cobra precio normal.", {
        description: "Si quieres darle precio Socio, elígelo a mano en la línea.",
        duration: 6000,
      });
    }
  };

  /**
   * Quitar cliente asignado a la venta activa. Disponible para todos los roles
   * mientras la caja está abierta y se está vendiendo — útil cuando el cajero
   * se equivocó de cliente o el cliente decidió no usar su credencial.
   *
   * Bloqueado solo cuando la venta es PREVENTA cargada de un folio existente
   * (el folio ya tiene customer_id en backend; quitarlo aquí lo desincronizaría
   * con la fila de pre_sale_orders).
   */
  const clearCustomer = () => {
    if (activeMesa.loadedPreSaleOrderId) {
      toast.error("No se puede quitar el cliente de un folio cargado.");
      return;
    }
    updMesa(activeMesa.id, m => ({
      ...m,
      customerId: undefined,
      customerName: undefined,
      customerPhone: "",
      customerEmail: "",
      customerIsSocio: false, customerSocioEligible: false,
      isNewCustomer: false,
      // Sin cliente → precio normal.
      items: repriceForSocio(m.items, "a"),
    }));
    setCustomerSearch("");
    toast.info("Cliente quitado de la venta");
  };

  /**
   * Vaciar carrito (ADR-014: solo state local). zustand snapshot persistido se
   * actualiza automáticamente vía el useEffect que escucha cambios de mesas[].
   */
  // ── Split por método de pago ──────────────────────────────────────────────
  /** Método más razonable para cobrar un conjunto de items conflictivos. */
  const methodForItems = useCallback((items: CartItem[]): PaymentMethod => {
    const allCard = items.every(i =>
      i.sellingCatalogId == null &&
      i.product.allow_card !== false &&
      i.product.allow_cash === false  // realmente solo Tarjeta
    );
    if (allCard) return "Tarjeta";
    return "Efectivo";
  }, []);

  /**
   * Mueve los items que NO aceptan el método actual a otra caja libre (o crea
   * una nueva si todas están ocupadas). Copia el cliente y asigna el método
   * apropiado al destino. Útil cuando hay preventa + producto solo-tarjeta en
   * el mismo carrito (escenario que Joel reportó 2026-05-27).
   */
  const splitToOtherMesa = () => {
    const currentMethod = activeMesa.paymentMethod;
    // Excluye items vinculados a un folio cargado (isFromPreSale): no se pueden
    // mover sin romper la liquidación. Quedan en la mesa actual sí o sí.
    const movable = activeMesa.items.filter(i => !i.isFromPreSale);
    const compatible   = movable.filter(i =>  itemAcceptsMethod(i, currentMethod));
    const incompatible = movable.filter(i => !itemAcceptsMethod(i, currentMethod));

    if (incompatible.length === 0) {
      toast.info("No hay artículos con conflicto de método.");
      return;
    }
    if (compatible.length === 0) {
      toast.warning("Todos los artículos del carrito piden otro método. Quítalos, o cóbralos sin la promo si el bloqueo viene de una promoción.");
      return;
    }

    const targetMethod = methodForItems(incompatible);
    const existingFree = mesas.find(m => m.id !== activeMesa.id && m.items.length === 0);
    const target = existingFree ?? makeMesa(mesas.length + 1);
    const isNewMesa = !existingFree;

    const customerSnap = {
      customerId:    activeMesa.customerId,
      customerName:  activeMesa.customerName,
      customerPhone: activeMesa.customerPhone,
      customerEmail: activeMesa.customerEmail,
    };

    setMesas(prev => {
      const withTarget = isNewMesa ? [...prev, target] : prev;
      return withTarget.map(m => {
        if (m.id === activeMesa.id) {
          // Preserva items de folio cargado (isFromPreSale): no se pueden mover.
          const preserved = m.items.filter(i => i.isFromPreSale);
          // Si quedan items de folio, conserva el balance original (viene del
          // loadPreSaleOrder; no se recalcula desde items). Si no, suma deposits.
          const remainingDeposit = preserved.length > 0
            ? m.depositAmount
            : compatible.reduce((s, i) => s + (i.depositAmount ?? 0), 0);
          return { ...m, items: [...preserved, ...compatible], depositAmount: remainingDeposit };
        }
        if (m.id === target.id) {
          const hasPreventa = incompatible.some(i => i.sellingCatalogId != null);
          const deposit = incompatible.reduce((s, i) => s + (i.depositAmount ?? 0), 0);
          return {
            ...m,
            items: [...m.items, ...incompatible],
            paymentMethod: targetMethod,
            ...customerSnap,
            isPreventa: hasPreventa,
            depositAmount: deposit,
          };
        }
        return m;
      });
    });

    toast.success(
      `${incompatible.length} artículo(s) movido(s) a ${target.name} (${targetMethod})${isNewMesa ? ' — caja nueva' : ''}`,
      {
        icon: <ArrowLeftRight className="text-emerald-400" size={16} />,
        style: { background: '#052e16', color: '#86efac', border: '1px solid rgba(74,222,128,0.3)', borderRadius: '14px' },
      }
    );
  };

  const clearCart = () => {
    const mesaId = activeMesa.id;
    updMesa(mesaId, m => ({
      ...m, items: [], customerId: undefined, customerName: undefined,
      customerPhone: "", customerEmail: "", customerIsSocio: false, customerSocioEligible: false, isNewCustomer: false, depositAmount: 0,
      absorbCommission: true,
      isPreventa: false, loadedPreSaleOrderId: undefined, loadedPreSaleOrderCode: undefined, loadedPreSaleOldDebt: undefined,
      cashReceived: "",
      cashReceivedUsd: "",
      transferAmount: "",
      mixPair: undefined,
      usdPrimaryMode: false,
      usdApplied: false,
      payLog: [],
      // Tras cada cobro el método vuelve SIEMPRE al favorito del cajero, o a
      // Efectivo si no marcó ninguno (pedido Joel): la siguiente venta no
      // arranca en Tarjeta por inercia de la anterior, solo si así lo eligió.
      ...startingPayment(favoritePayment),
    }));
    // Defensa contra fuga de cliente entre ventas consecutivas (bug reportado
    // Joel 2026-05-27 en prod): reseteamos también todo el estado del popup
    // de asignar cliente y el dropdown de búsqueda. Sin esto, un popup abierto
    // o un search con texto pre-rellenaba la siguiente venta.
    setCustomerSearch("");
    setShowCustDrop(false);
    setRequireCustomerFlash(false);
    setAssignCustomerPopup(null);
    focusCodeInput();
  };

  const handleCreateCustomer = () => {
    if (!customerSearch.trim()) return;
    const name = customerSearch.trim();
    updMesa(activeMesa.id, m => ({ ...m, customerId: undefined, customerName: name, customerPhone: "", customerIsSocio: false, customerSocioEligible: false, isNewCustomer: true, items: repriceForSocio(m.items, "a") }));
    setCustomerSearch(name);
    setShowCustDrop(false);
    toast.success(`Cliente "${name}" preparado para registro automático`, {
      icon: <UserPlus className="text-emerald-500" size={16} />,
      style: { background: '#061a10', color: '#10b981', border: '1px solid #064e3b' }
    });
  };

  const activeTerminal = useMemo(() => terminals.find(t => t.id === activeMesa.selectedTerminalId), [terminals, activeMesa.selectedTerminalId]);
  const hasAssignedCustomer = !!activeMesa.customerName?.trim();

  // Si el método quedó como "Tarjeta" desde localStorage pero no hay terminal
  // (la guardada ya no existe o nunca se eligió), abrimos el modal solo cuando
  // el cajero intente cobrar. No al cargar — sería ruidoso si llega y aún no
  // está listo. El badge "Elegir terminal" en el botón ya marca el faltante.
  // Auto-clear de selectedTerminalId zombie: si el id apunta a una terminal
  // que ya no existe en la lista, lo limpiamos.
  useEffect(() => {
    if (
      paysWithCard(activeMesa?.paymentMethod, activeMesa?.mixPair)
      && activeMesa.selectedTerminalId
      && terminals.length > 0
      && !activeTerminal
    ) {
      updMesa(activeMesa.id, m => ({ ...m, selectedTerminalId: undefined }));
    }
  }, [activeTerminal, activeMesa?.paymentMethod, activeMesa?.selectedTerminalId, terminals.length]);

  // Mapas para el catálogo: stock disponible ajustado por reservas de otras cajas,
  // y desglose de qué está reservado en qué caja (para mostrar "2 en Caja 3" en cada card).
  const catalogAvailableStock = useMemo<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const p of products) {
      const total = p.stock_details?.tienda ?? p.stock;
      if (total === undefined) continue;
      map[p.id] = Math.max(0, total - reservedInOtherMesas(p.id, activeMesa.id));
    }
    return map;
  }, [products, mesas, activeMesa.id, reservedInOtherMesas]);

  const catalogReservedByMesa = useMemo<Record<string, Array<{ mesaName: string; qty: number }>>>(() => {
    const map: Record<string, Array<{ mesaName: string; qty: number }>> = {};
    for (const m of mesas) {
      if (m.id === activeMesa.id) continue;
      for (const item of m.items) {
        if (item.sellingCatalogId != null || item.isFromPreSale) continue;
        const list = map[item.product.id] ?? (map[item.product.id] = []);
        const existing = list.find(e => e.mesaName === m.name);
        if (existing) existing.qty += item.quantity;
        else list.push({ mesaName: m.name, qty: item.quantity });
      }
    }
    return map;
  }, [mesas, activeMesa.id]);
  
  // Totales vía recalculateSale (saleCalc.ts): función PURA que se recalcula
  // completa en cada cambio del carrito — nunca se acarrea un descuento previo
  // (ese acarreo era el bug del descuento global "atorado", eliminado en Fase 1).
  // Cada línea lleva su propio descuento; promos NxM y cupón entran en F3/F4.
  const saleCalcResult = useMemo(
    () => recalculateSale({
      lines: activeMesa.items.map(i => ({
        lineId: i.lineId,
        productId: i.product.id,
        unitPrice: getItemPrice(i),
        qty: i.quantity,
        // Promo vs precio socio (2026-09-30): con promo aplicada el motor
        // cobra la línea a NORMAL (price_a). Solo líneas regulares no dañadas.
        ...(!i.isDamaged && !i.isFromPreSale && i.sellingCatalogId == null && (i.product.price_a ?? 0) > 0
          ? { basePrice: i.product.price_a }
          : {}),
        // El descuento de una pieza de preventa no entra aquí: se resta de lo que
        // le falta pagar al folio (`depositAmount`, lib/presaleDiscount.ts).
        ...(i.discount && !i.isFromPreSale ? { discount: i.discount } : {}),
        ...(i.surcharge ? { surcharge: i.surcharge } : {}),
        // El cajero renunció a la promo de esta línea a propósito.
        ...(i.skipPromo ? { skipPromo: true } : {}),
        // Regalo (2026-10-31): la línea vale $0 y queda fuera de promos.
        ...(i.isGift ? { gift: true } : {}),
      })),
      // Promos NxM vigentes de los productos del carrito (Fase 3). El motor
      // elige la mejor por línea; el backend recomputa igual al cobrar.
      promotions: activeMesa.items.flatMap(i =>
        (i.product.active_promotions ?? []).map(ap => ({
          id: ap.id,
          productId: i.product.id,
          name: ap.name,
          type: ap.type ?? ("nxm" as const),
          buyN: ap.buy_n ?? 0,
          payM: ap.pay_m ?? 0,
          // Mayoreo: "desde minQty pzas, −discountPerUnit a cada una".
          minQty: ap.min_qty ?? null,
          discountPerUnit: ap.discount_per_unit ?? null,
          // Precio especial (2026-11-15): $ fijo por pieza o % menos, desde 1.
          priceMode: ap.price_mode ?? null,
          specialValue: ap.special_value ?? null,
          // Restricción de pago de la promo: no entra al cálculo, la usa el
          // bloqueo de Caja sobre la promo que GANÓ la línea.
          allowCash: ap.allow_cash !== false,
          allowCard: ap.allow_card !== false,
          priority: ap.priority,
          // Override local: la promo de la tienda apaga la global (motor).
          storeId: ap.store_id ?? null,
        }))
      ),
    }),
    [activeMesa.items]
  );
  const subtotal = saleCalcResult.subtotal;
  // Σ beneficios por línea — lo que el ticket/corte muestran como "Descuentos".
  const discountAmt    = saleCalcResult.lineBenefitTotal;
  // Σ aumentos de precio por línea (2026-09-29).
  const surchargeAmt   = saleCalcResult.surchargeTotal;
  const totalBeforeComm = saleCalcResult.total;
  /** Resultado por línea, indexado por lineId (para badge y neto en el carrito). */
  const lineCalcById = useMemo(() => {
    const map: Record<string, (typeof saleCalcResult.lines)[number]> = {};
    for (const l of saleCalcResult.lines) map[l.lineId] = l;
    return map;
  }, [saleCalcResult]);
  /**
   * Precio unitario EFECTIVO de una línea: el del motor, que re-precia a
   * NORMAL cuando la línea cae en una promo (promo y socio no se suman,
   * 2026-09-30). Es el que se muestra, imprime y manda al cobrar.
   */
  const priceOf = useCallback(
    (ci: CartItem): number => lineCalcById[ci.lineId]?.unitPrice ?? getItemPrice(ci),
    [lineCalcById],
  );
  /**
   * Lo que `buildSaleDirectItems` necesita para armar las líneas de una venta:
   * el resultado del motor por línea y el precio de CATÁLOGO (el que manda un
   * regalo; un dañado manda su precio manual y el resto, el efectivo del motor).
   */
  const saleLineCtx = useMemo(
    () => ({ calcById: lineCalcById, listPriceOf: getItemPrice }),
    [lineCalcById],
  );

  /**
   * Renglón del ticket de una línea del carrito. Con aumento de precio va el
   * PRECIO FINAL (decisión Joel 2026-09-29): "1 × $250", sin renglón de
   * aumento; el importe de la línea viaja explícito para cuadrar al centavo.
   * La promo y el descuento manual sí se imprimen como hasta hoy.
   */
  const ticketItemFor = (ci: CartItem, name: string = ci.product.name) => {
    const calc = lineCalcById[ci.lineId];
    const benefit = calc?.benefit ?? null;
    const benefitAmt = benefit?.amount ?? 0;
    const benefitLabel = benefit?.type === "promo"
      ? `Promo ${benefit.promoLabel ?? ""}`.trim()
      : ci.discount ? `Desc. ${DISCOUNT_REASON_LABELS[ci.discount.reason]}` : "";
    const { price, lineTotal } = finalPriceLine(priceOf(ci), ci.quantity, calc?.surchargePart ?? 0);
    return {
      name,
      quantity: ci.quantity,
      price,
      lineTotal,
      ...(benefitAmt > 0 && benefitLabel ? { discountAmount: benefitAmt, discountLabel: benefitLabel } : {}),
      ...(ci.isGift ? { isGift: true } : {}),
    };
  };

  /**
   * Mix & match (2026-07-23): cuántas líneas participan en el pool de cada
   * promo (beneficiadas + contribuyentes). >1 = promo combinada entre líneas —
   * el badge lo dice para que el cajero entienda por qué la gratis cayó en
   * otra línea.
   */
  const promoPoolItems = activeMesa?.items;
  const promoPoolCounts = useMemo(() => {
    // El precio especial (2026-11-15) se aplica pieza por pieza: aunque varias
    // líneas usen la misma promo, no es "combinada".
    const porPieza = new Set<number>();
    for (const i of promoPoolItems ?? []) {
      for (const ap of i.product.active_promotions ?? []) {
        if (ap.type === "special_price") porPieza.add(ap.id);
      }
    }
    const counts: Record<number, number> = {};
    for (const l of saleCalcResult.lines) {
      const id = l.promoPart?.promoId ?? l.poolPromoId;
      if (id != null && !porPieza.has(id)) counts[id] = (counts[id] ?? 0) + 1;
    }
    return counts;
  }, [saleCalcResult, promoPoolItems]);

  /** Flags de pago de cada promo del carrito, indexados por id de promo. */
  const promoFlagsById = useMemo(() => {
    const map: Record<number, { cash: boolean; card: boolean; name: string }> = {};
    for (const i of activeMesa.items) {
      for (const ap of i.product.active_promotions ?? []) {
        map[ap.id] = { cash: ap.allow_cash !== false, card: ap.allow_card !== false, name: ap.name };
      }
    }
    return map;
  }, [activeMesa.items]);

  /**
   * True si el item se puede cobrar con `method`. Tres capas: preventa (no
   * Tarjeta), flags del PRODUCTO, y flags de la PROMO que realmente ganó la
   * línea.
   *
   * La promo solo bloquea si de verdad aplicó: la restricción es propiedad del
   * beneficio otorgado, no del producto. Si el cliente lleva 1 pieza y el 2x1
   * no disparó, no hay nada que restringir. Espejo de
   * assertPaymentMethodsAllowed en CheckoutService.php.
   */
  const activeMixPair = activeMesa?.mixPair;
  const itemAcceptsMethod = useCallback((item: CartItem, method: PaymentMethod): boolean => {
    // Un Mixto con tarjeta toca los dos lados: el producto y la promo deben
    // aceptar ambos (espejo del backend).
    const sides = paymentSides(method, activeMixPair);
    // Preventa (catálogo): cualquier método desde 2026-11-23 (autorizado por Pier).
    if (item.sellingCatalogId != null) return true;
    // Un regalo no se cobra: su restricción no bloquea el resto (2026-10-31).
    if (item.isGift) return true;
    // Flags del producto.
    if (productBlocksSides(item, sides)) return false;
    // Flags de la promo aplicada (si la hay).
    const promoId = lineCalcById[item.lineId]?.promoPart?.promoId;
    if (promoId == null) return true;
    const f = promoFlagsById[promoId];
    if (!f) return true;
    return (!sides.card || f.card) && (!sides.cash || f.cash);
  }, [lineCalcById, promoFlagsById, activeMixPair]);

  /**
   * Por qué está bloqueado el cobro, en UN solo lugar. Antes el mismo
   * `items.some(!itemAcceptsMethod)` se recalculaba en 4 sitios con 4 copys
   * distintos; ahora el label del botón, el banner, el title del menú, el split
   * y el toast leen todos de aquí.
   */
  const blockedItems = useMemo(() => {
    const method = activeMesa.paymentMethod;
    const sides = paymentSides(method, activeMesa?.mixPair);
    return activeMesa.items
      .filter(i => !itemAcceptsMethod(i, method))
      .map(i => {
        const nombre = i.product.name;
        if (productBlocksSides(i, sides)) {
          return { item: i, motivo: "producto" as const, nombre, promo: null, promoId: null };
        }
        const promoId = lineCalcById[i.lineId]?.promoPart?.promoId ?? null;
        const promo = promoId != null ? promoFlagsById[promoId]?.name ?? null : null;
        return { item: i, motivo: "promo" as const, nombre, promo, promoId };
      });
  }, [activeMesa.items, activeMesa.paymentMethod, activeMesa?.mixPair, itemAcceptsMethod, lineCalcById, promoFlagsById]);

  // ── Aviso: la promo aplicada no se cobra con el método actual (2026-10-10) ──
  // Con método favorito = Tarjeta la venta arranca en Tarjeta y una promo
  // "solo efectivo" deja el cobro trabado. Caja no cambia el método sola (eso
  // mueve precios): avisa y el cajero decide. Ver lib/promoPaymentAlert.ts.
  const promoAlertMesaId = activeMesa?.id ?? "";
  const promoAlertMethod = activeMesa?.paymentMethod ?? "Efectivo";
  const promoAlert = useMemo(() => {
    const promoBlocked = blockedItems.flatMap(b => b.motivo === "promo" && b.promoId != null
      ? [{ productName: b.nombre, promoId: b.promoId, promoName: b.promo }]
      : []);
    // Mixto con tarjeta: la promo de la primera línea dice qué lado sí acepta.
    const firstFlags = promoBlocked[0] ? promoFlagsById[promoBlocked[0].promoId] : undefined;
    const sides = paymentSides(promoAlertMethod, activeMixPair);
    const keepOverride = sides.card && sides.cash && firstFlags
      ? (firstFlags.cash ? "Efectivo" as const : "Tarjeta" as const)
      : undefined;
    return buildPromoPaymentAlert(promoAlertMesaId, promoAlertMethod, promoBlocked, saleCalcResult.lines, keepOverride);
  }, [promoAlertMesaId, promoAlertMethod, activeMixPair, blockedItems, promoFlagsById, saleCalcResult]);
  const promoAlertKey = promoAlert?.key ?? null;
  // Sin choque en esta caja se olvidan sus "decidir después": el siguiente
  // choque vuelve a avisar. Se ajusta durante el render (estado derivado, sin
  // efecto); no hace loop porque tras limpiar ya no queda nada que quitar.
  if (promoAlertKey === null) {
    const kept = clearDismissedForMesa(dismissedPromoAlerts, promoAlertMesaId);
    if (kept !== dismissedPromoAlerts) setDismissedPromoAlerts(kept);
  }
  /** Por qué no se puede cambiar al método que conserva la promo (si aplica). */
  const promoAlertKeepBlockedReason = (() => {
    if (!promoAlert) return undefined;
    const blocker = activeMesa?.items.find(i => !itemAcceptsMethod(i, promoAlert.keepMethod))?.product.name;
    return blocker ? `"${blocker}" no acepta ${promoAlert.keepMethod}` : undefined;
  })();

  const closePromoAlert = useCallback(() => {
    if (promoAlertKey === null) return;
    setDismissedPromoAlerts(prev => new Set(prev).add(promoAlertKey));
    // El aviso no toma el foco: solo se regresa al campo de código si el clic
    // lo sacó de ahí, sin quitárselo al de pesos recibidos (Esc).
    if (document.activeElement !== cashInputRef.current) focusCodeInput();
  }, [promoAlertKey, focusCodeInput]);

  /** Conserva la promo: cambia al método que sí la acepta. */
  const keepPromoFromAlert = () => {
    if (!promoAlert) return;
    setPayment(promoAlert.keepMethod);
    // Tarjeta solo abre el modal de terminales (el aviso se esconde mientras
    // está abierto); si el cajero lo cierra sin elegir, el aviso regresa.
    if (promoAlert.keepMethod !== "Efectivo") return;
    toast.success("Método cambiado a Efectivo: se conserva la promo.", { duration: 4000 });
    focusCodeInput();
  };

  /** Sigue con el método actual: suelta la promo de todas las líneas que la arman. */
  const skipPromoFromAlert = () => {
    if (!promoAlert) return;
    const lineIds = promoPoolLineIds(saleCalcResult.lines, promoAlert.promoIds);
    updMesa(promoAlertMesaId, m => ({
      ...m,
      items: m.items.map(i => lineIds.has(i.lineId) ? { ...i, skipPromo: true } : i),
    }));
    pushPayLog(`Sin promo · ${promoAlert.productName}`, "info");
    toast.info(`Se cobra sin la promo, con ${promoAlert.currentMethod}.`, { duration: 4000 });
    focusCodeInput();
  };

  const totalDeposit   = useMemo(() => activeMesa.items.reduce((s, i) => s + (i.depositAmount ?? 0), 0), [activeMesa.items]);
  const totalItems     = activeMesa.items.reduce((s, i) => s + i.quantity, 0);
  // Subtotal de ítems nuevos (no de preventa cargada) — usado en carrito mixto
  const newItemsSubtotal = useMemo(
    () => activeMesa.items.filter(i => !i.isFromPreSale).reduce((s, i) => s + priceOf(i) * i.quantity, 0),
    [activeMesa.items, priceOf]
  );
  // Con un folio cargado, lo nuevo de la mesa se cobra distinto según qué es:
  // los productos regulares a su precio y las preventas nuevas solo su anticipo.
  const newRegularSubtotal = useMemo(
    () => activeMesa.items
      .filter(i => !i.isFromPreSale && i.sellingCatalogId == null)
      .reduce((s, i) => s + priceOf(i) * i.quantity, 0),
    [activeMesa.items, priceOf]
  );
  const newCatalogDeposit = useMemo(
    () => activeMesa.items
      .filter(i => i.sellingCatalogId != null)
      .reduce((s, i) => s + (i.depositAmount ?? 0), 0),
    [activeMesa.items]
  );
  
  // Comisión interna: se calcula y se manda al backend para reportes,
  // pero NUNCA se suma al total que paga el cliente. La tienda absorbe siempre.

  // Total a cobrar al cliente = subtotal − descuento. SIN comisión.
  const total = totalBeforeComm;

  // ── Descuento por LÍNEA (Descuentos v2 — reemplaza al botón "Promo" global) ──
  // El cajero descuenta N de M unidades de una línea: si N < M la línea se parte
  // (split) en unidades a precio completo + unidades descontadas. El monto lo
  // recomputa recalculateSale (y el backend lo recomputa de nuevo — nunca se
  // manda un monto). Quitar el descuento de una línea spliteada la re-fusiona.
  // Descuento o aumento por línea (2026-09-29): split y merge-back viven en
  // lib/lineAdjustments.ts (lógica pura con tests).
  // Folio cargado: el cobro de la liquidación se recalcula con el descuento de
  // sus piezas (2026-11-16). Sin folio, la mesa queda igual.
  const withPresaleCharge = (m: Mesa, items: CartItem[]): Mesa =>
    m.loadedPreSaleOrderId
      ? { ...m, items, depositAmount: presaleLoadedCharge(items.filter(i => i.isFromPreSale), m.loadedPreSaleOldDebt ?? 0) }
      : { ...m, items };

  const applyLineAdjustmentTo = (lineId: string, units: number, adjustment: LineAdjustment) => {
    updMesa(activeMesa.id, m => withPresaleCharge(m, applyLineAdjustment(m.items, lineId, units, adjustment, newLineId)));
  };

  const removeLineAdjustmentFrom = (lineId: string) => {
    updMesa(activeMesa.id, m => withPresaleCharge(m, removeLineAdjustment(m.items, lineId)));
  };

  // El monto real a cobrar en la transacción actual (sin comisión, la tienda absorbe).
  // Mixed cart (catálogo + regular sin modo preventa explícito): cobra regular + anticipos.
  const currentPayAmount = useMemo(() => {
    if (activeMesa.loadedPreSaleOrderId) {
      // Folio cargado: se cobra lo que falta de las partidas que siguen en el
      // carrito (`depositAmount`, que se recalcula al quitar una) más lo regular
      // y el ANTICIPO de las preventas nuevas de la mesa (no su precio completo:
      // así lo cobra `handleCheckout`; antes la pantalla pedía de más, 2026-11-17).
      // No se suma precio × cantidad de las líneas del folio: ese es solo el
      // desglose en pantalla y el redondeo por línea podía gatear 1¢ distinto de
      // lo que de verdad se cobra (review Fase 0 2026-07-14).
      return computeLoadedFolioChargeAmount({
        folioCharge: activeMesa.depositAmount || 0,
        regularSubtotal: newRegularSubtotal,
        catalogDeposit: newCatalogDeposit,
        discountAmt,
        surchargeAmt,
      });
    }
    if (activeMesa.isPreventa) {
      // Modo preventa explícito: solo se cobran los anticipos.
      return totalDeposit;
    }
    // Cart mixto sin modo preventa: regular full price + anticipos de catálogo,
    // MENOS el descuento de promo (bug 2026-06-29: antes no se restaba y el panel
    // cobraba el precio completo aunque el backend sí aplicara el descuento).
    const regularSubtotal = activeMesa.items
      .filter(i => i.sellingCatalogId == null)
      .reduce((s, i) => s + priceOf(i) * i.quantity, 0);
    const catalogDeposit = activeMesa.items
      .filter(i => i.sellingCatalogId != null)
      .reduce((s, i) => s + (i.depositAmount ?? 0), 0);
    return computeRegularChargeAmount({ regularSubtotal, catalogDeposit, discountAmt, surchargeAmt });
  }, [activeMesa.loadedPreSaleOrderId, activeMesa.isPreventa, activeMesa.items, activeMesa.depositAmount, totalDeposit, totalBeforeComm, discountAmt, surchargeAmt, priceOf, newRegularSubtotal, newCatalogDeposit]);
    
  const totalUSD       = tc > 0 ? currentPayAmount / tc : 0;

  // Pago Mixto: split del par contra el total actual. El cambio y el gate de
  // Cobrar se calculan contra la parte en efectivo (mixCash), no contra el total.
  const isMixtoPay = activeMesa?.paymentMethod === "Mixto";
  const mixPair = normalizeMixPair(activeMesa?.mixPair);
  const mixedSplit = useMemo(
    () => computeMixedSplit(currentPayAmount, transferAmount),
    [currentPayAmount, transferAmount],
  );
  const mixParts = mixAmounts(mixPair, mixedSplit);
  const mixNeedsTerminal = isMixtoPay && mixHasCard(mixPair) && !activeTerminal;
  const isCardPay = paysWithCard(activeMesa?.paymentMethod, activeMesa?.mixPair);

  // Comisión interna: se calcula y se manda al backend para reportes,
  // pero NUNCA se suma al total que paga el cliente. La tienda absorbe siempre.
  // En Mixto, solo sobre la parte con tarjeta.
  const commissionAmt = useMemo(() => {
    if (!activeTerminal) return 0;
    if (activeMesa.paymentMethod === "Tarjeta") {
      const baseAmount = activeMesa.isPreventa ? totalDeposit : totalBeforeComm;
      return baseAmount * (activeTerminal.commission_percent / 100);
    }
    if (isMixtoPay && mixHasCard(mixPair)) return mixParts.Tarjeta * (activeTerminal.commission_percent / 100);
    return 0;
  }, [activeMesa.paymentMethod, activeTerminal, totalBeforeComm, activeMesa.isPreventa, totalDeposit, isMixtoPay, mixPair, mixParts.Tarjeta]);

  // Bloqueo por método incompatible (QA crítico 2026-06-08): si CUALQUIER item
  // del carrito no acepta el método actual (solo-efectivo con Tarjeta, o
  // solo-tarjeta con Efectivo/Transferencia), el cobro se bloquea. Antes esta
  // variable existía pero no se usaba en ningún lado.
  const payBlocked = blockedItems.length > 0;

  const hasCatalogItems = activeMesa.items.some(i => i.sellingCatalogId != null);
  const checkoutDisabled = activeMesa.items.length === 0 || isProcessing || payBlocked ||
    (activeMesa.isPreventa && !activeMesa.loadedPreSaleOrderId && !hasCatalogItems && totalDeposit <= 0);

  const apartarDisabled = activeMesa.items.length === 0 || !activeMesa.customerId || apartarProcessing;

  // Sincroniza el state local de preventas desde el cache RQ. Sin esto, abrir
  // el modal disparaba 2 fetches cada vez. Ahora se hace 1 vez al montar y se
  // refresca al "Actualizar" o handleOpenCash invalida.
  useEffect(() => {
    if (preSaleCatalogsQuery.data) {
      setPreSaleCatalogs(preSaleCatalogsQuery.data.data);
    }
  }, [preSaleCatalogsQuery.data]);

  useEffect(() => {
    if (!preSaleOrdersQuery.data) return;
    const orders = preSaleOrdersQuery.data.data;
    const todayV = new Date(); todayV.setHours(0, 0, 0, 0);
    const hasExpiredActiveItem = (o: PreSaleOrder) =>
      (o.items ?? []).some(it =>
        it.catalog?.pickup_deadline &&
        it.catalog.status !== 'cancelled' &&
        it.catalog.status !== 'closed' &&
        it.catalog.status !== 'completed' &&
        new Date(it.catalog.pickup_deadline) < todayV
      );
    setPreSaleOrdersPending(orders.filter(o => o.status === 'pending' || o.status === 'ready'));
    setPreSaleOrdersDelivered(orders.filter(o => o.status === 'delivered'));
    setPreSaleOrdersExpired(orders.filter(o =>
      o.status !== 'delivered' && o.status !== 'cancelled' && hasExpiredActiveItem(o)
    ));
  }, [preSaleOrdersQuery.data]);

  const openPreSalesModal = (tab: 'venta' | 'liquidar' | 'completadas' | 'vencidas' | 'difusion' = 'venta') => {
    setPickerSearch("");
    setPreSalesTab(tab);
    setShowPreSalesModal(true);
    // Loading visible solo si las queries aún están cargando por primera vez.
    setPickerLoading(preSaleCatalogsQuery.isPending || preSaleOrdersQuery.isPending);
    // Refresca catálogos + folios al abrir para que reserved_count sea fresh —
    // evita el caso "card dice 1 disponible" pero backend rechaza con "0".
    void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleCatalogs.all });
    void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleOrders.all });
  };

  const searchByFolio = async (code: string) => {
    const query = code.trim();
    if (!query) return;
    setFolioLoading(true);
    try {
      const res = await getPreSaleOrders({ code: query, per_page: 10 });
      const found = res.data[0];
      if (found) {
        const detail = await getPreSaleOrder(found.id);
        await loadPreSaleOrderIntoCart(detail);
      } else {
        toast.error(`No se encontró el folio "${query}" en esta tienda`, {
          description: "Las preventas se recogen en la tienda donde se apartaron.",
        });
      }
    } catch {
      toast.error("Error al buscar la preventa");
    } finally {
      setFolioLoading(false);
    }
  };

  // Dedupe: ignora el mismo código si llega dentro de los 3 s del último escaneo
  // que SÍ se resolvió (agregado, "ya está", abrió Agregar stock). Cubre doble
  // lectura del HID, StrictMode y rebote físico del lector. Un escaneo que falló
  // (sin coincidencia, sin red) NO se registra: re-escanear lo reintenta.
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  // Código que se está consultando al servidor (tienda 2026-11-03: sin indicador
  // el cajero re-escaneaba y el dedupe se lo tragaba en silencio).
  const scanInFlightRef = useRef<string | null>(null);
  const [scanLookupCode, setScanLookupCode] = useState<string | null>(null);

  // Maneja un código escaneado (USB HID o cámara). Rutea PREV-* → folio, sino → producto por SKU.
  const handleScannedCode = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    if (scanInFlightRef.current === code) {
      toast.info(`Buscando «${code}»… espera un momento.`);
      return;
    }
    const now = Date.now();
    // Dedup window 3s — defensiva contra lectores HID que emiten doble Enter,
    // o cajeros que escanean dos veces creyendo que la primera "no funcionó".
    // El cajero quiere qty=2 → debe usar +/- manual, no rescanear.
    if (lastScanRef.current.code === code && now - lastScanRef.current.at < 3000) {
      return;
    }
    const markHandled = () => { lastScanRef.current = { code, at: Date.now() }; };
    if (/^PREV-\d+/i.test(code)) {
      markHandled();
      toast.info(`Cargando folio ${code.toUpperCase()}…`);
      await searchByFolio(code.toUpperCase());
      return;
    }
    // Socio Tadaima (códigos TAD + dígitos en tarjetas de lealtad).
    if (/^TAD\d+$/i.test(code)) {
      markHandled();
      // Si la mesa ya tiene cliente asignado, skip silencioso para evitar abrir
      // popup en cada re-escaneo accidental durante la misma venta.
      if (activeMesa.customerId) {
        toast.info("Esta venta ya tiene cliente asignado.");
        return;
      }
      await openCustomerScanPopup(code.toUpperCase());
      return;
    }
    // 1. Try local cache first (top 200 + background 1000 + previous searches).
    //    Scanner-origin: si ya está en venta, NO suma (los lectores HID pueden
    //    rebotar varias veces el mismo código → cajero usa +/- manualmente).
    //    Match por SKU o barcode (mangas/libros llegan por barcode).
    const lc = code.toLowerCase();
    const local = products.find(p =>
      p.sku.toLowerCase() === lc
      || (p.barcode ?? '').toLowerCase() === lc);
    if (local) {
      markHandled();
      // No asignado a esta tienda → no se vende; abre "Agregar stock".
      if (local.is_assigned === false) { openStockFor(local); return; }
      // addScanToCart maneja internamente el "ya está" → no duplicar ni sumar
      // y emite el toast apropiado (info o success).
      addScanToCart(local, "a");
      focusCodeInput();
      return;
    }
    // 2. Cache miss → hit backend directly (no debounce, scanner is an
    //    explicit action). Use the search query cache so a re-scan of the
    //    same SKU within 60s doesn't refetch.
    scanInFlightRef.current = code;
    setScanLookupCode(code);
    let fresh: Awaited<ReturnType<typeof getProductsLight>> | null = null;
    try {
      fresh = await queryClient.fetchQuery({
        queryKey: [...queryKeys.products.all, 'light', 'search', code, activeStore?.id ?? null],
        queryFn: () => getProductsLight({
          search: code,
          per_page: 5,
          active: true,
          ...(activeStore?.id ? { store_id: activeStore.id, include_unassigned: true } : {}),
        } as Parameters<typeof getProductsLight>[0]),
        staleTime: 60_000,
        // Sin red, TanStack pausaría la consulta hasta que vuelva (networkMode
        // 'online') y «Buscando…» se quedaría pegado: mejor que falle y avise.
        networkMode: 'always',
      });
    } catch {
      fresh = null;
    } finally {
      if (scanInFlightRef.current === code) scanInFlightRef.current = null;
      setScanLookupCode(current => (current === code ? null : current));
    }
    if (!fresh) {
      // Sin red o el servidor falló: no es "no existe". Que vuelva a escanear.
      toast.error("No se pudo consultar el código. Revisa la conexión y vuelve a escanear.");
      focusCodeInput();
      return;
    }
    const exact = fresh.data.find(p =>
      p.sku.toLowerCase() === code.toLowerCase()
      || (p.barcode ?? '').toLowerCase() === code.toLowerCase()
    );
    if (exact) {
      markHandled();
      const adapted: Product = toCartProduct(exact, categoryNames);
      // No asignado → abre "Agregar stock" en vez de intentar vender.
      if (adapted.is_assigned === false) { openStockFor(adapted); return; }
      // Scanner usa addScanToCart (nunca suma). Si ya está en venta, toast info.
      addScanToCart(adapted, "a");
      focusCodeInput();
      return;
    }
    // El código queda en el buscador (el listado por coincidencia parcial suele
    // traer el producto) pero SELECCIONADO: el siguiente escaneo lo reemplaza.
    flushSync(() => setSearch(code));
    toast.warning(`Sin coincidencia exacta para «${code}»: elige del listado o vuelve a escanear.`);
    focusCodeInput({ selectAll: true });
  };

  // Lector USB HID activo siempre que estemos en SellPage y no haya un modal de form abierto.
  // El modal de cámara desactiva el HID para evitar doble lectura.
  useBarcodeScanner({
    onScan: code => { void handleScannedCode(code); },
    // El detector perdió el principio de la ráfaga: avisa y NO busca el código recortado.
    onIncomplete: code => {
      toast.warning(`Lectura incompleta del lector («${code}»). Vuelve a escanear.`);
      focusCodeInput();
    },
    enabled: !showCameraScanner && !showCatalog && !showApartarModal && !showOpenCashModal && !showCloseCashModal,
  });

  const loadPreSaleOrderIntoCart = async (order: PreSaleOrder) => {
    if (!order.items?.length) {
      toast.error("Esta preventa no tiene productos para cargar");
      return;
    }

    // Se recoge solo en la tienda donde se apartó (regla de Pier, 2026-11-18).
    // Cajero y gerente ni ven folios ajenos; esto es para el admin.
    const wrongStoreMessage = folioWrongStoreMessage(order, activeStore?.id);
    if (wrongStoreMessage) {
      toast.error(wrongStoreMessage, { duration: 7000 });
      return;
    }

    // Un folio vive en UNA sola mesa (2026-11-17, T-006): cargado en dos, se
    // cobraba dos veces. Si otra mesa ya lo tiene, se cambia a esa mesa. Se lee
    // de `mesasRef` (no del render del clic) y se revisa otra vez más abajo,
    // justo antes de cargarlo: entre medio hay consultas al servidor.
    const targetMesaId = activeMesa.id;
    const switchToMesaWithFolio = (): boolean => {
      const otherMesa = findMesaWithFolio(mesasRef.current, order.id, targetMesaId);
      if (!otherMesa) return false;
      setActiveMesaId(otherMesa.id);
      setShowPreSalesModal(false);
      setFolioInput("");
      toast.warning(`El folio ${order.code} ya está cargado en ${otherMesa.name}.`, {
        description: "Te cambié a esa mesa para que lo cobres ahí.",
        duration: 7000,
        style: AMBER_TOAST,
      });
      return true;
    };
    if (switchToMesaWithFolio()) return;

    const levelMap: Record<number, PriceLevel> = { 1: "a", 2: "b", 3: "c", 4: "d", 5: "e" };

    const toCartItem = (it: PreSaleOrderItem, pending: number): CartItem => {
      const lineTotal = it.unit_price * it.quantity;
      return {
        lineId: newLineId(),
        product: {
          id: String(it.product_id ?? `catalog-${it.pre_sale_catalog_id}`),
          name: it.catalog?.product_name ?? "Producto preventa",
          sku: "",
          category: "",
          // El precio que se ve en la línea es lo que FALTA por cobrar de la partida.
          price_a: it.quantity > 0 ? pending / it.quantity : pending,
        },
        quantity: it.quantity,
        priceLevel: levelMap[it.price_level] ?? "a",
        isFromPreSale: true,
        preSaleOrderItemId: it.id,
        preSaleItemDelivered: false,
        preSalePending: pending,
        preSaleUnitPrice: it.unit_price,
        // Anticipo ya abonado a esta partida (solo display).
        depositAmount: Math.round(Math.max(0, lineTotal - pending) * 100) / 100,
      };
    };

    const today = new Date(); today.setHours(0, 0, 0, 0);
    const rawPending = order.items.filter(it =>
      it.status !== 'delivered' &&
      it.catalog?.status === 'arrived' &&
      !(it.catalog?.pickup_deadline && new Date(it.catalog.pickup_deadline) < today)
    );
    const alreadyDelivered = order.items.filter(it => it.status === 'delivered').length;
    const stillOnTheWay = order.items.filter(it => it.status !== 'delivered' && it.catalog?.status !== 'arrived').length;

    // Candado de costo: liquidar CONGELA el costo de la partida. Sin costo real
    // (null o 0) el reporte mostraría toda la venta como utilidad. Se corta aquí
    // para que el cajero no arme el carrito y truene hasta el cobro.
    // Se evalúa sobre rawPending, NO sobre order.items: solo se liquidan las
    // partidas cuyo catálogo ya llegó, así que una de un catálogo que aún no
    // llega no debe bloquear el folio (mismo alcance que liquidate()).
    // Mensaje corto y SIN botón: a Caja entra casi cualquier rol, el cajero no
    // puede capturar costos, y en el equipo ya se sabe a qué se refiere.
    if (rawPending.some(it => it.has_real_cost === false)) {
      toast.error("Falta el costo del producto");
      return;
    }

    // Check stock for pending items that have a linked product
    const stockChecks = await Promise.all(
      rawPending.map(async it => {
        if (it.product_id == null) return { item: it, hasStock: true };
        try {
          const inv = await getInventory({ product_id: it.product_id });
          const hasStock = inv
            .filter(i => i.warehouse?.store?.id === activeStore?.id)
            .some(i => (i.quantity ?? 0) > 0);
          return { item: it, hasStock };
        } catch {
          return { item: it, hasStock: false };
        }
      })
    );

    const deliverable = stockChecks.filter(s => s.hasStock).map(s => s.item);
    const skippedCount = stockChecks.length - deliverable.length;

    if (!deliverable.length) {
      toast.error(rawPending.length > 0
        ? "No hay stock disponible en esta tienda para esta preventa"
        : "Este folio no tiene productos por entregar todavía");
      return;
    }

    if (skippedCount > 0) {
      toast.warning(`${skippedCount} producto(s) sin stock en esta tienda — no se agregaron a la venta`);
    }

    // Entrega parcial (2026-11-13): cada partida entra con lo que LE falta por
    // cobrar (anticipo parejo por pieza), no con el saldo de todo el folio. Las
    // que no llegan o se quitan del carrito conservan su anticipo y su saldo.
    const { pendingByLine, oldDebt } = presaleDeliveryCharge(
      // Las ya entregadas cuentan a su neto (con el descuento que llevaron, 2026-11-16).
      order.items.map(it => ({ quantity: it.quantity, unit_price: it.unit_price, discount_amount: it.discount_amount ?? 0, delivered: it.status === 'delivered' })),
      order.paid_amount ?? 0,
      [],
    );
    const preSaleItems = deliverable.map(it => toCartItem(it, pendingByLine[order.items!.indexOf(it)] ?? 0));
    const balance = presaleLoadedCharge(preSaleItems, oldDebt);

    // Mientras se consultaba el stock, otra mesa pudo cargar este mismo folio.
    if (switchToMesaWithFolio()) return;

    // La liquidación se cobra con el método que tenga la mesa, Tarjeta y Mixto
    // incluidos (2026-11-23, autorizado por Pier).
    updMesa(activeMesa.id, m => ({
      ...m,
      items: [...preSaleItems, ...m.items.filter(i => !i.isFromPreSale)],
      loadedPreSaleOrderId: order.id,
      loadedPreSaleOrderCode: order.code,
      loadedPreSaleOldDebt: oldDebt > 0 ? oldDebt : undefined,
      depositAmount: balance,
      customerId: order.customer ? String(order.customer.id) : m.customerId,
      customerName: order.customer?.name ?? m.customerName,
      customerPhone: order.customer?.phone ?? m.customerPhone,
      customerEmail: order.customer?.email ?? m.customerEmail,
    }));

    setShowPreSalesModal(false);
    setFolioInput("");
    const notes = [
      alreadyDelivered > 0 ? `${alreadyDelivered} ya entregado(s)` : null,
      stillOnTheWay > 0 ? `${stillOnTheWay} en camino` : null,
      oldDebt > 0 ? `incluye ${fmt(oldDebt)} de una entrega anterior sin cobrar` : null,
    ].filter(Boolean);
    toast.success(
      `Preventa ${order.code} cargada · Por cobrar: ${fmt(balance)}${notes.length ? ` · ${notes.join(" · ")}` : ""}`,
      preSaleItems.length > 1
        ? { description: "Si el cliente no se lleva alguna pieza hoy, quítala del carrito: conserva su anticipo y queda pendiente.", duration: 7000 }
        : undefined,
    );
  };

  // Adds a catalog item to the cart for reservation. Creates the PreSaleOrder at checkout.
  const addCatalogToCart = async (catalog: PreSaleCatalog, priceLevel: PriceLevel = "a") => {
    // Pre-check del LÍMITE POR CLIENTE en vivo, AL AGREGAR (no solo al asignar
    // cliente o al cobrar): si la mesa ya tiene cliente y éste ya alcanzó su
    // tope de por vida en esta tienda (folios previos pending+ready+delivered),
    // avisa de inmediato y NO agrega. El backend igual valida al cobrar.
    if (activeMesa.customerId) {
      const cartQty = activeMesa.items
        .filter(i => i.sellingCatalogId === catalog.id)
        .reduce((s, i) => s + i.quantity, 0);
      try {
        const usage = await getCatalogCustomerUsage(catalog.id, Number(activeMesa.customerId), activeStore?.id);
        if (usage.limit != null && usage.used + cartQty + 1 > usage.limit) {
          const left = Math.max(0, usage.limit - usage.used - cartQty);
          // Marca la card como bloqueada para este cliente → se deshabilita y
          // muestra el motivo bajo el nombre (persistente, no solo el toast).
          setPresaleLimitBlocks(prev => ({ ...prev, [catalog.id]: { used: usage.used, limit: usage.limit! } }));
          const msg = left > 0
            ? `Este cliente ya tiene ${usage.used} de "${catalog.product_name}" en esta tienda (límite ${usage.limit} por cliente). Solo puede llevar ${left} más.`
            : `Este cliente ya tiene ${usage.used}/${usage.limit} de "${catalog.product_name}" en esta tienda — no se le puede vender más.`;
          setCustomerLimitWarning(msg);
          toast.error(msg, { duration: 7000 });
          return;
        }
      } catch {
        // Si la consulta falla no bloqueamos en UI — el backend valida al cobrar.
      }
    }

    const anticipo = catalog.advance_payment ?? 0;
    const catalogImg = catalog.image_url ?? (catalog.image_path ? storageUrl(catalog.image_path) : "");

    // NO setear isPreventa: true a nivel mesa — el item ya viene con sellingCatalogId
    // y su propio depositAmount, así no contamina con anticipo a productos regulares.
    updMesa(activeMesa.id, m => {
      // Idempotente: si ya existe un item con el mismo sellingCatalogId, sumar qty
      // en lugar de duplicar la fila (bug típico al doble-click en la card del modal).
      const existing = m.items.find(i => i.sellingCatalogId === catalog.id);
      if (existing) {
        // Respeta el límite por cliente del catálogo si está definido
        // (limit_per_customer — nunca preorder_limit, que es el tope global viejo).
        const limit = cartUnitLimit(catalog) ?? Infinity;
        if (existing.quantity + 1 > limit) {
          toast.error(`Límite por cliente en esta tienda alcanzado: ${limit} unidad(es)`);
          return m;
        }
        return {
          ...m,
          items: m.items.map(i => i.sellingCatalogId === catalog.id
            ? { ...i, quantity: i.quantity + 1, depositAmount: (i.depositAmount ?? 0) + anticipo }
            : i),
        };
      }

      const unitLimit = cartUnitLimit(catalog);
      const item: CartItem = {
        lineId: newLineId(),
        product: {
          id: `catalog-${catalog.id}`,
          name: catalog.product_name,
          sku: `PREV-${catalog.id}`,
          category: catalog.category?.name ?? "Preventa",
          image: catalogImg,
          price_a: catalog.price_1 ?? 0,
          ...(catalog.price_2 != null ? { price_b: catalog.price_2 } : {}),
          ...(catalog.price_3 != null ? { price_c: catalog.price_3 } : {}),
          ...(catalog.price_4 != null ? { price_d: catalog.price_4 } : {}),
          ...(catalog.price_5 != null ? { price_e: catalog.price_5 } : {}),
        },
        quantity: 1,
        priceLevel,
        depositAmount: anticipo,
        sellingCatalogId: catalog.id,
        ...(unitLimit !== undefined ? { unitLimit } : {}),
      };
      return {
        ...m,
        items: [...m.items, item],
      };
    });
    setShowPreSalesModal(false);
    toast.success(`${catalog.product_name} agregado a la venta · Anticipo mín.: ${fmt(anticipo)}`);

    // Preventa requiere cliente para cobrar. Si la mesa no tiene uno asignado,
    // abrir el popup de cliente para que el cajero lo asigne ahora (no al cobrar).
    if (!activeMesa.customerId) {
      // Delay mínimo para que el modal de preventas se cierre antes de abrir el otro.
      setTimeout(() => {
        setAssignCustomerPopup({
          mode: 'manual', candidate: null, search: "", searching: false,
          searchResults: { locales: [], externos: [] }, assigning: false,
          createForm: { open: false, name: "", phone: "", email: "", saving: false },
        });
      }, 150);
    }
  };

  const openApartarModal = () => {
    setApartarItemIdx(0);
    setApartarDownPayment("");
    setApartarPayMethodId(paymentMethods[0] ? String(paymentMethods[0].id) : "");
    setApartarExpiresAt("");
    setApartarNotes("");
    setShowApartarModal(true);
  };

  const handleApartar = async () => {
    if (!activeStore || !activeMesa.customerId) return;
    const item = activeMesa.items[apartarItemIdx];
    if (!item) return;
    const dp = parseFloat(apartarDownPayment) || 0;
    if (dp <= 0) { toast.error("El anticipo debe ser mayor a $0"); return; }
    setApartarProcessing(true);
    try {
      const layaway = await createLayaway({
        store_id: activeStore.id,
        customer_id: Number(activeMesa.customerId),
        product_id: Number(item.product.id),
        quantity: item.quantity,
        price: getItemPrice(item),
        down_payment: dp,
        payment_method_id: apartarPayMethodId ? Number(apartarPayMethodId) : undefined,
        expires_at: apartarExpiresAt || undefined,
        notes: apartarNotes || undefined,
      });
      // Remove the layawayed item from the cart
      removeFromCart(item.lineId);
      // Stock changed → refresh products + reservedStock para que otras cajas
      // vean inmediatamente que ya no está reservado en este draft.
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      void queryClient.invalidateQueries({ queryKey: queryKeys.salesDrafts.all });
      setShowApartarModal(false);
      toast.success(`Apartado creado · Folio ${layaway.code ?? layaway.id}`, {
        style: { background: '#1a0a00', color: '#fff', border: '1px solid rgba(245,158,11,0.4)', borderRadius: '16px' }
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error al crear el apartado";
      toast.error(msg);
    } finally {
      setApartarProcessing(false);
    }
  };

  const filteredProds = useMemo(() => {
    const q = search.toLowerCase();
    return products.filter(p => {
      const name = (p.name ?? "").toLowerCase();
      const sku  = (p.sku  ?? "").toLowerCase();
      const barcode = (p.barcode ?? "").toLowerCase();
      const matchesSearch = (!q || name.includes(q) || sku.includes(q) || barcode.includes(q));

      if (activeMesa.isPreventa) {
        return matchesSearch && (p.stock_details?.preventa || 0) > 0;
      }
      return matchesSearch;
    });
  }, [products, search, activeMesa.isPreventa]);

  /**
   * Detecta cuándo el cajero está buscando un folio de preventa (input
   * empieza con "PREV-" o "prev-"). En ese caso el dropdown del search
   * muestra folios matching en vez de productos.
   */
  const isFolioSearch = useMemo(() => /^prev-/i.test(search.trim()), [search]);

  /**
   * Folios que matchean el código tecleado por el cajero (cache RQ ya cargado
   * al abrir caja). Filtra cancelados + vencidos (no se pueden liquidar).
   * Mantiene pending/ready (para liquidar o ver pendientes de llegada) y
   * delivered (para reimpresión de ticket).
   */
  const filteredFolios = useMemo(() => {
    if (!isFolioSearch) return [];
    const q = search.trim().toLowerCase();
    const all = preSaleOrdersQuery.data?.data ?? [];
    return all
      .filter(o => o.status !== 'cancelled')
      .filter(o => o.code.toLowerCase().includes(q))
      .slice(0, 8);
  }, [isFolioSearch, search, preSaleOrdersQuery.data]);

  const filteredCusts = useMemo(() => {
    const q = customerSearch.toLowerCase();
    return customers.filter(c =>
      (c.name ?? "").toLowerCase().includes(q) ||
      (c.external_member_id ?? "").toLowerCase().includes(q) ||
      (c.phone ?? "").toLowerCase().includes(q) ||
      (c.email ?? "").toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);

  const handleOpenCash = async () => {
    // Modelo "una caja por persona" (ADR-017): el backend crea/reusa la caja
    // personal del usuario a partir de la TIENDA. Ya no exigimos un register_id
    // pre-existente — una tienda recién creada no tiene caja todavía y antes
    // eso bloqueaba abrir (huevo-gallina). Mandamos store_id; register_id es
    // un atajo opcional cuando ya existe la caja.
    const registerId = openCashRegisterId !== "" ? Number(openCashRegisterId) : cashRegisters[0]?.id;
    const storeId = activeStore?.id;
    if (!registerId && !storeId) {
      toast.error("Selecciona una tienda para abrir caja.");
      return;
    }
    const amount = parseFloat(openCashAmount) || 0;
    setOpeningCash(true);
    try {
      const result = await openSession({ storeId, registerId }, amount);

      // Conflicto: ya existe otra sesión que bloquea la apertura. Mostramos
      // modal apropiado y cerramos el de "Abrir Sesión de Caja". El handler
      // ResumeSession/SessionConflict decide qué hacer (continuar, forzar
      // cierre, cerrar y abrir nueva).
      if (!result.ok) {
        setOpenSessionConflict(result.conflict);
        setShowOpenCashModal(false);
        return;
      }
      const session = result.session;
      // Seed la cache con el response del POST en vez de invalidar — evita
      // el GET extra /cash/session (~1s en prod) y la UI flipea a "Caja
      // Abierta" en cuanto el modal se cierra.
      queryClient.setQueryData(['cash', 'activeSession'], session);
      setShowOpenCashModal(false);
      toast.success(`Caja abierta · $${amount.toFixed(0)} inicial`);

      // Refrescos pesados (TC + productos + preventas) en background al
      // próximo idle para no bloquear el flip de UI. Stock fresco igual
      // llega ~1-2s después sin que el cajero sienta el "thinking".
      // Sin esto el cajero puede entrar con cache de 24h y agregar al
      // carrito cantidades que el server rechazará al cobrar.
      const refreshHeavyCaches = (): void => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.systemSettings.exchangeRate() });
        void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleCatalogs.all });
        void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleOrders.all });
      };
      type IdleCallback = (cb: () => void, opts?: { timeout: number }) => number;
      const ric = (typeof window !== 'undefined'
        ? (window as unknown as { requestIdleCallback?: IdleCallback }).requestIdleCallback
        : undefined);
      if (ric) {
        ric(refreshHeavyCaches, { timeout: 500 });
      } else {
        setTimeout(refreshHeavyCaches, 0);
      }
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Error al abrir caja";
      toast.error(msg);
    } finally {
      setOpeningCash(false);
    }
  };

  /** Continuar la sesión existente del usuario (no crea nueva, solo seedea cache). */
  const handleResumeOwnSession = async () => {
    if (!openSessionConflict) return;
    setResolvingConflict(true);
    try {
      // Fetch fresh active session — backend ya garantizó que existe y es del user.
      await queryClient.invalidateQueries({ queryKey: ['cash', 'activeSession'] });
      const refreshed = await queryClient.fetchQuery({
        queryKey: ['cash', 'activeSession'],
        queryFn: () => getActiveSession(),
      });
      if (refreshed) {
        queryClient.setQueryData(['cash', 'activeSession'], refreshed);
      }
      toast.success(`Continuando sesión #${openSessionConflict.existing_session.id}`);
      setOpenSessionConflict(null);
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "No se pudo cargar la sesión";
      toast.error(msg);
    } finally {
      setResolvingConflict(false);
    }
  };

  /**
   * Cierra la sesión existente (propia en otra caja, o ajena con admin) y
   * abre una nueva en la caja solicitada. Reusa los inputs del modal anterior
   * (openCashRegisterId + openCashAmount).
   */
  const handleForceCloseAndReopen = async () => {
    if (!openSessionConflict) return;
    const sessionId = openSessionConflict.existing_session.id;
    setResolvingConflict(true);
    try {
      await forceCloseSession(sessionId);
      // Una vez cerrada la anterior, reintenta abrir la nueva con los mismos
      // parámetros que el modal original.
      const registerId = openCashRegisterId !== "" ? Number(openCashRegisterId) : cashRegisters[0]?.id;
      const storeId = activeStore?.id;
      const amount = parseFloat(openCashAmount) || 0;
      if (!registerId && !storeId) {
        toast.success("Sesión anterior cerrada. Vuelve a intentar abrir caja.");
        setOpenSessionConflict(null);
        return;
      }
      const result = await openSession({ storeId, registerId }, amount);
      if (!result.ok) {
        // Raro: cerramos una y aún hay otra. Mostrar el nuevo conflicto.
        setOpenSessionConflict(result.conflict);
        return;
      }
      queryClient.setQueryData(['cash', 'activeSession'], result.session);
      void queryClient.invalidateQueries({ queryKey: ['cash', 'activeSessions'] });
      void queryClient.invalidateQueries({ queryKey: ['cash', 'registers'] });
      toast.success(`Caja abierta · $${amount.toFixed(0)} inicial`);
      setOpenSessionConflict(null);
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message)
        : "Error al cerrar la sesión anterior";
      toast.error(msg);
    } finally {
      setResolvingConflict(false);
    }
  };

  // Cierre de caja: la captura + POST /cash/close viven en CloseCashModal
  // (compartido con el guard de logout en Layout). Aquí solo decidimos qué
  // pasa después: abrir el resumen del corte y, si es admin, soltar la tienda.
  const handleCashClosed = (report: CashSessionReport | null) => {
    setShowCloseCashModal(false);
    if (report) setCashCloseSummary(report);
    if (isAdmin) {
      setActiveStore(null);
    }
  };

  const doPrintTicket = (sale: CompletedSaleData) => {
    // Escape básico para strings que se interpolan en el HTML del ticket
    // (nombres de producto, etiquetas de descuento/promo). El CSP bloquea
    // scripts inline pero no inyección de markup — escapar siempre.
    const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const regularTotal = sale.items.reduce((s, i) => s + (i.lineTotal ?? i.price * i.quantity), 0);
    // Formato clásico de ticket (Joel 2026-06-12): nombre en su línea y abajo
    // "cant × precio unitario" + importe. Antes salía "×2 $800" (importe de la
    // línea) y se leía como si cada pieza costara $800.
    // Jerarquía pensada para térmico (monocromo): el nombre manda (11px bold),
    // el detalle cant×precio queda chico pero en NEGRO + sangría (el gris #555
    // no imprimía en la Xprinter, se veía lavado). El color nunca debe cargar la
    // jerarquía en papel térmico — la dan tamaño y sangría.
    const itemRows = (name: string, qty: number, unitPrice: number, discountAmount = 0, discountLabel = "", lineTotal = unitPrice * qty, isGift = false) => `
      <tr><td colspan="3" style="padding:4px 0 0;font-size:11px;font-weight:700">${esc(name)}${isGift ? ` <span style="font-size:9px;font-weight:900">★ REGALO</span>` : ""}</td></tr>
      <tr><td colspan="2" style="padding:0 0 ${discountAmount > 0 ? "0" : "4px"} 8px;font-size:9px">${qty} × ${fmt(unitPrice)}</td><td style="text-align:right;font-size:11px;font-weight:900;vertical-align:bottom;padding-bottom:${discountAmount > 0 ? "0" : "4px"}">${fmt(lineTotal)}</td></tr>
      ${discountAmount > 0 ? `<tr><td colspan="2" style="padding:0 0 4px 8px;font-size:9px;font-weight:900">${esc(discountLabel || "Desc.")}</td><td style="text-align:right;font-size:10px;font-weight:900;padding-bottom:4px">-${fmt(discountAmount)}</td></tr>` : ""}`;
    const regularRows = sale.items.map(i => itemRows(i.name, i.quantity, i.price, i.discountAmount ?? 0, i.discountLabel ?? "", i.lineTotal ?? i.price * i.quantity, i.isGift ?? false)).join("");
    // v2 = algún item trae beneficio por línea; legacy = solo el monto global.
    const hasLineBenefits = sale.items.some(i => (i.discountAmount ?? 0) > 0);

    // Saldo restante de la preventa (QA 2026-06-08): en anticipo nuevo es
    // total − anticipo; en liquidación el folio queda en ceros.
    const preSaleTotal = (sale.preSaleItems ?? []).reduce((s, i) => s + i.unitPrice * i.quantity, 0);
    const preSaleSaldo = sale.preSaleIsLiquidation ? 0 : Math.max(0, preSaleTotal - (sale.preSaleAnticipo ?? 0));
    const preSaleSection = sale.preSaleCode ? `
      <div class="divider"></div>
      <div style="font-size:9px;font-weight:900;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:4px">
        ★ PREVENTA · Folio ${sale.preSaleCode}
      </div>
      <table>
        <tbody>
          ${(sale.preSaleItems ?? []).map(i => itemRows(i.name, i.quantity, i.unitPrice)).join("")}
        </tbody>
        <tfoot>
          <tr><td colspan="2" style="font-size:9px;padding-top:4px">Total preventa</td><td style="text-align:right;font-size:10px;padding-top:4px">${fmt(preSaleTotal)}</td></tr>
          <tr><td colspan="2" style="font-size:9px">${sale.preSaleIsLiquidation ? "Liquidación pagada" : "Anticipo pagado"}</td><td style="text-align:right;font-size:10px;font-weight:900">${fmt(sale.preSaleAnticipo ?? 0)}</td></tr>
          <tr><td colspan="2" style="font-size:10px;font-weight:900">${preSaleSaldo > 0 ? "SALDO RESTANTE" : "SALDO"}</td><td style="text-align:right;font-size:11px;font-weight:900">${preSaleSaldo > 0 ? fmt(preSaleSaldo) : `${fmt(0)} ✓ LIQUIDADO`}</td></tr>
        </tfoot>
      </table>` : "";

    // % de descuento para el ticket (derivado del monto y el subtotal previo).
    const ticketSubBefore = sale.subtotalBeforeDiscount ?? (sale.total + (sale.discountAmount ?? 0));
    const ticketDiscPct = discountPct(sale.discountAmount ?? 0, ticketSubBefore);
    // v2: "Descuentos" (suma de beneficios por línea). Legacy (ventas viejas
    // con descuento global): "Promo (X%)" reconstruido vía discountPct.
    const promoLabel = hasLineBenefits ? "Descuentos" : (ticketDiscPct > 0 ? `Promo (${ticketDiscPct}%)` : "Promo");
    const regularSection = sale.items.length > 0 ? `
      ${sale.preSaleCode ? `<div class="divider"></div><div style="font-size:9px;font-weight:900;text-transform:uppercase;letter-spacing:0.1em;margin-bottom:4px">PRODUCTOS</div>` : ""}
      <table>
        <tbody>${regularRows}</tbody>
        ${!sale.preSaleCode ? `<tfoot>${(sale.discountAmount ?? 0) > 0 ? `<tr><td colspan="2" style="font-size:9px">Subtotal</td><td style="text-align:right;font-size:9px">${fmt(ticketSubBefore)}</td></tr><tr><td colspan="2" style="font-size:9px">${promoLabel}</td><td style="text-align:right;font-size:9px">-${fmt(sale.discountAmount ?? 0)}</td></tr>` : ""}<tr class="total-row"><td colspan="2">TOTAL</td><td style="text-align:right">${fmt(sale.total)}</td></tr></tfoot>` : ""}
      </table>` : "";

    const grandTotal = sale.preSaleCode ? `
      <div class="divider"></div>
      <table><tfoot>
        ${sale.preSaleAnticipo ? `<tr><td colspan="2" style="font-size:9px">Anticipo preventa</td><td style="text-align:right;font-size:9px">${fmt(sale.preSaleAnticipo)}</td></tr>` : ""}
        ${sale.items.length > 0 ? `<tr><td colspan="2" style="font-size:9px">Productos</td><td style="text-align:right;font-size:9px">${fmt(regularTotal)}</td></tr>` : ""}
        <tr><td colspan="2" style="font-size:9px;padding-top:4px">Subtotal</td><td style="text-align:right;font-size:9px;padding-top:4px">${fmt((sale.preSaleAnticipo ?? 0) + regularTotal)}</td></tr>
        <tr class="total-row"><td colspan="2">TOTAL COBRADO</td><td style="text-align:right">${fmt(sale.total)}</td></tr>
      </tfoot></table>` : "";

    // Efectivo siempre se mide en MXN. Si entró USD físico, lo desglosamos
    // para trazabilidad (Joel quiere que quede registro aunque contablemente
    // todo cuente como MXN). Para reimpresión usamos el TC de la venta
    // (sale.exchangeRate), no el de hoy — así el equivalente en pesos es fiel.
    const rate    = sale.exchangeRate ?? tc;
    const usdNum  = sale.amountReceivedUsd ?? 0;
    const usdMxn  = usdNum * rate;
    const mxnPart = (sale.amountReceived ?? 0) - usdMxn;
    // Desglose por método cuando el cobro fue mixto/dividido (varios métodos).
    const breakdown = sale.paymentBreakdown ?? [];
    const breakdownRows = breakdown.length > 1
      ? breakdown.map(b => `<tr><td style="font-size:9px">· ${b.name}</td><td style="text-align:right;font-size:9px">${fmt(b.amount)}</td></tr>`).join("")
      : "";
    const paymentRows = `
      <tr><td>Método de pago</td><td style="text-align:right;font-weight:900">${sale.paymentMethod}</td></tr>
      ${breakdownRows}
      ${sale.amountReceived != null ? `<tr><td>Recibido</td><td style="text-align:right">${fmt(sale.amountReceived)}</td></tr>` : ""}
      ${usdNum > 0 ? `<tr><td style="font-size:9px">· Pesos</td><td style="text-align:right;font-size:9px">${fmt(Math.max(0, mxnPart))}</td></tr>
      <tr><td style="font-size:9px">· Dólares</td><td style="text-align:right;font-size:9px">$${usdNum.toFixed(2)} USD <span>(≈ ${fmt(usdMxn)} a $${rate.toFixed(2)})</span></td></tr>` : ""}
      ${sale.change != null && sale.change > 0 ? `<tr><td style="font-weight:900">Cambio</td><td style="text-align:right;font-weight:900">${fmt(sale.change)}</td></tr>` : ""}
    `;

    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ticket</title>
    <style>*{margin:0;padding:0;box-sizing:border-box}
    html{background:#e5e7eb}
    body{font-family:'Courier New',monospace;font-size:11px;font-weight:700;width:58mm;margin:0 auto;background:#fff;padding:56px 1.5mm 2mm;overflow-wrap:anywhere;word-break:break-word}
    h2{font-size:15px;text-align:center;font-weight:900;margin-bottom:2px}.sub{font-size:9px;text-align:center;color:#000;margin-bottom:2px}
    .divider{border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse;table-layout:fixed}
    td{word-break:break-word}
    .total-row td{font-weight:900;font-size:13px;border-top:1px solid #000;padding-top:6px}
    .footer{text-align:center;font-size:9px;color:#000;margin-top:8px}
    .logo{display:block;margin:1mm auto 0;width:44mm;max-width:88%;filter:grayscale(1) contrast(1.18)}
    .no-print{position:fixed;top:0;left:0;right:0;display:flex;gap:8px;justify-content:center;padding:8px;background:#111;z-index:9}
    .no-print button{font-family:system-ui,sans-serif;font-size:13px;font-weight:700;padding:8px 16px;border:0;border-radius:8px;cursor:pointer}
    .no-print .print-btn{background:#10b981;color:#fff}.no-print .close-btn{background:#374151;color:#fff}
    @media print{@page{size:58mm auto;margin:0}html{background:#fff}body{width:58mm;margin:0;padding:2mm 1.5mm}.no-print{display:none!important}}</style></head><body>
    <div class="no-print"><button class="print-btn" type="button">🖨️ Imprimir</button><button class="close-btn" type="button">Cerrar</button></div>
    ${ticketLogo ? `<img class="logo" src="${ticketLogo}" alt="TADAIMA">` : `<h2>TADAIMA</h2>`}
    <div class="sub">Manga & Hobby Store</div>
    ${sale.storeName ? `<div class="sub" style="font-weight:900;color:#000">${sale.storeName}</div>` : ""}
    <div class="divider"></div>
    <div style="font-size:9px;margin-bottom:6px">
      ${sale.id ? `<div>Ticket #${sale.id}</div>` : ""}
      <div>${new Date(sale.soldAt).toLocaleString("es-MX",{dateStyle:"short",timeStyle:"short"})}</div>
      ${sale.storeName ? `<div>Sucursal: ${sale.storeName}</div>` : ""}
      ${sale.cashierName ? `<div>Cajero: ${sale.cashierName}</div>` : ""}
      ${sale.customerName ? `<div>Cliente: ${sale.customerName}</div>` : ""}
      ${sale.customerPhone ? `<div>Tel: ${sale.customerPhone}</div>` : ""}
      ${sale.customerEmail ? `<div>Correo: ${sale.customerEmail}</div>` : ""}
    </div>
    ${preSaleSection}${regularSection}${grandTotal}
    <div class="divider"></div>
    <table style="font-size:10px">${paymentRows}</table>
    <div class="divider"></div><div style="text-align:center;font-size:8px;color:#000;margin-top:6px">Toda venta es final<br>No hay cambios ni devoluciones</div><div class="footer" style="font-size:11px">¡Gracias por tu compra!</div></body></html>`;

    // Salida por el decisor único (2026-07-30): QZ Tray silencioso si esta
    // máquina lo configuró, si no la ventana clásica de siempre (mecanismo
    // completo — logo, botones, fallback iframe — vive en lib/ticketWindow).
    // Nombre fijo "tadaima_ticket": cada ticket reemplaza al anterior.
    void dispatchTicket(html, {
      jobName: sale.id ? `Ticket #${sale.id}` : "Ticket",
      windowName: "tadaima_ticket",
    });
  };

  const triggerPrintFlow = (sale: CompletedSaleData) => {
    // 2026-07-20 (pedido del cliente vía Joel): el ticket sale DIRECTO. Queda
    // desactivado el modal "¿Imprimir ticket?" junto con la preferencia
    // tadaima_print_pref. TEMPORAL — para revivirlo, descomentar el bloque de
    // abajo. El JSX del modal sigue en su lugar (~L7500), solo inalcanzable.
    //
    // Se ignora la preferencia guardada A PROPÓSITO: un cajero que alguna vez
    // marcó "no preguntar de nuevo" + OMITIR tiene 'never' en su navegador y
    // no imprimiría nada, justo lo contrario de lo que pidieron.
    //
    // const pref = localStorage.getItem(PRINT_PREF_KEY) ?? "ask";
    // if (pref === "never") { closePendingMesa(); return; }
    // if (pref !== "auto") {
    //   setLastCompletedSale(sale);
    //   setPrintNeverAsk(false);
    //   setShowPrintModal(true);
    //   return;
    // }
    setLastCompletedSale(sale);
    doPrintTicket(sale);
    // La impresión va diferida (setTimeout interno); cerramos la mesa
    // secundaria un instante después para no dejarla colgada. OJO: este
    // cierre vivía en los botones del modal — sin esta línea, comentar el
    // modal dejaría las Ventas 2..5 abiertas para siempre al cobrar.
    window.setTimeout(closePendingMesa, 500);
  };

  /**
   * Cierra la mesa secundaria que se acaba de cobrar (Venta 2..5). La
   * Caja Principal no se cierra nunca. Se llama después del flujo de impresión
   * en los 3 caminos: auto-print, never-print y modal cerrado.
   */
  const closePendingMesa = () => {
    setPendingMesaCloseId(id => {
      if (!id) return null;
      const mesa = mesasRef.current.find(m => m.id === id);
      if (mesa && mesa.name !== "Caja Principal" && mesasRef.current.length > 1) {
        // Defer al siguiente tick para no chocar con el setState actual.
        window.setTimeout(() => removeMesa(id), 0);
      }
      return null;
    });
  };

  /**
   * Pareo mixto preventa↔venta. Antes vivía dentro de fetchHistorial; ahora
   * que el historial es React Query reactivo, recalculamos cada vez que la
   * data cambia (post-checkout, post-cancelación, refetch). Detección:
   *   1. `linked_sale_id` persistido en DB → fuente de verdad.
   *   2. Fallback heurístico (30s timestamp) para orders legacy sin linked_sale_id.
   */
  useEffect(() => {
    if (!historialEntries.length) {
      setMixedPairs([]);
      return;
    }
    const linkedSaleIds = new Set<number>();
    const detectedPairs: Array<{ preSaleOrderId: number; saleId: number }> = [];
    for (const entry of historialEntries) {
      if (entry.type !== 'presale') continue;
      if (entry.data.linked_sale_id != null) {
        detectedPairs.push({ preSaleOrderId: entry.data.id, saleId: entry.data.linked_sale_id });
        linkedSaleIds.add(entry.data.linked_sale_id);
      }
    }
    const usedSaleIds = new Set<number>(linkedSaleIds);
    for (const entry of historialEntries) {
      if (entry.type !== 'presale') continue;
      if (entry.data.linked_sale_id != null) continue;
      const orderTime = new Date(entry.data.created_at).getTime();
      for (const other of historialEntries) {
        if (other.type !== 'sale') continue;
        if (usedSaleIds.has(other.data.id!)) continue;
        // Historial de toda la tienda (2026-09-30): no emparejar con la venta
        // de OTRO cajero que cayó en la misma ventana de 30 s.
        if (entry.data.user?.id != null && other.data.user_id != null && entry.data.user.id !== other.data.user_id) continue;
        const saleTime = new Date(other.data.sold_at || other.data.created_at).getTime();
        if (Math.abs(orderTime - saleTime) <= 30_000) {
          detectedPairs.push({ preSaleOrderId: entry.data.id, saleId: other.data.id! });
          usedSaleIds.add(other.data.id!);
          break;
        }
      }
    }
    setMixedPairs(detectedPairs);
  }, [historialEntries]);

  /** Refetch manual del historial (botón "Actualizar"). */
  const fetchHistorial = () => { void historialQuery.refetch(); };

  const openHistorial = () => {
    setShowHistorialModal(true);
    // React Query maneja el fetch automáticamente; si el cache es stale (>30s)
    // hace background refetch al re-render. No necesitamos disparar manualmente.
  };

  /**
   * Maneja errores del backend en checkout. Si el server retorna
   * "Stock insuficiente para 'X'. Disponible: N, solicitado: M.", auto-ajusta
   * la qty del item en el carrito al disponible real, invalida el cache de
   * productos para refrescar stock display, y muestra toast amarillo amigable.
   * Para otros errores, muestra toast.error genérico.
   */
  const handleCheckoutError = (msg: string) => {
    // Guard backend de caja stale/cerrada (CASH_SESSION_STALE/CLOSED): el
    // server rechazó cobrar sobre esta sesión. Refrescamos el estado de caja
    // y abrimos el flujo de corte — cubre PWA con cache viejo donde el guard
    // local no alcanzó a ver la sesión como stale.
    if (/haz el corte antes de vender/i.test(msg)) {
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      toast.warning(msg, { duration: 8000 });
      setShowCloseCashModal(true);
      return;
    }
    if (/caja de esta venta ya está cerrada/i.test(msg)) {
      // Nada que cerrar: la sesión ya no existe abierta. Refrescar hace que
      // la UI pida abrir caja nueva.
      void queryClient.invalidateQueries({ queryKey: ['cash'] });
      toast.warning(msg, { duration: 8000 });
      return;
    }
    // Total desincronizado (ej. una promo venció con el cache aún "fresco"):
    // el server recomputó distinto al cliente. Refrescar productos/promos y
    // pedir re-cobro con mensaje claro — sin esto el cajero ve un 422 críptico.
    if (/no coinciden con el total/i.test(msg)) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      toast.warning(
        "Los precios o promociones cambiaron desde que armaste la venta. Actualizamos el catálogo — revisa el total y cobra de nuevo.",
        { duration: 8000, style: AMBER_TOAST },
      );
      return;
    }
    // Guard de precios del server (assertPricesMatchCatalog): el precio de una
    // línea ya no existe en el catálogo. El sync del carrito normalmente lo
    // evita, pero queda como red de seguridad — antes caía al toast.error
    // genérico, sin refetch ni explicación, y el cajero no tenía salida.
    if (/fuera del catálogo/i.test(msg)) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
      toast.warning(
        `${msg} Actualizamos el catálogo — revisa el precio de la línea y cobra de nuevo.`,
        { duration: 10000, style: AMBER_TOAST },
      );
      return;
    }
    const stockMatch = msg.match(/Stock insuficiente(?: en Exhibición)? para '([^']+)'\. Disponible: ([\d.]+), solicitado/);
    if (stockMatch) {
      const productName = stockMatch[1];
      const availableNum = Math.floor(parseFloat(stockMatch[2]));
      const mesaId = activeMesa.id;
      // Paquete (2026-12-09): el server dice qué pieza falta ("Falta «Vegeta»: hay 3…").
      const pieceDetail = msg.match(/Falta «[^»]+».*$/)?.[0] ?? "";
      const detail = pieceDetail ? ` ${pieceDetail}` : "";

      updMesa(mesaId, m => ({
        ...m,
        items: m.items
          .map(i => i.product.name === productName
            ? { ...i, quantity: availableNum }
            : i)
          .filter(i => i.quantity > 0),
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });

      if (availableNum > 0) {
        toast.warning(
          `Stock de "${productName}" se actualizó a ${availableNum}.${detail} Ajustamos la venta — revisa y cobra de nuevo.`,
          {
            duration: 7000,
            style: AMBER_TOAST,
          },
        );
      } else {
        toast.error(
          `"${productName}" sin stock disponible.${detail} Lo quitamos de la venta.`,
          {
            duration: 7000,
            style: { background: '#2d0a00', color: '#fff', border: '1px solid rgba(224,34,26,0.4)', borderRadius: '16px' },
          },
        );
      }
      return;
    }

    // Preventa: el backend devuelve "'X' solo tiene N unidades disponibles (límite: M)."
    // cuando se llenó el cupo de la tienda (store_limits). Auto-ajusta el item de
    // preventa-catálogo en el carrito al disponible real, igual que con productos.
    const presaleMatch = msg.match(/'([^']+)' solo tiene (\d+) unidades disponibles \(límite: \d+\)/);
    if (presaleMatch) {
      const productName = presaleMatch[1];
      const availableNum = parseInt(presaleMatch[2], 10);
      const mesaId = activeMesa.id;

      updMesa(mesaId, m => ({
        ...m,
        items: m.items
          .map(i => i.product.name === productName && i.sellingCatalogId != null
            ? { ...i, quantity: availableNum, depositAmount: availableNum > 0 ? ((i.depositAmount ?? 0) / Math.max(i.quantity, 1)) * availableNum : 0 }
            : i)
          .filter(i => i.quantity > 0),
      }));

      void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleCatalogs.all });

      if (availableNum > 0) {
        toast.warning(
          `"${productName}" — quedan ${availableNum} unidades. Ajustamos la venta — revisa y cobra de nuevo.`,
          { duration: 7000, style: AMBER_TOAST },
        );
      } else {
        toast.error(
          `"${productName}" sin disponibilidad (límite alcanzado). Lo quitamos de la venta.`,
          { duration: 7000, style: { background: '#2d0a00', color: '#fff', border: '1px solid rgba(224,34,26,0.4)', borderRadius: '16px' } },
        );
      }
      return;
    }

    toast.error(msg);
  };

  /**
   * Pago Mixto en una mesa con folio o preventa nueva (2026-11-23, autorizado
   * por Pier; cualquier par desde 2026-11-28): el monto capturado de TODO el
   * ticket, que `buildMixedCheckout` reparte entre folio, venta y preventa
   * nueva. Null si el método no es Mixto; un mensaje si falta algo.
   */
  const presaleMixtoInput = (): {
    input: ReturnType<typeof mixtoTablePayment>;
    pair: MixPair;
    captured: number;
  } | null | { error: string } => {
    if (activeMesa?.paymentMethod !== "Mixto") return null;
    const pair = normalizeMixPair(activeMesa?.mixPair);
    const split = computeMixedSplit(currentPayAmount, transferAmount);
    if (!split.valid) return { error: `Captura el monto ${capturedMethodOf(pair) === "Tarjeta" ? "con tarjeta" : "de la transferencia"} para el pago mixto.` };
    if (mixHasCard(pair) && !activeTerminal) return { error: "Selecciona la terminal de la parte con tarjeta." };
    return { input: mixtoTablePayment(pair, split.captured, activeTerminal?.id), pair, captured: split.captured };
  };

  /** Desglose del ticket de un Mixto contra el total cobrado de verdad. */
  const mixtoTicketBreakdown = (m: { pair: MixPair; captured: number }, total: number) =>
    mixedBreakdown(m.pair, { captured: m.captured, rest: Math.round((total - m.captured) * 100) / 100, valid: true });

  const handleCheckout = async (opts?: { allowZero?: boolean }) => {
    if (!activeMesa.items.length) return;

    // Guard de caja de días anteriores: no se cobra sobre una sesión vieja —
    // primero el corte (espejo del 422 CASH_SESSION_STALE del backend, corta
    // antes para no perder el carrito en un roundtrip fallido).
    if (isBlockedStaleSession) {
      toast.warning(
        `Tu caja quedó abierta desde el ${openedYmd}. Haz el corte y abre una caja nueva para cobrar.`,
        { duration: 8000 },
      );
      setShowCloseCashModal(true);
      return;
    }

    // Guard $0 (Descuentos v2): un descuento que deja el cobro en $0 con
    // productos que SÍ tienen precio suele ser un descuento atorado/accidental
    // (p.ej. rehidratado de localStorage). Pedimos confirmación explícita
    // (cortesía real) antes de cobrar $0. No aplica a preventa (anticipos $0
    // válidos) ni a carritos legítimamente sin subtotal.
    if (!opts?.allowZero && !activeMesa.isPreventa && !activeMesa.loadedPreSaleOrderId
        && subtotal > 0 && currentPayAmount <= 0.005) {
      setZeroConfirmOpen(true);
      return;
    }

    // Guard de método incompatible — también cubre los atajos de Enter que
    // llaman handleCheckout directo sin pasar por el disabled del botón.
    const incompatibles = activeMesa.items.filter(i => !itemAcceptsMethod(i, activeMesa.paymentMethod));
    if (incompatibles.length > 0) {
      const names = incompatibles.map(i => i.product.name).slice(0, 3).join(", ");
      toast.error(`No se puede cobrar con ${activeMesa.paymentMethod}: ${names}${incompatibles.length > 3 ? "…" : ""}. Cambia el método de pago o separa la venta.`, { duration: 6000 });
      return;
    }

    // Bug 10/15: bloquear checkout si algún item no se sincronizó con el backend.
    // Sin esto, el usuario verá un total en pantalla pero el draft del backend tiene
    // un subtotal distinto y el checkout fallará con "Los pagos no coinciden con el total".
    const desync = activeMesa.items.filter(i => i.syncError);
    if (desync.length > 0) {
      const names = desync.map(i => i.product.name).join(", ");
      toast.error(`Productos sin sincronizar: ${names}. Elimínalos y vuelve a agregarlos antes de cobrar.`, {
        duration: 7000,
        style: { background: '#2d0a00', color: '#fff', border: '1px solid rgba(224,34,26,0.4)', borderRadius: '16px' },
      });
      return;
    }

    // Tipo de cambio: ya está cacheado por 24h, fetched al abrir caja. No revalidamos
    // aquí para no gastar llamadas por cada venta — el admin actualiza por la noche
    // y el cajero lee al inicio del día. Si el admin necesita un cambio urgente en
    // medio del día puede reabrir caja o el cajero cerrar/abrir sesión.

    // ── LIQUIDAR PREVENTA CARGADA (con o sin productos nuevos / nuevas preventas) ──
    if (activeMesa.loadedPreSaleOrderId) {
      if (isCheckoutLockedRef.current) return;
      isCheckoutLockedRef.current = true;

      const PM_IDS: Record<string, number> = {
        "Efectivo": 1, "Dólares": 1, "Tarjeta": 2, "Transferencia": 4,
      };
      const payMethodId = PM_IDS[activeMesa.paymentMethod] ?? 1;
      const loadedOrderId = activeMesa.loadedPreSaleOrderId;
      const checkoutMesaId = activeMesa.id;
      const mixto = presaleMixtoInput();
      if (mixto && "error" in mixto) {
        toast.error(mixto.error);
        if (mixHasCard(normalizeMixPair(activeMesa?.mixPair)) && !activeTerminal) openTerminalModal("Mixto");
        isCheckoutLockedRef.current = false;
        return;
      }

      try {
        setIsProcessing(true);
        if (!activeStore) throw new Error("Tienda no seleccionada");
        if (!cashSession) throw new Error("No hay caja abierta");

        // UNA sola llamada (2026-11-17, T-006): entrega del folio + venta
        // regular + preventa nueva viajan juntas y el servidor guarda todo o
        // nada. Antes eran tres llamadas en serie: si la entrega del folio
        // fallaba al final, la venta ya estaba guardada y el cajero no lo sabía.
        const ticketReceivedUsd = usdAppliedRef.current ? (parseFloat(cashReceivedUsd) || 0) : 0;
        const built = buildMixedCheckout({
          storeId: activeStore.id,
          registerSessionId: cashSession.id,
          customerId: activeMesa.customerId ? Number(activeMesa.customerId) : null,
          preSaleOrderId: loadedOrderId,
          lines: activeMesa.items,
          // Lo que falta de las partidas que el cliente se lleva HOY (las que
          // siguen en el carrito), ya con su descuento manual.
          folioCharge: activeMesa.depositAmount || 0,
          paymentMethodId: payMethodId,
          ...(activeMesa.paymentMethod === "Tarjeta" && activeMesa.selectedTerminalId
            ? { terminalId: activeMesa.selectedTerminalId } : {}),
          ...(mixto ? { mixto: mixto.input } : {}),
          ...saleLineCtx,
          // ticketReceivedUsd ya viene gateado por usdApplied (simulación no viaja).
          cash: { received: parseFloat(cashReceived) || 0, receivedUsd: ticketReceivedUsd, exchangeRate: tc },
        });
        const { liquidation: liquidationItems, regular: regularItems, newCatalog: newCatalogItems } = built.parts;
        const liquidationAmount  = built.amounts.folio;
        const newPreventaDeposit = built.amounts.newDeposit;

        const result = await createMixedCheckout(built.payload);
        const deliveredOrder = result.delivered_order;
        const newOrderCode = result.new_order?.code;

        // Entrega parcial: el folio sigue en «listo» con lo que falta por entregar.
        const pendingAfter = (deliveredOrder?.items ?? []).filter(it => it.status !== "delivered").length;
        const isPartialDelivery = deliveredOrder != null && deliveredOrder.status !== "delivered";
        // Escritura optimista con lo que devolvió el servidor: la venta, el
        // folio nuevo y el folio entregado se ven al instante en Ventas/Folios
        // y el stock baja en el catálogo, sin esperar el refetch.
        afterChargeSaved(() => {
          if (result.sale) {
            prependSaleToSalesCaches(queryClient, {
              ...result.sale,
              // El endpoint de cobro no eager-loadea al vendedor.
              user: user ? { id: Number(user.id), name: user.name ?? "" } : null,
            });
            decrementProductStockInCaches(queryClient, built.saleItems);
          }
          if (result.new_order) {
            prependPreSaleOrderToCaches(queryClient, result.new_order, activeStore.id);
          }
          patchPreSaleOrderInCaches(queryClient, loadedOrderId, {
            status: deliveredOrder?.status ?? "delivered",
            ...(deliveredOrder?.items ? { items: deliveredOrder.items } : {}),
            ...(deliveredOrder?.payments ? { payments: deliveredOrder.payments } : {}),
            ...(deliveredOrder?.paid_amount != null ? { paid_amount: deliveredOrder.paid_amount } : {}),
            balance: deliveredOrder?.balance ?? 0,
          });
        });

        // Snapshots para ticket antes de limpiar
        const mesaId             = activeMesa.id;
        const customerNameSnap   = activeMesa.customerName;
        const customerPhoneSnap  = activeMesa.customerPhone;
        const customerEmailSnap  = activeMesa.customerEmail;
        const payMethodSnap      = activeMesa.paymentMethod;
        const liquidatedCodeSnap = activeMesa.loadedPreSaleOrderCode;
        const oldDebtSnap        = liquidationItems.length > 0 ? (activeMesa.loadedPreSaleOldDebt ?? 0) : 0;
        const cashReceivedUsdSnap = built.cash.receivedUsd;
        const cashReceivedSnap    = built.cash.received;

        setCashReceived("");
        clearCart();
        draftStore.clearDraft(mesaId);
        draftStore.clearDraftItems(mesaId);

        // Ticket: items entregados (liquidados) + productos regulares. El total
        // es el del cobro: el NETO de las líneas regulares (con sus descuentos
        // v2), lo que de verdad se cobró, no el bruto.
        const regularNetTicket = built.amounts.regularNet;
        const ticketTotal = built.amounts.total;
        const deliveredAndRegular = [
          ...liquidationItems.map(i => ({
            name: liquidatedCodeSnap ? `${i.product.name} (Folio ${liquidatedCodeSnap})` : i.product.name,
            quantity: i.quantity,
            price: getItemPrice(i),
            // El importe exacto de la partida: precio × cantidad puede bailar 1¢.
            ...(i.preSalePending != null ? { lineTotal: i.preSalePending } : {}),
            // Descuento de la pieza (2026-11-16): renglón aparte, como en una venta.
            ...(i.discount && presaleLineDiscount(i) > 0
              ? { discountAmount: presaleLineDiscount(i), discountLabel: `Desc. ${DISCOUNT_REASON_LABELS[i.discount.reason]}` }
              : {}),
          })),
          // Saldo de una entrega anterior que nunca se cobró: va en su renglón
          // para que el ticket sume lo mismo que se cobró.
          ...(oldDebtSnap > 0 ? [{
            name: `Saldo de entrega anterior${liquidatedCodeSnap ? ` (Folio ${liquidatedCodeSnap})` : ""}`,
            quantity: 1,
            price: oldDebtSnap,
          }] : []),
          ...regularItems.map(i => ticketItemFor(i)),
        ];

        const mixedTicket: CompletedSaleData = {
          total: ticketTotal,
          paymentMethod: payMethodSnap,
          customerName: customerNameSnap,
          ...(customerPhoneSnap ? { customerPhone: customerPhoneSnap } : {}),
          ...(customerEmailSnap ? { customerEmail: customerEmailSnap } : {}),
          items: deliveredAndRegular,
          soldAt: new Date().toISOString(),
          storeName: activeStore?.name,
          cashierName: user?.name,
          amountReceived: cashReceivedSnap > 0 ? cashReceivedSnap : undefined,
          ...(cashReceivedUsdSnap > 0 ? { amountReceivedUsd: cashReceivedUsdSnap } : {}),
          // cashReceivedSnap ya está en MXN (incluye USD * tc). El cambio se calcula
          // directamente en pesos — se entrega siempre en MXN aunque haya recibido USD.
          change: mixto
            ? (built.cash.change > 0 ? built.cash.change : undefined)
            : cashReceivedSnap > ticketTotal ? cashReceivedSnap - ticketTotal : undefined,
          // Mixto (2026-11-23): el ticket enseña cuánto fue por cada método.
          ...(mixto ? { paymentBreakdown: mixtoTicketBreakdown(mixto, built.amounts.total) } : {}),
          ...(newOrderCode ? {
            preSaleCode: newOrderCode,
            preSaleItems: newCatalogItems.map(i => ({
              name: i.product.name,
              quantity: i.quantity,
              unitPrice: getItemPrice(i),
            })),
            preSaleAnticipo: newPreventaDeposit,
          } : {}),
        };

        invalidateAfterSale(queryClient, { presale: true });
        setPendingMesaCloseId(mesaId);
        triggerPrintFlow(mixedTicket);

        const parts: string[] = [isPartialDelivery
          ? `Entrega parcial · ${fmt(liquidationAmount)} · ${pendingAfter === 1 ? "queda 1 pieza pendiente" : `quedan ${pendingAfter} piezas pendientes`} en el folio`
          : `Preventa liquidada · ${fmt(liquidationAmount)}`];
        if (regularNetTicket > 0) parts.push(`Venta ${fmt(regularNetTicket)}`);
        if (newOrderCode) parts.push(`Nuevo folio ${newOrderCode} · Anticipo ${fmt(newPreventaDeposit)}`);
        toast.success(parts.join(" · "), {
          style: { background: '#064e3b', color: '#fff', border: '1px solid #10b981', borderRadius: '16px' }
        });
      } catch (err: unknown) {
        // El folio ya se entregó (o ya no está listo): lo cobraron en otra mesa
        // u otra caja. El servidor no guardó NADA; se quita el folio de la mesa
        // para que no lo intenten cobrar otra vez y se quedan los productos.
        const stale = staleFolioError(err);
        if (stale) {
          // Solo si la mesa sigue con ESE folio (no uno que se haya cargado después).
          updMesa(checkoutMesaId, m => m.loadedPreSaleOrderId === loadedOrderId ? unloadFolioFromMesa(m) : m);
          invalidateAfterSale(queryClient, { presale: true });
          toast.error(
            stale.wrongStore
              ? "Este folio se recoge en otra tienda. No se cobró nada."
              : stale.alreadyDelivered ? "Este folio ya se entregó. No se cobró nada." : "Este folio ya no está listo para entregar. No se cobró nada.",
            {
              description: stale.alreadyDelivered
                ? "Quité el folio de la mesa y dejé los productos. Si al folio le quedan piezas, vuelve a cargarlo."
                // Otra tienda, cancelado, vencido o sin piezas: el servidor dice cuál fue.
                : `${stale.message} Quité el folio de la mesa y dejé los productos.`.trim(),
              duration: 10000,
            },
          );
          return;
        }
        const msg = err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message) : "Error al liquidar la preventa";
        handleCheckoutError(msg);
      } finally {
        setIsProcessing(false);
        isCheckoutLockedRef.current = false;
      }
      return;
    }

    // ── NUEVA PREVENTA (desde catálogo publicado) ─────────────────────────────
    // Se entra aquí si la mesa está en modo preventa explícito (toggle Preventa)
    // o si el carrito tiene items de catálogo aunque la mesa no esté marcada.
    if (activeMesa.isPreventa || hasCatalogItems) {
      if (!activeStore) return;
      if (isCheckoutLockedRef.current) return;
      isCheckoutLockedRef.current = true;

      let blocked = false;

      if (!activeMesa.customerId) {
        blocked = true;
        toast("Falta cliente para la preventa", {
          icon: <Users size={16} className="text-amber-400" />,
          description: "Selecciona o registra al cliente en el formulario que se abrió.",
          style: {
            background: "#1a1000",
            color: "#fbbf24",
            border: "1px solid rgba(245,158,11,0.35)",
            borderRadius: 16,
          },
          duration: 3500,
        });
        updMesa(activeMesa.id, m => ({ ...m, isNewCustomer: false }));
        setRequireCustomerFlash(true);
        setTimeout(() => setRequireCustomerFlash(false), 1800);
        // Abre el popup de asignar cliente directamente — el cajero puede
        // buscar/crear sin tener que ir al header. Toast queda encima (z más alto).
        setAssignCustomerPopup({
          mode: 'manual', candidate: null, search: "", searching: false,
          searchResults: { locales: [], externos: [] }, assigning: false,
          createForm: { open: false, name: "", phone: "", email: "", saving: false },
        });
      }

      const needsCash = activeMesa.paymentMethod === "Efectivo";
      // Efectivo híbrido: MXN + USD*tc, todo evaluado en pesos. USD en
      // simulación no cuenta — el anticipo debe cubrirse con dinero real.
      const receivedInMxn = (parseFloat(cashReceived) || 0)
        + (usdAppliedRef.current ? (parseFloat(cashReceivedUsd) || 0) : 0) * tc;
      if (needsCash && totalDeposit > 0 && receivedInMxn < totalDeposit) {
        blocked = true;
        toast("Ingresa el anticipo recibido", {
          icon: <Banknote size={16} className="text-red-400" />,
          description: `Se requieren al menos ${fmt(totalDeposit)} para registrar el anticipo (puedes combinar pesos y dólares a TC ${tc})`,
          style: {
            background: "#1a0000",
            color: "#f87171",
            border: "1px solid rgba(239,68,68,0.35)",
            borderRadius: 16,
          },
          duration: 3500,
        });
      }

      if (blocked) {
        isCheckoutLockedRef.current = false;
        return;
      }

      const PM_IDS: Record<string, number> = {
        "Efectivo": 1, "Dólares": 1, "Tarjeta": 2, "Transferencia": 4,
      };
      const payMethodId = PM_IDS[activeMesa.paymentMethod] ?? 1;
      const mixto = presaleMixtoInput();
      if (mixto && "error" in mixto) {
        toast.error(mixto.error);
        if (mixHasCard(normalizeMixPair(activeMesa?.mixPair)) && !activeTerminal) openTerminalModal("Mixto");
        isCheckoutLockedRef.current = false;
        return;
      }
      try {
        setIsProcessing(true);
        if (!cashSession) throw new Error("No hay caja abierta");

        const catalogItems = activeMesa.items.filter(i => i.sellingCatalogId != null);
        if (catalogItems.length === 0) {
          toast.error("No hay artículos de catálogo de preventa en la venta.");
          return;
        }

        // Mismo armado que la mesa con folio (lib/mixedCheckout.ts): la venta
        // regular va con el neto de sus líneas y el efectivo de TODO el ticket;
        // la preventa nueva, con su anticipo.
        const ticketReceivedUsd = usdAppliedRef.current ? (parseFloat(cashReceivedUsd) || 0) : 0;
        const built = buildMixedCheckout({
          storeId: activeStore.id,
          registerSessionId: cashSession.id,
          customerId: Number(activeMesa.customerId),
          lines: activeMesa.items,
          folioCharge: 0,
          paymentMethodId: payMethodId,
          ...(activeMesa.paymentMethod === "Tarjeta" && activeMesa.selectedTerminalId
            ? { terminalId: activeMesa.selectedTerminalId } : {}),
          ...(mixto ? { mixto: mixto.input } : {}),
          ...saleLineCtx,
          // ticketReceivedUsd ya viene gateado por usdApplied (simulación no viaja).
          cash: { received: parseFloat(cashReceived) || 0, receivedUsd: ticketReceivedUsd, exchangeRate: tc },
        });
        const regularItems   = built.parts.regular;
        const catalogDeposit = built.amounts.newDeposit;

        let order: PreSaleOrder | null;
        let regularSaleId: number | undefined;
        if (built.payload.sale) {
          // Producto + preventa nueva: UNA llamada (2026-11-17). Antes se
          // guardaba la venta y luego el folio; si el folio no cabía (cupo
          // lleno, límite por cliente), la venta ya estaba cobrada.
          const result = await createMixedCheckout(built.payload);
          order = result.new_order;
          regularSaleId = result.sale?.id;
          // Escritura optimista con la respuesta: venta visible en Ventas y
          // stock descontado en el catálogo al instante (el refetch de la
          // invalidación reconcilia con el servidor en background).
          afterChargeSaved(() => {
            if (!result.sale) return;
            prependSaleToSalesCaches(queryClient, {
              ...result.sale,
              user: user ? { id: Number(user.id), name: user.name ?? "" } : null,
            });
            decrementProductStockInCaches(queryClient, built.saleItems);
          });
        } else {
          // Solo la preventa: una llamada de por sí, por el endpoint de siempre.
          // El anticipo viaja como lo armó buildMixedCheckout: campos de siempre,
          // o lista con terminal (Tarjeta) o con dos pagos (Mixto).
          const newOrder = built.payload.new_order;
          order = await createPreSaleOrder({
            store_id: activeStore.id,
            customer_id: Number(activeMesa.customerId),
            items: newOrder?.items ?? [],
            ...(newOrder?.advance_amount != null ? { advance_amount: newOrder.advance_amount } : {}),
            ...(newOrder?.payment_method_id != null ? { payment_method_id: newOrder.payment_method_id } : {}),
            ...(newOrder?.payments ? { payments: newOrder.payments } : {}),
            // Dólares + pesos del anticipo (solo Efectivo de un método; los
            // decide ticketCash en lib/mixedCheckout.ts).
            ...cashFieldsOf(newOrder),
          });
        }

        // Folio nuevo (anticipo) visible al instante en Folios/Ventas.
        const createdOrder = order;
        afterChargeSaved(() => {
          if (createdOrder) prependPreSaleOrderToCaches(queryClient, createdOrder, activeStore.id);
        });

        // Keep in-memory pair for historial grouping in the same session
        if (order && regularSaleId != null) {
          const pair = { preSaleOrderId: order.id, saleId: regularSaleId };
          setMixedPairs(prev => [...prev, pair]);
        }

        const mesaId = activeMesa.id;
        const customerNameSnap = activeMesa.customerName;
        const customerPhoneSnap = activeMesa.customerPhone;
        const customerEmailSnap = activeMesa.customerEmail;
        const payMethodSnap    = activeMesa.paymentMethod;
        // NETO de las líneas regulares (con descuentos v2) — el ticket debe
        // cuadrar con lo cobrado, no con el bruto.
        const regularSubtotalFinal = built.amounts.regularNet;

        setCashReceived("");
        clearCart();
        draftStore.clearDraft(mesaId);
        draftStore.clearDraftItems(mesaId);

        const extraMsg = regularSaleId != null ? ` · Venta regular también registrada` : "";
        toast.success(
          `Preventa registrada · Folio ${order?.code ?? ""}${catalogDeposit > 0 ? ` · Anticipo ${fmt(catalogDeposit)}` : ""}${extraMsg}`,
          { style: { background: '#1a0800', color: '#fff', border: '1px solid rgba(245,158,11,0.4)', borderRadius: '16px' } }
        );

        void queryClient.invalidateQueries({ queryKey: queryKeys.historial.all });
        const mixedReceivedUsd = built.cash.receivedUsd;
        const mixedReceived    = built.cash.received;
        const mixedTotal = catalogDeposit + regularSubtotalFinal;
        const mixedTicket: CompletedSaleData = {
          total: mixedTotal,
          paymentMethod: payMethodSnap,
          customerName: customerNameSnap,
          ...(customerPhoneSnap ? { customerPhone: customerPhoneSnap } : {}),
          ...(customerEmailSnap ? { customerEmail: customerEmailSnap } : {}),
          items: regularItems.map(i => ticketItemFor(i)),
          soldAt: new Date().toISOString(),
          storeName: activeStore?.name,
          cashierName: user?.name,
          amountReceived: mixedReceived > 0 ? mixedReceived : undefined,
          ...(mixedReceivedUsd > 0 ? { amountReceivedUsd: mixedReceivedUsd } : {}),
          // Mismo fix USD/MXN que la rama de folio cargado.
          ...(mixto ? { paymentBreakdown: mixtoTicketBreakdown(mixto, built.amounts.total) } : {}),
          change: (() => {
            if (mixedReceived <= 0) return undefined;
            if (mixto) return built.cash.change > 0 ? built.cash.change : undefined;
            if (payMethodSnap === "Dólares") {
              const receivedMxn = mixedReceived * tc;
              return receivedMxn > mixedTotal ? (receivedMxn - mixedTotal) / tc : undefined;
            }
            return mixedReceived > mixedTotal ? mixedReceived - mixedTotal : undefined;
          })(),
          preSaleCode: order?.code ?? "",
          preSaleItems: catalogItems.map(i => ({
            name: i.product.name,
            quantity: i.quantity,
            unitPrice: getItemPrice(i),
          })),
          preSaleAnticipo: catalogDeposit,
        };
        invalidateAfterSale(queryClient, { presale: true });
        setPendingMesaCloseId(mesaId);
        triggerPrintFlow(mixedTicket);
      } catch (err: unknown) {
        const msg = err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message) : "Error al registrar la preventa";
        handleCheckoutError(msg);
      } finally {
        setIsProcessing(false);
        isCheckoutLockedRef.current = false;
      }
      return;
    }

    // ── VENTA REGULAR ──────────────────────────────────────────────────────────

    // Guard: total must be positive (prevents $0 sales). Excepción (2026-10-31):
    // una venta 100% regalo se registra en $0 con un pago Efectivo de $0.
    const isGiftOnlySale = total <= 0.005 && activeMesa.items.some(i => i.isGift);
    if (total <= 0 && !isGiftOnlySale) {
      toast.error("El total debe ser mayor a $0");
      return;
    }

    if (!isGiftOnlySale && isCardPay && !activeTerminal) {
      toast.error("Selecciona una terminal antes de cobrar con tarjeta.", {
        style: { background: '#1a0a00', color: '#fbbf24', border: '1px solid #78350f' },
      });
      if (isMixtoPay) openTerminalModal("Mixto");
      return;
    }

    // Guard: prevent double-submit while a sale request is in flight
    if (isCheckoutLockedRef.current) return;

    // ADR-014: el carrito vive client-side; mandamos items directos al server.
    // No hay draft que recuperar/verificar. Si el server rechaza por stock o
    // pago, el carrito queda intacto para que el cajero ajuste.

    isCheckoutLockedRef.current = true;
    try {
      setIsProcessing(true);

      const PM_IDS: Record<string, number> = {
        "Efectivo":     MIX_METHOD_IDS.Efectivo,
        "Dólares":      MIX_METHOD_IDS.Efectivo,
        "Tarjeta":      MIX_METHOD_IDS.Tarjeta,
        "Transferencia": MIX_METHOD_IDS.Transferencia,
      };
      const paymentMethodId = PM_IDS[activeMesa.paymentMethod] ?? 1;
      const mixPairSnapshot = normalizeMixPair(activeMesa?.mixPair);

      // Snapshot cart before clearing (for ticket)
      const cartSnapshot = activeMesa.items.map(ci => ticketItemFor(ci));
      const customerNameSnapshot = activeMesa.customerName;
      const customerPhoneSnapshot = activeMesa.customerPhone;
      const customerEmailSnapshot = activeMesa.customerEmail;
      const payMethodSnapshot = activeMesa.paymentMethod;
      // Pago Mixto: split contra el MISMO `total` del payload para que los 2
      // renglones sumen exacto (el backend valida Σ payments == total ±0.01).
      const mixedSnapshot = payMethodSnapshot === "Mixto" && !isGiftOnlySale
        ? computeMixedSplit(total, transferAmount)
        : null;
      if (payMethodSnapshot === "Mixto" && !isGiftOnlySale && !mixedSnapshot?.valid) {
        toast.error(`Captura el monto ${capturedMethodOf(mixPairSnapshot) === "Tarjeta" ? "con tarjeta" : "de la transferencia"} para el pago mixto.`);
        return;
      }
      // Solo Efectivo y un Mixto con efectivo usan campo recibido (incluye USD
      // híbrido en MXN; Mixto no admite USD). Tarjeta/Transferencia siempre 0 (defensa).
      const isCashPay = payMethodSnapshot === "Efectivo" || (mixedSnapshot != null && mixHasCash(mixPairSnapshot));
      const receivedUsdSnapshot = payMethodSnapshot === "Efectivo" && usdAppliedRef.current
        ? (parseFloat(cashReceivedUsd) || 0) : 0;
      const receivedSnapshot    = isCashPay
        ? (parseFloat(cashReceived) || 0) + receivedUsdSnapshot * tc
        : 0;
      // Cambio en MXN contra lo que se cobra EN EFECTIVO: el total, o solo la
      // porción efectivo cuando el pago es Mixto.
      const cashDueSnapshot = mixedSnapshot?.valid ? mixAmounts(mixPairSnapshot, mixedSnapshot).Efectivo : total;
      const changeSnapshot = receivedSnapshot > cashDueSnapshot ? receivedSnapshot - cashDueSnapshot : 0;

      // Items reales (no preventa-catálogo, no folio cargado). En esta rama
      // (venta regular sin folio cargado) todos los items son regulares.
      // Viaja la captura de cada línea (descuento, aumento, regalo…): el monto
      // lo recomputa el server.
      const saleItems = buildSaleDirectItems(
        activeMesa.items.filter(i => i.sellingCatalogId == null && !i.isFromPreSale),
        saleLineCtx,
      );

      if (saleItems.length === 0) {
        toast.error("No hay productos válidos para cobrar.");
        return;
      }

      const saleResult = await createSale({
        calc_version: 2,
        items: saleItems,
        store_id: activeStore?.id ?? 0,
        register_session_id: cashSession?.id,
        ...(activeMesa.customerId ? { customer_id: Number(activeMesa.customerId) } : {}),
        // Mixto → 2 renglones (el par elegido; la terminal solo en la
        // tarjeta); el corte y los reportes ya agregan POR RENGLÓN de pago, así
        // que solo la porción efectivo entra al "Debe haber" del cajón y la
        // comisión sale solo de la parte con tarjeta.
        payments: mixedSnapshot?.valid
          ? mixedPayments(mixPairSnapshot, mixedSnapshot, activeMesa?.selectedTerminalId)
          : isGiftOnlySale
          ? [{ payment_method_id: PM_IDS["Efectivo"]!, amount: 0 }]
          : [{
              payment_method_id: paymentMethodId,
              amount: total,
              ...(activeMesa.paymentMethod === "Tarjeta" && activeMesa.selectedTerminalId
                ? { terminal_id: activeMesa.selectedTerminalId } : {}),
            }],
        // Dólares físicos recibidos + TC usado (para Historial/Corte/Reporte).
        // receivedUsdSnapshot ya viene gateado por usdApplied (simulación no viaja).
        ...(receivedUsdSnapshot > 0 ? { cash_received_usd: receivedUsdSnapshot, exchange_rate: tc } : {}),
        // Efectivo entregado (MXN, incluye USD) + cambio — para el ticket y el
        // detalle del Historial (antes solo vivían en memoria y se perdían).
        ...(receivedSnapshot > 0 ? { cash_received: receivedSnapshot, change_amount: changeSnapshot } : {}),
        // Descuentos v2: los beneficios viajan POR LÍNEA en items[].line_discount
        // y el backend recomputa + hace el rollup en sales.discount. El campo
        // `discount` global legacy ya no se envía (prohibido con calc_version 2).
      });

      // Escritura optimista — la venta aparece en la lista de Ventas y el
      // stock baja en el catálogo de Caja al soltar el botón, sin esperar el
      // refetch de 1-3s contra prod (la invalidación de abajo reconcilia).
      prependSaleToSalesCaches(queryClient, {
        ...(saleResult as unknown as SaleDetail),
        user: user ? { id: Number(user.id), name: user.name ?? "" } : null,
      });
      decrementProductStockInCaches(queryClient, saleItems);

      toast.success(`¡Venta registrada! ${fmt(total)}`);
      const mesaId = activeMesa.id;
      setCashReceived("");
      clearCart();

      // Trigger print flow
      const completedSale: CompletedSaleData = {
        id: saleResult?.id,
        total,
        // Subtotal del ticket = Σ importes impresos (con aumentos ya incluidos).
        ...(discountAmt > 0 ? { discountAmount: discountAmt, subtotalBeforeDiscount: subtotal + surchargeAmt } : {}),
        paymentMethod: payMethodSnapshot,
        // Desglose por método para el ticket (solo se pinta cuando hay >1).
        ...(mixedSnapshot?.valid
          ? { paymentBreakdown: mixedBreakdown(mixPairSnapshot, mixedSnapshot) }
          : {}),
        customerName: customerNameSnapshot,
        ...(customerPhoneSnapshot ? { customerPhone: customerPhoneSnapshot } : {}),
        ...(customerEmailSnapshot ? { customerEmail: customerEmailSnapshot } : {}),
        items: cartSnapshot,
        soldAt: new Date().toISOString(),
        storeName: activeStore?.name,
        cashierName: user?.name,
        amountReceived: receivedSnapshot > 0 ? receivedSnapshot : undefined,
        ...(receivedUsdSnapshot > 0 ? { amountReceivedUsd: receivedUsdSnapshot } : {}),
        change: changeSnapshot > 0 ? changeSnapshot : undefined,
      };
      invalidateAfterSale(queryClient);
      setPendingMesaCloseId(mesaId);
      triggerPrintFlow(completedSale);
    } catch (err: unknown) {
      const msg = err && typeof err === "object" && "message" in err
        ? String((err as { message: unknown }).message) : "Error al procesar la venta";
      handleCheckoutError(msg);
    } finally {
      setIsProcessing(false);
      isCheckoutLockedRef.current = false;
    }
  };

  // Guard: admin with multiple stores must pick one before entering Caja
  if (!storeLoading && !activeStore) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-6" style={{ background: BG }}>
        <div style={{ width: 72, height: 72, borderRadius: 20, background: "rgba(224,34,26,0.1)", border: "1px solid rgba(224,34,26,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <ShoppingBag size={32} color="rgba(224,34,26,0.7)" />
        </div>
        <div style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 20, fontWeight: 900, color: "var(--td-text-hi)" }}>Selecciona una tienda</p>
          <p style={{ margin: "6px 0 0", fontSize: 11, color: "var(--td-text-ghost)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.15em" }}>
            ¿Desde qué sucursal vas a cobrar?
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 320 }}>
          {stores.length === 0 ? (
            <p style={{ textAlign: "center", fontSize: 12, color: "var(--td-text-ghost)" }}>Sin tiendas asignadas — contacta al administrador</p>
          ) : (
            stores.map(s => {
              const entry = activeSessionsByStore.get(s.id);
              const count = entry?.count ?? 0;
              const sessions = entry?.sessions ?? [];
              // Conectados pero SIN caja abierta — los que están logueados
              // (last_seen_at < 2 min) pero no aparecen en sesiones de caja.
              const onlineInStore = onlineByStore.get(s.id) ?? [];
              const sessionUserIds = new Set(sessions.map(x => x.user_id));
              const onlineOnly = onlineInStore.filter(u => !sessionUserIds.has(u.id));
              // Tooltip nativo con la lista de cajeros — útil para admin antes
              // de seleccionar la tienda. La tienda ya es la fila, y la caja
              // personal incluye el nombre, así que basta "usuario · hora".
              const titleLines = [
                ...sessions.map(x => `🟢 ${x.user_name ?? `Usuario ${x.user_id}`} · ${new Date(x.opened_at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}`),
                ...onlineOnly.map(u => `🔵 ${u.name} · conectado, sin caja`),
              ];
              const title = titleLines.length > 0 ? titleLines.join("\n") : "Sin actividad";
              return (
                <button
                  key={s.id}
                  onClick={() => setActiveStore(s)}
                  title={isAdmin ? title : undefined}
                  style={{
                    padding: "14px 20px", borderRadius: 16, cursor: "pointer", textAlign: "left",
                    background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)",
                    color: "var(--td-text-hi)", fontSize: 14, fontWeight: 700,
                    transition: "all 0.15s",
                    display: "flex", alignItems: "center", gap: 12,
                  }}
                  onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(224,34,26,0.12)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(224,34,26,0.3)"; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "var(--td-card-bg)"; (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--td-card-border)"; }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {s.name}
                    {s.address && <span style={{ display: "block", fontSize: 10, color: "var(--td-text-ghost)", marginTop: 2 }}>{s.address}</span>}
                  </div>
                  {/* Badges — solo admin. Verde con dot pulsante = caja abierta.
                      Azul = cajero conectado (logueado) sin abrir caja todavía.
                      Si todavía no llega la primera respuesta, dice "Verificando". */}
                  {isAdmin && (() => {
                    const isLoading = allActiveSessionsQuery.isPending || allOnlineUsersQuery.isPending;
                    if (isLoading) {
                      return (
                        <div style={{
                          display: "flex", alignItems: "center", gap: 6,
                          padding: "4px 10px", borderRadius: 999,
                          background: "rgba(255,255,255,0.04)",
                          border: "1px solid var(--td-card-border)",
                          flexShrink: 0,
                        }}>
                          <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--td-text-ghost)" }} />
                          <span style={{ fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-ghost)" }}>
                            Verificando…
                          </span>
                        </div>
                      );
                    }
                    return (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                        {count > 0 && (
                          <div style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "4px 10px", borderRadius: 999,
                            background: "rgba(16,185,129,0.12)",
                            border: "1px solid rgba(16,185,129,0.3)",
                          }}>
                            <span className="animate-pulse" style={{
                              width: 6, height: 6, borderRadius: 999,
                              background: "#10b981", boxShadow: "0 0 8px rgba(16,185,129,0.6)",
                            }} />
                            <span style={{ fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "#10b981" }}>
                              {count === 1 ? "1 caja" : `${count} cajas`}
                            </span>
                          </div>
                        )}
                        {onlineOnly.length > 0 && (
                          <div style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "4px 10px", borderRadius: 999,
                            background: "rgba(59,130,246,0.10)",
                            border: "1px solid rgba(59,130,246,0.3)",
                          }} title="Conectados pero sin abrir caja">
                            <span className="animate-pulse" style={{
                              width: 6, height: 6, borderRadius: 999,
                              background: "#3b82f6", boxShadow: "0 0 8px rgba(59,130,246,0.6)",
                            }} />
                            <span style={{ fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "#3b82f6" }}>
                              +{onlineOnly.length} conectado{onlineOnly.length === 1 ? "" : "s"}
                            </span>
                          </div>
                        )}
                        {count === 0 && onlineOnly.length === 0 && (
                          <div style={{
                            display: "flex", alignItems: "center", gap: 6,
                            padding: "4px 10px", borderRadius: 999,
                            background: "rgba(255,255,255,0.04)",
                            border: "1px solid var(--td-card-border)",
                          }}>
                            <span style={{ width: 6, height: 6, borderRadius: 999, background: "var(--td-text-ghost)" }} />
                            <span style={{ fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-ghost)" }}>
                              Sin actividad
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </button>
              );
            })
          )}
          {isAdmin && allActiveSessionsQuery.isFetching && (
            <p style={{ textAlign: "center", fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700, marginTop: 4 }}>
              Actualizando estado de cajas…
            </p>
          )}
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-3" style={{ background: BG }}>
        <Loader2 size={28} className="animate-spin" style={{ color: RED }} />
        <p style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.3em", color: "var(--td-text-ghost)", textTransform: "uppercase" }}>
          Cargando POS...
        </p>
      </div>
    );
  }

  /* ── GATE: verificando sesión de caja ─────────────────────────────────────
     Solo bloqueamos con activeSessionQuery — es la única que decide ruteo
     (Caja Abierta vs Caja Cerrada). Las queries de cajeros activos /
     online users se cargan en background y el card "Cajeros activos en la
     tienda" tiene su propio loading inline ("Cargando cajeros…"). Antes
     bloqueábamos por las 3, lo que mantenía al admin 3+ segundos en este
     spinner cuando /cash/active-sessions o /users/online iban lentos. */
  const verifyingSession = activeSessionQuery.isPending;
  if (verifyingSession) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4" style={{ background: BG }}>
        <Loader2 size={36} className="animate-spin" style={{ color: RED }} />
        <div style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)" }}>
            Verificando sesión de caja
          </p>
          <p style={{ margin: "6px 0 0", fontSize: 10, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.18em" }}>
            {activeStore?.name ?? "Cargando…"}
          </p>
        </div>
      </div>
    );
  }

  /* ── GATE: sin caja abierta ────────────────────────────────────────────── */
  if (!cashSession) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-8" style={{ background: BG }}>
        {/* Mascota: Pikachu sobre Pokébola para el estado de caja cerrada.
            Pixel-art flotando con glow rojo de marca (sin caja, para que el
            sprite se vea limpio y combine con el estilo). */}
        <img
          src="/pikachu-caja.gif"
          alt="Caja cerrada"
          width={150}
          style={{
            width: 150,
            height: "auto",
            imageRendering: "pixelated",
            filter: "drop-shadow(0 10px 26px rgba(224,34,26,0.35))",
          }}
        />

        {/* Text */}
        <div style={{ textAlign: "center" }}>
          <p style={{ margin: 0, fontSize: 22, fontWeight: 900, color: "var(--td-text-hi)", letterSpacing: "-0.02em" }}>
            Caja cerrada
          </p>
          <p style={{ margin: "8px 0 0", fontSize: 12, color: "var(--td-text-ghost)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.15em" }}>
            {activeStore ? activeStore.name : "Sin tienda activa"} · Abre una sesión para comenzar a vender
          </p>
        </div>

        {/* Acciones: Abrir Caja + Cambiar tienda (solo admin con >1 tienda).
            Joel pidió que el back vaya pegado al CTA, no flotante arriba. */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", justifyContent: "center" }}>
          <button
            onClick={() => setShowOpenCashModal(true)}
            data-tour="sell-open-register"
            style={{
              display: "flex", alignItems: "center", gap: 12,
              padding: "16px 40px", borderRadius: 20, cursor: "pointer",
              background: "linear-gradient(135deg, #BB1100 0%, #E0221A 100%)",
              border: "1px solid rgba(255,80,50,0.3)",
              boxShadow: "0 0 40px rgba(224,34,26,0.3), 0 8px 24px rgba(0,0,0,0.4)",
              color: "#fff", fontSize: 14, fontWeight: 900,
              textTransform: "uppercase", letterSpacing: "0.15em",
            }}
          >
            <Zap size={18} />
            Abrir Caja
          </button>

          {isAdmin && stores.length > 1 && (
            <button
              onClick={() => setActiveStore(null)}
              style={{
                display: "flex", alignItems: "center", gap: 8,
                padding: "16px 24px", borderRadius: 20, cursor: "pointer",
                background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)",
                color: "var(--td-text-md)", fontSize: 12, fontWeight: 800,
                textTransform: "uppercase", letterSpacing: "0.15em",
              }}
              onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "rgba(224,34,26,0.4)"; (e.currentTarget as HTMLButtonElement).style.color = "#E0221A"; }}
              onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--td-card-border)"; (e.currentTarget as HTMLButtonElement).style.color = "var(--td-text-md)"; }}
            >
              <ChevronLeft size={14} />
              Cambiar tienda
            </button>
          )}
        </div>

        {/* Cajeros activos en la tienda — solo visible para admin.
            Tarjeta visual con dot pulsante, hora de apertura y "hace X min" para
            que el admin sepa de un vistazo quién está vendiendo en su sucursal.
            Bajo eso, los "conectados sin caja" (logueados pero no han abierto
            caja todavía). Poll 30s.

            Estados:
            - cargando (sin datos previos) → skeleton de 2 filas con 'Cargando cajeros…'
            - con datos → render normal (caja abiertas + conectados)
            - sin datos y sin loading → no se renderiza */}
        {isAdmin && (() => {
          const onlineOnlyInStore = onlineUsersInStore.filter(u => !activeSessionsInStore.some(s => s.user_id === u.id));
          const isLoadingCashiers = activeSessionsQuery.isFetching || onlineUsersInStoreQuery.isFetching;
          const hasContent = activeSessionsInStore.length > 0 || onlineOnlyInStore.length > 0;
          if (!hasContent && !isLoadingCashiers) return null;
          if (isLoadingCashiers && !hasContent) {
            return (
              <div style={{
                display: "flex", flexDirection: "column", gap: 10,
                padding: "16px 18px", borderRadius: 20,
                background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)",
                minWidth: 320, maxWidth: 420,
                boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 8, borderBottom: "1px solid var(--td-divider)" }}>
                  <Loader2 size={12} className="animate-spin" style={{ color: "var(--td-text-ghost)" }} />
                  <p style={{ margin: 0, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.18em", color: "var(--td-text-ghost)" }}>
                    Cargando cajeros…
                  </p>
                </div>
                {[0, 1].map(i => (
                  <div key={`sk-cash-${i}`} className="animate-pulse" style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <div style={{ width: 32, height: 32, borderRadius: 999, background: SOFT, flexShrink: 0 }} />
                    <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ height: 10, width: 110, borderRadius: 999, background: STRONG }} />
                      <div style={{ height: 8, width: 80, borderRadius: 999, background: SOFT }} />
                    </div>
                    <div style={{ width: 50, height: 10, borderRadius: 999, background: SOFT }} />
                  </div>
                ))}
              </div>
            );
          }
          // hasContent — caemos al bloque siguiente que ya tiene el render real
          return null;
        })()}
        {isAdmin && (activeSessionsInStore.length > 0 || onlineUsersInStore.filter(u => !activeSessionsInStore.some(s => s.user_id === u.id)).length > 0) && (() => {
          const onlineOnlyInStore = onlineUsersInStore.filter(u => !activeSessionsInStore.some(s => s.user_id === u.id));
          const fmtSince = (iso: string): string => {
            const diffMin = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
            if (diffMin < 1) return "hace un momento";
            if (diffMin < 60) return `hace ${diffMin} min`;
            const h = Math.floor(diffMin / 60);
            const m = diffMin % 60;
            return m === 0 ? `hace ${h}h` : `hace ${h}h ${m}min`;
          };
          return (
            <div style={{
              display: "flex", flexDirection: "column", gap: 10,
              padding: "16px 18px", borderRadius: 20,
              background: "var(--td-card-bg)", border: "1px solid rgba(16,185,129,0.25)",
              minWidth: 320, maxWidth: 420,
              boxShadow: "0 8px 32px rgba(0,0,0,0.18)",
            }}>
              {activeSessionsInStore.length > 0 && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, paddingBottom: 8, borderBottom: "1px solid var(--td-divider)" }}>
                    <span className="animate-pulse" style={{
                      width: 8, height: 8, borderRadius: 999,
                      background: "#10b981", boxShadow: "0 0 10px rgba(16,185,129,0.7)",
                    }} />
                    <p style={{ margin: 0, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.18em", color: "#10b981" }}>
                      {activeSessionsInStore.length === 1 ? "1 caja abierta ahora" : `${activeSessionsInStore.length} cajas abiertas ahora`}
                    </p>
                  </div>
                  {activeSessionsInStore.map(s => {
                    const userName = s.user_name ?? `Usuario ${s.user_id}`;
                    const opened = new Date(s.opened_at);
                    return (
                      <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                        <UserAvatar name={userName} avatarUrl={s.user_avatar_url} size={32} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: "var(--td-text-hi)" }}>
                            {userName}
                          </p>
                          <p style={{ margin: "2px 0 0", fontSize: 9, fontWeight: 600, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                            Su caja · ${(s.opening_cash ?? 0).toFixed(0)} inicial
                          </p>
                        </div>
                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <p style={{ margin: 0, fontSize: 11, fontWeight: 800, color: "var(--td-text-md)" }}>
                            {opened.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}
                          </p>
                          <p style={{ margin: "2px 0 0", fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>
                            {fmtSince(s.opened_at)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
              {/* Conectados sin abrir caja — separados visualmente con divisor
                  y dot azul para distinguirlos de los que están vendiendo. */}
              {onlineOnlyInStore.length > 0 && (
                <>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, paddingTop: activeSessionsInStore.length > 0 ? 8 : 0, paddingBottom: 8, borderTop: activeSessionsInStore.length > 0 ? "1px solid var(--td-divider)" : "none", borderBottom: "1px solid var(--td-divider)" }}>
                    <span className="animate-pulse" style={{
                      width: 8, height: 8, borderRadius: 999,
                      background: "#3b82f6", boxShadow: "0 0 10px rgba(59,130,246,0.7)",
                    }} />
                    <p style={{ margin: 0, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.18em", color: "#3b82f6" }}>
                      {onlineOnlyInStore.length === 1 ? "1 conectado · sin caja" : `${onlineOnlyInStore.length} conectados · sin caja`}
                    </p>
                  </div>
                  {onlineOnlyInStore.map(u => (
                    <div key={u.id} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                      <UserAvatar name={u.name} avatarUrl={u.avatar_url} size={32} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 12, fontWeight: 800, color: "var(--td-text-hi)" }}>
                          {u.name}
                        </p>
                        <p style={{ margin: "2px 0 0", fontSize: 9, fontWeight: 600, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.1em" }}>
                          {u.roles?.[0] ?? "Usuario"} · sin caja abierta
                        </p>
                      </div>
                      <div style={{ textAlign: "right", flexShrink: 0 }}>
                        <p style={{ margin: "0", fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>
                          {u.last_seen_at ? fmtSince(u.last_seen_at) : "—"}
                        </p>
                      </div>
                    </div>
                  ))}
                </>
              )}
            </div>
          );
        })()}

        {/* Modal: Conflicto al abrir caja (sesión propia o ajena bloqueando). */}
        {openSessionConflict && (
          <OpenSessionConflictModal
            conflict={openSessionConflict}
            currentUserId={user?.id ?? null}
            isAdmin={isAdmin}
            busy={resolvingConflict}
            onClose={() => setOpenSessionConflict(null)}
            onResume={handleResumeOwnSession}
            onForceClose={handleForceCloseAndReopen}
          />
        )}

        {/* Modal: Abrir caja */}
        {showOpenCashModal && (
          <div style={{ position: "fixed", inset: 0, zIndex: 300, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.8)", backdropFilter: "blur(6px)" }} onClick={() => setShowOpenCashModal(false)} />
            <div style={{ position: "relative", background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", borderRadius: 24, padding: 28, minWidth: 340, maxWidth: 400, width: "100%" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 22 }}>
                <h3 style={{ color: "var(--td-text-hi)", fontSize: 16, fontWeight: 900, margin: 0 }}>Abrir Sesión de Caja</h3>
                <button onClick={() => setShowOpenCashModal(false)} style={{ background: "none", border: "none", cursor: "pointer", color: "var(--td-text-ghost)", padding: 4 }}>
                  <X size={18} />
                </button>
              </div>
              {!!activeStore && (() => {
                // Modelo "una caja por persona" (ADR-017): la caja ES tu sesión.
                // El backend la nombra "{usuario} · {tienda}", así que aquí
                // mostramos ese mismo nombre compuesto (la sesión aún no existe).
                // Se muestra aunque la tienda no tenga caja todavía: el backend
                // la crea al abrir. Varios usuarios abren su propia caja en la
                // misma tienda en paralelo; no hay "Ocupada por X" ni bloqueo.
                const cajaLabel = `${user?.name ?? "Caja"}${activeStore?.name ? ` · ${activeStore.name}` : ""}`;
                return (
                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: "block", fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", color: "var(--td-text-ghost)", marginBottom: 6 }}>Tu Caja</label>
                    <div style={{ width: "100%", background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 14, color: "var(--td-input-text)", padding: "10px 14px", fontSize: 13, boxSizing: "border-box" as const }}>
                      {cajaLabel}
                    </div>
                  </div>
                );
              })()}
              <div style={{ marginBottom: 22 }}>
                <label style={{ display: "block", fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", color: "var(--td-text-ghost)", marginBottom: 6 }}>Efectivo Inicial en Caja ($MXN)</label>
                <input
                  type="number" min={0} step={1} value={openCashAmount} onChange={e => setOpenCashAmount(e.target.value)}
                  placeholder="0" autoFocus
                  style={{ width: "100%", background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 14, color: "var(--td-input-text)", padding: "10px 14px", fontSize: 18, fontWeight: 900, outline: "none", boxSizing: "border-box" as const }}
                />
              </div>
              <div style={{ display: "flex", gap: 10 }}>
                <button onClick={() => setShowOpenCashModal(false)} style={{ flex: 1, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 12, color: "var(--td-text-lo)", padding: "10px", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>Cancelar</button>
                <button onClick={() => { void handleOpenCash(); }} disabled={openingCash}
                  style={{ flex: 2, background: "linear-gradient(135deg,#BB1100,#FF3322)", border: "none", borderRadius: 12, color: "#fff", padding: "10px", fontSize: 12, fontWeight: 900, cursor: openingCash ? "not-allowed" : "pointer", opacity: openingCash ? 0.6 : 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
                >
                  {openingCash ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  {openingCash ? "Abriendo..." : "Abrir Caja"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden relative" style={{ background: BG, color: "var(--td-text-hi)", fontFamily: "inherit" }}>

      {/* Overlay de bloqueo total durante checkout. Tapa toda la Caja para evitar
          doble click, cambios al carrito, o cambio de método mientras se cobra. */}
      {isProcessing && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center"
          style={{ background: "rgba(0,0,0,0.65)", backdropFilter: "blur(6px)" }}
        >
          <div
            className="flex flex-col items-center gap-4 px-10 py-8 rounded-3xl"
            style={{ background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", boxShadow: "0 30px 80px rgba(0,0,0,0.6)" }}
          >
            <div className="w-14 h-14 rounded-2xl bg-[#E0221A]/15 border border-[#E0221A]/40 flex items-center justify-center">
              <Loader2 size={28} className="animate-spin text-[#E0221A]" />
            </div>
            <div className="text-center">
              <p className="text-sm font-black uppercase tracking-widest" style={{ color: THI }}>Procesando venta</p>
              <p className="text-[11px] font-bold mt-1" style={{ color: TLO }}>No cierres ni cambies de pantalla</p>
            </div>
          </div>
        </div>
      )}

      {/* Aviso: caja abierta de un día anterior (quedó sin cortar). Empuja a
          hacer el corte y dispara el MISMO flujo de cierre (no hay lógica nueva). */}
      {isStaleSession && cashSession && (
        <div
          className="flex items-center gap-3 shrink-0 px-4 py-2.5"
          style={{ background: "rgba(245,158,11,0.14)", borderBottom: "1px solid rgba(245,158,11,0.4)" }}
        >
          <AlertTriangle size={16} style={{ color: "#F59E0B", flexShrink: 0 }} />
          <span className="text-[11px] font-bold leading-tight" style={{ color: "var(--td-text-hi)" }}>
            Tu caja sigue abierta desde el{" "}
            {new Date(cashSession.opened_at).toLocaleDateString("es-MX", { day: "2-digit", month: "long", timeZone: BUSINESS_TZ })}
            . Haz el corte para cerrar el día.
          </span>
          <button
            onClick={() => setShowCloseCashModal(true)}
            className="ml-auto shrink-0 flex items-center gap-2 px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-transform active:scale-95"
            style={{ background: "linear-gradient(135deg, #7A3800, #F59E0B)", color: "#fff" }}
          >
            <Scissors size={13} />
            Cerrar caja ahora
          </button>
        </div>
      )}

      {/* ══════════════════ TOP TABS (CAJAS) ══════════════════════════════════ */}
      <div
        className="flex items-center shrink-0 overflow-x-auto no-scrollbar"
        style={{ height: 48, background: "var(--td-panel-bg)" }}
      >
        <div className="flex items-center h-full px-6 gap-3 shrink-0" style={{ borderRight: CARD_B }}>
          <ShoppingBag size={18} className="text-[#E0221A]" />
          <div className="flex flex-col leading-tight">
            <span className="text-[10px] font-black uppercase tracking-[0.18em]" style={{ color: THI }}>
              Caja · {activeStore?.name ?? "Sin tienda"}
            </span>
            <span className="text-[9px] font-bold uppercase tracking-[0.15em]" style={{ color: isStaleSession ? "#F59E0B" : TLO }}>
              {user?.name?.split(" ")[0] ?? "—"}
              {cashSession?.opened_at ? ` · Abierta ${new Date(cashSession.opened_at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" })}` : ""}
            </span>
          </div>
        </div>

        {mesas.map((m, idx) => (
          <div
            key={m.id}
            onClick={() => setActiveMesaId(m.id)}
            className="group relative flex items-center h-full px-5 cursor-pointer transition-all"
            style={{ 
              background: activeMesaId === m.id ? "rgba(224,34,26,0.08)" : "transparent",
              minWidth: 120,
              borderRight: CARD_B,
            }}
          >
            {activeMesaId === m.id && (
              <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#E0221A]" />
            )}
            <span 
              className="text-[10px] font-black uppercase tracking-widest truncate mr-4"
              style={{ color: activeMesaId === m.id ? "var(--td-text-hi)" : "var(--td-text-ghost)" }}
            >
              {m.name}
            </span>
            {mesas.length > 1 && (
              <button 
                onClick={(e) => { e.stopPropagation(); removeMesa(m.id); }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded-md transition-all ml-auto"
                style={{ color: TLO, background: SOFT }}
              >
                <X size={10} />
              </button>
            )}
          </div>
        ))}

        <button 
          onClick={addMesa}
          className="flex items-center justify-center h-full px-6 hover:bg-[#E0221A]/10 text-[#E0221A] transition-colors"
          style={{ borderRight: CARD_B }}
          title="Nueva venta paralela"
        >
          <Plus size={16} strokeWidth={3} />
        </button>

        <div className="ml-auto flex items-center h-full gap-0" style={{ borderLeft: CARD_B }}>
          {/* Modo Full Caja (Joel 2026-07-24): oculta el menú lateral — el
              botón queda SIEMPRE visible aquí, así la salida es obvia. En
              pantallas angostas el menú ya se oculta solo (overlayMode). */}
          {!isNarrow && (
            <button
              onClick={() => setCajaFullscreen(!cajaFullscreen)}
              data-testid="caja-fullscreen-btn"
              className="h-full px-5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors"
              style={{ color: cajaFullscreen ? "#34d399" : TLO, borderRight: CARD_B }}
              title={cajaFullscreen ? "Volver a mostrar el menú lateral" : "Ocultar el menú lateral — Caja a pantalla completa"}
            >
              {cajaFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              {cajaFullscreen ? "Salir de pantalla" : "Pantalla completa"}
            </button>
          )}
          {/* Vista compacta del carrito: filas más bajas con letra de dinero
              más grande — para pantallas chicas o carritos largos. */}
          <button
            onClick={() => {
              const next = compactCart ? "detallada" : "compacta";
              setCompactCart(!compactCart);
              localStorage.setItem("tadaima-caja-densidad", next);
            }}
            data-testid="caja-density-btn"
            className="h-full px-5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors"
            style={{ color: compactCart ? "#34d399" : TLO, borderRight: CARD_B }}
            title={compactCart ? "Volver a la vista detallada del carrito" : "Vista compacta: filas más bajas, números más grandes"}
          >
            <Rows3 size={13} />
            {compactCart ? "Vista normal" : "Compactar"}
          </button>
          <button
            onClick={() => { void openHistorial(); }}
            className="h-full px-5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors"
            style={{ color: TLO, borderRight: CARD_B }}
            title="Ver historial de ventas de hoy (toda la tienda)"
          >
            <History size={13} />
            Historial
          </button>
          <button
            onClick={() => setShowCortesModal(true)}
            className="h-full px-5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors"
            style={{ color: TLO, borderRight: CARD_B }}
            title="Ver cortes de caja (según tu rol)"
          >
            <Clock size={13} />
            Cortes
          </button>
          {/* Impresión silenciosa (QZ Tray) — config POR MÁQUINA, por eso vive
              aquí en la Caja y no en Configuración del sistema. */}
          <button
            onClick={() => setShowPrinterModal(true)}
            data-testid="printer-config-btn"
            data-tour="sell-printer"
            className="h-full px-4 flex items-center transition-colors"
            style={{ color: TLO, borderRight: CARD_B }}
            title="Impresora de tickets (impresión silenciosa de esta máquina)"
          >
            <Printer size={14} />
          </button>
          {/* Botón 'Clientes' del top header oculto — redundante con el
              botón 'Cliente' del toolbar al lado de Preventas que ya cubre
              asignar cliente a la venta. Para buscar histórico de un cliente
              específico se llega vía menú Clientes del sidebar. Joel 2026-05-21 */}
          {false && (
            <button
              onClick={openClientsModal}
              className="h-full px-5 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-white/30 hover:text-white transition-colors border-r border-white/5"
              title="Buscar clientes y ver sus tickets / preventas"
            >
              <User size={13} />
              Clientes
            </button>
          )}
          {/* Cancelar Venta movido a la barra de buscadores (junto a Catálogo,
              Preventas, Cliente, Escanear) y solo visible cuando hay productos. */}
          <button
            onClick={() => setShowCloseCashModal(true)}
            data-tour="sell-close-register"
            className="h-full px-4 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-colors"
            style={{ background: "rgba(245,158,11,0.18)", color: "#F59E0B", borderLeft: "1px solid rgba(245,158,11,0.4)" }}
            title={`Cerrar sesión y hacer el corte del día: ${cashSession?.register?.name ?? "Caja"} · Abierta ${cashSession?.opened_at ? new Date(cashSession.opened_at).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : ""}`}
          >
            <Scissors size={13} />
            Cerrar Caja
          </button>
        </div>
      </div>

      {/* ── Modal: Cerrar caja / Corte (componente compartido con Layout) ─── */}
      {showCloseCashModal && cashSession && (
        <CloseCashModal
          session={cashSession}
          onClosed={handleCashClosed}
          onCancel={() => setShowCloseCashModal(false)}
        />
      )}

      <div className="flex-1 flex overflow-hidden">
        {/* ══════════════════ MAIN CART AREA ══════════════════════════════════ */}
        <div className="flex-1 flex flex-col min-w-0 relative overflow-hidden" style={{ background: "var(--td-card-bg)", isolation: "isolate" }}>

          {/* Fondo decorativo: Charizard VOLANDO detrás del carrito. El contenedor
              maneja posición (centrado + baja con los items) + blur/opacidad; la
              imagen vuela: entra desde arriba (-500), baja con overshoot y sube a su
              posición, luego flota en su sitio. z-index:-1 lo manda atrás, sin eventos. */}
          <style>{`
            @keyframes td-charizard-in {
              0%   { transform: translateY(-500px); }
              65%  { transform: translateY(20px); }
              82%  { transform: translateY(-8px); }
              100% { transform: translateY(0); }
            }
            @keyframes td-charizard-hover {
              0%, 100% { transform: translateY(0); }
              50%      { transform: translateY(44px); }
            }
          `}</style>
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              left: "50%",
              top: 120,
              width: 300,
              transform: `translate(-50%, ${Math.min(activeMesa.items.length * 56, 360)}px)`,
              transition: "transform 0.55s cubic-bezier(0.16,1,0.3,1), filter 0.5s ease, opacity 0.5s ease",
              // Sin items: nítido y visible (se ve completo). Con items: blur sutil de fondo.
              filter: activeMesa.items.length === 0 ? "blur(0px)" : "blur(7px)",
              opacity: activeMesa.items.length === 0 ? 0.95 : 0.18,
              pointerEvents: "none",
              zIndex: -1,
            }}
          >
            <img
              src="/charizard-bg.gif"
              alt=""
              style={{
                width: 300,
                display: "block",
                imageRendering: "pixelated",
                // Vuela hacia adentro una vez, luego flota infinito (efecto vuelo).
                animation: "td-charizard-in 1.9s cubic-bezier(0.16,1,0.3,1) both, td-charizard-hover 4.5s ease-in-out 1.9s infinite",
              }}
            />
          </div>

          {/* ── Barra de info de caja ─────────────────────────────────────────── */}
          <div className="shrink-0 flex items-center justify-between px-5 py-2" style={{ background: "var(--td-panel-bg)", borderBottom: CARD_B }}>
            <div className="flex items-center gap-5">
              {activeStore && (
                <div className="flex items-center gap-1.5">
                  <span style={{ fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Tienda</span>
                  <span style={{ fontSize: 11, fontWeight: 800, color: "var(--td-text-md)" }}>{activeStore.name}</span>
                </div>
              )}
              <div className="flex items-center gap-1.5">
                <span style={{ fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Cajero</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: "var(--td-text-md)" }}>{user?.name?.split(" ")[0] ?? "—"}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span style={{ fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Fecha</span>
                <span style={{ fontSize: 11, fontWeight: 800, color: "var(--td-text-md)" }}>
                  {new Date().toLocaleDateString("es-MX", { weekday: "short", day: "2-digit", month: "short", year: "numeric" })}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div
                className="flex items-center gap-1.5 px-3 py-1 rounded-lg"
                style={{ fontSize: 9, background: "rgba(74,222,128,0.08)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.18)", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em" }}
              >
                <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#4ade80", display: "inline-block", boxShadow: "0 0 6px rgba(74,222,128,0.8)" }} />
                {cashSession.register?.name ?? "Caja Activa"}
              </div>
            </div>
          </div>

          {/* Buscadores Principales */}
          <div className="p-4 space-y-3">
            <div className="flex flex-col gap-3">
              {/* Bloque cliente: solo visible en preventa (ahí es required).
                  En venta regular se asigna desde el botón "Cliente" del toolbar
                  o automáticamente al escanear código TAD\d+ de socio Tadaima. */}
              {activeMesa.isPreventa && (
              <div className={`rounded-[24px] border px-4 py-4 transition-all ${
                hasAssignedCustomer
                  ? "border-emerald-500/20 bg-emerald-500/[0.05]"
                  : "border-amber-500/25 bg-amber-500/[0.05]"
              }`}>
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className={`w-8 h-8 rounded-2xl flex items-center justify-center border ${
                        activeMesa.isPreventa
                          ? hasAssignedCustomer
                            ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                            : "border-amber-400/30 bg-amber-500/10 text-amber-300"
                          : "border-white/10 bg-white/[0.05] text-white/70"
                      }`}>
                        <User size={15} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black uppercase tracking-[0.18em]" style={{ color: THI }}>
                          {activeMesa.isPreventa ? "Paso 1 · Cliente de la preventa" : "Cliente del ticket"}
                        </p>
                        <p className="text-[11px] font-bold mt-0.5" style={{ color: TLO }}>
                          {activeMesa.isPreventa
                            ? "Busca, escanea o registra al cliente antes de cobrar el anticipo."
                            : "Opcional para la venta regular, útil para historial y ticket."}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div
                    className={`shrink-0 px-3 py-1.5 rounded-xl border text-[10px] font-black uppercase tracking-widest ${
                      activeMesa.isPreventa
                        ? hasAssignedCustomer
                          ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
                          : "border-amber-400/25 bg-amber-500/10 text-amber-300"
                        : ""
                    }`}
                    style={!activeMesa.isPreventa ? { border: CARD_B, background: hasAssignedCustomer ? MUTED : SOFT, color: hasAssignedCustomer ? THI : TLO } : undefined}
                  >
                    {activeMesa.isPreventa
                      ? hasAssignedCustomer ? "Cliente asignado" : "Requerido"
                      : hasAssignedCustomer ? "Cliente seleccionado" : "Sin cliente"}
                  </div>
                </div>

                {activeMesa.isPreventa && (
                  <div className="flex p-1 rounded-2xl w-fit mb-3" style={{ background: SOFT, border: CARD_B }}>
                    <button 
                      onClick={() => updMesa(activeMesa.id, m => ({ ...m, isNewCustomer: false }))}
                      className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${!activeMesa.isNewCustomer ? 'bg-[#E0221A] text-white shadow-lg' : ''}`}
                      style={activeMesa.isNewCustomer ? { color: TLO } : undefined}
                    >
                      <Users size={14} />
                      Buscar existente
                    </button>
                    <button 
                      onClick={() => updMesa(activeMesa.id, m => ({ ...m, isNewCustomer: true, customerId: undefined, customerPhone: m.customerPhone || "", customerIsSocio: false, customerSocioEligible: false, items: repriceForSocio(m.items, "a") }))}
                      className={`flex items-center gap-2 px-5 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${activeMesa.isNewCustomer ? 'bg-amber-500 text-black shadow-lg' : ''}`}
                      style={!activeMesa.isNewCustomer ? { color: TLO } : undefined}
                    >
                      <UserPlus size={14} />
                      Dar de alta
                    </button>
                  </div>
                )}

                {(activeMesa.isPreventa && activeMesa.isNewCustomer) ? (
                  <div className="flex flex-col gap-2.5 w-full">
                    <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2">
                      <div className="relative">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-amber-500/60">
                          <User size={15} />
                        </div>
                        <input
                          type="text"
                          placeholder="Nombre completo *"
                          value={activeMesa.customerName || ""}
                          onChange={e => updMesa(activeMesa.id, m => ({ ...m, customerName: e.target.value }))}
                          className="w-full bg-amber-500/5 border border-amber-500/30 rounded-2xl pl-11 pr-4 py-2.5 text-sm font-bold text-white placeholder:text-amber-500/30 focus:border-amber-500/50 outline-none transition-all"
                        />
                      </div>
                      <div className="relative">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-amber-500/60">
                          <Phone size={15} />
                        </div>
                        <input
                          type="tel"
                          placeholder="WhatsApp / teléfono"
                          value={activeMesa.customerPhone || ""}
                          onChange={e => updMesa(activeMesa.id, m => ({ ...m, customerPhone: e.target.value }))}
                          className={`w-full bg-amber-500/5 border rounded-2xl pl-11 pr-4 py-2.5 text-sm font-bold text-white placeholder:text-amber-500/30 outline-none transition-all ${activeMesa.customerPhone?.trim() && !isValidPhone(activeMesa.customerPhone) ? "border-red-500/60 focus:border-red-500/80" : "border-amber-500/30 focus:border-amber-500/50"}`}
                        />
                      </div>
                      <button
                        onClick={() => {
                          updMesa(activeMesa.id, m => ({ ...m, isNewCustomer: false, customerName: undefined, customerPhone: "", customerEmail: "" }));
                          setCustomerSearch("");
                        }}
                        className="flex items-center justify-center px-3 rounded-2xl transition-all"
                        style={{ background: SOFT, border: CARD_B, color: TLO }}
                        title="Cancelar registro"
                      >
                        <X size={15} />
                      </button>
                    </div>
                    {/* Label de error inline — regex compartido con Sucursales/Usuarios (Joel 2026-06-12) */}
                    {activeMesa.customerPhone?.trim() && !isValidPhone(activeMesa.customerPhone) && (
                      <p className="text-[10px] font-bold text-red-400 ml-1 -mt-1">Teléfono inválido — deben ser 10 dígitos (ej. 55 1234 5678)</p>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
                      <div className="relative">
                        <div className="absolute left-4 top-1/2 -translate-y-1/2 text-amber-500/40">
                          <Mail size={14} />
                        </div>
                        <input
                          type="email"
                          placeholder="Correo electrónico (opcional)"
                          value={activeMesa.customerEmail || ""}
                          onChange={e => updMesa(activeMesa.id, m => ({ ...m, customerEmail: e.target.value }))}
                          className={`w-full bg-amber-500/5 border rounded-2xl pl-10 pr-4 py-2.5 text-sm font-bold text-white placeholder:text-amber-500/25 outline-none transition-all ${activeMesa.customerEmail?.trim() && !isValidEmail(activeMesa.customerEmail) ? "border-red-500/60 focus:border-red-500/80" : "border-amber-500/20 focus:border-amber-500/40"}`}
                        />
                      </div>
                      <button
                        disabled={isRegisteringCustomer || !activeMesa.customerName?.trim()
                          || !!(activeMesa.customerPhone?.trim() && !isValidPhone(activeMesa.customerPhone))
                          || !!(activeMesa.customerEmail?.trim() && !isValidEmail(activeMesa.customerEmail))}
                        onClick={async () => {
                          if (!activeMesa.customerName?.trim()) return;
                          if (activeMesa.customerPhone?.trim() && !isValidPhone(activeMesa.customerPhone)) return;
                          if (activeMesa.customerEmail?.trim() && !isValidEmail(activeMesa.customerEmail)) return;
                          setIsRegisteringCustomer(true);
                          try {
                            const newCust = await createCustomer({
                              name: activeMesa.customerName.trim(),
                              phone: activeMesa.customerPhone?.trim() || undefined,
                              email: activeMesa.customerEmail?.trim() || undefined,
                            });
                            updMesa(activeMesa.id, m => ({
                              ...m,
                              customerId: String(newCust.id),
                              customerName: newCust.name,
                              customerPhone: newCust.phone ?? "",
                              customerEmail: newCust.email ?? "",
                              isNewCustomer: false,
                            }));
                            setCustomerSearch(newCust.name);
                            toast.success(`Cliente registrado: ${newCust.name}`, {
                              style: {
                                background: '#052e16',
                                color: '#86efac',
                                border: '1px solid rgba(74,222,128,0.3)',
                                borderRadius: '14px',
                              },
                            });
                          } catch {
                            toast.error("No se pudo registrar el cliente");
                          } finally {
                            setIsRegisteringCustomer(false);
                          }
                        }}
                        className="flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-amber-500 text-black text-[11px] font-black uppercase tracking-widest hover:bg-amber-400 transition-all disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                      >
                        {isRegisteringCustomer ? <Loader2 size={13} className="animate-spin" /> : <UserPlus size={13} />}
                        {isRegisteringCustomer ? "Guardando…" : "Guardar cliente"}
                      </button>
                    </div>
                    {activeMesa.customerEmail?.trim() && !isValidEmail(activeMesa.customerEmail) && (
                      <p className="text-[10px] font-bold text-red-400 ml-1 -mt-1">Correo inválido (ej. cliente@correo.com)</p>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="relative flex-1" ref={custRef}>
                      <div className={`absolute left-4 top-1/2 -translate-y-1/2 transition-colors ${requireCustomerFlash ? "text-amber-400" : ""}`} style={!requireCustomerFlash ? { color: TLO } : undefined}>
                        <Search size={16} />
                      </div>
                      <input
                        ref={customerSearchRef}
                        type="text"
                        placeholder={requireCustomerFlash ? "Escribe nombre o teléfono del cliente…" : "Busca por nombre, teléfono, correo o código de tarjeta…"}
                        value={customerSearch}
                        onChange={e => { setCustomerSearch(e.target.value); setShowCustDrop(true); }}
                        onFocus={() => { setShowCustDrop(true); setRequireCustomerFlash(false); }}
                        className={`w-full rounded-2xl pl-12 pr-4 py-3 text-sm font-bold outline-none transition-all ${
                          requireCustomerFlash
                            ? "bg-amber-400/8 border-2 border-amber-400 ring-4 ring-amber-400/20 placeholder:text-amber-400/60 animate-pulse"
                            : ""
                        }`}
                        style={!requireCustomerFlash ? { background: SOFT, border: CARD_B, color: THI } : undefined}
                      />

                      <AnimatePresence>
                        {showCustDrop && customerSearch.length > 0 && (
                          <Motion.div 
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 10 }}
                            className="absolute top-full left-0 right-0 mt-2 z-[100] rounded-2xl overflow-hidden shadow-2xl max-h-[300px] overflow-y-auto no-scrollbar"
                            style={{ background: "var(--td-popup-bg)", border: BORDER }}
                          >
                            {filteredCusts.length === 0 ? (
                          <div className="p-4 flex flex-col items-center gap-3">
                                {headerSearchingExternal && (
                                  <div className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                                    <Loader2 size={14} className="animate-spin text-amber-400" />
                                    <p className="text-[10px] font-black text-amber-400 uppercase tracking-widest">
                                      Buscando en socios Tadaima…
                                    </p>
                                  </div>
                                )}
                                {!headerSearchingExternal && extSearchResults.length === 0 && (
                                  <p className="text-xs font-bold uppercase tracking-widest text-center" style={{ color: TLO }}>No se encontró en la base local</p>
                                )}
                                {extSearchResults.length > 0 && (
                                  <div className="w-full space-y-1">
                                    <p className="text-[9px] font-black text-red-400/70 uppercase tracking-widest px-1 pb-1">Socios Tadaima</p>
                                    {extSearchResults.map(ext => (
                                      <button
                                        key={ext.external_member_id}
                                        type="button"
                                        onClick={() => handleAddExtCust(ext)}
                                        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl bg-red-600/8 border border-red-500/20 hover:bg-red-600/18 transition-all text-left"
                                      >
                                        <div className="w-8 h-8 rounded-full bg-red-600/20 border border-red-500/30 flex items-center justify-center text-[10px] font-black text-red-400 shrink-0">
                                          {(ext.name ?? "?").charAt(0).toUpperCase()}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <p className="text-sm font-black truncate" style={{ color: THI }}>{ext.name}</p>
                                          <p className="text-[10px]" style={{ color: TLO }}>{ext.external_member_id}{ext.phone ? ` · ${ext.phone}` : ""}{ext.email ? ` · ${ext.email}` : ""}</p>
                                          {ext.estatus && <SocioPill status={ext.estatus} />}
                                        </div>
                                        <span className="text-[10px] font-black text-red-400 uppercase tracking-wider shrink-0">Agregar</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                                {activeMesa.isPreventa && (
                                  <button 
                                    onClick={() => {
                                      updMesa(activeMesa.id, m => ({ ...m, isNewCustomer: true, customerName: customerSearch, customerPhone: "", customerIsSocio: false, customerSocioEligible: false, items: repriceForSocio(m.items, "a") }));
                                      setShowCustDrop(false);
                                    }}
                                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-500 font-black text-[10px] uppercase tracking-widest hover:bg-amber-500/20 transition-all"
                                  >
                                    <UserPlus size={14} />
                                    Registrar como nuevo
                                  </button>
                                )}
                              </div>
                            ) : (
                              filteredCusts.map(c => (
                                <button
                                  key={c.id}
                                  onClick={() => setCustomer(c)}
                                  className="w-full text-left px-5 py-4 transition-colors group"
                                  style={{ borderBottom: "1px solid var(--td-divider)" }}
                                >
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                      <p className="text-sm font-black group-hover:text-[#E0221A] transition-colors truncate" style={{ color: THI }}>{c.name}</p>
                                      <p className="text-[10px] truncate" style={{ color: TLO }}>
                                        {c.phone || "Sin tel."}
                                        {c.email ? ` · ${c.email}` : ""}
                                      </p>
                                    </div>
                                    {c.external_member_id && (() => {
                                      const m = socioStatusMeta(c.member_status);
                                      const txt = c.member_status
                                        ? (c.member_status.toUpperCase() === "ACTIVO" ? "Socio · Activo" : "Socio · Inactivo")
                                        : "Socio";
                                      return (
                                        <span className="text-[9px] font-black uppercase tracking-widest shrink-0 px-2 py-0.5 rounded-full"
                                          style={{ color: m.color, background: `${m.color}1f`, border: `1px solid ${m.color}55` }}>
                                          {txt}
                                        </span>
                                      );
                                    })()}
                                  </div>
                                </button>
                              ))
                            )}
                          </Motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <p className="text-[10px] font-bold px-1" style={{ color: TLO }}>
                      Primero busca en tu base local; si no existe, intentamos encontrarlo en socios Tadaima o lo damos de alta aquí mismo.
                    </p>

                    {requireCustomerFlash && (
                      <div className="flex items-center gap-2 px-1">
                        <AlertCircle size={12} className="text-amber-400 shrink-0" />
                        <span className="text-[11px] font-black text-amber-400 animate-pulse">
                          Busca o registra al cliente antes de apartar
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {hasAssignedCustomer && (
                  <div className="mt-3 rounded-2xl px-4 py-3" style={{ border: CARD_B, background: MUTED }}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[9px] font-black uppercase tracking-[0.16em]" style={{ color: TLO }}>
                          Cliente asignado a esta {activeMesa.isPreventa ? "preventa" : "venta"}
                        </p>
                        <p className="text-sm font-black mt-1 truncate" style={{ color: THI }}>
                          {activeMesa.customerName}
                        </p>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-[10px] font-bold" style={{ color: TMD }}>
                          {activeMesa.customerPhone && <span className="flex items-center gap-1"><Phone size={11} /> {activeMesa.customerPhone}</span>}
                          {activeMesa.customerEmail && <span className="flex items-center gap-1"><Mail size={11} /> {activeMesa.customerEmail}</span>}
                          {activeMesa.customerId && <span className="text-emerald-400/70">Registrado</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => {
                            customerSearchRef.current?.focus();
                            setShowCustDrop(true);
                          }}
                          className="px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
                          style={{ border: CARD_B, background: SOFT, color: TMD }}
                        >
                          Cambiar
                        </button>
                        <button
                          onClick={clearCustomer}
                          disabled={!!activeMesa.loadedPreSaleOrderId}
                          className="px-3 py-2 rounded-xl border border-red-500/20 bg-red-500/10 text-[10px] font-black uppercase tracking-widest text-red-300 hover:bg-red-500/15 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                          title={activeMesa.loadedPreSaleOrderId ? "Folio cargado — no se puede quitar el cliente" : "Quitar cliente"}
                        >
                          Quitar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
              )}
            </div>

            {/* Buscador de Productos (Manual) */}
            <div className="flex gap-3">
              <div className="relative flex-1">
                <div className="absolute left-4 top-1/2 -translate-y-1/2" style={{ color: scanLookupCode ? RED : TLO }}>
                  {scanLookupCode ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                </div>
                <input
                  ref={prodInputRef}
                  autoFocus={!isNarrow}
                  type="text"
                  data-tour="sell-search"
                  data-scan-target="product"
                  placeholder={scanLookupCode ? `Buscando ${scanLookupCode}…` : "Añadir producto, escanear código o tipear folio (PREV-…)"}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  onKeyDown={e => {
                    if (e.key !== "Enter") return;
                    // Si el cajero tecleó un folio PREV-NNN, busca y carga la
                    // preventa. Prioridad al cache local; si no, query backend.
                    if (isFolioSearch) {
                      e.preventDefault();
                      const code = search.trim().toUpperCase();
                      const localMatch = filteredFolios.find(o => o.code.toUpperCase() === code)
                        ?? (filteredFolios.length === 1 ? filteredFolios[0] : null);
                      if (localMatch) {
                        getPreSaleOrder(localMatch.id)
                          .then(detail => loadPreSaleOrderIntoCart(detail))
                          .then(() => setSearch(""))
                          .catch(() => toast.error("Error al cargar la preventa"));
                      } else {
                        // No está en cache → backend lookup (handles "no encontrado")
                        void searchByFolio(code).then(() => setSearch(""));
                      }
                      return;
                    }
                    // Enter del lector (o código tecleado): mismo camino que el
                    // escaneo — SKU o código de barras, en lo cargado y si no en
                    // el servidor. Antes solo buscaba por SKU entre lo cargado y
                    // el escaneo no agregaba (bug prueba real 2026-09-28).
                    const term = search.trim();
                    if (looksLikeProductCode(term)) {
                      e.preventDefault();
                      setSearch("");
                      void handleScannedCode(term);
                      return;
                    }
                    // Nombre o SKU corto tecleado ("si", "carta"): match exacto de
                    // SKU/código o único resultado → se agrega (suma si ya está).
                    if (filteredProds.length === 0) return;
                    e.preventDefault();
                    const lcTerm = term.toLowerCase();
                    const exact = filteredProds.find(p =>
                      p.sku.toLowerCase() === lcTerm || (p.barcode ?? "").toLowerCase() === lcTerm)
                      ?? (filteredProds.length === 1 ? filteredProds[0] : null);
                    if (!exact) return;
                    if (exact.is_assigned === false) { openStockFor(exact); setSearch(""); return; }
                    void addToCart(exact, "a");
                    setSearch("");
                    focusCodeInput();
                  }}
                  className="w-full rounded-2xl pl-12 pr-4 py-2.5 text-sm font-bold outline-none transition-all shadow-inner"
                  style={{ background: SOFT, border: CARD_B, color: THI }}
                />
                
                {/* Resultados de búsqueda rápidos */}
                {search.length > 0 && (
                  <div className="absolute top-full left-0 mt-2 z-[110] rounded-2xl overflow-hidden shadow-2xl max-h-[360px] overflow-y-auto no-scrollbar" style={{ background: "var(--td-popup-bg)", border: BORDER, minWidth: 620, maxWidth: "90vw" }}>
                    {isFolioSearch ? (
                      filteredFolios.length === 0 ? (
                        <div className="p-4 text-center text-xs font-bold uppercase tracking-widest" style={{ color: TLO }}>
                          Sin folios que empiecen con "{search.trim()}"
                          <p className="text-[10px] mt-1 normal-case tracking-normal" style={{ color: TLO }}>Enter para buscar en backend</p>
                        </div>
                      ) : (
                        filteredFolios.map(o => {
                          const isReady     = o.status === 'ready';
                          const isPending   = o.status === 'pending';
                          const isDelivered = o.status === 'delivered';
                          const itemsCount  = (o.items ?? []).reduce((s, it) => s + (it.quantity ?? 0), 0);
                          const statusLabel = isDelivered ? 'Liquidado' : isReady ? 'Listo · Liquidar' : isPending ? 'Pendiente de llegada' : (o.status ?? '');
                          const statusColor = isDelivered ? '#22c55e' : isReady ? '#10b981' : isPending ? '#f59e0b' : '#6b7280';
                          return (
                            <button
                              key={o.id}
                              type="button"
                              onClick={() => {
                                getPreSaleOrder(o.id)
                                  .then(detail => loadPreSaleOrderIntoCart(detail))
                                  .then(() => setSearch(""))
                                  .catch(() => toast.error("Error al cargar la preventa"));
                              }}
                              className="w-full px-5 py-4 flex items-center gap-4 text-left transition-colors"
                              style={{ borderBottom: "1px solid var(--td-panel-border)" }}
                            >
                              <div className="w-12 h-12 rounded-xl flex items-center justify-center shrink-0" style={{
                                background: `${statusColor}1A`,
                                border: `1px solid ${statusColor}55`,
                              }}>
                                <Bookmark size={18} style={{ color: statusColor }} />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-black" style={{ color: "var(--td-text-hi)" }}>{o.code}</span>
                                  <span className="text-[9px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded" style={{ background: `${statusColor}22`, color: statusColor }}>
                                    {statusLabel}
                                  </span>
                                </div>
                                <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--td-text-md)" }}>
                                  {o.customer?.name ?? "Sin cliente"}
                                  {itemsCount > 0 && <span style={{ color: "var(--td-text-ghost)" }}> · {itemsCount} item{itemsCount === 1 ? "" : "s"}</span>}
                                </p>
                                <p className="text-[10px] mt-0.5" style={{ color: "var(--td-text-ghost)" }}>
                                  Anticipo {fmt(o.paid_amount ?? 0)} de {fmt(o.total ?? 0)}
                                  {o.balance != null && o.balance > 0 && (
                                    <span style={{ color: "#f59e0b", marginLeft: 6 }}>· Por cobrar {fmt(o.balance)}</span>
                                  )}
                                </p>
                              </div>
                            </button>
                          );
                        })
                      )
                    ) : filteredProds.length === 0 ? (
                        <div className="p-4 text-center text-xs font-bold uppercase tracking-widest" style={{ color: TLO }}>No se encontró el producto</div>
                    ) : (
                      filteredProds.map(p => (
                        <div
                          key={p.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (p.is_assigned === false) { openStockFor(p); return; }
                            void addToCart(p, "a"); setSearch("");
                            focusCodeInput();
                          }}
                          onKeyDown={e => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              if (p.is_assigned === false) { openStockFor(p); return; }
                              void addToCart(p, "a");
                              setSearch("");
                              focusCodeInput();
                            }
                          }}
                          className="w-full px-5 py-4 flex items-center gap-5 group cursor-pointer transition-colors"
                          style={{ borderBottom: "1px solid var(--td-panel-border)" }}
                        >
                          <ImageWithFallback src={p.image || ""} className="w-16 h-16 rounded-xl object-cover shrink-0 shadow-lg" style={{ background: MUTED }} />

                          <div className="flex-1 min-w-0">
                            <p className="text-base font-black text-white truncate" style={{ color: "var(--td-text-hi)" }}>
                              {p.name}
                              {p.volume_number != null && (
                                <span style={{
                                  marginLeft: 8, padding: "1px 7px", borderRadius: 6, verticalAlign: "middle",
                                  fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em",
                                  color: "#60A5FA", background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.3)",
                                }}>
                                  Tomo {p.volume_number}
                                </span>
                              )}
                              {p.product_type === "bundle" && <BundleBadge kind={p.bundle_kind ?? null} />}
                              {/* Promo NxM vigente — el cajero la ve ANTES de agregar (QA Joel 2026-07-16) */}
                              {(p.active_promotions?.length ?? 0) > 0 && (() => {
                                const pool = (p.active_promotions ?? []);
                                // Override local: si hay promo de la tienda, la global no aplica aquí.
                                const cands = pool.some(pr => pr.store_id != null) ? pool.filter(pr => pr.store_id != null) : pool;
                                const promo = [...cands].sort((a, b) => b.priority - a.priority || a.id - b.id)[0]!;
                                return (
                                  <span title={`${promo.name} · ${promoDetailLabel(promo)}`} style={{
                                    marginLeft: 8, padding: "1px 7px", borderRadius: 6, verticalAlign: "middle",
                                    fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em",
                                    color: "#34d399", background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.35)",
                                  }}>
                                    Promo {promoShortLabel(promo)}
                                  </span>
                                );
                              })()}
                            </p>
                            <p className="text-[11px] uppercase tracking-[0.15em] mt-0.5" style={{ color: "var(--td-text-ghost)" }}>
                              {p.sku}
                              {isSoldOutInCaja(p) && (
                                <span style={{
                                  marginLeft: 8, padding: "1px 7px", borderRadius: 6,
                                  fontSize: 10, fontWeight: 900, letterSpacing: "0.06em",
                                  color: "#f87171", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.35)",
                                }}>
                                  {missingPieceName(p) ? `Agotado · falta ${missingPieceName(p)}` : "Agotado"}
                                </span>
                              )}
                            </p>

                            {/* Restricción de pago — pill notorio (Joel 2026-06-13)
                                para que el cajero vea de inmediato si el artículo
                                solo acepta efectivo o solo tarjeta. */}
                            {getPayRestriction(p) && (
                              <div className="mt-2">
                                <PaymentRestrictionBadge restriction={getPayRestriction(p)} size="md" />
                              </div>
                            )}

                            {/* Stock Breakdown */}
                            <div className="flex gap-3 mt-2 flex-wrap">
                              <div className="flex items-center gap-1.5">
                                <div className={`w-1.5 h-1.5 rounded-full ${!activeMesa.isPreventa ? 'bg-emerald-500' : ''}`} style={activeMesa.isPreventa ? { background: "var(--td-card-border)" } : undefined} />
                                <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: !activeMesa.isPreventa ? THI : TLO }}>Exhibición: {p.stock_details?.tienda || 0}</span>
                              </div>
                              {/* Bodega: backstock atrás (no vendible). Si no hay en Exhibición
                                  pero sí en Bodega, se resalta para avisar que hay que surtir. */}
                              {(p.stock_details?.bodega ?? 0) > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <div className="w-1.5 h-1.5 rounded-full" style={{ background: (p.stock_details?.tienda || 0) <= 0 ? "#f59e0b" : "rgba(245,158,11,0.3)" }} />
                                  <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: (p.stock_details?.tienda || 0) <= 0 ? "#f59e0b" : TLO }}>
                                    {(p.stock_details?.tienda || 0) <= 0 ? `${p.stock_details?.bodega} en bodega · surtir` : `Bodega: ${p.stock_details?.bodega}`}
                                  </span>
                                </div>
                              )}
                              <div className="flex items-center gap-1.5">
                                <div className={`w-1.5 h-1.5 rounded-full ${activeMesa.isPreventa ? 'bg-amber-500 animate-pulse' : 'bg-amber-500/20'}`} />
                                <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: activeMesa.isPreventa ? "#f59e0b" : TLO }}>Preventa: {p.stock_details?.preventa || 0}</span>
                              </div>
                              {(p.stock_details?.dañado ?? 0) > 0 && (
                                <div className="flex items-center gap-1.5">
                                  <TriangleAlert size={10} className="text-orange-400" />
                                  <span className="text-[11px] font-black uppercase tracking-widest text-orange-400">
                                    Dañado: {p.stock_details?.dañado || 0}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* Precios — un row grande por nivel ASIGNADO (Joel
                              2026-06-10: 1=Normal, 2=Socio, 3=Mayorista; antes
                              decían "Precio A/B/C" en 8px). Click agrega al
                              carrito en ese nivel; stopPropagation evita
                              doble-fire del onClick del row. */}
                          <div className="flex flex-col gap-1.5 items-stretch shrink-0 min-w-[150px]">
                            {p.is_assigned === false ? (
                              <button
                                onClick={e => { e.stopPropagation(); openStockFor(p); }}
                                className="flex items-center justify-center gap-2 px-3 py-3 rounded-xl border transition-colors"
                                style={{ background: "rgba(245,158,11,0.10)", borderColor: "rgba(245,158,11,0.35)", color: "#f59e0b" }}
                                onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(245,158,11,0.18)"; }}
                                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = "rgba(245,158,11,0.10)"; }}
                                title={p.product_type === "bundle" ? BUNDLE_STOCK_FROM_PIECES : "Sin stock en esta tienda — agrégalo para poder venderlo"}
                              >
                                <Plus size={14} />
                                <span className="text-[11px] font-black uppercase tracking-widest">
                                  {p.product_type === "bundle" ? "Agotado · falta una pieza" : "No asignado · Agregar stock"}
                                </span>
                              </button>
                            ) : getPriceLevels(p).map(lvl => {
                              // Color de identidad por nivel (Normal=verde,
                              // Socio=ámbar, Mayorista=azul) — Joel 2026-06-11.
                              const rgb = PRICE_LEVEL_RGB[lvl.level];
                              return (
                                <button
                                  key={lvl.level}
                                  onClick={e => { e.stopPropagation(); void addToCart(p, lvl.level); setSearch(""); }}
                                  className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border transition-colors"
                                  style={{ background: `rgba(${rgb},0.07)`, borderColor: `rgba(${rgb},0.25)`, opacity: isSoldOutInCaja(p) ? 0.45 : 1 }}
                                  onMouseEnter={e => { (e.currentTarget as HTMLButtonElement).style.background = `rgba(${rgb},0.16)`; }}
                                  onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.background = `rgba(${rgb},0.07)`; }}
                                  title={`Agregar a ${lvl.label}`}
                                >
                                  <span className="text-[11px] font-black uppercase tracking-widest" style={{ color: `rgba(${rgb},0.9)` }}>
                                    {lvl.label}
                                  </span>
                                  <span className={lvl.price > 0 ? "text-lg font-black" : "text-[11px] font-black uppercase"} style={{ color: PRICE_LEVEL_COLORS[lvl.level] }}>
                                    {lvl.price > 0 ? fmt(lvl.price) : "Sin precio"}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Botón Catálogo — al abrir, invalida products para traer stock fresco
                  del backend. Evita el caso "UI dice 10, server dice 0". */}
              <button
                onClick={() => {
                  setShowCatalog(true);
                  void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
                }}
                className="flex items-center gap-2 px-5 rounded-2xl transition-all font-black uppercase tracking-widest text-[10px]"
                style={{ background: SOFT, border: CARD_B, color: TMD }}
                title="Ver catálogo completo"
              >
                <LayoutGrid size={16} />
                Catálogo
              </button>

              {/* Botón unificado Preventas */}
              <button
                onClick={() => void openPreSalesModal('venta')}
                className={`flex items-center gap-2 px-5 rounded-2xl border transition-all font-black uppercase tracking-widest text-[10px] ${
                  activeMesa.isPreventa
                    ? "bg-amber-500 border-amber-400 text-black"
                    : "bg-amber-500/10 border-amber-500/20 text-amber-400 hover:text-amber-300 hover:bg-amber-500/15"
                }`}
                title="Gestionar preventas"
              >
                <ClipboardList size={16} />
                Preventas
              </button>

              {/* Botón Cliente — asigna cliente a esta venta. Buscador manual o
                  espera que el cajero escanee una tarjeta TAD (auto-asigna). */}
              <button
                onClick={openCustomerManualPopup}
                data-tour="sell-client"
                className={`flex items-center gap-3 px-5 rounded-2xl border transition-all font-black uppercase tracking-widest text-[10px] ${
                  activeMesa.customerId
                    ? "bg-emerald-500/[0.08] border-emerald-500/25 text-emerald-300 hover:bg-emerald-500/[0.12]"
                    : ""
                }`}
                style={!activeMesa.customerId ? { background: SOFT, border: CARD_B, color: TMD } : undefined}
                title={activeMesa.customerId ? `Asignado: ${activeMesa.customerName}` : "Asignar cliente o socio Tadaima"}
              >
                <User size={16} />
                {activeMesa.customerId ? "Cliente ✓" : "Cliente"}
              </button>

              {/* Botón Escanear (cámara) — OCULTO en desktop/laptop/PC.
                  Las tiendas usan scanner USB-HID conectado físicamente; abrir la
                  webcam en una laptop o PC es ruido (pide permisos, abre LED, etc).
                  El lector USB HID sigue activo globalmente vía useBarcodeScanner. */}
              {false && (
                <button
                  onClick={() => setShowCameraScanner(true)}
                  className="flex items-center gap-3 px-6 rounded-2xl bg-[#E0221A]/[0.08] border border-[#E0221A]/20 text-[#E0221A] hover:bg-[#E0221A]/[0.12] transition-all font-black uppercase tracking-widest text-[10px]"
                  title="Escanear con cámara (folio PREV, SKU o tarjeta TAD)"
                >
                  <ScanLine size={18} />
                  Escanear
                </button>
              )}

              {/* Cancelar Venta — solo visible si hay productos. Vacía toda la venta:
                  items, cliente, descuento, terminal, folio cargado. Sin pegar al backend. */}
              {activeMesa.items.length > 0 && (
                <button
                  onClick={clearCart}
                  className="flex items-center gap-2 px-5 rounded-2xl transition-all font-black uppercase tracking-widest text-[10px]"
                  style={{ background: SOFT, border: CARD_B, color: TMD }}
                  title="Vaciar todos los productos y el cliente de esta venta"
                >
                  <X size={14} />
                  Cancelar Venta
                </button>
              )}
            </div>
          </div>

          {/* Info banner: múltiples productos en preventa */}
          {activeMesa.isPreventa && activeMesa.items.length > 1 && (
            <div className="px-4 pb-2">
              <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl border border-amber-500/20 bg-amber-500/5">
                <Tag size={12} className="text-amber-400 shrink-0" />
                <p className="text-[9px] font-bold text-amber-400/80">
                  <strong>{activeMesa.items.length} apartados independientes</strong> se crearán — uno por producto, con folio y entrega separados.
                </p>
              </div>
            </div>
          )}

          {/* Lista de Items del Carrito */}
          <div className="flex-1 overflow-y-auto px-4 pb-4 no-scrollbar" data-tour="sell-cart">
            {activeMesa.items.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center opacity-20 gap-4">
                <div className="w-24 h-24 rounded-full border-2 border-dashed flex items-center justify-center" style={{ borderColor: "var(--td-card-border)" }}>
                  <ShoppingBag size={40} />
                </div>
                <div className="text-center">
                  <p className="text-sm font-black uppercase tracking-[0.2em]" style={{ color: THI }}>Sin productos</p>
                  <p className="text-[10px] font-bold mt-1" style={{ color: TMD }}>Escanea o busca un producto para iniciar la venta</p>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {activeMesa.items.map((item, idx) => (
                  (() => {
                    const hasItemImage = !!item.product.image?.trim();
                    const shouldHideImageSlot = !hasItemImage;
                    const priceLevels = getPriceLevels(item.product);
                    const unitPrice = priceOf(item);
                    const lineTotal = unitPrice * item.quantity;
                    // Descuentos v2/Fase 3: beneficio de ESTA línea (manual o promo NxM).
                    const lineCalc = lineCalcById[item.lineId];
                    const lineBenefit = lineCalc?.benefit ?? null;
                    const lineDiscAmt = lineBenefit?.amount ?? 0;
                    const lineSurAmt = lineCalc?.surchargePart ?? 0;
                    // Pieza de preventa al liquidar: su descuento se resta de lo que
                    // le falta pagar (lineTotal), nunca más que eso (2026-11-16).
                    const presaleDiscAmt = item.isFromPreSale ? Math.min(presaleLineDiscount(item), lineTotal) : 0;
                    const lineNet = item.isFromPreSale
                      ? Math.max(0, lineTotal - presaleDiscAmt)
                      : lineDiscAmt > 0 || lineSurAmt > 0 ? (lineCalc?.net ?? lineTotal) : lineTotal;
                    const manualDiscAmt = item.isFromPreSale ? presaleDiscAmt : (lineCalc?.manualPart ?? 0);
                    // Precio pactado y anticipo de la línea del folio (lo que se enseña).
                    const presaleBreakdown = item.isFromPreSale ? presaleLineBreakdown(item, lineTotal) : null;
                    // Pieza de un folio cargado (2026-11-16): sí lleva descuento al
                    // liquidar, con tope en lo que le falta pagar.
                    const canLineDiscount = item.sellingCatalogId == null && !item.isGift
                      && (!item.isFromPreSale || (!!activeMesa?.loadedPreSaleOrderId && !item.preSaleItemDelivered));
                    // Regalo (2026-10-31): solo venta regular, no dañados (precio manual).
                    const canLineGift = !activeMesa?.isPreventa && !activeMesa?.loadedPreSaleOrderId
                      && !item.isFromPreSale && item.sellingCatalogId == null && !item.isDamaged;
                    const activePriceLabel = PRICE_LEVEL_LABELS[item.priceLevel] ?? "Precio";
                    const activePriceColor = item.isDamaged ? "#F97316" : (PRICE_LEVEL_COLORS[item.priceLevel] ?? "var(--td-text-hi)");
                    const activePriceRgb = item.isDamaged ? "249,115,22" : (PRICE_LEVEL_RGB[item.priceLevel] ?? "255,255,255");

                    return (
                  <Motion.div 
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    key={item.lineId}
                    className={`group rounded-2xl ${compactCart ? "p-2.5 gap-3" : "p-4 gap-4"} flex items-center transition-all border ${
                      item.preSaleItemDelivered
                        ? "bg-emerald-500/[0.04] border-emerald-500/15 opacity-50"
                        : item.isDamaged
                          ? "bg-orange-500/[0.06] border-orange-500/25 hover:bg-orange-500/[0.10]"
                          : ""
                    }`}
                    style={!item.preSaleItemDelivered && !item.isDamaged ? { background: SOFT, borderColor: "var(--td-card-border)" } : undefined}
                  >
                    {/* Las preventas nuevas suelen no tener imagen; si no existe, no reservamos ese espacio */}
                    {!shouldHideImageSlot && (
                      <div className="relative shrink-0">
                        <ImageWithFallback src={item.product.image || ""} className={`${compactCart ? "w-11 h-11" : "w-14 h-14"} rounded-xl object-cover`} style={{ background: MUTED }} />
                        {item.isDamaged && (
                          <div className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-orange-500 flex items-center justify-center shadow-lg">
                            <TriangleAlert size={10} className="text-white" strokeWidth={3} />
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex-1 min-w-0">
                      {/* Compacto = nombre MÁS grande (Joel: letras grandes para
                          quien le entiende poco a la tecnología), menos chrome. */}
                      {/* flex-wrap: el comentario va a lado del nombre si cabe; en filas
                          angostas baja justo debajo en vez de comerse el nombre. */}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                        <h3 className={`${compactCart ? "text-lg" : "text-base"} font-black truncate leading-tight min-w-0 max-w-full`} style={{ color: THI }}>{item.product.name}</h3>
                        {item.product.product_type === "bundle" && <BundleBadge small kind={item.product.bundle_kind ?? null} />}
                        {/* Regalo (2026-10-31): va en $0. Tocarlo edita la nota o lo quita. */}
                        {item.isGift && (
                          <button
                            type="button"
                            onClick={() => setGiftModalLineId(item.lineId)}
                            title={`Regalo${item.giftNote ? ` · ${item.giftNote}` : ""} — toca para editar`}
                            data-testid={`line-gift-${item.lineId}`}
                            className="min-w-0 max-w-full inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-left text-[12px] font-black leading-snug"
                            style={{ color: GIFT_COLOR, background: "rgba(236,72,153,0.12)", border: "1px solid rgba(236,72,153,0.4)", cursor: "pointer" }}
                          >
                            <Gift size={12} className="shrink-0" />
                            <span className="truncate">
                              <span className="uppercase tracking-wide">Regalo</span>
                              {item.giftNote ? <span className="font-bold"> · {item.giftNote}</span> : null}
                            </span>
                          </button>
                        )}
                        {/* Comentario de la línea (2026-10-03): recordatorio del cajero, a
                            lado del nombre. Tocarlo lo edita. No sale en el ticket. */}
                        {item.comment && (
                          <button
                            type="button"
                            onClick={() => setCommentModalLineId(item.lineId)}
                            title={`${item.comment} — toca para editar`}
                            data-testid={`line-comment-${item.lineId}`}
                            className="min-w-0 max-w-full inline-flex items-start gap-1 rounded-lg px-2 py-0.5 text-left text-[12px] font-bold leading-snug"
                            style={{ color: "#60A5FA", background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.35)", cursor: "pointer" }}
                          >
                            <MessageSquare size={12} className="shrink-0 mt-[3px]" />
                            {/* Hasta 2 renglones: es un recordatorio, tiene que poder leerse. */}
                            <span className="line-clamp-2 break-words">{item.comment}</span>
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        <p className="text-[11px] font-bold uppercase tracking-widest" style={{ color: TLO }}>{item.product.sku}</p>
                        {item.isFromPreSale && !item.preSaleItemDelivered && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20 text-[7px] font-black text-amber-400 uppercase tracking-widest flex items-center gap-1">
                            <PackageCheck size={8} />
                            Se entrega hoy
                          </span>
                        )}
                        {item.preSaleItemDelivered && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-[7px] font-black text-emerald-400 uppercase tracking-widest flex items-center gap-1">
                            <Check size={8} />
                            Entregado
                          </span>
                        )}
                        <PaymentRestrictionBadge restriction={getPayRestriction(item.product)} size="sm" />
                        {/* Un solo badge derivado de itemAcceptsMethod: los dos
                            ad-hoc de antes divergían (el de efectivo ni
                            siquiera cubría Transferencia) y no sabían de promos. */}
                        {!itemAcceptsMethod(item, activeMesa.paymentMethod) && (
                          <span className="px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/30 text-[7px] font-black text-red-400 uppercase tracking-widest flex items-center gap-1">
                            <TriangleAlert size={8} />
                            {/* Distingue producto de promo: decir "no acepta
                                tarjeta" de un producto que SÍ la acepta manda
                                al cajero a revisar lo que no es. */}
                            {blockedItems.find(x => x.item.lineId === item.lineId)?.motivo === "promo"
                              ? `Promo solo ${(() => {
                                  // Mixto con tarjeta toca los dos lados: lo dice la promo.
                                  const pid = lineCalcById[item.lineId]?.promoPart?.promoId;
                                  const f = pid != null ? promoFlagsById[pid] : undefined;
                                  if (activeMesa.paymentMethod === "Mixto" && f) return f.cash ? "efectivo" : "tarjeta";
                                  return activeMesa.paymentMethod === "Tarjeta" ? "efectivo" : "tarjeta";
                                })()}`
                              : `No acepta ${activeMesa.paymentMethod.toLowerCase()}`}
                          </span>
                        )}
                        {/* Salida cuando el bloqueo viene de la PROMO: renunciar
                            a ella a propósito desbloquea la venta. Sin esto un
                            cajero sin permiso de promos no tiene qué hacer. */}
                        {(() => {
                          // Se muestra en cuanto la promo APLICADA tenga alguna
                          // restricción de pago, no solo cuando ya bloquea: si
                          // el menú deshabilita el método, el cajero nunca
                          // llegaría al estado bloqueado y se quedaría sin ver
                          // la salida. Con mix & match también en CONTRIBUYENTES
                          // (poolPromoId): su pieza arma la promo aunque el
                          // descuento caiga en otra línea.
                          const promoId = lineCalcById[item.lineId]?.promoPart?.promoId
                            ?? lineCalcById[item.lineId]?.poolPromoId;
                          const f = promoId != null ? promoFlagsById[promoId] : undefined;
                          const promoRestringe = !!f && (!f.cash || !f.card);
                          if (!item.skipPromo && !promoRestringe) return null;
                          // QUITAR = a nivel GRUPO (mix & match): se congela el
                          // pool al momento del click y se skipea completo — si
                          // solo saliera esta línea, el beneficio "saltaría" a
                          // la siguiente más barata y perseguiría al cajero.
                          // DESHACER = por línea (cada skipeada trae su botón).
                          const poolLineIds = !item.skipPromo && promoId != null
                            ? new Set(saleCalcResult.lines
                                .filter(l => (l.promoPart?.promoId ?? l.poolPromoId) === promoId)
                                .map(l => l.lineId))
                            : new Set([item.lineId]);
                          return (
                            <button
                              type="button"
                              onClick={() => updMesa(activeMesa.id, m => ({
                                ...m,
                                items: m.items.map(i => poolLineIds.has(i.lineId)
                                  ? { ...i, skipPromo: !item.skipPromo } : i),
                              }))}
                              className="px-1.5 py-0.5 rounded text-[7px] font-black uppercase tracking-widest flex items-center gap-1 cursor-pointer"
                              style={item.skipPromo
                                ? { background: "rgba(148,163,184,0.15)", border: "1px solid rgba(148,163,184,0.4)", color: "#cbd5e1" }
                                : { background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.4)", color: "#fbbf24" }}
                              title={item.skipPromo
                                ? "Volver a aplicar la promoción a esta línea"
                                : "Cobrar esta línea a precio normal, sin la promoción — desbloquea el método de pago"}
                            >
                              {item.skipPromo ? "Sin promo · deshacer" : "Cobrar sin promo"}
                            </button>
                          );
                        })()}
                        {item.isDamaged && (
                          <span className="px-1.5 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-[7px] font-black text-orange-400 uppercase tracking-widest flex items-center gap-1">
                            <PackageX size={8} />
                            Dañado
                          </span>
                        )}
                      </div>

                      {/* Botón Dañado */}
                      {(item.product.stock_damaged ?? 0) > 0 && (
                        <div className="flex gap-2 mt-2 flex-wrap">
                          <button
                            onClick={() => toggleDamaged(item.lineId)}
                            className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-lg border transition-all flex items-center gap-1 ${
                              item.isDamaged
                                ? "bg-orange-500/20 border-orange-500/50 text-orange-400"
                                : ""
                            }`}
                            style={!item.isDamaged ? { borderColor: "var(--td-card-border)", color: TLO } : undefined}
                          >
                            <TriangleAlert size={9} />
                            Dañado
                          </button>
                        </div>
                      )}

                      {/* ── Anticipo individual (solo items de preventa: catálogo o ya cargados de orden) ── */}
                      {(item.sellingCatalogId != null || item.isFromPreSale) && (() => {
                        const dep = item.depositAmount ?? 0;
                        // Preventa cargada (liquidación): el precio de línea ya viene
                        // escalado al SALDO; el total original = anticipo + saldo.
                        const itemTotal = item.isFromPreSale
                          ? Math.round((dep + lineTotal) * 100) / 100
                          : lineTotal;
                        const full = item.isFromPreSale
                          ? lineTotal <= 0.005
                          : dep >= itemTotal && itemTotal > 0;
                        return (
                          <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                            <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                              Anticipo
                            </span>
                            <span className={`flex items-center gap-1 rounded-xl px-3 py-1 border ${full ? "bg-emerald-500/15 border-emerald-400/30" : "bg-amber-400/15 border-amber-400/35"}`}>
                              <span className={`text-[13px] font-black ${full ? "text-emerald-300" : "text-amber-300"}`}>
                                {fmt(dep)}
                              </span>
                            </span>
                            <span className="text-[9px] font-black" style={{ color: TLO }}>
                              de {fmt(itemTotal)}
                            </span>
                            {full && (
                              <span className="text-[9px] font-black text-emerald-400 flex items-center gap-1">
                                <Check size={9} /> Liquidado
                              </span>
                            )}
                          </div>
                        );
                      })()}

                      {/* Input de precio dañado */}
                      {item.isDamaged && (
                        <div className="flex items-center gap-2 mt-2.5 flex-wrap">
                          <span className="text-[9px] font-black text-orange-400/60 uppercase tracking-widest">Precio a cobrar:</span>
                          <div className="flex items-center gap-1.5 bg-orange-500/10 border border-orange-500/30 rounded-xl px-3 py-1">
                            <span className="text-[11px] font-black text-orange-400/60">$</span>
                            <input
                              type="number"
                              min={0}
                              value={item.damagedPrice ?? ""}
                              onChange={e => setDamagedPrice(item.lineId, parseFloat(e.target.value) || 0)}
                              className="w-20 bg-transparent outline-none text-sm font-black text-orange-400 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none placeholder:text-orange-400/30"
                              placeholder="0"
                            />
                          </div>
                          {/* Precio original tachado */}
                          {(() => {
                            let base = item.product.price_a || 0;
                            if (item.priceLevel === "b" && item.product.price_b) base = item.product.price_b;
                            if (item.priceLevel === "c" && item.product.price_c) base = item.product.price_c;
                            const saving = base - (item.damagedPrice ?? base);
                            return (
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] line-through font-bold" style={{ color: TLO }}>{fmt(base)}</span>
                                {saving > 0 && (
                                  <span className="text-[9px] font-black text-orange-400/70 bg-orange-500/10 px-1.5 py-0.5 rounded">
                                    -{fmt(saving)}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                          <span className="text-[8px] text-orange-400/30 font-bold ml-auto">
                            stock dañado: {item.product.stock_damaged}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="ml-auto flex shrink-0 items-center gap-3 self-stretch">
                      {!item.isFromPreSale && priceLevels.length > 0 && (
                        <div className={`${compactCart ? "w-[128px]" : "w-[188px]"} self-center`}>
                          <div className="relative">
                            <select
                              value={item.priceLevel}
                              onChange={e => changeLevel(item.lineId, e.target.value as PriceLevel)}
                              className={`w-full appearance-none rounded-2xl ${compactCart ? "px-2.5 py-2 pr-8" : "px-4 py-3 pr-10"} text-[11px] font-black uppercase tracking-[0.14em] outline-none transition-colors`}
                              style={{
                                color: activePriceColor,
                                border: `1px solid rgba(${activePriceRgb},0.32)`,
                                background: `rgba(${activePriceRgb},0.12)`,
                              }}
                            >
                              {priceLevels.map(lvl => {
                                // Socio inactivo: la opción "Socio" se puede elegir a mano y lo dice.
                                const note = socioOptionNote(lvl.level, {
                                  isSocio: !!activeMesa?.customerIsSocio,
                                  eligible: !!activeMesa?.customerSocioEligible,
                                });
                                return (
                                  <option key={lvl.level} value={lvl.level}>
                                    {lvl.label} {fmt(lvl.price)}{note}
                                  </option>
                                );
                              })}
                            </select>
                            <ChevronDown size={13} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" style={{ color: activePriceColor }} />
                          </div>
                        </div>
                      )}

                      {item.isFromPreSale ? (
                        <div className={`flex ${compactCart ? "h-10 w-[64px]" : "h-[54px] w-[84px]"} items-center justify-center rounded-2xl border border-amber-500/20 bg-amber-500/5`}>
                          <span className="text-lg font-black text-amber-300">{item.quantity}</span>
                        </div>
                      ) : (
                        <div className={`flex ${compactCart ? "h-10 gap-1.5 px-1.5" : "h-[54px] gap-3 px-3"} items-center rounded-2xl`} style={{ border: CARD_B, background: MUTED }}>
                          <button
                            onClick={() => { void changeQty(item.lineId, -1); }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
                            style={{ color: TLO, background: SOFT }}
                          >
                            <Minus size={14} />
                          </button>
                          <span className="w-8 text-center text-base font-black" style={{ color: THI }}>{item.quantity}</span>
                          <button
                            onClick={() => { void changeQty(item.lineId, 1); }}
                            className="flex h-8 w-8 items-center justify-center rounded-lg transition-colors"
                            style={{ color: TLO, background: SOFT }}
                          >
                            <Plus size={14} />
                          </button>
                        </div>
                      )}

                      <div className={`${compactCart ? "min-w-[92px]" : "min-w-[118px]"} text-center`}>
                      {item.sellingCatalogId != null ? (() => {
                        const anticipo = item.depositAmount ?? 0;
                        return (
                          <>
                            <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                              Anticipo
                            </p>
                            <p className="text-[28px] leading-none font-black text-amber-300" title="Anticipo a cobrar ahora">
                              {fmt(anticipo)}
                            </p>
                            <p className="mt-1 text-center text-[13px] font-black" style={{ color: TMD }}>
                              {item.quantity} × {fmt(unitPrice)}
                            </p>
                            <p className="text-[10px] font-black mt-0.5" style={{ color: TLO }}>
                              de {fmt(lineTotal)}
                            </p>
                          </>
                        );
                      })() : (
                        <>
                          {/* Compacto: fuera la etiqueta — el número grande habla solo. */}
                          {!compactCart && (
                            <p className="text-[10px] font-black uppercase tracking-[0.16em]" style={{ color: TMD }}>
                              {item.isFromPreSale ? "Por cobrar" : "Subtotal"}
                            </p>
                          )}
                          <p className={`text-[30px] leading-none font-black ${item.isDamaged ? "text-orange-400" : item.isFromPreSale ? "text-amber-400/70" : "text-white"}`}>
                            {fmt(lineNet)}
                          </p>
                          {lineNet < lineTotal - 0.005 && (
                            <p className="text-[11px] font-black line-through" style={{ color: TLO }}>{fmt(lineTotal)}</p>
                          )}
                          {lineNet > lineTotal + 0.005 && (
                            <p className="text-[11px] font-black" style={{ color: "#F59E0B" }}>catálogo {fmt(lineTotal)}</p>
                          )}
                          {/* Regalo: lo que vale en catálogo, tachado (se cobra $0). */}
                          {item.isGift && (
                            <p className="text-[11px] font-black" data-testid={`line-gift-price-${item.lineId}`}>
                              <span className="uppercase tracking-wide" style={{ color: GIFT_COLOR }}>Regalo</span>{" "}
                              <span className="line-through" style={{ color: TLO }}>{fmt(getItemPrice(item) * item.quantity)}</span>
                            </p>
                          )}
                          {item.isFromPreSale && presaleBreakdown ? (
                            // Folio cargado (2026-11-17): se enseña el precio PACTADO y
                            // el anticipo que ya cubre la línea. Antes decía «2 × $399»
                            // con lo que falta por pieza y parecía que no restaba.
                            <div className="mt-1 text-center" data-testid={`line-presale-breakdown-${item.lineId}`}>
                              <p className="text-[13px] font-black whitespace-nowrap" style={{ color: TMD }}>
                                {item.quantity} × {fmt(presaleBreakdown.unitPrice)}
                                {item.quantity > 1 ? ` = ${fmt(presaleBreakdown.gross)}` : ""}
                              </p>
                              {presaleBreakdown.deposit > 0.005 && (
                                <p className="text-[11px] font-black whitespace-nowrap text-amber-300/80">
                                  − {fmt(presaleBreakdown.deposit)} anticipo
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="mt-1 text-center text-[14px] font-black" style={{ color: TMD }}>
                              {item.quantity} × {fmt(unitPrice)}
                            </p>
                          )}
                          {/* Badge del descuento MANUAL: solo la parte manual (stacking
                              2026-07-17 — se acumula sobre el resultado de la promo). */}
                          {item.discount && manualDiscAmt > 0 && (
                            <button
                              onClick={() => removeLineAdjustmentFrom(item.lineId)}
                              title={`Quitar descuento${item.discount.note ? ` · ${item.discount.note}` : ""}`}
                              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black"
                              style={{ background: "rgba(224,34,26,0.14)", color: "var(--td-red)", border: "1px solid rgba(224,34,26,0.4)" }}
                            >
                              −{fmt(manualDiscAmt)} · {DISCOUNT_REASON_LABELS[item.discount.reason]} <X size={10} />
                            </button>
                          )}
                          {/* Badge del AUMENTO de precio (2026-09-29): ámbar, removible. */}
                          {item.surcharge && lineSurAmt > 0 && (
                            <button
                              data-testid="line-surcharge-badge"
                              onClick={() => removeLineAdjustmentFrom(item.lineId)}
                              title={`Quitar aumento${item.surcharge.note ? ` · ${item.surcharge.note}` : ""}`}
                              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black"
                              style={{ background: "rgba(245,158,11,0.14)", color: "#F59E0B", border: "1px solid rgba(245,158,11,0.45)" }}
                            >
                              +{fmt(lineSurAmt)} · {SURCHARGE_REASON_LABELS[item.surcharge.reason]} <X size={10} />
                            </button>
                          )}
                          {/* Badge de promo automática: verde, no removible — ahora
                              convive con el descuento manual (stacking). Con
                              mix & match dice "(combinada)" cuando el pool tuvo
                              más de una línea. */}
                          {(lineCalc?.promoPart?.amount ?? 0) > 0 && (
                            <span
                              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black"
                              style={{ background: "rgba(16,185,129,0.12)", color: "#34d399", border: "1px solid rgba(16,185,129,0.4)" }}
                              title={`Promoción automática: ${lineCalc?.promoPart?.promoLabel ?? ""}`}
                            >
                              {/* qty_discount y special_price no regalan piezas (freeQty 0) — solo monto */}
                              {lineCalc?.promoPart?.promoLabel ?? "Promo"}{(promoPoolCounts[lineCalc?.promoPart?.promoId ?? -1] ?? 0) > 1 ? " (combinada)" : ""} ·{(lineCalc?.promoPart?.freeQty ?? 0) > 0 ? ` ${lineCalc?.promoPart?.freeQty} gratis` : ""} −{fmt(lineCalc?.promoPart?.amount ?? 0)}
                            </span>
                          )}
                          {/* Mix & match: esta línea CONTRIBUYE al pool de una
                              promo sin recibir el descuento (la pieza gratis
                              cayó en otra línea más barata). Sin este tag el
                              cajero no entendería por qué "su" 2x1 no se ve. */}
                          {lineCalc?.poolPromoId != null && (
                            <span
                              className="mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-black"
                              style={{ background: "rgba(16,185,129,0.06)", color: "rgba(52,211,153,0.75)", border: "1px dashed rgba(16,185,129,0.35)" }}
                              title="Esta pieza cuenta para armar la promoción; el descuento cayó en otra línea del carrito"
                            >
                              Cuenta para {lineCalc.poolLabel ?? "la promo"}
                            </span>
                          )}
                          {/* Promo vs precio socio (2026-09-30): no se suman — con
                              promo la línea va a precio normal aunque diga SOCIO. */}
                          {lineCalc?.promoRepriced && (
                            <p
                              data-testid="line-promo-repriced"
                              className="text-[10px] font-black uppercase tracking-widest mt-0.5"
                              style={{ color: TLO }}
                              title="La promoción no se suma al precio socio: la línea se cobra a precio normal con la promo"
                            >
                              Promo a precio normal
                            </p>
                          )}
                          {!item.isFromPreSale && item.isDamaged && (
                            <p className="text-[10px] font-black uppercase tracking-widest mt-0.5" style={{ color: TLO }}>
                              Precio base {activePriceLabel}
                            </p>
                          )}
                        </>
                      )}

                      {/* Aviso de stock bajo (solo venta regular, ≤5 unidades restantes en la tienda). */}
                      {item.sellingCatalogId == null && !item.isFromPreSale && !item.isDamaged && (() => {
                        const available = availableStockFor(item.product, activeMesa.id);
                        if (available === undefined) return null;
                        const remaining = available - item.quantity;
                        if (remaining < 0 || remaining > 5) return null;
                        const isOut = remaining === 0;
                        return (
                          <p
                            className={`text-[10px] font-black mt-0.5 ${isOut ? "text-[#E0221A]" : "text-amber-400"}`}
                            title={isOut ? "No queda más stock en esta tienda" : "Pocas unidades disponibles"}
                          >
                            {isOut ? "Sin más stock" : `Quedan ${remaining}`}
                          </p>
                        );
                      })()}

                      {item.isDamaged && (() => {
                        const { product: p, priceLevel } = item;
                        let base = p.price_a || 0;
                        if (priceLevel === "b" && p.price_b) base = p.price_b;
                        if (priceLevel === "c" && p.price_c) base = p.price_c;
                        const original = base * item.quantity;
                        const actual   = (item.damagedPrice ?? base) * item.quantity;
                        return original !== actual ? (
                          <p className="text-[9px] line-through" style={{ color: TLO }}>{fmt(original)}</p>
                        ) : null;
                      })()}
                      </div>

                      {/* Menú ⋮ de la línea (Joel 2026-07-30): Desc./Borrar dejan de
                          ocupar ancho fijo — un solo botón abre el dropdown. El punto
                          rojo avisa que la línea YA trae descuento sin abrir el menú. */}
                      {!item.preSaleItemDelivered && (
                        <div className="relative self-center shrink-0" data-rowmenu>
                          <button
                            onClick={() => setRowMenuLineId(prev => prev === item.lineId ? null : item.lineId)}
                            title={item.isFromPreSale
                              ? "Descuento (pieza dañada…) o quitarla si el cliente no se la lleva hoy: queda pendiente en el folio con su anticipo"
                              : "Opciones de esta línea (descuento o aumento / regalo / comentario / eliminar)"}
                            data-testid={`row-menu-btn-${item.lineId}`}
                            className={`relative inline-flex ${compactCart ? "h-10 w-10" : "h-[54px] w-12"} items-center justify-center rounded-2xl transition-colors`}
                            style={rowMenuLineId === item.lineId
                              ? { border: "1px solid rgba(224,34,26,0.45)", background: "rgba(224,34,26,0.14)", color: "var(--td-text-hi)" }
                              : { border: CARD_B, background: MUTED, color: TMD }}
                          >
                            <MoreVertical size={16} />
                            {(item.discount || item.surcharge || item.isGift) && (
                              <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full" style={{ background: item.isGift ? GIFT_COLOR : item.surcharge ? "#F59E0B" : "var(--td-red)" }} />
                            )}
                          </button>
                          {rowMenuLineId === item.lineId && (
                            <div
                              className="absolute right-0 top-full mt-1.5 z-50 min-w-[190px] rounded-2xl p-1.5 flex flex-col gap-1"
                              style={{ background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", boxShadow: "0 12px 32px rgba(0,0,0,0.45)" }}
                              data-testid={`row-menu-${item.lineId}`}
                            >
                              {canLineDiscount && (
                                <button
                                  onClick={() => { setRowMenuLineId(null); setDiscountModalLineId(item.lineId); }}
                                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[12px] font-black text-left transition-colors hover:bg-white/8"
                                  style={{ color: item.discount ? "var(--td-red)" : item.surcharge ? "#F59E0B" : "var(--td-text-hi)" }}
                                >
                                  <Tag size={14} />
                                  {item.discount ? "Editar descuento ✓" : item.surcharge ? "Editar aumento ✓" : item.isFromPreSale ? "Descuento" : "Descuento / aumento"}
                                </button>
                              )}
                              {canLineGift && (
                                <button
                                  onClick={() => { setRowMenuLineId(null); setGiftModalLineId(item.lineId); }}
                                  data-testid={`row-menu-gift-${item.lineId}`}
                                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[12px] font-black text-left transition-colors hover:bg-white/8"
                                  style={{ color: item.isGift ? GIFT_COLOR : "var(--td-text-hi)" }}
                                >
                                  <Gift size={14} />
                                  {item.isGift ? "Editar regalo ✓" : "Regalo"}
                                </button>
                              )}
                              {/* Solo en venta regular: las preventas no guardan sale_items. */}
                              {!activeMesa?.isPreventa && !item.isFromPreSale && item.sellingCatalogId == null && (
                                <button
                                  onClick={() => { setRowMenuLineId(null); setCommentModalLineId(item.lineId); }}
                                  data-testid={`row-menu-comment-${item.lineId}`}
                                  className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[12px] font-black text-left transition-colors hover:bg-white/8"
                                  style={{ color: item.comment ? "#60A5FA" : "var(--td-text-hi)" }}
                                >
                                  <MessageSquare size={14} />
                                  {item.comment ? "Editar comentario ✓" : "Comentario"}
                                </button>
                              )}
                              <button
                                onClick={() => { setRowMenuLineId(null); void removeFromCart(item.lineId); }}
                                className="flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-[12px] font-black text-left text-[#FF8A80] transition-colors hover:bg-[#E0221A]/16 hover:text-white"
                              >
                                <Trash2 size={14} />
                                {/* Partida de un folio: no se borra, solo no se entrega hoy. */}
                                {item.isFromPreSale ? "No se la lleva hoy" : "Eliminar"}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </Motion.div>
                    );
                  })()
                ))}
              </div>
            )}
          </div>

        </div>
        {/* ↑ cierra columna IZQUIERDA (cart). El antiguo footer 3-col se movió
            a la columna DERECHA como sidebar vertical sticky (estilo Square POS). */}

        {/* ══════════════════ SIDEBAR DERECHA (PANEL DE COBRO) ══════════════════
            Layout vertical apilado: Total → Cliente → Método → Efectivo → Cambio → Cobrar.
            Ancho fijo en desktop para que el cajero vea siempre el mismo footprint
            sin importar cuántos items entren al carrito. El área scrolleable interna
            asegura que el botón Cobrar y el cambio queden siempre visibles. */}
        <aside
          ref={tcRef}
          className={`flex-col ${isNarrow ? (payOpen ? "flex fixed inset-0 z-50 w-full" : "hidden") : "hidden md:flex md:shrink-0 md:w-[380px] lg:w-[450px] xl:w-[510px]"}`}
          style={{ background: "var(--td-panel-bg)", borderLeft: CARD_B }}
          aria-label="Panel de cobro"
        >
          {/* Header de la hoja (solo móvil): título + cerrar */}
          {isNarrow && payOpen && (
            <div className="flex items-center justify-between px-5 py-3 shrink-0" style={{ borderBottom: CARD_B }}>
              <span style={{ fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Cobro</span>
              <button onClick={() => setPayOpen(false)} className="w-9 h-9 rounded-xl flex items-center justify-center" style={{ background: "var(--td-card-bg)", border: CARD_B, color: "var(--td-text-md)" }} aria-label="Cerrar cobro">
                <X size={16} />
              </button>
            </div>
          )}
          {/* Contenedor scrolleable: contenido alineado al FONDO (justify-end)
              para que crezca de abajo hacia arriba. Cuando solo hay TOTAL, el
              espacio sobrante queda arriba; cuando se agrega cash input + cambio,
              el contenido empuja hacia arriba quedando siempre pegado al footer.
              Decisión Joel 2026-05-28: "que crezca de abajo para arriba". */}
          {/* ── TOTAL FIJO (Joel 2026-07-30: "no veo el total, se pierde") —
              vive FUERA del scroll: nada de lo de abajo lo puede empujar. ── */}
          <div className="shrink-0 px-5 pt-4 pb-3 flex flex-col gap-2" style={{ borderBottom: "1px solid var(--td-panel-border)" }}>
            {(discountAmt > 0 || surchargeAmt > 0 || (isCardPay && activeTerminal)) && (
              <div className="flex flex-col gap-0.5 pb-1" style={{ borderBottom: CARD_B }}>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>Subtotal</p>
                  <p className="text-sm font-black" style={{ color: TMD }}>{fmt(subtotal)}</p>
                </div>
                {discountAmt > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                      <Tag size={9} className="text-[#E0221A]" /> Descuentos
                    </p>
                    <p className="text-sm font-black text-emerald-500">-{fmt(discountAmt)}</p>
                  </div>
                )}
                {surchargeAmt > 0 && (
                  <div className="flex items-center justify-between gap-3">
                    <p className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                      <Tag size={9} className="text-[#F59E0B]" /> Aumentos
                    </p>
                    <p className="text-sm font-black" style={{ color: "#F59E0B" }}>+{fmt(surchargeAmt)}</p>
                  </div>
                )}
                {isCardPay && activeTerminal && isAdmin && (
                  <div className="flex items-center justify-between gap-3">
                    <button
                      onClick={() => openTerminalModal(isMixtoPay ? "Mixto" : "Tarjeta")}
                      className="flex items-center gap-1 text-[9px] font-black uppercase tracking-widest transition-colors"
                      style={{ color: TLO }}
                      title="Comisión interna — la tienda absorbe, no se cobra al cliente"
                    >
                      <Smartphone size={9} className="text-emerald-500" />
                      Comisión {activeTerminal.commission_percent}% <ChevronDown size={9} />
                    </button>
                    <p className="text-[10px] font-bold italic" style={{ color: TLO }}>
                      {fmt(commissionAmt)} interna
                    </p>
                  </div>
                )}
              </div>
            )}
            <div className="text-center">
              <p className="text-xs font-black uppercase tracking-widest" style={{ color: TMD }}>
                {activeMesa.loadedPreSaleOrderId ? "Total a Cobrar" : activeMesa.isPreventa ? "Total de la Venta" : "Total a Pagar"}
                {activeMesa.paymentMethod === "Dólares" && (
                  <span className="ml-2 text-emerald-500/80">· en USD</span>
                )}
              </p>
              {activeMesa.paymentMethod === "Dólares" ? (
                <>
                  <p className="text-4xl font-black text-emerald-400 leading-none mt-1 tabular-nums">
                    ${totalUSD.toFixed(2)} <span className="text-base font-black text-emerald-500/70 ml-1">USD</span>
                  </p>
                  <p className="text-xs font-black mt-1.5 tabular-nums" style={{ color: TLO }}>
                    {fmt(currentPayAmount)} MXN · TC {tc.toFixed(2)}
                  </p>
                </>
              ) : (
                <p className="text-4xl font-black leading-none mt-1 tabular-nums" style={{ color: THI }}>{fmt(currentPayAmount)}</p>
              )}
            </div>
          </div>

          {/* OJO: NO usar justify-end aquí — con contenido más alto que el
              contenedor, flexbox desborda por ARRIBA donde el scroll no llega
              (la fila "Pesos recibidos" quedaba cortada e inalcanzable). El
              alineado-al-fondo lo da el mt-auto del primer hijo. */}
          <div className="flex-1 flex flex-col gap-3 overflow-y-auto no-scrollbar px-5 py-4">

              {/* ── Sección 1: Resumen monetario (el Total vive en el header fijo) ──
                  mt-auto = contenido alineado al fondo cuando sobra espacio,
                  scrolleable normal cuando falta. */}
              <div className="mt-auto flex flex-col gap-4">

                {/* (Subtotal/Descuentos y el TOTAL viven ahora en el header FIJO
                    del sidebar, fuera de este scroll — Joel 2026-07-30.) */}

                {/* Bloque cliente movido a su propia columna del footer cuando hay
                    cliente asignado — más legible y deja espacio para el total. */}

                {/* New preventa: anticipo + saldo */}
                {!activeMesa.loadedPreSaleOrderId && activeMesa.isPreventa && activeMesa.items.length > 0 && (
                  <div className="flex flex-col gap-0.5 pt-1" style={{ borderTop: CARD_B }}>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[9px] font-black uppercase tracking-widest text-amber-500/70">
                        Anticipo{activeMesa.items.length > 1 ? ` (${activeMesa.items.length})` : ""}
                      </p>
                      <div className="flex items-center gap-1 bg-amber-500/10 border border-amber-500/20 rounded-md px-1.5 py-0.5">
                        <span className="text-amber-400 font-black text-xs">$</span>
                        <span className="text-amber-400 font-black text-sm">{totalDeposit.toLocaleString("es-MX")}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: TLO }}>Saldo</p>
                      <p className={`text-sm font-black ${(totalBeforeComm - totalDeposit) > 0 ? "text-red-400" : "text-green-400"}`}>
                        {fmt(Math.max(0, totalBeforeComm - totalDeposit))}
                      </p>
                    </div>
                  </div>
                )}

                {/* Loaded preventa breakdown */}
                {activeMesa.loadedPreSaleOrderId && (
                  <div className="flex flex-col gap-0.5 pt-1" style={{ borderTop: CARD_B }}>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[9px] font-black text-amber-400 uppercase tracking-widest flex items-center gap-1">
                        {/* Lo que falta de las piezas del folio que se entregan hoy. */}
                        <PackageCheck size={9} /> Por cobrar del folio
                      </p>
                      <p className="text-sm font-black text-amber-400">{fmt(activeMesa.depositAmount || 0)}</p>
                    </div>
                    {newRegularSubtotal > 0 && (
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: TMD }}>+ Items</p>
                        <p className="text-sm font-black" style={{ color: TMD }}>{fmt(newRegularSubtotal)}</p>
                      </div>
                    )}
                    {/* Preventa nueva en la misma mesa: hoy solo se cobra su anticipo. */}
                    {newCatalogDeposit > 0 && (
                      <div className="flex items-center justify-between gap-3" data-testid="loaded-folio-new-deposit">
                        <p className="text-[9px] font-black uppercase tracking-widest" style={{ color: TMD }}>+ Anticipo preventa nueva</p>
                        <p className="text-sm font-black" style={{ color: TMD }}>{fmt(newCatalogDeposit)}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* USD conversion — deshabilitado, solo se usa como flag de método */}
                {/* {activeMesa.paymentMethod === "Dólares" && (
                  <div
                    className="flex items-center justify-between gap-3 cursor-pointer group pt-0.5"
                    onClick={() => { setTcDraft(tc.toString()); setShowTc(true); }}
                  >
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/30 group-hover:text-white/50 transition-colors flex items-center gap-1">
                      TC: {tc.toFixed(2)} <Settings2 size={8} />
                    </p>
                    <p className="text-lg font-black text-emerald-500 group-hover:text-emerald-400 transition-colors">{fmtUSD(totalUSD)}</p>
                  </div>
                )} */}

              {/* Banner de bloqueo: la pieza que mata la confusión. NO es
                  descartable a propósito — el customerLimitWarning lleva X
                  porque es un evento pasado; esto es una condición VIVA, y si
                  el cajero la cierra vuelve el botón gris y mudo de antes. */}
              {payBlocked && (() => {
                const metodo = activeMesa.paymentMethod;
                const b = blockedItems[0]!;
                // Carrito mixto: ningún método sirve para todos. Es el caso en
                // que la Caja quedaba completamente muerta y sin un mensaje.
                const mixto = ["Efectivo", "Tarjeta"].every(m =>
                  activeMesa.items.some(i => !itemAcceptsMethod(i, m as PaymentMethod))
                );
                const texto = mixto
                  ? "Este carrito tiene artículos de solo efectivo y de solo tarjeta juntos. No hay un método que sirva para los dos — separa la venta en dos cajas."
                  : b.motivo === "promo"
                    ? `La promo "${b.promo ?? "de este artículo"}" de "${b.nombre}" es solo ${metodo === "Tarjeta" ? "en efectivo" : "con tarjeta"}. Cobra así, cobra sin la promo, o quita el artículo.`
                    : `"${b.nombre}" no se cobra con ${metodo}. Cambia el método abajo, sepáralo a otra caja o quítalo.`;
                const extra = blockedItems.length - 1;
                return (
                  <div style={{ display: "flex", alignItems: "flex-start", gap: 8, padding: "10px 12px", marginBottom: 8,
                      borderRadius: 12, background: "rgba(220,38,38,0.12)", border: "1px solid rgba(220,38,38,0.40)" }}>
                    <AlertTriangle size={15} style={{ color: "#DC2626", flexShrink: 0, marginTop: 1 }} />
                    <p style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: "#DC2626", lineHeight: 1.35 }}>
                      {texto}
                      {extra > 0 && !mixto ? ` (y ${extra} artículo${extra === 1 ? "" : "s"} más)` : ""}
                    </p>
                  </div>
                );
              })()}

              {/* Botón split: mover los artículos conflictivos a otra caja.
                  Se muestra SIEMPRE que haya bloqueo y algo movible — antes se
                  escondía justo en el caso peor (carrito 100% incompatible),
                  dejando al cajero sin salida visible. */}
              {(() => {
                // Solo cuentan items movibles (no isFromPreSale — esos están
                // atados al folio cargado y no se pueden mover sin romper el link).
                const movable = activeMesa.items.filter(i => !i.isFromPreSale);
                const incompatibleCount = movable.filter(i => !itemAcceptsMethod(i, activeMesa.paymentMethod)).length;
                if (incompatibleCount === 0) return null;
                return (
                  <button
                    type="button"
                    onClick={splitToOtherMesa}
                    className="w-full mb-2 flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-colors"
                    style={{
                      background: 'rgba(245,158,11,0.10)',
                      border: '1px solid rgba(245,158,11,0.35)',
                      color: '#fbbf24',
                    }}
                    title={`Mover los ${incompatibleCount} artículo(s) que no aceptan ${activeMesa.paymentMethod} a otra caja con su método correcto`}
                  >
                    <ArrowLeftRight size={12} />
                    Mover {incompatibleCount} artículo{incompatibleCount === 1 ? '' : 's'} a otra caja
                  </button>
                );
              })()}

              {/* Payment dropdown movido al final del sidebar — ahora vive en
                  la fila final junto al botón COBRAR (4/8). Decisión Joel
                  2026-05-28: el botón rojo glow grande arriba "hacía ruido"
                  visualmente con el Total / Cliente. */}
              {/* fin Sección 1: Resumen monetario */}
              </div>

              {/* Aviso persistente de LÍMITE POR CLIENTE — visible aunque la
                  asignación se haya rechazado (no solo el toast). Se limpia al
                  cambiar de cliente o en el próximo intento. */}
              {customerLimitWarning && (
                <div
                  style={{
                    display: "flex", alignItems: "flex-start", gap: 8,
                    padding: "10px 12px", borderRadius: 12,
                    background: "rgba(220,38,38,0.12)",
                    border: "1px solid rgba(220,38,38,0.40)",
                  }}
                >
                  <AlertTriangle size={15} style={{ color: "#DC2626", flexShrink: 0, marginTop: 1 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: "#DC2626", lineHeight: 1.35 }}>
                      {customerLimitWarning}
                    </p>
                  </div>
                  <button
                    onClick={() => setCustomerLimitWarning(null)}
                    style={{ background: "none", border: "none", cursor: "pointer", color: "#DC2626", padding: 2, flexShrink: 0 }}
                    aria-label="Cerrar aviso"
                  >
                    <X size={13} />
                  </button>
                </div>
              )}

              {/* ── Sección 2: Cliente asignado (solo visible cuando hay cliente) ──
                  Separador horizontal sutil para marcar el cambio de sección. */}
              {hasAssignedCustomer && (
                <>
                  <div className="h-px w-full" style={{ background: "var(--td-divider)" }} />
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2">
                      <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
                        <User size={18} className="text-emerald-400" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-black uppercase tracking-widest text-emerald-500/90">
                          Cliente
                        </p>
                        <p className="text-lg font-black truncate leading-tight" style={{ color: THI }} title={activeMesa.customerName ?? ""}>
                          {activeMesa.customerName}
                        </p>
                        {activeMesa?.customerIsSocio && !activeMesa?.isPreventa && (() => {
                          // 3 estados: socio inactivo (rojo; dice si lleva precio Socio a
                          // mano), tarjeta (gris, la tienda absorbe comisión), activo (ámbar).
                          const { tone, label } = socioBadge({
                            eligible: !!activeMesa?.customerSocioEligible,
                            isTarjeta: methodForcesNormalPrice(activeMesa?.paymentMethod),
                            hasManualSocio: activeMesa.items.some(i =>
                              i.priceLevel === "b" && !i.isFromPreSale && i.sellingCatalogId == null && !i.isGift),
                          });
                          const style = tone === "inactive"
                            ? { background: "rgba(239,68,68,0.14)", border: "1px solid rgba(239,68,68,0.4)", color: "#F87171" }
                            : tone === "card"
                              ? { background: "rgba(148,163,184,0.12)", border: "1px solid rgba(148,163,184,0.3)", color: "#94A3B8" }
                              : { background: "rgba(245,158,11,0.14)", border: "1px solid rgba(245,158,11,0.4)", color: "#F59E0B" };
                          return (
                            <span
                              className="inline-flex items-center w-fit mt-1 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-widest"
                              style={style}
                            >
                              {label}
                            </span>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="flex flex-col gap-1 mt-1.5 pl-9">
                      {activeMesa.customerPhone && (
                        <div className="flex items-center gap-1.5 text-[10px] font-bold truncate" style={{ color: TMD }} title={activeMesa.customerPhone}>
                          <Phone size={10} style={{ color: TLO }} className="flex-shrink-0" />
                          <span className="truncate">{activeMesa.customerPhone}</span>
                        </div>
                      )}
                      {activeMesa.customerEmail && (
                        <div className="flex items-center gap-1.5 text-[10px] font-bold truncate" style={{ color: TMD }} title={activeMesa.customerEmail}>
                          <Mail size={10} style={{ color: TLO }} className="flex-shrink-0" />
                          <span className="truncate">{activeMesa.customerEmail}</span>
                        </div>
                      )}
                      {(() => {
                        // Código TAD del socio Tadaima (si existe)
                        const ext = localCustomersUi.find(c => c.id === String(activeMesa.customerId))?.external_member_id;
                        return ext ? (
                          <div className="flex items-center gap-1.5 text-[10px] font-black text-amber-400/80 truncate" title={ext}>
                            <Bookmark size={10} className="text-amber-400/60 flex-shrink-0" />
                            <span className="truncate">{ext}</span>
                          </div>
                        ) : null;
                      })()}
                    </div>

                    {/* Acciones del cliente: Cambiar + Quitar. Bloqueadas en
                        folio cargado (loadedPreSaleOrderId) porque rompería el
                        link con `pre_sale_orders.customer_id` del backend. */}
                    {!activeMesa.loadedPreSaleOrderId && (
                      <div className="flex items-center gap-1.5 mt-2 pl-9">
                        <button
                          type="button"
                          onClick={() => {
                            // Limpia el cliente actual y abre el popup en modo
                            // manual para buscar/asignar otro. Sin esto el
                            // customerSearch quedaba con el nombre viejo y daba
                            // sensación de "no se puede cambiar".
                            clearCustomer();
                            setAssignCustomerPopup({
                              mode: 'manual',
                              candidate: null,
                              search: "",
                              searching: false,
                              searchResults: { locales: [], externos: [] },
                              assigning: false,
                              createForm: { open: false, name: "", phone: "", email: "", saving: false },
                            });
                          }}
                          className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors hover:bg-emerald-500/15"
                          style={{ color: "#10b981", border: "1px solid rgba(16,185,129,0.40)", background: "rgba(16,185,129,0.08)" }}
                          title="Cambiar a otro cliente"
                        >
                          <RefreshCw size={13} className="text-emerald-500" />
                          Cambiar
                        </button>
                        <button
                          type="button"
                          onClick={clearCustomer}
                          className="flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors hover:bg-red-500/15"
                          style={{ color: "#ef4444", border: "1px solid rgba(239,68,68,0.40)", background: "rgba(239,68,68,0.08)" }}
                          title="Quitar cliente de esta venta"
                        >
                          <Trash2 size={13} className="text-red-500" />
                          Quitar
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              <div className="h-px w-full" style={{ background: "var(--td-divider)" }} />

              {/* ── Sección 3: Cobro (Efectivo/Tarjeta) + botón COBRAR ──
                  Antes era una columna `flex-1 pl-4` lado a lado del total; ahora
                  va apilada debajo del bloque anterior y ocupa todo el ancho del sidebar.
                  La fila interna `flex gap-2` se mantiene por si en el futuro
                  reaparece el folio buscador a la derecha. */}
              <div className={`flex flex-col gap-3 transition-opacity duration-200 ${activeMesa.items.length === 0 ? "opacity-30 pointer-events-none" : ""}`}>

                {/* Row: cash input. (Antes podía haber un folio searcher al lado.) */}
                <div className="flex gap-2">

                  {/* Cash input — solo para Efectivo. "Dólares" como método se eliminó.
                      Ahora vive como input secundario opcional dentro de Efectivo: el
                      cajero puede declarar USD físicos recibidos → suma como MXN al
                      total (vía TC) para calcular el faltante o cambio. */}
                  {(activeMesa.paymentMethod === "Efectivo" || isMixtoPay) && (() => {
                    // Los dólares viven en la CALCULADORA (UsdCalculatorModal,
                    // pedido Joel 2026-07-24): aquí solo se escriben APLICADOS
                    // (el modal es la simulación). Se acabaron el toggle de
                    // moneda, los presets USD y el panel ámbar inline — el panel
                    // de cobro amontonaba letra chica que confundía al cajero.
                    // Mixto reutiliza TODO este bloque: solo cambia el objetivo
                    // del cambio/falta (la porción efectivo, no el total) y se
                    // agrega el input de transferencia arriba. Sin dólares.
                    const isMixto       = isMixtoPay;
                    // Mixto sin efectivo (Tarjeta + Transferencia): no hay pesos que recibir.
                    const showCash      = !isMixto || mixHasCash(mixPair);
                    const cashTarget    = isMixto ? mixParts.Efectivo : currentPayAmount;
                    const capturedName  = capturedMethodOf(mixPair);
                    const restName      = restMethodOf(mixPair);
                    const receivedMxn   = parseFloat(cashReceived)    || 0;
                    const appliedUsd    = !isMixto && usdApplied ? (parseFloat(cashReceivedUsd) || 0) : 0;
                    const usdAsMxn      = appliedUsd * tc;
                    const totalReceived = receivedMxn + usdAsMxn;
                    const cambio        = totalReceived - cashTarget;
                    const faltaCubrir   = Math.max(0, cashTarget - totalReceived);
                    // Equivalente en USD (chiquito, bajo el número MXN grande).
                    const cambioUsd = tc > 0 && cambio > 0      ? cambio / tc      : 0;
                    const faltaUsd  = tc > 0 && faltaCubrir > 0 ? faltaCubrir / tc : 0;

                    return (
                      <div className="flex flex-col gap-2 flex-1 min-w-0">

                        {/* ── MIXTO — el cajero elige los dos métodos (cualquier par
                            desde 2026-11-28) y captura UN monto: la tarjeta si va
                            en el par, si no la transferencia. El otro es el resto. */}
                        {isMixto && (
                          <div className="flex flex-col gap-2">
                            <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Métodos del pago Mixto">
                              {MIX_PAIRS.map(p => {
                                const on = sameMixPair(p, mixPair);
                                return (
                                  <button
                                    key={mixPairLabel(p)}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    data-testid={`mixto-pair-${p[0]}-${p[1]}`}
                                    onClick={() => setMixPair(p)}
                                    className="rounded-xl px-1.5 py-2 text-[10px] font-black uppercase tracking-wide leading-tight transition-colors"
                                    style={{
                                      background: on ? "rgba(224,34,26,0.14)" : "var(--td-card-bg)",
                                      border: `1px solid ${on ? "rgba(224,34,26,0.55)" : "var(--td-card-border)"}`,
                                      color: on ? "var(--td-text-hi)" : "var(--td-text-md)",
                                    }}
                                  >{p[0]}<br />+ {p[1]}</button>
                                );
                              })}
                            </div>
                            {mixHasCard(mixPair) && (
                              <button
                                type="button"
                                onClick={() => openTerminalModal("Mixto")}
                                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-[11px] font-black uppercase tracking-wider transition-colors ${activeTerminal ? "" : "animate-pulse"}`}
                                style={{
                                  background: "var(--td-card-bg)",
                                  border: `1px solid ${activeTerminal ? "var(--td-card-border)" : "rgba(255,170,0,0.55)"}`,
                                  color: activeTerminal ? "var(--td-text-md)" : "#FFAA00",
                                }}
                              >
                                <span className="flex items-center gap-1.5"><Smartphone size={12} /> {activeTerminal ? `Terminal: ${activeTerminal.name}` : "Elegir terminal"}</span>
                                <ChevronDown size={10} className="opacity-60" />
                              </button>
                            )}
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                                {capturedName === "Tarjeta" ? "Con tarjeta" : "Transferencia"}
                              </span>
                              {mixedSplit.valid && (
                                <span className="text-[12px] font-black uppercase tracking-wider text-emerald-400 tabular-nums">
                                  {restName}: {fmt(mixedSplit.rest)}
                                </span>
                              )}
                            </div>
                            <div className="relative">
                              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-xl pointer-events-none" style={{ color: "var(--td-placeholder)" }}>$</span>
                              <input
                                type="number" min="0" step="0.01"
                                value={transferAmount}
                                onChange={e => { setTransferAmount(e.target.value); transferTypedRef.current = true; }}
                                placeholder="0.00"
                                data-testid="mixto-transfer-input"
                                aria-label={capturedName === "Tarjeta" ? "Monto con tarjeta" : "Monto por transferencia"}
                                className="w-full text-center rounded-xl py-2 pl-10 pr-4 text-2xl font-black focus:outline-none transition-all tabular-nums"
                                style={{ background: "var(--td-input-bg)", border: "2px solid var(--td-input-border)", color: "var(--td-input-text)" }}
                                onFocus={e => { e.currentTarget.style.borderColor = "rgba(16,185,129,0.55)"; }}
                                onBlur={e => {
                                  e.currentTarget.style.borderColor = "var(--td-input-border)";
                                  if (transferTypedRef.current) {
                                    transferTypedRef.current = false;
                                    const v = parseFloat(e.currentTarget.value) || 0;
                                    if (v > 0) pushPayLog(`${capturedName} $${v.toLocaleString("es-MX")}`, "info");
                                  }
                                }}
                              />
                            </div>
                            {mixedSplit.reason === "empty" && (
                              <p className="text-[11px] font-bold" style={{ color: TLO }}>
                                {capturedName === "Tarjeta"
                                  ? `Captura cuánto pasa con tarjeta — el resto se cobra en ${restName.toLowerCase()}.`
                                  : "Captura cuánto transfirió el cliente — el resto se cobra en efectivo."}
                              </p>
                            )}
                            {!mixedSplit.valid && mixedSplit.reason !== "empty" && (
                              <p className="text-[11px] font-bold text-red-400">
                                {mixedSplit.reason === "exceeds"
                                  ? `Debe ser menor al total — si todo es con ${capturedName.toLowerCase()}, usa ese método.`
                                  : "El monto debe ser mayor a $0."}
                              </p>
                            )}
                          </div>
                        )}

                        {/* ── PESOS — el único input inline. Los dólares se
                            atienden en la CALCULADORA (botón de al lado). */}
                        {showCash && (
                        <div className="flex flex-col gap-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest" style={{ color: TLO }}>
                                Pesos recibidos
                              </span>
                              {/* Abre la calculadora de dólares — grande y notorio:
                                  es LA puerta al flujo USD (no hay más toggles).
                                  Oculto en Mixto: el split no admite dólares. */}
                              {!isMixto && (
                              <div className="flex items-center gap-2">
                                {/* Preview del total en dólares (pedido Joel 2026-10-02):
                                    el cajero se lo dice al cliente sin abrir la calculadora. */}
                                {tc > 0 && currentPayAmount > 0 && (
                                  <span
                                    data-testid="usd-total-preview"
                                    className="text-[14px] font-black tabular-nums whitespace-nowrap"
                                    style={{ color: '#34d399' }}
                                    title={`Total en dólares (TC $${tc.toFixed(2)})`}
                                  >
                                    ≈ US${(currentPayAmount / tc).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setUsdCalcOpen(true)}
                                  data-testid="usd-calc-open"
                                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[12px] font-black uppercase tracking-wider transition-colors"
                                  style={{ background: 'rgba(16,185,129,0.14)', border: '1px solid rgba(16,185,129,0.45)', color: '#34d399' }}
                                  title={`Calculadora de dólares (TC $${tc.toFixed(2)})`}
                                >$ Dólares</button>
                              </div>
                              )}
                            </div>
                            {/* (Los dólares ya ingresados y el faltante se ven en el
                                resumen de cobro de abajo — evita mostrar "faltan" 2 veces.) */}
                            <div className="relative">
                              <span className="absolute left-4 top-1/2 -translate-y-1/2 font-black text-2xl pointer-events-none" style={{ color: "var(--td-placeholder)" }}>$</span>
                              {/* Sin autoFocus (bug prueba real 2026-09-28): agarraba el
                                  cursor al abrir Caja y el Enter del lector cobraba la
                                  venta. El cursor vive en el campo de código. */}
                              <input
                                ref={cashInputRef}
                                type="number" min="0" step="0.01"
                                value={cashReceived}
                                onChange={e => { setCashReceived(e.target.value); cashTypedRef.current = true; }}
                                onKeyDown={e => {
                                  if (e.key !== "Enter") {
                                    trackCashKey(e.key);
                                    return;
                                  }
                                  // El lector ya tomó este Enter (escaneo detectado).
                                  if (e.nativeEvent.defaultPrevented) return;
                                  const typed = cashKeysRef.current.keys;
                                  cashKeysRef.current = { keys: "", at: 0 };
                                  // Un código escaneado aquí NO cobra: se agrega el producto.
                                  if (classifyCashEnter(typed, cashReceived) === "scan") {
                                    e.preventDefault();
                                    const code = typed.trim().length >= 4 ? typed.trim() : cashReceived.trim();
                                    setCashReceived("");
                                    cashTypedRef.current = false;
                                    void handleScannedCode(code);
                                    focusCodeInput();
                                    return;
                                  }
                                  if (isMixto && !mixedSplit.valid) return;
                                  if (totalReceived >= cashTarget || (cashReceived === "" && appliedUsd === 0)) void handleCheckout();
                                }}
                                placeholder="0.00"
                                className="w-full text-center rounded-xl py-2.5 pl-10 pr-4 text-4xl font-black focus:outline-none transition-all tabular-nums"
                                style={{ background: "var(--td-input-bg)", border: "2px solid var(--td-input-border)", color: "var(--td-input-text)" }}
                                onFocus={e => { e.currentTarget.style.borderColor = "rgba(224,34,26,0.55)"; }}
                                onBlur={e  => {
                                  e.currentTarget.style.borderColor = "var(--td-input-border)";
                                  // Log de pagos: registra lo TECLEADO al salir del campo
                                  // (los presets se loguean solos). Capturas consecutivas
                                  // se reemplazan — corregir el número no spamea.
                                  if (cashTypedRef.current) {
                                    cashTypedRef.current = false;
                                    const v = parseFloat(e.currentTarget.value) || 0;
                                    if (v > 0) pushPayLog(`Capturado $${v.toLocaleString("es-MX")}`, "mxn-input");
                                  }
                                }}
                              />
                            </div>
                            {/* Presets pesos — billetes MX (20…1000), 3×2 COMPACTO
                                (h-14). Eran aspect-square y al ensanchar el sidebar
                                crecieron a ~155px c/u empujando el Total fuera de
                                vista (Joel 2026-07-30: "se amontona, no veo el
                                total"). 56px sigue siendo dedo-amigable y el número
                                sigue grande; el "MXN" por botón era ruido (el título
                                de la sección ya dice PESOS). */}
                            <div className="grid grid-cols-3 gap-2">
                              {[20, 50, 100, 200, 500, 1000].map(amt => (
                                <button
                                  key={amt}
                                  onClick={() => {
                                    setCashReceived(prev => ((parseFloat(prev) || 0) + amt).toString());
                                    pushPayLog(`Billete +$${amt}`, "mxn", amt);
                                  }}
                                  className="h-12 rounded-2xl font-black text-2xl transition-all tabular-nums flex items-center justify-center"
                                  style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: "var(--td-text-hi)" }}
                                  onMouseEnter={e => { e.currentTarget.style.background = "var(--td-hover-bg)"; }}
                                  onMouseLeave={e => { e.currentTarget.style.background = "var(--td-card-bg)"; }}
                                >
                                  ${amt}
                                </button>
                              ))}
                            </div>
                        </div>

                        )}

                        {/* (El chip verde "US$X recibidos" se fusionó al desglose del
                            RECIBIDO — Joel 2026-07-30: los dólares salían 3 veces.
                            Editar/Quitar viven ahora en esa línea.) */}

                        {/* ── RESUMEN DE COBRO — siempre visible mientras haya algo
                            que cobrar. El cajero ve de un vistazo cuánto es el
                            total, cuánto lleva recibido (desglosado pesos/dólares)
                            y, grande, cuánto FALTA (rojo) o de CAMBIO (verde). Sirve
                            igual en la vista de pesos que en la de dólares.
                            En Mixto solo aparece con split válido (el objetivo
                            del cambio es la porción efectivo). ──── */}
                        {showCash && (isMixto ? mixedSplit.valid : currentPayAmount > 0) && (
                          <div
                            className={`rounded-xl px-4 py-3 flex flex-col gap-2 border-2 ${cambio >= 0 ? "bg-emerald-500/12 border-emerald-500/35" : "bg-red-500/12 border-red-500/35"}`}
                          >
                            {/* Recibido (con desglose pesos + dólares cuando hubo USD).
                                El total NO se repite aquí: ya está arriba, grande, como
                                "Total a pagar" (Joel 2026-06-29). */}
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-black uppercase tracking-widest" style={{ color: TLO }}>Recibido</span>
                              <span className="text-base font-black tabular-nums" style={{ color: "var(--td-text-hi)" }}>{fmtMXN(totalReceived)}</span>
                            </div>
                            {appliedUsd > 0 && (
                              <div className="flex flex-col gap-1 pl-1 -mt-1">
                                {receivedMxn > 0 && (
                                  <div className="flex items-center justify-between text-[11px] font-bold" style={{ color: TLO }}>
                                    <span>· Pesos</span><span className="tabular-nums">{fmtMXN(receivedMxn)}</span>
                                  </div>
                                )}
                                {/* ÚNICA mención de los dólares aplicados (el chip
                                    verde se fusionó aquí): monto + TC + Editar/Quitar. */}
                                <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-400">
                                  <span className="min-w-0 truncate">
                                    · Dólares US${appliedUsd.toFixed(2)}
                                    <span className="opacity-60"> (TC {tc.toFixed(2)})</span>
                                  </span>
                                  <span className="flex items-center gap-1.5 shrink-0">
                                    <span className="tabular-nums">≈ {fmt(usdAsMxn)}</span>
                                    <button
                                      type="button"
                                      onClick={() => setUsdCalcOpen(true)}
                                      className="px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider"
                                      style={{ background: 'var(--td-card-bg)', border: '1px solid var(--td-card-border)', color: 'var(--td-text-hi)', cursor: 'pointer' }}
                                    >Editar</button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const prevUsd = parseFloat(cashReceivedUsd) || 0;
                                        setCashReceivedUsd(""); setUsdApplied(false);
                                        if (prevUsd > 0) pushPayLog(`Se quitaron los dólares (eran US$${prevUsd.toLocaleString("en-US")})`, "usd");
                                      }}
                                      className="px-2 py-1 rounded-lg text-[9px] font-black uppercase tracking-wider"
                                      style={{ background: 'rgba(224,34,26,0.10)', border: '1px solid rgba(224,34,26,0.4)', color: 'var(--td-red)', cursor: 'pointer' }}
                                    >Quitar</button>
                                  </span>
                                </div>
                              </div>
                            )}

                            {/* FALTA / CAMBIO — renglón grande, SIEMPRE en MXN (se
                                acabó el número que cambiaba de moneda según un toggle
                                que el cajero no recordaba haber tocado); el
                                equivalente USD va chiquito debajo cuando hay dólares. */}
                            <div className="flex items-center justify-between pt-2 mt-0.5" style={{ borderTop: "1px solid var(--td-card-border)" }}>
                              <span className={`text-xs font-black uppercase tracking-widest ${cambio >= 0 ? "text-emerald-400/90" : "text-red-400/90"}`}>
                                {cambio >= 0 ? "Cambio" : "Falta"}
                              </span>
                              <div className="text-right">
                                <p className={`text-3xl font-black leading-none tabular-nums ${cambio >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                                  {fmtMXN(cambio >= 0 ? cambio : faltaCubrir)}
                                </p>
                                {appliedUsd > 0 && (cambio >= 0 ? cambioUsd : faltaUsd) > 0 && (
                                  <p className={`text-[11px] font-bold mt-1 tabular-nums ${cambio >= 0 ? "text-emerald-400/70" : "text-red-400/70"}`}>
                                    ≈ US${(cambio >= 0 ? cambioUsd : faltaUsd).toFixed(2)}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Buscar preventa: comentado. El folio se carga via scanner (códigos
                      PREV-N) o desde el modal Preventas → tab Apartadas. Mantenemos el
                      state folioInput por si se reactiva más adelante. */}
                  {/* <div className="flex flex-col gap-1 flex-1">
                    <p className="text-[9px] font-black uppercase tracking-widest text-white/30">Buscar preventa</p>
                    <input type="text" value={folioInput} onChange={e => setFolioInput(e.target.value)} ... />
                    <button onClick={() => { void searchByFolio(folioInput); }}>Buscar</button>
                  </div> */}
                </div>

                {/* Histórico de pagos de ESTA venta — pegado abajo del detalle
                    del cobro (Joel 2026-07-30, 2ª iteración: dejó de flotar
                    sobre el carrito al ensancharse el panel). Por mesa; se
                    limpia al cobrar. Visible con cualquier método de pago. */}
                {(activeMesa?.items.length ?? 0) > 0 && (
                  <PayLogPanel
                    entries={activeMesa?.payLog ?? []}
                    visible={payLogVisible}
                    onToggle={togglePayLog}
                    onDelete={handleDeletePayEntry}
                  />
                )}

              </div>
              {/* ↑ cierra Sección 3 interna (solo cash input + presets).
                  La fila Efectivo + Cobrar baja al FOOTER STICKY del sidebar
                  (sibling del scroll wrapper) para no scrollear con el resto. */}
            </div>
            {/* ↑ cierra el SCROLL WRAPPER del sidebar */}

            {/* ── FOOTER STICKY: Método (4/12) + Cobrar (8/12) ────────────────
                Pinned al fondo del sidebar. `shrink-0` para no comprimirse
                cuando el scroll wrapper de arriba ocupa todo el flex-1.
                Joel 2026-05-28: "baja esa parte al footer" — Efectivo + Cobrar
                siempre visibles, no requieren scroll del cajero. */}
            <div
              className={`shrink-0 px-5 py-4 transition-opacity duration-200 ${activeMesa.items.length === 0 ? "opacity-30 pointer-events-none" : ""}`}
              style={{ borderTop: "1px solid var(--td-panel-border)", background: "var(--td-panel-bg)" }}
            >
              <div className="grid grid-cols-12 gap-2">

                  {/* Método de pago — col-span-4. Dropdown sutil (border-only,
                      sin glow) para que Cobrar siga siendo el CTA dominante. */}
                  <div className="col-span-4 relative" ref={paymentMenuRef}>
                    {(() => {
                      const active = activeMesa.paymentMethod;
                      const allOptions: PaymentMethod[] = ["Efectivo", "Tarjeta", "Transferencia", "Mixto"];
                      // Icono por método (Joel 2026-06-12): se distingue de un
                      // vistazo si el cobro es con tarjeta o efectivo.
                      const methodIcon = (pm: PaymentMethod, cls: string, big = false) => {
                        const sz = big ? 17 : 13;
                        if (pm === "Tarjeta") return <CreditCard size={sz} className={cls} />;
                        if (pm === "Transferencia") return <ArrowLeftRight size={sz} className={cls} />;
                        if (pm === "Mixto") return <Split size={sz} className={cls} />;
                        if (pm === "Dólares") return <DollarSign size={sz} className={cls} />;
                        return <Banknote size={sz} className={cls} />;
                      };
                      const renderLabel = (pm: PaymentMethod, isActive: boolean, big = false) => (
                        <div className={`flex items-center justify-center gap-1.5 font-black uppercase tracking-widest leading-none shrink-0 transition-all duration-150 ${big ? 'text-[13px] gap-2' : 'text-[11px]'}`}>
                          {methodIcon(pm, isActive ? 'text-white' : 'text-[#E0221A]', big)}
                          {pm}
                        </div>
                      );
                      return (
                        <>
                          <div className="flex w-full h-[52px] rounded-2xl overflow-hidden" style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: "var(--td-text-hi)" }}>
                            <button
                              onClick={() => setPaymentMenuOpen(o => !o)}
                              className="relative flex-1 min-w-0 flex items-center justify-center gap-1.5 transition-colors"
                              onMouseEnter={e => { e.currentTarget.style.background = "var(--td-hover-bg)"; }}
                              onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                              {...(active === favoritePayment?.method ? { title: `${active} es tu método favorito` } : {})}
                            >
                              {/* Insignia de favorito en la esquina: no le quita ancho al label. */}
                              {active === favoritePayment?.method && (
                                <span
                                  aria-hidden
                                  className="absolute top-1 right-1 w-3 h-3 rounded-full flex items-center justify-center"
                                  style={{ background: "var(--td-red)" }}
                                >
                                  <Check size={8} strokeWidth={4} className="text-white" />
                                </span>
                              )}
                              {renderLabel(active, false)}
                              {/* Menú abre HACIA ARRIBA porque vive al fondo del sidebar.
                                  Chevron: cerrado = ↑ (apunta hacia arriba indicando
                                  "abre arriba"), abierto = ↓ (apunta abajo indicando
                                  "colapsar abajo"). */}
                              <ChevronUp size={11} className={`opacity-50 transition-transform ${paymentMenuOpen ? 'rotate-180' : ''}`} />
                            </button>
                            {/* Ajuste del tipo de cambio de ESTA caja (solo esta pantalla; la
                                referencia global la pone el admin en Configuración). Desde
                                2026-10-01 también el cajero, no solo el admin. */}
                            {active === "Efectivo" && (
                              <button
                                onClick={() => { setTcDraft(tc.toString()); setShowTc(!showTc); }}
                                className="w-9 border-l flex items-center justify-center transition-colors"
                                style={{ borderColor: "var(--td-card-border)", color: "var(--td-text-md)" }}
                                onMouseEnter={e => { e.currentTarget.style.background = "var(--td-hover-bg)"; }}
                                onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                title={`Editar tipo de cambio (actual ${tc.toFixed(2)})`}
                              >
                                <SlidersHorizontal size={13} />
                              </button>
                            )}
                            {(active === "Tarjeta" || (active === "Mixto" && mixHasCard(mixPair))) && (
                              // Decisión Joel 2026-06-12: el nombre de la terminal NO
                              // cabe sin apretar todo → el botón dice solo "Tarjeta" y
                              // la terminal queda como icono compacto: lectora + ✓ verde
                              // si hay asignada (nombre en tooltip), ⚠ ámbar si falta.
                              <button
                                onClick={(e) => { e.stopPropagation(); setPaymentMenuOpen(false); openTerminalModal(active === "Mixto" ? "Mixto" : "Tarjeta"); }}
                                className={`px-2.5 border-l flex items-center gap-1 transition-colors shrink-0 ${activeTerminal ? "" : "animate-pulse"}`}
                                style={{ borderColor: "var(--td-card-border)", color: activeTerminal ? "var(--td-text-md)" : "#FFAA00" }}
                                onMouseEnter={e => { e.currentTarget.style.background = "var(--td-hover-bg)"; }}
                                onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                title={activeTerminal ? `Terminal: ${activeTerminal.name} — clic para cambiar` : "Elegir terminal para cobrar con tarjeta"}
                              >
                                <Smartphone size={12} />
                                {activeTerminal ? (
                                  <Check size={10} className="text-emerald-500" strokeWidth={4} />
                                ) : (
                                  <AlertTriangle size={10} />
                                )}
                                <ChevronDown size={9} className="opacity-60 shrink-0" />
                              </button>
                            )}
                          </div>

                          {/* Menú UP (sale hacia arriba porque la fila está al fondo) */}
                          <AnimatePresence>
                            {paymentMenuOpen && (
                              <Motion.div
                                initial={{ opacity: 0, y: 8 }}
                                animate={{ opacity: 1, y: 0 }}
                                exit={{ opacity: 0, y: 8 }}
                                transition={{ duration: 0.12 }}
                                className="absolute bottom-full left-0 mb-2 z-50 rounded-2xl overflow-hidden"
                                // Más ancho que el botón: cabe el label + la columna del check de favorito.
                                style={{ width: "max(100%, 17.5rem)", background: "var(--td-popup-bg)", backdropFilter: "blur(20px)", border: "1px solid var(--td-popup-border)" }}
                              >
                                {/* Los 4 métodos, también el activo (resaltado, sin acción)
                                    para poder marcarlo como favorito. */}
                                {allOptions.map(pm => {
                                  const isActive = pm === active;
                                  const isFavorite = favoritePayment?.method === pm;
                                  // Bloquea la opción si ALGÚN item del carrito no acepta ese
                                  // método (preventa/cash_only → no Tarjeta; allow_cash=false →
                                  // no Efectivo). Mismo criterio que payBlocked y el guard del
                                  // backend. Antes referenciaba `hasCashOnly`, variable que
                                  // nunca existió → ReferenceError al abrir el menú (QA 06-12).
                                  const bloqueados = activeMesa.items.filter(i => !itemAcceptsMethod(i, pm));
                                  const isBlocked = bloqueados.length > 0;
                                  // Antes la única pista era un triángulo de
                                  // 11px sin tooltip. Y distingue producto de
                                  // promo: decir "el producto no acepta
                                  // tarjeta" cuando el que estorba es un 2x1
                                  // manda al cajero a revisar lo que no es.
                                  const blockedTitle = (() => {
                                    const primero = bloqueados[0];
                                    if (!primero) return undefined;
                                    const culpaProducto = productBlocksSides(primero, paymentSides(pm, activeMesa?.mixPair));
                                    const resto = bloqueados.length > 1 ? ` (y ${bloqueados.length - 1} más)` : "";
                                    if (culpaProducto) {
                                      return `No disponible: "${primero.product.name}" no acepta ${pm}.${resto}`;
                                    }
                                    const promoId = lineCalcById[primero.lineId]?.promoPart?.promoId;
                                    const promoNombre = promoId != null ? promoFlagsById[promoId]?.name : null;
                                    return `No disponible: la promo "${promoNombre ?? "aplicada"}" de "${primero.product.name}" no se cobra con ${pm}. Puedes cobrar esa línea sin la promo.${resto}`;
                                  })();
                                  const canSwitch = !isActive && !isBlocked;
                                  const isHovered = hoveredPayPm === pm && canSwitch;
                                  return (
                                    <div
                                      key={pm}
                                      className="flex items-stretch border-b last:border-b-0 transition-all duration-150"
                                      style={{
                                        // Crece al hover (60px) para leer bien; vuelve a 44px al salir.
                                        height: isHovered ? 60 : 44,
                                        borderBottomColor: "var(--td-divider)",
                                        background: isHovered ? "var(--td-red-dim)" : isActive ? "var(--td-hover-bg)" : "transparent",
                                      }}
                                    >
                                      <button
                                        onClick={() => { if (canSwitch) { setPayment(pm); setPaymentMenuOpen(false); setHoveredPayPm(null); } }}
                                        disabled={!canSwitch}
                                        {...(blockedTitle && !isActive ? { title: blockedTitle } : {})}
                                        className={`flex-1 min-w-0 pl-3 flex items-center justify-center transition-colors duration-150 ${
                                          isActive ? 'cursor-default' : isBlocked ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'
                                        }`}
                                        style={{
                                          color: isActive || isHovered ? "var(--td-text-hi)" : isBlocked ? "var(--td-text-ghost)" : "var(--td-text-md)",
                                        }}
                                        onMouseEnter={() => { if (canSwitch) setHoveredPayPm(pm); }}
                                        onMouseLeave={() => setHoveredPayPm(null)}
                                      >
                                        {isBlocked && !isActive && <AlertTriangle size={11} className="text-amber-500 mr-1.5" />}
                                        {renderLabel(pm, false, isHovered)}
                                        {isActive && (
                                          <span className="ml-1.5 text-[9px] font-bold uppercase tracking-wider whitespace-nowrap shrink-0" style={{ color: "var(--td-text-lo)" }}>
                                            · actual
                                          </span>
                                        )}
                                      </button>
                                      {/* Check de favorito: uno solo, se queda fijo (por usuario en
                                          esta PC). Disponible aunque el método esté bloqueado para
                                          ESTE carrito — es una preferencia, no un cobro. */}
                                      <button
                                        type="button"
                                        onClick={e => { e.stopPropagation(); toggleFavoritePayment(pm); }}
                                        aria-pressed={isFavorite}
                                        aria-label={isFavorite ? `Quitar ${pm} como método favorito` : `Fijar ${pm} como método favorito`}
                                        title={isFavorite ? "Método favorito — clic para quitarlo" : "Fijar como favorito: cada venta nueva arranca con este método"}
                                        className="group w-11 shrink-0 flex items-center justify-center transition-colors"
                                        onMouseEnter={e => { e.currentTarget.style.background = "var(--td-hover-bg)"; }}
                                        onMouseLeave={e => { e.currentTarget.style.background = "transparent"; }}
                                      >
                                        <span
                                          className="w-5 h-5 rounded-full flex items-center justify-center transition-all duration-150 group-active:scale-90"
                                          style={isFavorite
                                            ? { background: "var(--td-red)", border: "1.5px solid var(--td-red)" }
                                            : { background: "transparent", border: "1.5px solid var(--td-text-ghost)" }}
                                        >
                                          <Check
                                            size={11}
                                            strokeWidth={3.5}
                                            className={isFavorite ? "text-white" : "opacity-0 group-hover:opacity-50 transition-opacity"}
                                            style={isFavorite ? undefined : { color: "var(--td-text-md)" }}
                                          />
                                        </span>
                                      </button>
                                    </div>
                                  );
                                })}
                              </Motion.div>
                            )}
                          </AnimatePresence>
                        </>
                      );
                    })()}

                    {/* Popover Tipo de Cambio (sale ARRIBA del botón método) */}
                    <AnimatePresence>
                      {showTc && (
                        <Motion.div
                          initial={{ opacity: 0, y: 20, scale: 0.8 }}
                          animate={{ opacity: 1, y: 0, scale: 1 }}
                          exit={{ opacity: 0, y: 20, scale: 0.8 }}
                          className="absolute bottom-full left-0 mb-3 z-[120] rounded-[40px] p-8 w-[320px] overflow-hidden"
                          style={{
                            background: "var(--td-popup-bg)",
                            backdropFilter: "blur(40px) saturate(180%)",
                            WebkitBackdropFilter: "blur(40px) saturate(180%)",
                            border: "1px solid var(--td-panel-border)",
                            boxShadow: "0 40px 100px rgba(0,0,0,0.8), inset 0 0 0 1px var(--td-panel-border)",
                          }}
                        >
                          <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
                          <div className="relative z-10 space-y-6">
                            <div className="flex items-center justify-between">
                              <div className="space-y-1">
                                <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: TLO }}>Exchange Rate</p>
                                <h4 className="text-xs font-black text-emerald-500 uppercase tracking-widest">USD / MXN</h4>
                              </div>
                            </div>
                            <div className="flex items-center gap-4">
                              <div className="flex-1 relative group">
                                <input
                                  type="number"
                                  step="0.01"
                                  value={tcDraft}
                                  onChange={e => setTcDraft(e.target.value)}
                                  className="w-full rounded-[24px] px-6 py-5 text-4xl font-black outline-none focus:bg-emerald-500/5 transition-all [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none shadow-inner"
                                  placeholder="0.00"
                                  autoFocus
                                  style={{ background: STRONG, border: "2px solid rgba(16,185,129,0.18)", color: THI }}
                                />
                                <div className="absolute right-4 top-1/2 -translate-y-1/2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-all">
                                  <button onClick={() => setTcDraft(p => (parseFloat(p || "0") + 0.1).toFixed(2))} className="p-1 hover:text-emerald-500"><ChevronUp size={16} /></button>
                                  <button onClick={() => setTcDraft(p => Math.max(0, parseFloat(p || "0") - 0.1).toFixed(2))} className="p-1 hover:text-emerald-500"><ChevronDown size={16} /></button>
                                </div>
                              </div>
                              <button
                                onClick={() => {
                                  const val = parseFloat(tcDraft);
                                  if (!isNaN(val) && val > 0) {
                                    setTc(val);
                                    setShowTc(false);
                                    toast.success(`TC: ${val.toFixed(2)}`, {
                                      style: { background: '#064e3b', color: '#fff', border: '1px solid #10b981', borderRadius: '16px' }
                                    });
                                  }
                                }}
                                className="w-20 h-20 shrink-0 bg-emerald-600 text-white rounded-[28px] flex items-center justify-center hover:bg-emerald-500 hover:scale-105 active:scale-95 transition-all shadow-[0_20px_40px_rgba(16,185,129,0.2)] group relative overflow-hidden"
                              >
                                <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent" />
                                <Check size={36} strokeWidth={4} className="relative z-10 group-hover:scale-110 transition-transform" />
                              </button>
                            </div>
                            <div className="pt-2 flex justify-center">
                              <span className="text-[10px] font-black uppercase tracking-[0.4em]" style={{ color: "var(--td-text-ghost)" }}>Liquid Transaction</span>
                            </div>
                          </div>
                          <div className="absolute -bottom-10 -right-10 w-40 h-40 bg-emerald-500/5 rounded-full blur-[60px]" />
                          <div className="absolute -top-10 -left-10 w-40 h-40 bg-emerald-500/5 rounded-full blur-[60px]" />
                        </Motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Cobrar — col-span-8 (CTA dominante) */}
                  <div className="col-span-8">
                    {(() => {
                      const receivedMxn   = parseFloat(cashReceived)    || 0;
                      // USD en simulación NO cuenta para el faltante del botón.
                      const receivedUsd   = usdApplied ? (parseFloat(cashReceivedUsd) || 0) : 0;
                      const totalReceived = receivedMxn + receivedUsd * tc;
                      const hasAnyCash    = receivedMxn > 0 || receivedUsd > 0;
                      // Mixto: el faltante se mide contra la porción efectivo, y
                      // sin un monto de transferencia válido no hay cobro posible.
                      const cashTarget    = isMixtoPay ? mixParts.Efectivo : currentPayAmount;
                      const mixtoInvalid  = isMixtoPay && !mixedSplit.valid;
                      const isInsufficient = (activeMesa.paymentMethod === "Efectivo" || (isMixtoPay && mixHasCash(mixPair)))
                        && hasAnyCash && totalReceived < cashTarget;
                      // El bloqueo por método va PRIMERO: antes el botón se
                      // quedaba gris diciendo "Cobrar", sin decir por qué, y el
                      // único mensaje que lo explicaba vivía en el onClick —
                      // inalcanzable, porque un botón disabled no dispara clic.
                      const label = isProcessing ? "Procesando..."
                        : payBlocked ? `No se puede con ${activeMesa.paymentMethod}`
                        : mixtoInvalid ? (capturedMethodOf(mixPair) === "Tarjeta" ? "Captura tarjeta" : "Captura transferencia")
                        // Sin deshabilitar: el clic abre el selector de terminal.
                        : mixNeedsTerminal ? "Elige terminal"
                        : isInsufficient ? `Faltan ${fmt(cashTarget - totalReceived)}`
                        : activeMesa.loadedPreSaleOrderId
                          ? (newItemsSubtotal > 0 ? "Cobrar" : "Liquidar")
                          : activeMesa.isPreventa
                            ? (totalDeposit >= totalBeforeComm ? "Liquidar" : "Apartar")
                            : "Cobrar";
                      return (
                        <button
                          disabled={checkoutDisabled || isInsufficient || mixtoInvalid}
                          data-tour="sell-cobrar"
                          {...(payBlocked ? { title: blockedItems.map(b => b.nombre).join(", ") + `: no se pueden cobrar con ${activeMesa.paymentMethod}.` } : {})}
                          onClick={() => { void handleCheckout(); }}
                          className="w-full h-[52px] group relative flex items-center justify-center gap-2 rounded-2xl overflow-hidden transition-all disabled:opacity-30 disabled:grayscale"
                        >
                          <div className="absolute inset-0 bg-[#E0221A] group-hover:bg-[#f0221a] transition-colors" />
                          <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent" />
                          <Zap size={16} className="relative z-10 text-white animate-pulse" />
                          <span className="relative z-10 text-sm font-black uppercase tracking-widest text-white">{label}</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>
              </div>
              {/* ↑ cierra wrapper del FOOTER STICKY (Método + Cobrar) */}
        </aside>
      </div>
      {/* ↑ cierra contenedor horizontal de 2 columnas (cart + sidebar) */}

      {/* Barra de cobro fija (solo pantallas angostas <768px): el panel lateral
          se oculta ahí, así que TOTAL + COBRAR viven aquí SIEMPRE visibles y
          abren la hoja de cobro completa. Arregla "se ocultan datos y botones". */}
      {isNarrow && !payOpen && (activeMesa?.items?.length ?? 0) > 0 && (
        <div
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-3 px-4 py-3"
          style={{ background: "var(--td-panel-bg)", borderTop: CARD_B, boxShadow: "0 -8px 24px rgba(0,0,0,0.28)" }}
        >
          <div className="flex flex-col min-w-0 flex-1">
            <span style={{ fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-lo)" }}>Total a pagar</span>
            <span style={{ fontSize: 22, fontWeight: 900, color: "var(--td-text-hi)", lineHeight: 1 }}>{fmt(currentPayAmount)}</span>
          </div>
          <button
            onClick={() => setPayOpen(true)}
            className="flex items-center gap-2 px-6 py-3 rounded-2xl shrink-0 active:scale-95 transition-transform"
            style={{ background: "var(--td-red)", color: "#fff", fontWeight: 900, fontSize: 14 }}
          >
            <Zap size={16} /> Cobrar
          </button>
        </div>
      )}

      {/* Calculadora de dólares — nada se aplica hasta "Sí paga con dólares"
          (el modal ES la simulación; setUsdApplied actualiza el ref en el acto). */}
      <UsdCalculatorModal
        open={usdCalcOpen}
        tc={tc}
        totalAPagar={currentPayAmount}
        pesosRecibidos={parseFloat(cashReceived) || 0}
        usdInicial={usdApplied ? cashReceivedUsd : ""}
        onApply={usd => {
          setCashReceivedUsd(usd); setUsdApplied(true); setUsdCalcOpen(false);
          const n = parseFloat(usd) || 0;
          if (n > 0) pushPayLog(`Dólares US$${n.toLocaleString("en-US")} ≈ ${fmt(n * tc)}`, "usd", n);
          // Si los dólares no alcanzan, el cursor va a pesos para capturar el resto.
          if (n * tc + (parseFloat(cashReceived) || 0) < currentPayAmount) {
            requestAnimationFrame(() => cashInputRef.current?.focus());
          }
        }}
        onClose={() => setUsdCalcOpen(false)}
      />

      {/* Confirmación de cobro en $0 (descuento 100% / cortesía) — Fase D hardening */}
      {zeroConfirmOpen && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={() => setZeroConfirmOpen(false)} />
          <div className="relative w-full max-w-sm rounded-3xl overflow-hidden" style={{ background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)" }}>
            <div className="p-6 flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0" style={{ background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.35)" }}>
                  <AlertTriangle size={22} color="#F59E0B" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 15, fontWeight: 900, color: "var(--td-text-hi)" }}>¿Cobrar $0?</p>
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 600, color: "var(--td-text-lo)" }}>El total quedó en $0 por un descuento.</p>
                </div>
              </div>
              <p style={{ fontSize: 12.5, fontWeight: 600, color: "var(--td-text-md)", lineHeight: 1.5, margin: 0 }}>
                Subtotal {fmt(subtotal)} · descuento {fmt(discountAmt)}. Si es una cortesía, confirma. Si no, cancela y revisa los descuentos por línea.
              </p>
            </div>
            <div className="flex gap-2 p-4" style={{ borderTop: "1px solid var(--td-divider)" }}>
              <button onClick={() => setZeroConfirmOpen(false)} className="flex-1 py-3 rounded-2xl font-black text-xs uppercase tracking-widest" style={{ background: "var(--td-card-bg)", border: CARD_B, color: "var(--td-text-md)" }}>Cancelar</button>
              <button onClick={() => { setZeroConfirmOpen(false); void handleCheckout({ allowZero: true }); }} className="flex-1 py-3 rounded-2xl font-black text-xs uppercase tracking-widest" style={{ background: "#F59E0B", color: "#1a1204" }}>Sí, cobrar $0</button>
            </div>
          </div>
        </div>
      )}

      {/* Aviso: la promo aplicada no se cobra con el método actual. Espera a
          que se cierren los modales donde el cajero sigue armando la venta. */}
      <AnimatePresence>
        {promoAlert && !dismissedPromoAlerts.has(promoAlert.key) && !isProcessing
          && !showCatalog && !showPreSalesModal && !showTerminalModal && !showApartarModal
          && !showCameraScanner && !showOpenCashModal && !showCloseCashModal && !zeroConfirmOpen && (
          <PromoPaymentAlertModal
            key="promo-payment-alert"
            info={promoAlert}
            keepBlockedReason={promoAlertKeepBlockedReason}
            formatMoney={fmt}
            onKeepPromo={keepPromoFromAlert}
            onSkipPromo={skipPromoFromAlert}
            onClose={closePromoAlert}
          />
        )}
      </AnimatePresence>

      {/* Modal Terminales de Pago */}
      <AnimatePresence>
        {showTerminalModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <Motion.div 
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => setShowTerminalModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md" 
            />
            <Motion.div 
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              className="relative rounded-[32px] p-8 w-full max-w-md shadow-2xl overflow-hidden"
              style={{
                background: "var(--td-popup-bg)",
                backdropFilter: "blur(20px)",
                border: "1px solid var(--td-popup-border)",
                boxShadow: "0 0 100px rgba(0,0,0,0.8), inset 0 0 40px rgba(16,185,129,0.05)"
              }}
            >
              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-transparent via-emerald-500/20 to-transparent" />
              
              <div className="flex items-center justify-between mb-8">
                <div>
                  <h3 className="text-xl font-black uppercase tracking-[0.2em]" style={{ color: THI }}>Terminales</h3>
                  <p className="text-[10px] font-black text-emerald-500/50 uppercase tracking-widest mt-1">Seleccione lectora de pago</p>
                </div>
                <button 
                  onClick={() => setShowTerminalModal(false)}
                  className="w-10 h-10 rounded-full flex items-center justify-center transition-all"
                  style={{ background: SOFT, color: TLO }}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3 max-h-[400px] overflow-y-auto no-scrollbar pr-2">
                {terminals.length === 0 ? (
                  <div className="py-12 text-center space-y-4">
                    <div className="w-16 h-16 rounded-full flex items-center justify-center mx-auto" style={{ background: SOFT }}>
                      <Zap size={24} style={{ color: "var(--td-text-ghost)" }} />
                    </div>
                    <p className="text-[10px] font-black uppercase tracking-widest" style={{ color: "var(--td-text-ghost)" }}>No hay terminales configuradas</p>
                  </div>
                ) : (
                  terminals.map(t => (
                    <button
                      key={t.id}
                      onClick={() => selectTerminal(t.id)}
                      className={`w-full group relative flex items-center justify-between p-5 rounded-2xl border transition-all ${
                        activeMesa.selectedTerminalId === t.id ? 'bg-emerald-500/10 border-emerald-500/50 text-white' : ''
                      }`}
                      style={activeMesa.selectedTerminalId === t.id ? undefined : { background: SOFT, border: CARD_B, color: TMD }}
                    >
                      <div className="text-left">
                        <h4 className="font-black text-sm uppercase tracking-widest group-hover:translate-x-1 transition-transform" style={{ color: activeMesa.selectedTerminalId === t.id ? "#fff" : THI }}>{t.name}</h4>
                        <p className="text-[9px] font-bold opacity-40 uppercase tracking-widest mt-1">{t.description || "Sin descripción"}</p>
                      </div>
                      <div className="text-right">
                        {isAdmin ? (
                          <>
                            <span className={`text-lg font-black transition-colors ${activeMesa.selectedTerminalId === t.id ? 'text-emerald-500' : ''}`} style={activeMesa.selectedTerminalId === t.id ? undefined : { color: "rgba(16,185,129,0.5)" }}>
                              {t.commission_percent}%
                            </span>
                            <p className="text-[8px] font-bold uppercase tracking-[0.2em] mt-0.5" style={{ color: "var(--td-text-ghost)" }}>Comisión</p>
                          </>
                        ) : (
                          activeMesa.selectedTerminalId === t.id && (
                            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest">Seleccionada</span>
                          )
                        )}
                      </div>
                    </button>
                  ))
                )}
              </div>

              {/* Re-busca terminales sin cerrar el modal (Joel 2026-06-12):
                  el admin da de alta una terminal en otra ventana/máquina y
                  el cajero la trae sin recargar la página. */}
              <button
                onClick={() => { void terminalsQuery.refetch(); }}
                disabled={terminalsQuery.isFetching}
                className="mt-4 w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-emerald-500/30 bg-transparent text-emerald-400/80 text-[10px] font-black uppercase tracking-widest hover:bg-emerald-500/10 hover:border-emerald-500/50 hover:text-emerald-400 transition-all disabled:opacity-50 disabled:cursor-default"
              >
                <RefreshCw size={12} className={terminalsQuery.isFetching ? "animate-spin" : ""} />
                {terminalsQuery.isFetching ? "Buscando…" : "Buscar terminales"}
              </button>

              {isAdmin && (
                <div className="mt-8 pt-6" style={{ borderTop: "1px solid var(--td-divider)" }}>
                  <div className="p-4 rounded-2xl bg-emerald-500/[0.04] border border-emerald-500/10">
                    <p className="text-[10px] font-black uppercase tracking-widest text-emerald-400/70">Política de comisión</p>
                    <p className="text-[9px] font-bold mt-1 leading-relaxed" style={{ color: TLO }}>
                      La tienda absorbe la comisión de tarjeta. El cliente solo paga el subtotal de la venta. La comisión se registra internamente para reportes.
                    </p>
                  </div>
                </div>
              )}
            </Motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal de descuento por LÍNEA (Descuentos v2 — reemplaza al Promo global) */}
      {discountModalLineId && (() => {
        const line = activeMesa.items.find(i => i.lineId === discountModalLineId);
        if (!line) return null;
        return (
          <LineDiscountModal
            key={line.lineId}
            productName={line.product.name}
            lineQty={line.quantity}
            unitPrice={line.isFromPreSale ? presaleGrossUnitPrice(line) : priceOf(line)}
            promoAmount={line.isFromPreSale ? 0 : lineCalcById[line.lineId]?.promoPart?.amount ?? 0}
            existing={lineAdjustmentOf(line)}
            allowSurcharge={!line.isDamaged && !line.isFromPreSale}
            presalePending={line.isFromPreSale ? (line.preSalePending ?? 0) : undefined}
            onConfirm={(units, adj) => applyLineAdjustmentTo(line.lineId, units, adj)}
            onRemove={line.discount || line.surcharge ? () => removeLineAdjustmentFrom(line.lineId) : undefined}
            onClose={() => setDiscountModalLineId(null)}
          />
        );
      })()}

      {/* Modal de regalo por LÍNEA (2026-10-31) */}
      {giftModalLineId && (() => {
        const line = activeMesa.items.find(i => i.lineId === giftModalLineId);
        if (!line) return null;
        return (
          <LineGiftModal
            key={line.lineId}
            productName={line.product.name}
            lineQty={line.quantity}
            unitPrice={getItemPrice(line)}
            isGift={Boolean(line.isGift)}
            existingNote={line.giftNote}
            onConfirm={(units, adj) => { applyLineAdjustmentTo(line.lineId, units, adj); setGiftModalLineId(null); }}
            onRemove={() => { removeLineAdjustmentFrom(line.lineId); setGiftModalLineId(null); }}
            onClose={() => setGiftModalLineId(null)}
          />
        );
      })()}

      {/* Modal de comentario por LÍNEA (2026-10-03) */}
      {(() => {
        const mesa = activeMesa;
        const line = commentModalLineId && mesa
          ? mesa.items.find(i => i.lineId === commentModalLineId)
          : undefined;
        if (!mesa || !line) return null;
        return (
          <LineCommentModal
            key={line.lineId}
            productName={line.product.name}
            existing={line.comment}
            onConfirm={comment => {
              updMesa(mesa.id, m => ({
                ...m,
                items: m.items.map(i => (i.lineId === line.lineId ? withLineComment(i, comment) : i)),
              }));
              setCommentModalLineId(null);
            }}
            onClose={() => setCommentModalLineId(null)}
          />
        );
      })()}

      {/* ── Full-screen: Modal Preventas (4 tabs) ───────────────────────────── */}
      <AnimatePresence>
        {showPreSalesModal && (() => {
          const TABS = [
            { key: 'difusion'    as const, label: 'Difusión',    count: 0,                             emptyMsg: '',                             accentColor: '#F59E0B', accentAlpha: 'rgba(245,158,11,' },
            { key: 'venta'       as const, label: 'Disponibles', count: preSaleCatalogs.length,        emptyMsg: 'No hay catálogos publicados',  accentColor: '#F59E0B', accentAlpha: 'rgba(245,158,11,' },
            { key: 'liquidar'    as const, label: 'Apartadas',   count: preSaleOrdersPending.length,   emptyMsg: 'No hay preventas apartadas',   accentColor: '#8B5CF6', accentAlpha: 'rgba(139,92,246,' },
            { key: 'completadas' as const, label: 'Liquidadas',  count: preSaleOrdersDelivered.length, emptyMsg: 'Sin preventas liquidadas',     accentColor: '#22C55E', accentAlpha: 'rgba(34,197,94,'  },
            { key: 'vencidas'    as const, label: 'Vencidas',    count: preSaleOrdersExpired.length,   emptyMsg: 'Sin preventas vencidas',       accentColor: '#EF4444', accentAlpha: 'rgba(239,68,68,'  },
          ];
          const activeTab = TABS.find(t => t.key === preSalesTab)!;
          const q = pickerSearch.toLowerCase();

          // ── Catalog card (tab "Disponibles") ──────────────────────────────
          const CatalogCard = ({ catalog }: { catalog: PreSaleCatalog }) => {
            const ac = activeTab.accentAlpha;
            const prices = [
              { price: catalog.price_1, level: "a" as PriceLevel },
              { price: catalog.price_2, level: "b" as PriceLevel },
              { price: catalog.price_3, level: "c" as PriceLevel },
              { price: catalog.price_4, level: "d" as PriceLevel },
              { price: catalog.price_5, level: "e" as PriceLevel },
            ].filter((x): x is { price: number; level: PriceLevel } => x.price != null && x.price > 0);

            const imgSrc = catalog.image_url ?? (catalog.image_path ? storageUrl(catalog.image_path) : null);

            // Disponibilidad por tienda — fuente única de verdad: store_limits.
            // Cambio Joel 2026-05-20: si la tienda activa no tiene entrada en
            // store_limits, NO se vende en esa tienda (antes había fallback al
            // preorder_limit global, lo que abría el catálogo en todas las tiendas
            // sin querer). Sin entrada = "Sin asignar" (no es lo mismo que
            // agotado: nunca tuvo cupo). Ver lib/presaleAvailability.
            const { unassigned: isSinAsignar, limit, reserved, remaining } = storeAvailability(catalog, activeStore?.id);
            const isAgotado = !isSinAsignar && remaining <= 0;
            // Bloqueo por LÍMITE POR CLIENTE: el cliente asignado ya alcanzó su
            // tope de por vida en este catálogo (se llenó al intentar agregar).
            const limitBlock = presaleLimitBlocks[catalog.id];
            const isLimitBlocked = limitBlock !== undefined;
            const isBlocked = isSinAsignar || isAgotado || isLimitBlocked;
            const availabilityChip =
              remaining <= 0
                ? { color: "#FFFFFF", background: "#DC2626", border: "1px solid rgba(220,38,38,0.5)" }
                : remaining <= 5
                  ? { color: "#F59E0B", background: "rgba(245,158,11,0.1)", border: "1px solid rgba(245,158,11,0.24)" }
                  : { color: "#10B981", background: "rgba(16,185,129,0.12)", border: "1px solid rgba(16,185,129,0.28)" };

            return (
              <button
                onClick={() => { if (!isBlocked) addCatalogToCart(catalog); }}
                // Sin asignar NO usa disabled: el badge "Avisar" interno necesita
                // recibir clicks (un <button disabled> bloquea los hijos). El
                // onClick del card ya está guardado con isBlocked.
                disabled={isAgotado || isLimitBlocked}
                title={isLimitBlocked ? `Este cliente ya tiene ${limitBlock.used}/${limitBlock.limit} — no se le puede vender más.` : isSinAsignar ? "Esta tienda no tiene cupo asignado para esta preventa. Presiona Avisar para pedir a tu gerente que la habilite." : undefined}
                style={{
                  textAlign: "left", borderRadius: 14,
                  background: isAgotado ? "rgba(224,34,26,0.03)" : "var(--td-card-bg)",
                  border: `1px solid ${isAgotado ? "rgba(224,34,26,0.25)" : "var(--td-card-border)"}`,
                  cursor: isBlocked ? "not-allowed" : "pointer",
                  padding: "14px",
                  display: "flex", flexDirection: "column", gap: 8,
                  transition: "border-color 0.15s, transform 0.1s",
                  opacity: isBlocked ? 0.55 : 1,
                }}
                onMouseEnter={e => { if (!isBlocked) { (e.currentTarget as HTMLButtonElement).style.borderColor = `${ac}0.4)`; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)"; } }}
                onMouseLeave={e => { if (!isBlocked) { (e.currentTarget as HTMLButtonElement).style.borderColor = "var(--td-card-border)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0)"; } }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6 }}>
                  {isSinAsignar ? (() => {
                    const alertSt = presaleAlertState[catalog.id];
                    return (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        <span style={{ fontSize: 10, fontWeight: 900, padding: "3px 8px", borderRadius: 20, color: "var(--td-text-ghost)", background: "rgba(148,163,184,0.12)", border: "1px solid rgba(148,163,184,0.25)" }}>
                          Sin asignar
                        </span>
                        <span
                          role="button"
                          onClick={e => { e.stopPropagation(); void handlePresaleAssignAlert(catalog); }}
                          title="Avisar al gerente y admin para que asignen cupo de esta preventa a tu tienda"
                          style={{
                            display: "inline-flex", alignItems: "center", gap: 3,
                            fontSize: 10, fontWeight: 900, padding: "3px 8px", borderRadius: 20,
                            cursor: alertSt ? "default" : "pointer",
                            color: alertSt === 'sent' ? "#10b981" : "#F59E0B",
                            background: alertSt === 'sent' ? "rgba(16,185,129,0.1)" : "rgba(245,158,11,0.12)",
                            border: `1px solid ${alertSt === 'sent' ? "rgba(16,185,129,0.3)" : "rgba(245,158,11,0.3)"}`,
                            opacity: alertSt === 'sending' ? 0.6 : 1,
                          }}
                        >
                          {alertSt === 'sending'
                            ? <Loader2 size={10} className="animate-spin" />
                            : alertSt === 'sent'
                              ? <CheckCircle2 size={10} />
                              : <Bell size={10} />}
                          {alertSt === 'sent' ? "Avisado" : "Avisar"}
                        </span>
                      </span>
                    );
                  })() : isAgotado ? (
                    <span style={{ fontSize: 10, fontWeight: 900, padding: "3px 8px", borderRadius: 20, color: "#fff", background: "#DC2626", border: "1px solid rgba(220,38,38,0.5)" }}>
                      Agotado
                    </span>
                  ) : (
                    <span style={{ fontSize: 10, fontWeight: 900, padding: "3px 8px", borderRadius: 20, color: availabilityChip.color, background: availabilityChip.background, border: availabilityChip.border }}>
                      {remaining !== null ? `${remaining} disponible${remaining === 1 ? "" : "s"}` : "Disponible"}
                    </span>
                  )}
                </div>
                {/* Thumbnail solo si hay imagen — cacheada por GCS (1 año immutable) +
                    Service Worker (Cache API). Sin imagen no se reserva espacio. */}
                {imgSrc && (
                  <img
                    src={imgSrc}
                    alt={catalog.product_name}
                    loading="lazy"
                    decoding="async"
                    style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 10, border: "1px solid var(--td-card-border)", background: STRONG }}
                    onError={e => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                  />
                )}
                <p style={{ margin: 0, fontSize: 14, fontWeight: 800, lineHeight: 1.3, color: "var(--td-text-hi)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                  {catalog.product_name}
                </p>
                {isLimitBlocked && (
                  <div style={{
                    display: "flex", alignItems: "center", gap: 5,
                    fontSize: 10.5, fontWeight: 800, lineHeight: 1.25,
                    color: "#DC2626",
                    background: "rgba(220,38,38,0.10)",
                    border: "1px solid rgba(220,38,38,0.30)",
                    borderRadius: 8, padding: "5px 8px",
                  }}>
                    <AlertTriangle size={12} style={{ flexShrink: 0 }} />
                    <span>Límite en esta tienda: ya tiene {limitBlock.used}/{limitBlock.limit} — no se le puede vender más.</span>
                  </div>
                )}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 10,
                    padding: "4px 0 0",
                  }}
                >
                  <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--td-text-ghost)" }}>
                    Anticipo mín.
                  </span>
                  <span style={{ fontSize: 18, fontWeight: 900, lineHeight: 1, color: catalog.advance_payment > 0 ? "#F97316" : "var(--td-text-lo)" }}>
                    {catalog.advance_payment > 0 ? fmt(catalog.advance_payment) : "Sin anticipo"}
                  </span>
                </div>
                {/* Reservados de ESTA tienda sobre su cupo (store_limits). Antes
                    salía reserved_count global / preorder_limit → "24 / 1". */}
                {!isSinAsignar && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                      padding: "2px 0 0",
                    }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--td-text-ghost)" }}>
                      Reservados
                    </span>
                    <span style={{ fontSize: 17, fontWeight: 900, color: "var(--td-text-hi)" }}>
                      {reserved} / {limit}
                    </span>
                  </div>
                )}
                {catalog.limit_per_customer != null && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <span style={{ fontSize: 10, fontWeight: 900, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--td-text-ghost)" }}>
                      Máx. cliente / tienda
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 900, color: "var(--td-text-md)" }}>
                      {catalog.limit_per_customer}
                    </span>
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                  {prices.map(x => {
                    // Color de identidad por nivel (Normal=verde, Socio=ámbar,
                    // Mayorista=azul) + botón grande full-width — Joel 2026-06-11.
                    const rgb = PRICE_LEVEL_RGB[x.level];
                    return (
                      <button
                        key={x.level}
                        onClick={e => { e.stopPropagation(); if (!isBlocked) addCatalogToCart(catalog, x.level); }}
                        disabled={isBlocked}
                        style={{
                          display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8,
                          width: "100%", padding: "7px 12px", borderRadius: 10,
                          cursor: isBlocked ? "not-allowed" : "pointer",
                          background: `rgba(${rgb},0.1)`, border: `1px solid rgba(${rgb},0.32)`,
                          transition: "background 0.12s", opacity: isBlocked ? 0.4 : 1,
                        }}
                        onMouseEnter={e => { if (!isBlocked) (e.currentTarget as HTMLElement).style.background = `rgba(${rgb},0.22)`; }}
                        onMouseLeave={e => { if (!isBlocked) (e.currentTarget as HTMLElement).style.background = `rgba(${rgb},0.1)`; }}
                      >
                        <span style={{ fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", color: `rgba(${rgb},0.9)` }}>
                          {PRICE_LEVEL_LABELS[x.level]}
                        </span>
                        <span style={{ fontSize: 15, fontWeight: 900, color: PRICE_LEVEL_COLORS[x.level] }}>
                          {fmt(x.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </button>
            );
          };

          // ── Order card (tabs "Apartadas", "Liquidadas", "Vencidas") ───────
          const OrderCard = ({ order }: { order: PreSaleOrder }) => {
            const isVencida = preSalesTab === 'vencidas';
            const isDelivered = preSalesTab === 'completadas';
            const isAwaitingArrival = preSalesTab === 'liquidar' && order.status === 'pending';
            const isClickable = preSalesTab === 'liquidar' && !isAwaitingArrival;
            const balance = order.balance ?? order.total ?? 0;
            const ac = (isAwaitingArrival || isVencida) ? 'rgba(120,120,120,' : activeTab.accentAlpha;
            const itemColor = (isAwaitingArrival || isVencida) ? '#888' : activeTab.accentColor;
            const pendingItems = (order.items ?? []).filter(it => it.status !== 'delivered');
            const allItems = isDelivered ? (order.items ?? []) : [];
            const delivery = presaleDeliveryInfo(order.items);

            const card = (
              <button
                disabled={!isClickable}
                onClick={() => {
                  if (!isClickable) return;
                  getPreSaleOrder(order.id)
                    .then(detail => loadPreSaleOrderIntoCart(detail))
                    .catch(() => toast.error("Error al cargar la preventa"));
                }}
                style={{ textAlign: "left", borderRadius: 14, background: isAwaitingArrival ? "var(--td-panel-bg)" : "var(--td-card-bg)", border: `1px solid ${isAwaitingArrival ? "var(--td-panel-border)" : "var(--td-card-border)"}`, cursor: isClickable ? "pointer" : "default", padding: "14px", display: "flex", flexDirection: "column", gap: 8, transition: "border-color 0.15s, transform 0.1s", opacity: isAwaitingArrival ? 0.6 : 1 }}
                onMouseEnter={e => { if (isClickable) { (e.currentTarget as HTMLButtonElement).style.borderColor = `${ac}0.4)`; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(-1px)"; } }}
                onMouseLeave={e => { (e.currentTarget as HTMLButtonElement).style.borderColor = isAwaitingArrival ? "var(--td-panel-border)" : "var(--td-card-border)"; (e.currentTarget as HTMLButtonElement).style.transform = "translateY(0)"; }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span style={{ fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: itemColor }}>{order.code}</span>
                  {isVencida ? (
                    <span style={{ fontSize: 9, fontWeight: 900, padding: "2px 7px", borderRadius: 20, color: "#EF4444", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)", whiteSpace: "nowrap" }}>Vencida</span>
                  ) : isAwaitingArrival ? (
                    <span style={{ fontSize: 9, fontWeight: 900, padding: "2px 7px", borderRadius: 20, color: "#888", background: "rgba(128,128,128,0.1)", border: "1px solid rgba(128,128,128,0.2)", whiteSpace: "nowrap" }}>Pendiente de arribo</span>
                  ) : isDelivered ? (
                    <span style={{ fontSize: 9, fontWeight: 900, padding: "2px 7px", borderRadius: 20, color: "#22C55E", background: "rgba(34,197,94,0.1)", border: "1px solid rgba(34,197,94,0.2)" }}>Liquidada</span>
                  ) : (
                    <span style={{ fontSize: 9, fontWeight: 900, padding: "2px 7px", borderRadius: 20, color: itemColor, background: `${ac}0.12)`, border: `1px solid ${ac}0.2)` }}>Listo · Liquidar</span>
                  )}
                </div>
                {(order.items ?? []).length > 0 && (
                  <p style={{ margin: 0, fontSize: 12, fontWeight: 800, lineHeight: 1.3, color: isAwaitingArrival || isVencida ? "var(--td-text-lo)" : "var(--td-text-hi)", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                    {order.items![0]?.catalog?.product_name ?? "Preventa"}
                    {(order.items ?? []).length > 1 && ` (+${(order.items ?? []).length - 1} más)`}
                  </p>
                )}
                {order.customer && (
                  <p style={{ margin: 0, fontSize: 10, fontWeight: 700, color: "var(--td-text-lo)", textTransform: "uppercase", letterSpacing: "0.06em" }}>{order.customer.name}</p>
                )}
                {pendingItems.length > 0 && !isDelivered && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, padding: "6px 8px", borderRadius: 8, background: `${ac}0.06)`, border: `1px solid ${ac}0.15)` }}>
                    {pendingItems.slice(0, 3).map(it => {
                      const catArrived = it.catalog?.status === 'arrived';
                      const todayOC = new Date(); todayOC.setHours(0, 0, 0, 0);
                      const catExpired = catArrived && !!it.catalog?.pickup_deadline && new Date(it.catalog.pickup_deadline) < todayOC;
                      return (
                        <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {catExpired
                            ? <AlertCircle size={9} style={{ color: "#EF4444", flexShrink: 0 }} />
                            : catArrived
                              ? <Truck size={9} style={{ color: "#F59E0B", flexShrink: 0 }} />
                              : <div style={{ width: 4, height: 4, borderRadius: "50%", background: "#555", flexShrink: 0 }} />
                          }
                          <p style={{ margin: 0, fontSize: 9, fontWeight: 700, color: catExpired ? "#EF4444" : catArrived ? "var(--td-text-lo)" : "#555", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {it.catalog?.product_name ?? "Producto"} ×{it.quantity}
                            {catExpired && <span style={{ marginLeft: 4, fontSize: 8, color: "#EF4444", fontWeight: 900 }}>· Vencido {it.catalog?.pickup_deadline ? new Date(it.catalog.pickup_deadline).toLocaleDateString('es-MX', { day: '2-digit', month: 'short' }) : ""}</span>}
                            {!catArrived && !catExpired && <span style={{ marginLeft: 4, fontSize: 8, color: "#444", fontStyle: "italic" }}>en camino</span>}
                          </p>
                        </div>
                      );
                    })}
                    {pendingItems.length > 3 && <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>+{pendingItems.length - 3} más</p>}
                  </div>
                )}
                {allItems.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    {allItems.slice(0, 4).map(it => (
                      <div key={it.id} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {it.status === 'delivered'
                          ? <CheckCircle2 size={9} style={{ color: "#22C55E", flexShrink: 0 }} />
                          : <div style={{ width: 4, height: 4, borderRadius: "50%", background: "#888", flexShrink: 0 }} />
                        }
                        <p style={{ margin: 0, fontSize: 9, fontWeight: 700, color: it.status === 'delivered' ? "#22C55E" : "var(--td-text-ghost)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: it.status === 'delivered' ? "line-through" : "none" }}>
                          {it.catalog?.product_name ?? "Producto"} ×{it.quantity}
                        </p>
                      </div>
                    ))}
                    {allItems.length > 4 && <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>+{allItems.length - 4} más</p>}
                  </div>
                )}
                <div style={{ borderTop: `1px solid ${isAwaitingArrival || isVencida ? "var(--td-panel-border)" : "var(--td-card-border)"}`, paddingTop: 8, display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
                  <div>
                    {(order.paid_amount ?? 0) > 0 && <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>Anticipo {fmt(order.paid_amount ?? 0)}</p>}
                    <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>Total {fmt(order.total ?? 0)}</p>
                    <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>Apartado {formatPresaleDate(order.created_at)}</p>
                    {delivery.lastDeliveredAt && (
                      <p style={{ margin: 0, fontSize: 9, color: "#22C55E", fontWeight: 800 }}>
                        {delivery.isPartial
                          ? `Entrega parcial ${formatPresaleDate(delivery.lastDeliveredAt)} (${delivery.deliveredCount} de ${delivery.totalCount})`
                          : `Entregado ${formatPresaleDate(delivery.lastDeliveredAt)} · ${formatPresaleTime(delivery.lastDeliveredAt)}`}
                      </p>
                    )}
                    {isVencida && order.pickup_deadline && (
                      <p style={{ margin: 0, fontSize: 9, color: "#EF4444", fontWeight: 800 }}>
                        Venció {new Date(order.pickup_deadline).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' })}
                      </p>
                    )}
                  </div>
                  <p style={{ margin: 0, fontSize: 16, fontWeight: 900, color: isVencida ? "#EF4444" : isAwaitingArrival ? "#666" : (balance <= 0 ? "#22C55E" : itemColor) }}>{fmt(balance)}</p>
                </div>
              </button>
            );

            // «Revertir entrega» aquí mismo (2026-11-13): es donde el cajero busca
            // un folio que se cobró por error. Va FUERA de la tarjeta porque la
            // tarjeta es un botón (y en «Liquidadas» está deshabilitado).
            if (!canRevertPresaleDelivery(order)) return card;
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {card}
                <button
                  type="button"
                  onClick={() => setCancelTarget({ kind: 'presale', order })}
                  title="Se cobró o entregó por error: deshace la última entrega y regresa ese cobro"
                  aria-label={`Revertir la última entrega del folio ${order.code}`}
                  data-testid={`presale-revert-${order.id}`}
                  className="flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black uppercase tracking-widest text-red-400 transition-colors hover:bg-red-500/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-400"
                  style={{ border: "1px solid rgba(248,113,113,0.35)", background: "transparent", cursor: "pointer" }}
                >
                  <RotateCcw size={11} /> Revertir entrega
                </button>
              </div>
            );
          };

          return (
            <Motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              style={{ position: "fixed", inset: 0, zIndex: 300, background: "var(--td-popup-bg)", backdropFilter: "blur(24px)", display: "flex", flexDirection: "column" }}
            >
              {/* Header */}
              <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 20px", borderBottom: "1px solid var(--td-panel-border)", background: "var(--td-panel-bg)", flexShrink: 0 }}>
                <div style={{ width: 36, height: 36, borderRadius: 10, background: `${activeTab.accentAlpha}0.12)`, border: `1px solid ${activeTab.accentAlpha}0.2)`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "all 0.2s" }}>
                  <ClipboardList size={16} color={activeTab.accentColor} />
                </div>
                <div style={{ flex: 1 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)" }}>Preventas</p>
                  <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                    {activeTab.label} · {activeTab.count} registro{activeTab.count !== 1 ? "s" : ""}
                  </p>
                </div>

                {/* Tabs */}
                <div style={{ display: "flex", gap: 4, background: "var(--td-card-bg)", borderRadius: 14, padding: 4, border: "1px solid var(--td-card-border)" }}>
                  {TABS.map(t => (
                    <button
                      key={t.key}
                      onClick={() => { setPreSalesTab(t.key); setPickerSearch(""); }}
                      style={{
                        padding: "6px 14px", borderRadius: 10, border: "none", cursor: "pointer",
                        fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em",
                        transition: "all 0.15s",
                        background: preSalesTab === t.key ? t.accentAlpha + "0.15)" : "transparent",
                        color: preSalesTab === t.key ? t.accentColor : "var(--td-text-ghost)",
                        boxShadow: preSalesTab === t.key ? `0 0 0 1px ${t.accentAlpha}0.3)` : "none",
                      }}
                    >
                      {t.label}
                      {t.count > 0 && (
                        <span style={{ marginLeft: 5, fontSize: 9, background: preSalesTab === t.key ? t.accentAlpha + "0.2)" : "var(--td-panel-bg)", padding: "1px 5px", borderRadius: 8 }}>
                          {t.count}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {/* Search */}
                <div style={{ position: "relative", width: 260 }}>
                  <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--td-text-ghost)", pointerEvents: "none" }} />
                  <input
                    type="text"
                    value={pickerSearch}
                    onChange={e => setPickerSearch(e.target.value)}
                    placeholder="Folio, cliente o producto..."
                    style={{ width: "100%", boxSizing: "border-box", background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 12, outline: "none", padding: "9px 14px 9px 36px", fontSize: 12, fontWeight: 700, color: "var(--td-input-text)" }}
                  />
                  {pickerSearch && <button onClick={() => setPickerSearch("")} style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--td-text-lo)", display: "flex" }}><X size={13} /></button>}
                </div>

                {/* Botón Actualizar — refresca SOLO el dominio de la tab activa para
                    minimizar tráfico. Disponibles/Difusión → catálogos. Apartadas/
                    Liquidadas/Vencidas → folios. */}
                {(() => {
                  const isCatalogsTab = preSalesTab === 'venta' || preSalesTab === 'difusion';
                  const isFetching = isCatalogsTab
                    ? preSaleCatalogsQuery.isFetching
                    : preSaleOrdersQuery.isFetching;
                  return (
                    <button
                      onClick={() => {
                        if (isCatalogsTab) {
                          void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleCatalogs.all });
                          toast.success("Actualizando catálogos…");
                        } else {
                          void queryClient.invalidateQueries({ queryKey: queryKeys.preSaleOrders.all });
                          toast.success("Actualizando folios…");
                        }
                      }}
                      disabled={isFetching}
                      style={{
                        height: 36, padding: "0 14px", borderRadius: 10, flexShrink: 0,
                        background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)",
                        cursor: isFetching ? "default" : "pointer", display: "flex",
                        alignItems: "center", gap: 6, color: "var(--td-text-lo)",
                        fontSize: 11, fontWeight: 900, textTransform: "uppercase",
                        letterSpacing: "0.08em", opacity: isFetching ? 0.5 : 1,
                      }}
                      title={isCatalogsTab ? "Buscar nuevos catálogos" : "Buscar nuevos folios"}
                    >
                      <RefreshCw size={14} className={isFetching ? "animate-spin" : ""} />
                      Actualizar
                    </button>
                  );
                })()}

                <button onClick={() => setShowPreSalesModal(false)} style={{ width: 36, height: 36, borderRadius: 10, flexShrink: 0, background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--td-text-lo)" }}>
                  <X size={16} />
                </button>
              </div>

              {/* Card grid */}
              <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px" }}>
                {pickerLoading ? (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%" }}>
                    <Loader2 size={32} className="animate-spin" style={{ color: activeTab.accentColor, opacity: 0.5 }} />
                  </div>
                ) : preSalesTab === 'difusion' ? (
                  <div style={{ overflowY: "auto", height: "100%", padding: "4px 0" }}>
                    <PreSaleDifusionPanel />
                  </div>
                ) : preSalesTab === 'venta' ? (() => {
                  const filteredCatalogs = preSaleCatalogs.filter(c =>
                    !q || c.product_name.toLowerCase().includes(q) || (c.category?.name ?? "").toLowerCase().includes(q) || (c.supplier?.name ?? "").toLowerCase().includes(q)
                  );
                  return filteredCatalogs.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 16, opacity: 0.3 }}>
                      <ClipboardList size={40} color="var(--td-text-lo)" />
                      <p style={{ color: "var(--td-text-lo)", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", margin: 0 }}>
                        {pickerSearch ? "Sin resultados" : activeTab.emptyMsg}
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
                      {filteredCatalogs.map(c => <CatalogCard key={c.id} catalog={c} />)}
                    </div>
                  );
                })() : (() => {
                  const orderList = preSalesTab === 'liquidar' ? preSaleOrdersPending
                    : preSalesTab === 'completadas' ? preSaleOrdersDelivered
                    : preSaleOrdersExpired;
                  const filteredOrders = orderList.filter(o =>
                    !q || o.code.toLowerCase().includes(q)
                    || (o.customer?.name ?? "").toLowerCase().includes(q)
                    || (o.items ?? []).some(it => (it.catalog?.product_name ?? "").toLowerCase().includes(q))
                  );
                  return filteredOrders.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", gap: 16, opacity: 0.3 }}>
                      <ClipboardList size={40} color="var(--td-text-lo)" />
                      <p style={{ color: "var(--td-text-lo)", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.15em", margin: 0 }}>
                        {pickerSearch ? "Sin resultados" : activeTab.emptyMsg}
                      </p>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10 }}>
                      {filteredOrders.map(o => <OrderCard key={o.id} order={o} />)}
                    </div>
                  );
                })()}
              </div>
            </Motion.div>
          );
        })()}
      </AnimatePresence>

      {/* ── Modal: Apartar desde POS ─────────────────────────────────────────── */}
      <AnimatePresence>
        {showApartarModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4">
            <Motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              onClick={() => !apartarProcessing && setShowApartarModal(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
            />
            <Motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="relative w-full max-w-md rounded-[32px] p-8 shadow-2xl overflow-hidden"
              style={{
                background: "var(--td-popup-bg)",
                backdropFilter: "blur(20px)",
                border: "1px solid rgba(245,158,11,0.15)",
                boxShadow: "0 0 100px rgba(0,0,0,0.8), inset 0 0 40px rgba(245,158,11,0.03)"
              }}
            >
              {/* top glow line */}
              <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-amber-500/30 to-transparent" />

              {/* Header */}
              <div className="flex items-start justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                    <Bookmark size={18} className="text-amber-500" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black uppercase tracking-[0.15em]" style={{ color: THI }}>Apartar Producto</h3>
                    <p className="text-[9px] font-black text-amber-500/50 uppercase tracking-widest mt-0.5">
                      {activeMesa.customerName ?? "cliente"}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setShowApartarModal(false)}
                  disabled={apartarProcessing}
                  className="w-9 h-9 rounded-full flex items-center justify-center transition-all"
                  style={{ background: SOFT, color: TLO }}
                >
                  <X size={18} />
                </button>
              </div>

              <div className="space-y-4">
                {/* Product selection */}
                {activeMesa.items.length > 1 && (
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ color: TLO }}>Producto a apartar</p>
                    <div className="space-y-2 max-h-[180px] overflow-y-auto no-scrollbar">
                      {activeMesa.items.map((item, idx) => (
                        <button
                          key={item.product.id}
                          onClick={() => setApartarItemIdx(idx)}
                          className={`w-full flex items-center gap-3 p-3 rounded-2xl border transition-all text-left ${
                            apartarItemIdx === idx
                              ? "bg-amber-500/10 border-amber-500/30"
                              : ""
                          }`}
                          style={apartarItemIdx === idx ? undefined : { background: SOFT, border: CARD_B }}
                        >
                          <div className={`w-2 h-2 rounded-full shrink-0 ${apartarItemIdx === idx ? "bg-amber-500" : ""}`} style={apartarItemIdx === idx ? undefined : { background: "var(--td-text-ghost)" }} />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-black truncate" style={{ color: THI }}>{item.product.name}</p>
                            <p className="text-[9px] font-bold" style={{ color: TLO }}>{item.product.sku}</p>
                          </div>
                          <p className="text-sm font-black shrink-0" style={{ color: THI }}>{fmt(getItemPrice(item) * item.quantity)}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Selected product summary */}
                {activeMesa.items[apartarItemIdx] && (
                  <div className="flex items-center gap-3 p-3 rounded-2xl" style={{ background: SOFT, border: CARD_B }}>
                    <ImageWithFallback
                      src={activeMesa.items[apartarItemIdx].product.image ?? ""}
                      className="w-12 h-12 rounded-xl object-cover bg-black shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-black truncate" style={{ color: THI }}>{activeMesa.items[apartarItemIdx].product.name}</p>
                      <p className="text-[9px] font-bold uppercase tracking-widest" style={{ color: TLO }}>{activeMesa.items[apartarItemIdx].product.sku}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-black" style={{ color: THI }}>{fmt(getItemPrice(activeMesa.items[apartarItemIdx]) * activeMesa.items[apartarItemIdx].quantity)}</p>
                      <p className="text-[9px] font-bold" style={{ color: TLO }}>total</p>
                    </div>
                  </div>
                )}

                {/* Down payment */}
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ color: TLO }}>Anticipo *</p>
                  <div className="flex items-center gap-3 bg-amber-500/5 border border-amber-500/20 rounded-2xl px-4 py-3">
                    <span className="text-amber-500 font-black text-lg">$</span>
                    <input
                      type="number"
                      min={0}
                      placeholder="0.00"
                      value={apartarDownPayment}
                      onChange={e => setApartarDownPayment(e.target.value)}
                      className="flex-1 bg-transparent outline-none text-2xl font-black [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      style={{ color: THI }}
                    />
                    <span className="text-[9px] font-black uppercase tracking-widest" style={{ color: "var(--td-text-ghost)" }}>MXN</span>
                  </div>
                  {activeMesa.items[apartarItemIdx] && parseFloat(apartarDownPayment) > 0 && (
                    <p className="text-[9px] font-bold text-amber-500/60 mt-1.5 text-right">
                      Saldo restante: {fmt(Math.max(0, getItemPrice(activeMesa.items[apartarItemIdx]) * activeMesa.items[apartarItemIdx].quantity - (parseFloat(apartarDownPayment) || 0)))}
                    </p>
                  )}
                </div>

                {/* Payment method */}
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ color: TLO }}>Forma de pago del anticipo</p>
                  <div className="grid grid-cols-2 gap-2">
                    {paymentMethods.map(pm => (
                      <button
                        key={pm.id}
                        onClick={() => setApartarPayMethodId(String(pm.id))}
                        className={`py-2.5 px-4 rounded-2xl border text-[10px] font-black uppercase tracking-widest transition-all ${
                          apartarPayMethodId === String(pm.id)
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-500"
                            : ""
                        }`}
                        style={apartarPayMethodId === String(pm.id) ? undefined : { background: SOFT, border: CARD_B, color: TLO }}
                      >
                        {pm.name}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Expiry date (optional) */}
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest mb-2 flex items-center gap-2" style={{ color: TLO }}>
                    <Calendar size={10} />
                    Fecha límite de entrega <span className="normal-case font-bold" style={{ color: "var(--td-text-ghost)" }}>(opcional)</span>
                  </p>
                  <SingleDatePicker
                    value={apartarExpiresAt}
                    onChange={setApartarExpiresAt}
                    onClear={() => setApartarExpiresAt("")}
                    minValue={getTodayLocal()}
                    placeholder="Sin fecha límite"
                    ariaLabel="Fecha límite de entrega del apartado"
                  />
                </div>

                {/* Notes (optional) */}
                <div>
                  <p className="text-[9px] font-black uppercase tracking-widest mb-2" style={{ color: TLO }}>
                    Notas <span className="normal-case font-bold" style={{ color: "var(--td-text-ghost)" }}>(opcional)</span>
                  </p>
                  <input
                    type="text"
                    placeholder="Ej: Cliente pagará el viernes..."
                    value={apartarNotes}
                    onChange={e => setApartarNotes(e.target.value)}
                    className="w-full rounded-2xl px-4 py-2.5 text-sm font-bold outline-none transition-all"
                    style={{ background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", color: "var(--td-input-text)" }}
                  />
                </div>

                {/* Confirm button */}
                <button
                  disabled={apartarProcessing || !apartarDownPayment || parseFloat(apartarDownPayment) <= 0}
                  onClick={() => { void handleApartar(); }}
                  className="w-full relative flex items-center justify-center gap-3 py-4 rounded-[20px] overflow-hidden transition-all disabled:opacity-30 disabled:grayscale"
                >
                  <div className="absolute inset-0 bg-gradient-to-r from-amber-600 to-amber-500" />
                  <div className="absolute inset-0 bg-gradient-to-tr from-black/20 to-transparent" />
                  <Bookmark size={18} className="relative z-10 text-white" />
                  <span className="relative z-10 text-base font-black uppercase tracking-widest text-white">
                    {apartarProcessing ? "Creando apartado..." : "Confirmar Apartado"}
                  </span>
                </button>
              </div>
            </Motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ── Escáner de Cámara ──────────────────────────────────────────────── */}
      <CameraScannerModal
        open={showCameraScanner}
        onClose={() => setShowCameraScanner(false)}
        onDetected={code => {
          setShowCameraScanner(false);
          void handleScannedCode(code);
        }}
      />

      {/* ── Agregar stock a producto "No asignado" (self-service por tienda) ── */}
      {stockModalProduct && (
        <QuickStockModal
          productId={stockModalProduct.id}
          productName={stockModalProduct.name}
          kind={stockModalProduct.kind ?? "product"}
          onClose={() => {
            setStockModalProduct(null);
            // Trae stock fresco → el producto pasa de "No asignado" a vendible.
            void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
            void queryClient.invalidateQueries({ queryKey: queryKeys.mangas.all });
          }}
        />
      )}

      {/* ── Catálogo de Productos ──────────────────────────────────────────── */}
      {showCatalog && (
        <ProductCatalogModal
          products={products}
          onSelect={(p, level, qty) => { void addToCart(p, level ?? "a", qty ?? 1); }}
          onClose={() => setShowCatalog(false)}
          title={activeStore ? `Catálogo · ${activeStore.name}` : "Catálogo de Productos"}
          preventaMode={activeMesa.isPreventa}
          availableStock={catalogAvailableStock}
          reservedByMesa={catalogReservedByMesa}
          onRefresh={() => {
            void queryClient.invalidateQueries({ queryKey: queryKeys.products.all });
            toast.success("Actualizando catálogo…");
          }}
          isRefreshing={productsQuery.isFetching}
          onAddStock={(p) => {
            if (p.product_type === "bundle") { toast.info(BUNDLE_STOCK_FROM_PIECES); return; }
            setStockModalProduct({
              id: Number(p.id),
              name: p.name + (p.volume_number != null ? ` Vol. ${p.volume_number}` : ""),
              kind: p.product_type === "manga" ? "manga" : "product",
            });
          }}
        />
      )}

      {/* ── Modal: Imprimir Ticket ────────────────────────────────────────── */}
      {showPrintModal && lastCompletedSale && (
        <div style={{ position: "fixed", inset: 0, zIndex: 400, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}
            onClick={() => { setShowPrintModal(false); closePendingMesa(); }} />
          <div style={{ position: "relative", background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", borderRadius: 28, padding: 28, width: "100%", maxWidth: 380 }}>
            {/* Icon + title */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginBottom: 20 }}>
              <div style={{ width: 52, height: 52, borderRadius: 16, background: "rgba(224,34,26,0.1)", border: "1px solid rgba(224,34,26,0.25)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Printer size={24} color="#E0221A" />
              </div>
              <div style={{ textAlign: "center" }}>
                <p style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "var(--td-text-hi)" }}>¿Imprimir ticket?</p>
                <p style={{ margin: "4px 0 0", fontSize: 10, color: "var(--td-text-ghost)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.15em" }}>
                  Venta · {fmt(lastCompletedSale.total)}
                </p>
              </div>
            </div>

            {/* Sale summary — incluye la preventa (anticipo/liquidación) cuando
                la venta es mixta, igual que el ticket impreso. Antes solo
                listaba `items` (productos) y el anticipo no aparecía aunque
                contara en el total → confundía (total $450 vs líneas $350). */}
            <div style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", borderRadius: 16, padding: "12px 16px", marginBottom: 20, maxHeight: 200, overflowY: "auto" }}>
              {lastCompletedSale.preSaleCode && (
                <div style={{ paddingBottom: 6, marginBottom: 6, borderBottom: "1px solid var(--td-card-border)" }}>
                  <p style={{ margin: "0 0 4px", fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "#E0221A" }}>
                    ★ Preventa · {lastCompletedSale.preSaleCode}
                  </p>
                  {(lastCompletedSale.preSaleItems ?? []).map((it, i) => (
                    <div key={`pv${i}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "2px 0" }}>
                      <span style={{ fontSize: 11, color: "var(--td-text-hi)", fontWeight: 700 }}>
                        {it.name}
                        {/* cant × unitario para no leer el importe como precio por pieza */}
                        <span style={{ display: "block", fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>{it.quantity} × {fmt(it.unitPrice)}</span>
                      </span>
                      <span style={{ fontSize: 10, color: "var(--td-text-ghost)", fontWeight: 700 }}>{fmt(it.unitPrice * it.quantity)}</span>
                    </div>
                  ))}
                  <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 3 }}>
                    <span style={{ fontSize: 10, color: "var(--td-text-md)", fontWeight: 700 }}>
                      {lastCompletedSale.preSaleIsLiquidation ? "Liquidación" : "Anticipo"}
                    </span>
                    <span style={{ fontSize: 12, color: "#10b981", fontWeight: 900 }}>{fmt(lastCompletedSale.preSaleAnticipo ?? 0)}</span>
                  </div>
                </div>
              )}
              {lastCompletedSale.preSaleCode && lastCompletedSale.items.length > 0 && (
                <p style={{ margin: "0 0 4px", fontSize: 9, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-ghost)" }}>Productos</p>
              )}
              {lastCompletedSale.items.map((item, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", padding: "3px 0", borderBottom: i < lastCompletedSale.items.length - 1 ? "1px solid var(--td-card-border)" : "none" }}>
                  <span style={{ fontSize: 11, color: "var(--td-text-hi)", fontWeight: 700 }}>
                    {item.name}
                    <span style={{ display: "block", fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700 }}>{item.quantity} × {fmt(item.price)}</span>
                  </span>
                  <span style={{ fontSize: 11, color: "var(--td-text-md)", fontWeight: 700 }}>{fmt(item.price * item.quantity)}</span>
                </div>
              ))}
            </div>

            {/* Never ask checkbox */}
            <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20, cursor: "pointer" }}>
              <input type="checkbox" checked={printNeverAsk} onChange={e => setPrintNeverAsk(e.target.checked)}
                style={{ width: 16, height: 16, accentColor: "#E0221A", cursor: "pointer" }} />
              <span style={{ fontSize: 10, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.1em", userSelect: "none" }}>
                No preguntar de nuevo
              </span>
            </label>

            {/* Preference hint when checkbox is checked */}
            {printNeverAsk && (
              <p style={{ fontSize: 9, color: "var(--td-text-ghost)", marginBottom: 14, fontWeight: 600 }}>
                Al imprimir → futuras ventas imprimirán automáticamente. Al omitir → no se imprimirá.
              </p>
            )}

            {/* Buttons */}
            <div style={{ display: "flex", gap: 10 }}>
              <button
                onClick={() => {
                  if (printNeverAsk) localStorage.setItem(PRINT_PREF_KEY, "never");
                  setShowPrintModal(false);
                  // Mesa secundaria se cierra al cerrar el modal — sea omitir o imprimir.
                  closePendingMesa();
                }}
                style={{ flex: 1, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 14, color: "var(--td-text-lo)", padding: "11px", fontSize: 11, fontWeight: 900, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.1em" }}
              >
                Omitir
              </button>
              <button
                onClick={() => {
                  if (printNeverAsk) localStorage.setItem(PRINT_PREF_KEY, "auto");
                  doPrintTicket(lastCompletedSale);
                  setShowPrintModal(false);
                  // Espera medio segundo al setTimeout(print, 300) que abre la
                  // ventana del ticket antes de cerrar la mesa, para que el
                  // print no quede en estado raro si removeMesa cambia el active.
                  window.setTimeout(closePendingMesa, 500);
                }}
                style={{ flex: 2, background: "linear-gradient(135deg,#BB1100,#FF3322)", border: "none", borderRadius: 14, color: "#fff", padding: "11px", fontSize: 12, fontWeight: 900, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, textTransform: "uppercase", letterSpacing: "0.1em" }}
              >
                <Printer size={14} />
                Imprimir
              </button>
            </div>

            {/* Reset pref link */}
            {localStorage.getItem(PRINT_PREF_KEY) && localStorage.getItem(PRINT_PREF_KEY) !== "ask" && (
              <button
                onClick={() => { localStorage.removeItem(PRINT_PREF_KEY); }}
                style={{ display: "block", width: "100%", marginTop: 12, background: "none", border: "none", fontSize: 9, color: "var(--td-text-ghost)", cursor: "pointer", textDecoration: "underline", textTransform: "uppercase", letterSpacing: "0.1em" }}
              >
                Restablecer preferencia de impresión
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Popup: asignar cliente a la venta actual (scan TAD o botón User) ─ */}
      {assignCustomerPopup && (() => {
        const p = assignCustomerPopup;
        const closePopup = () => setAssignCustomerPopup(null);
        return (
          <div style={{ position: "fixed", inset: 0, zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
            <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }} onClick={closePopup} />
            <div style={{ position: "relative", background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", borderRadius: 24, width: "100%", maxWidth: 480, maxHeight: "85vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
              {/* Header */}
              <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "18px 22px", borderBottom: "1px solid var(--td-card-border)" }}>
                <div style={{ width: 38, height: 38, borderRadius: 12, background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.3)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <User size={18} color="#60A5FA" />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)" }}>
                    {p.mode === 'scan' ? "Socio Tadaima detectado" : "Asignar cliente"}
                  </p>
                  <p style={{ margin: 0, fontSize: 10, color: "var(--td-text-ghost)", fontWeight: 700 }}>
                    {p.mode === 'scan' ? `Tarjeta ${p.search}` : "Busca por nombre, teléfono, correo o tarjeta"}
                  </p>
                </div>
                <button onClick={closePopup} style={{ width: 32, height: 32, borderRadius: 9, background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--td-text-lo)" }}>
                  <X size={14} />
                </button>
              </div>

              {/* Body */}
              <div style={{ flex: 1, overflowY: "auto", padding: "18px 22px" }}>
                {p.mode === 'scan' && (
                  <>
                    {p.searching && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 32 }}>
                        <Loader2 size={28} className="animate-spin" style={{ color: "#60A5FA" }} />
                      </div>
                    )}
                    {!p.searching && p.candidate && (
                      <div style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", borderRadius: 14, padding: 16 }}>
                        <p style={{ margin: 0, fontSize: 16, fontWeight: 900, color: "var(--td-text-hi)" }}>
                          {p.candidate.type === 'local' ? p.candidate.customer.name : (p.candidate.ext.name ?? p.candidate.ext.external_member_id)}
                        </p>
                        <div style={{ marginTop: 8, fontSize: 12, color: "var(--td-text-ghost)", lineHeight: 1.6 }}>
                          {p.candidate.type === 'local' ? (
                            <>
                              {p.candidate.customer.phone && <div>📞 {p.candidate.customer.phone}</div>}
                              {p.candidate.customer.email && <div>✉️ {p.candidate.customer.email}</div>}
                              {p.candidate.customer.external_member_id && (
                                <div style={{ marginTop: 6 }}><SocioPill status={p.candidate.customer.member_status} /></div>
                              )}
                              <div style={{ marginTop: 6, color: "#10b981", fontWeight: 700 }}>Ya registrado en tu base</div>
                            </>
                          ) : (
                            <>
                              {p.candidate.ext.phone && <div>📞 {p.candidate.ext.phone}</div>}
                              {p.candidate.ext.email && <div>✉️ {p.candidate.ext.email}</div>}
                              {p.candidate.ext.nivel && <div>🏅 Nivel: {p.candidate.ext.nivel}</div>}
                              <div style={{ marginTop: 6 }}><SocioPill status={p.candidate.ext.estatus} /></div>
                              {!isExtEligible(p.candidate.ext) && (
                                <div style={{ marginTop: 4, color: "#F87171", fontWeight: 700 }}>Socio inactivo — entra a precio normal; el precio Socio se puede poner a mano</div>
                              )}
                              <div style={{ marginTop: 6, color: "#F59E0B", fontWeight: 700 }}>Se agregará a tu base al asignar</div>
                            </>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {p.mode === 'manual' && (
                  <>
                    <div style={{ position: "relative", marginBottom: 14 }}>
                      <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--td-text-ghost)" }} />
                      <input
                        type="text"
                        autoFocus
                        value={p.search}
                        onChange={e => setAssignCustomerPopup(prev => prev ? { ...prev, search: e.target.value } : null)}
                        placeholder="Nombre, teléfono, correo o tarjeta…"
                        style={{ width: "100%", boxSizing: "border-box", background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 12, outline: "none", padding: "10px 14px 10px 36px", fontSize: 13, fontWeight: 700, color: "var(--td-input-text)" }}
                      />
                    </div>
                    {p.searching && (
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: 18, background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: 12, marginBottom: 8 }}>
                        <Loader2 size={16} className="animate-spin" style={{ color: "#F59E0B" }} />
                        <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#F59E0B", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                          Buscando en socios Tadaima…
                        </p>
                      </div>
                    )}
                    {!p.searching && p.search.trim() && p.searchResults.locales.length === 0 && p.searchResults.externos.length === 0 && (
                      <p style={{ textAlign: "center", color: "var(--td-text-ghost)", fontSize: 12, padding: 16 }}>Sin coincidencias en tu base ni en socios Tadaima</p>
                    )}
                    {p.searchResults.locales.map(c => (
                      <button
                        key={`local-${c.id}`}
                        onClick={() => { void confirmAssignCustomer({ type: 'local', customer: c }); }}
                        disabled={p.assigning}
                        style={{ width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 6, background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", borderRadius: 12, cursor: p.assigning ? "default" : "pointer", color: "var(--td-text-hi)" }}
                      >
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 900 }}>{c.name}</p>
                        <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>{[c.phone, c.email].filter(Boolean).join(" · ") || "—"}</p>
                        {c.external_member_id && <SocioPill status={c.member_status} />}
                      </button>
                    ))}
                    {p.searchResults.externos.length > 0 && (
                      <p style={{ margin: "14px 4px 6px", fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.12em", color: "#F59E0B" }}>
                        Socios Tadaima
                      </p>
                    )}
                    {p.searchResults.externos.map(ext => (
                      <button
                        key={`ext-${ext.external_member_id}`}
                        onClick={() => { void confirmAssignCustomer({ type: 'external', ext }); }}
                        disabled={p.assigning}
                        style={{ width: "100%", textAlign: "left", padding: "10px 12px", marginBottom: 6, background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 12, cursor: p.assigning ? "default" : "pointer", color: "var(--td-text-hi)" }}
                      >
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 900 }}>{ext.name ?? ext.external_member_id}</p>
                        <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>{[ext.phone, ext.email].filter(Boolean).join(" · ") || ext.external_member_id}</p>
                        <SocioPill status={ext.estatus} />
                      </button>
                    ))}
                  </>
                )}
              </div>

              {/* Footer STICKY — modo manual: botón "+ Crear cliente nuevo" / form expandido.
                  Antes vivía al final del scroll → en listas largas tenías que bajar a buscarlo.
                  Ahora está siempre visible arriba del borde inferior del popup. */}
              {p.mode === 'manual' && (
                <div style={{
                  borderTop: "1px solid var(--td-card-border)",
                  padding: p.createForm.open ? "12px 22px 16px" : "12px 22px",
                  background: p.createForm.open ? "rgba(96,165,250,0.04)" : "transparent",
                }}>
                  {!p.createForm.open ? (
                    <button
                      onClick={() => setAssignCustomerPopup(prev => prev ? {
                        ...prev,
                        createForm: { ...prev.createForm, open: true, name: prev.search.trim() },
                      } : null)}
                      style={{ width: "100%", padding: "12px 14px", borderRadius: 12, background: "rgba(96,165,250,0.10)", border: "1px dashed rgba(96,165,250,0.5)", color: "#60A5FA", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, fontSize: 13, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em" }}
                    >
                      <UserPlus size={15} />
                      Crear cliente nuevo
                    </button>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <p style={{ margin: 0, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.12em", color: "#60A5FA" }}>Nuevo cliente</p>
                        <button
                          onClick={() => setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { open: false, name: "", phone: "", email: "", saving: false } } : null)}
                          disabled={p.createForm.saving}
                          style={{ background: "transparent", border: "none", color: "var(--td-text-lo)", fontSize: 10, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.08em", cursor: p.createForm.saving ? "default" : "pointer" }}
                        >
                          ✕ Cancelar
                        </button>
                      </div>
                      {/* Nombre — full width, grande, autoFocus */}
                      <input
                        autoFocus
                        type="text"
                        value={p.createForm.name}
                        onChange={e => setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, name: e.target.value } } : null)}
                        onKeyDown={e => { if (e.key === "Enter" && p.createForm.name.trim() && !p.createForm.saving) void submitCreateCustomer(); }}
                        placeholder="Nombre del cliente *"
                        style={{ background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 10, padding: "11px 14px", fontSize: 14, fontWeight: 700, color: "var(--td-input-text)", outline: "none" }}
                      />
                      {/* Teléfono + Email en grid 2-col — compactos, ambos opcionales.
                          Validación inline (Joel 2026-06-12): borde + label rojo en
                          cuanto el dato es inválido; el botón se bloquea. */}
                      {(() => {
                        const popupPhoneBad = !!p.createForm.phone.trim() && !isValidPhone(p.createForm.phone);
                        const popupEmailBad = !!p.createForm.email.trim() && !isValidEmail(p.createForm.email);
                        const popupBlocked = p.createForm.saving || !p.createForm.name.trim() || popupPhoneBad || popupEmailBad;
                        const errStyle: React.CSSProperties = { margin: "4px 2px 0", fontSize: 10, fontWeight: 700, color: "#f87171" };
                        return (
                          <>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                              <div style={{ minWidth: 0 }}>
                                <input
                                  type="tel"
                                  value={p.createForm.phone}
                                  onChange={e => setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, phone: e.target.value } } : null)}
                                  onKeyDown={e => { if (e.key === "Enter" && p.createForm.name.trim() && !p.createForm.saving) void submitCreateCustomer(); }}
                                  placeholder="Teléfono"
                                  style={{ width: "100%", background: "var(--td-input-bg)", border: `1px solid ${popupPhoneBad ? "rgba(248,113,113,0.7)" : "var(--td-input-border)"}`, borderRadius: 10, padding: "9px 12px", fontSize: 12, fontWeight: 700, color: "var(--td-input-text)", outline: "none", minWidth: 0 }}
                                />
                                {popupPhoneBad && <p style={errStyle}>Teléfono inválido — 10 dígitos</p>}
                              </div>
                              <div style={{ minWidth: 0 }}>
                                <input
                                  type="email"
                                  value={p.createForm.email}
                                  onChange={e => setAssignCustomerPopup(prev => prev ? { ...prev, createForm: { ...prev.createForm, email: e.target.value } } : null)}
                                  onKeyDown={e => { if (e.key === "Enter" && p.createForm.name.trim() && !p.createForm.saving) void submitCreateCustomer(); }}
                                  placeholder="Correo"
                                  style={{ width: "100%", background: "var(--td-input-bg)", border: `1px solid ${popupEmailBad ? "rgba(248,113,113,0.7)" : "var(--td-input-border)"}`, borderRadius: 10, padding: "9px 12px", fontSize: 12, fontWeight: 700, color: "var(--td-input-text)", outline: "none", minWidth: 0 }}
                                />
                                {popupEmailBad && <p style={errStyle}>Correo inválido (ej. cliente@correo.com)</p>}
                              </div>
                            </div>
                            <button
                              onClick={() => { void submitCreateCustomer(); }}
                              disabled={popupBlocked}
                              style={{ marginTop: 2, padding: "11px 14px", borderRadius: 10, background: "#10b981", border: "none", color: "#fff", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", cursor: p.createForm.saving ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: popupBlocked ? 0.5 : 1 }}
                            >
                              {p.createForm.saving ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                              Crear y asignar
                            </button>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              )}

              {/* Footer (solo modo scan con candidato) */}
              {p.mode === 'scan' && !p.searching && p.candidate && (
                <div style={{ display: "flex", gap: 10, padding: "14px 22px", borderTop: "1px solid var(--td-card-border)" }}>
                  <button
                    onClick={closePopup}
                    disabled={p.assigning}
                    style={{ flex: 1, padding: "11px 14px", borderRadius: 11, background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", color: "var(--td-text-lo)", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em", cursor: p.assigning ? "default" : "pointer", opacity: p.assigning ? 0.5 : 1 }}
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => { if (p.candidate) void confirmAssignCustomer(p.candidate); }}
                    disabled={p.assigning}
                    style={{ flex: 2, padding: "11px 14px", borderRadius: 11, background: "#10b981", border: "none", color: "#fff", fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em", cursor: p.assigning ? "default" : "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, opacity: p.assigning ? 0.6 : 1 }}
                  >
                    {p.assigning ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                    Asignar a esta venta
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── Modal: Clientes (acceso rápido desde toolbar) ─────────────────── */}
      {showClientsModal && (
        <div style={{ position: "fixed", inset: 0, zIndex: 400, display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.75)", backdropFilter: "blur(8px)" }}
            onClick={() => setShowClientsModal(false)} />
          <div style={{ position: "relative", background: "var(--td-popup-bg)", border: "1px solid var(--td-popup-border)", borderRadius: 28, width: "100%", maxWidth: 720, maxHeight: "85vh", display: "flex", flexDirection: "column" }}>
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "20px 24px", borderBottom: "1px solid var(--td-card-border)" }}>
              <div style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(96,165,250,0.12)", border: "1px solid rgba(96,165,250,0.3)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Users size={20} color="#60A5FA" />
              </div>
              <div style={{ flex: 1 }}>
                <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)" }}>Clientes</p>
                <p style={{ margin: 0, fontSize: 9, color: "var(--td-text-ghost)", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.12em" }}>
                  {clientsLocal.length} local{clientsLocal.length !== 1 ? "es" : ""}{clientsExternal.length > 0 ? ` · ${clientsExternal.length} socio${clientsExternal.length !== 1 ? "s" : ""} Tadaima` : ""}
                </p>
              </div>
              <button onClick={() => setShowClientsModal(false)} style={{ width: 36, height: 36, borderRadius: 10, background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--td-text-lo)" }}>
                <X size={16} />
              </button>
            </div>

            {/* Search */}
            <div style={{ padding: "14px 24px", borderBottom: "1px solid var(--td-card-border)" }}>
              <div style={{ position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--td-text-ghost)", pointerEvents: "none" }} />
                <input
                  type="text"
                  value={clientsSearch}
                  onChange={e => setClientsSearch(e.target.value)}
                  placeholder="Buscar por nombre, teléfono, correo o código de tarjeta…"
                  autoFocus
                  style={{ width: "100%", boxSizing: "border-box", background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 12, outline: "none", padding: "11px 14px 11px 38px", fontSize: 13, fontWeight: 700, color: "var(--td-input-text)" }}
                />
                {clientsSearch && (
                  <button onClick={() => setClientsSearch("")} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--td-text-lo)", display: "flex" }}>
                    <X size={14} />
                  </button>
                )}
              </div>
              <p style={{ margin: "6px 2px 0", fontSize: 10, color: "var(--td-text-ghost)" }}>
                Primero busca en tu base local; si no encuentra y la query tiene 2+ caracteres, busca en socios Tadaima.
              </p>
            </div>

            {/* List */}
            <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px" }}>
              {clientsSearching && clientsLocal.length === 0 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, padding: 18, background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.2)", borderRadius: 12, marginBottom: 8 }}>
                  <Loader2 size={16} className="animate-spin" style={{ color: "#F59E0B" }} />
                  <p style={{ margin: 0, fontSize: 11, fontWeight: 700, color: "#F59E0B", textTransform: "uppercase", letterSpacing: "0.08em" }}>
                    Buscando en socios Tadaima…
                  </p>
                </div>
              )}

              {!clientsSearching && clientsLocal.length === 0 && clientsExternal.length === 0 && (
                <div style={{ textAlign: "center", padding: 40, color: "var(--td-text-ghost)", fontSize: 12 }}>
                  {clientsSearch ? "Sin coincidencias en tu base ni en socios Tadaima" : "Sin clientes registrados"}
                </div>
              )}

              {/* Clientes locales */}
              {clientsLocal.map(c => {
                const idNum = Number(c.id);
                const isExpanded = expandedClientId === idNum;
                return (
                  <div key={`local-${c.id}`} style={{ background: "var(--td-card-bg)", border: "1px solid var(--td-card-border)", borderRadius: 14, marginBottom: 8, overflow: "hidden" }}>
                    <button
                      onClick={() => { void expandClient(c); }}
                      style={{ width: "100%", padding: "12px 14px", background: "transparent", border: "none", textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 12, color: "var(--td-text-hi)" }}
                    >
                      <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(96,165,250,0.12)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                        <User size={16} color="#60A5FA" />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <p style={{ margin: 0, fontSize: 13, fontWeight: 900 }}>{c.name}</p>
                        <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>
                          {[c.phone, c.email].filter(Boolean).join(" · ") || "—"}
                        </p>
                        {c.external_member_id && <SocioPill status={c.member_status} />}
                      </div>
                      <ChevronDown size={14} style={{ color: "var(--td-text-ghost)", transform: isExpanded ? "rotate(180deg)" : "none", transition: "transform 0.15s" }} />
                    </button>

                    {isExpanded && clientDetail && (
                      <div style={{ padding: "12px 14px", borderTop: "1px solid var(--td-card-border)", background: "rgba(0,0,0,0.18)" }}>
                        {clientDetail.loading ? (
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
                            <Loader2 size={20} className="animate-spin" style={{ color: "#60A5FA" }} />
                          </div>
                        ) : (
                          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                            <div>
                              <p style={{ margin: "0 0 6px", fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-ghost)" }}>
                                Tickets ({clientDetail.sales.length})
                              </p>
                              {clientDetail.sales.length === 0 ? (
                                <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>Sin tickets</p>
                              ) : (
                                clientDetail.sales.slice(0, 10).map(s => (
                                  <div key={`s-${s.id}`} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 11, color: "var(--td-text-hi)" }}>
                                    <span>#{s.id} · {new Date(s.created_at).toLocaleDateString("es-MX")}</span>
                                    <span style={{ fontWeight: 900 }}>{fmt(s.total)}</span>
                                  </div>
                                ))
                              )}
                            </div>
                            <div>
                              <p style={{ margin: "0 0 6px", fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.1em", color: "var(--td-text-ghost)" }}>
                                Preventas ({clientDetail.preSales.length})
                              </p>
                              {clientDetail.preSales.length === 0 ? (
                                <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>Sin preventas</p>
                              ) : (
                                clientDetail.preSales.slice(0, 10).map(p => (
                                  <div key={`p-${p.id}`} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 11, color: "var(--td-text-hi)" }}>
                                    <span>{p.code} · {p.status}</span>
                                    <span style={{ fontWeight: 900, color: "#F59E0B" }}>{fmt(p.total)}</span>
                                  </div>
                                ))
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Socios Tadaima externos (solo cuando no hay match local) */}
              {clientsExternal.length > 0 && (
                <div style={{ marginTop: 16 }}>
                  <p style={{ margin: "0 0 8px 4px", fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.12em", color: "#F59E0B" }}>
                    Socios Tadaima (no en tu base)
                  </p>
                  {clientsExternal.map(ext => {
                    const adding = addingExternalId === ext.external_member_id;
                    return (
                      <div key={`ext-${ext.external_member_id}`} style={{ background: "rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.25)", borderRadius: 14, padding: "12px 14px", marginBottom: 8, display: "flex", alignItems: "center", gap: 12 }}>
                        <div style={{ width: 36, height: 36, borderRadius: 10, background: "rgba(245,158,11,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          <User size={16} color="#F59E0B" />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: "var(--td-text-hi)" }}>
                            {ext.name ?? ext.external_member_id}
                          </p>
                          <p style={{ margin: 0, fontSize: 11, color: "var(--td-text-ghost)" }}>
                            {[ext.phone, ext.email].filter(Boolean).join(" · ") || ext.external_member_id}
                          </p>
                          {ext.estatus && <SocioPill status={ext.estatus} />}
                        </div>
                        <button
                          onClick={() => { void addExternalToDb(ext); }}
                          disabled={adding}
                          style={{ height: 32, padding: "0 14px", borderRadius: 10, background: "#F59E0B", border: "none", color: "#1a0a00", fontSize: 11, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.06em", cursor: adding ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6, opacity: adding ? 0.6 : 1 }}
                        >
                          {adding ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
                          Agregar
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Modal: Historial de Ventas ────────────────────────────────────── */}
      {/* Corte de Caja — abre tras cerrar sesión exitosamente */}
      {cashCloseSummary && (
        <CashCloseSummaryModal
          session={cashCloseSummary}
          open
          onClose={() => setCashCloseSummary(null)}
        />
      )}

      {/* Ventana de Cortes — vista rápida desde la Caja (acotada por rol en backend) */}
      <CortesModal
        open={showCortesModal}
        onClose={() => setShowCortesModal(false)}
        storeId={activeStore?.id}
      />

      {/* Impresora de tickets (QZ Tray) — configuración de ESTA máquina */}
      <PrinterConfigModal
        open={showPrinterModal}
        onClose={() => setShowPrinterModal(false)}
      />

      {correctPaymentTarget && (
        <CorrectPaymentModal
          sale={correctPaymentTarget}
          isAdmin={isAdmin}
          activeSessionId={cashSession?.id ?? null}
          onClose={() => setCorrectPaymentTarget(null)}
        />
      )}

      {/* ADR-016 Fase 3 — Modal de cancelación de ticket */}
      {cancelTarget && (
        <CancelTicketModal
          {...(cancelTarget.kind === 'sale'
            ? { kind: 'sale' as const, sale: cancelTarget.sale }
            : { kind: 'presale' as const, order: cancelTarget.order })}
          cashSessionId={cashSession?.id}
          onClose={() => setCancelTarget(null)}
          onSuccess={() => {
            setCancelTarget(null);
            // Cancelar devuelve stock y reversa caja — invalidación central
            // (historial, productos, inventario, ventas, folios, dashboards)
            // + el tab admin de cancelaciones.
            void queryClient.invalidateQueries({ queryKey: ['saleCancellations'] });
            invalidateAfterSale(queryClient, { presale: true });
          }}
        />
      )}

      {showHistorialModal && (
        /* Full-screen estilo dashboard (mismo patrón que el catálogo de
           Productos/Preventas) — el modal centrado de 560px se veía apretado
           con muchas ventas (Joel 2026-06-12). */
        <div style={{
          position: "fixed", inset: 0, zIndex: 400,
          background: "var(--td-popup-bg)",
          backdropFilter: "blur(24px)",
          display: "flex", flexDirection: "column",
        }}>

            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "14px 20px", borderBottom: "1px solid var(--td-panel-border)", background: "var(--td-panel-bg)", flexShrink: 0 }}>
              <div style={{ width: 40, height: 40, borderRadius: 12, background: "rgba(224,34,26,0.1)", border: "1px solid rgba(224,34,26,0.25)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <History size={18} color="#E0221A" />
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 900, color: "var(--td-text-hi)" }}>Historial del Día</h3>
                <p style={{ margin: "2px 0 0", fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.15em", display: "flex", alignItems: "center", gap: 6 }}>
                  {activeStore?.name ?? "Tienda"} · {historialEntries.length} eventos hoy
                  {historialRefreshing && (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, color: "#E0221A", opacity: 0.8 }}>
                      <Loader2 size={9} className="animate-spin" /> actualizando
                    </span>
                  )}
                </p>
              </div>

              {/* Buscador inteligente: ticket #, folio, cliente, producto, SKU o método */}
              <div style={{ position: "relative", flex: "1 1 160px", minWidth: 160, maxWidth: 320 }}>
                <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--td-text-ghost)", pointerEvents: "none" }} />
                <input
                  type="text"
                  value={historialSearch}
                  onChange={e => setHistorialSearch(e.target.value)}
                  placeholder="Ticket, folio, cliente, producto, método…"
                  style={{
                    width: "100%", boxSizing: "border-box",
                    background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)",
                    borderRadius: 12, padding: "9px 12px 9px 34px",
                    fontSize: 12, color: "var(--td-input-text)", outline: "none",
                  }}
                />
                {historialSearch && (
                  <button onClick={() => setHistorialSearch("")}
                    style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "none", border: "none", cursor: "pointer", color: "var(--td-text-ghost)", padding: 2 }}>
                    <X size={13} />
                  </button>
                )}
              </div>

              <button
                onClick={() => { void fetchHistorial(); }}
                title="Actualizar historial"
                style={{ display: "flex", alignItems: "center", gap: 6, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", borderRadius: 12, color: "var(--td-text-lo)", padding: "9px 14px", fontSize: 10, fontWeight: 900, cursor: "pointer", textTransform: "uppercase", letterSpacing: "0.12em", flexShrink: 0 }}
              >
                <RefreshCw size={13} className={historialRefreshing ? "animate-spin" : ""} />
                Actualizar
              </button>

              <button onClick={() => setShowHistorialModal(false)}
                title="Cerrar"
                style={{ width: 38, height: 38, borderRadius: 12, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", cursor: "pointer", color: "var(--td-text-lo)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                <X size={17} />
              </button>
            </div>

            {/* Contenido centrado, ancho de lectura cómodo. height 100% +
                minHeight 0 EXPLÍCITOS en toda la cadena: sin esto el alto
                dependía del stretch implícito del flex y la lista del
                historial no scrolleaba (Joel 2026-06-11). */}
            <div style={{ flex: 1, minHeight: 0, overflow: "hidden", display: "flex", justifyContent: "center" }}>
            <div style={{ width: "100%", maxWidth: 1000, height: "100%", padding: "16px 20px 20px", boxSizing: "border-box", display: "flex", flexDirection: "column", minHeight: 0 }}>

            {/* ADR-016 Fase 1 — Tabs/filtros del historial + método de pago (2026-10-08).
                Los contadores salen de historialView (misma lógica que la lista). */}
            {(() => {
              const chip = (isActive: boolean, tone: 'red' | 'danger'): React.CSSProperties => ({
                padding: '6px 12px',
                borderRadius: 10,
                fontSize: 10,
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.1em',
                cursor: 'pointer',
                background: isActive ? (tone === 'danger' ? 'rgba(239,68,68,0.15)' : 'rgba(224,34,26,0.12)') : 'var(--td-card-bg)',
                border: `1px solid ${isActive ? (tone === 'danger' ? 'rgba(239,68,68,0.35)' : 'rgba(224,34,26,0.30)') : 'var(--td-card-border)'}`,
                color: isActive ? (tone === 'danger' ? '#f87171' : '#E0221A') : 'var(--td-text-lo)',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                transition: 'all 0.15s',
              });
              const countStyle = (isActive: boolean): React.CSSProperties => ({
                background: isActive ? "var(--td-surface-strong)" : "var(--td-surface-soft)",
                borderRadius: 999,
                padding: '1px 6px',
                fontSize: 9,
              });
              return (
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginBottom: 10 }}>
                  {(['all', 'cancelled'] as const).map(f => {
                    const isActive = historialFilter === f;
                    const label = f === 'all' ? 'Todas' : 'Canceladas';
                    const count = f === 'all' ? historialEntries.length : historialView.cancelledCount;
                    return (
                      <button key={f} onClick={() => setHistorialFilter(f)} style={chip(isActive, f === 'cancelled' ? 'danger' : 'red')}>
                        {label}
                        <span style={countStyle(isActive)}>{count}</span>
                      </button>
                    );
                  })}
                  {/* Método de pago: "¿cuáles fueron las transferencias de hoy?" */}
                  <span aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'var(--td-card-border)', margin: '0 4px' }} />
                  {HISTORIAL_METHOD_OPTIONS.map(opt => {
                    const isActive = historialMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => setHistorialMethod(opt.value)}
                        title={opt.value === 'all' ? 'Todos los métodos de pago' : `Solo lo pagado con ${opt.label}`}
                        style={chip(isActive, 'red')}
                      >
                        {opt.label}
                        <span style={countStyle(isActive)}>{historialView.methodCounts[opt.value]}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Lista agrupada por hora y pintada por tandas (HistorialList,
                2026-10-19). El max-height sigue anclado al alto real de la pantalla. */}
            <HistorialList
              entries={historialVisible}
              loading={historialLoading}
              emptyText={historialEntries.length === 0
                ? 'Sin eventos registrados hoy'
                : historialSearch.trim()
                  ? `Sin resultados para "${historialSearch.trim()}"`
                  : historialMethod !== 'all'
                    ? `Sin ${historialFilter === 'cancelled' ? 'cancelaciones' : 'ventas'} con ${HISTORIAL_METHOD_OPTIONS.find(o => o.value === historialMethod)?.label ?? ''} hoy`
                    : historialFilter === 'cancelled' ? 'No hay cancelaciones hoy' : 'Sin eventos registrados hoy'}
              resetKey={`${historialFilter}|${historialMethod}|${historialSearch.trim().toLowerCase()}`}
              listRef={historialListRef}
              maxHeight={historialListMaxH}
              renderEntry={entry => {
                  const entryKey = `${entry.type}-${entry.data.id}`;
                  const isOpen = expandedEntryKey === entryKey;

                  // ── VENTA REGULAR ────────────────────────────────────────────
                  if (entry.type === 'sale') {
                    const sale = entry.data;
                    // buildPaymentSummary normaliza N pagos: "Tarjeta débito" →
                    // "Tarjeta", y 2 métodos distintos → "Mixto" (antes se leía
                    // solo payments[0] y una venta mixta salía como "Efectivo").
                    const methodLabel = buildPaymentSummary(sale).methodLabel;
                    // Desde 2026-09-30 toda venta vigente se cancela (también
                    // tarjeta: no sale efectivo, se devuelve en la terminal) y
                    // se le puede corregir el método de pago.
                    const canFix = sale.status === "completed" && (sale.cancellation_status ?? "none") === "none";
                    const itemCount = sale.items?.reduce((s, i) => s + i.quantity, 0) ?? 0;
                    const dateStr = sale.sold_at || sale.created_at;
                    // Rollup del descuento de la venta (v2 = Σ beneficios por
                    // línea; legacy = descuento global). El campo real del API
                    // es `discount` — antes se leía `discount_amount`, que no
                    // existe a nivel venta, y el chip "Descuento" nunca salía.
                    const discount = sale.discount;
                    return (
                      <div key={entryKey} style={{ background: "var(--td-card-bg)", border: `1px solid ${isOpen ? "rgba(224,34,26,0.3)" : "var(--td-card-border)"}`, borderRadius: 16, overflow: "hidden" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 14 }}>
                        <button type="button" onClick={() => setExpandedEntryKey(isOpen ? null : entryKey)} aria-expanded={isOpen}
                          style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "10px 4px 10px 14px", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "inherit", font: "inherit" }}>
                          <ChevronRight size={12} style={{ flexShrink: 0, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s", color: isOpen ? "#E0221A" : "var(--td-text-ghost)" }} />
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 9, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.12em" }}>#{sale.id}</span>
                              <span title={new Date(dateStr).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })} style={{ fontSize: 12, fontWeight: 800, color: "var(--td-text-hi)", fontVariantNumeric: "tabular-nums" }}>{ticketTime(dateStr)}</span>
                              {sale.customer?.name && <span style={{ fontSize: 10, color: "var(--td-text-ghost)", maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sale.customer.name}</span>}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                              <span style={{ fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.08em" }}>{methodLabel}</span>
                              <span style={{ fontSize: 9, color: "var(--td-text-ghost)" }}>· {itemCount} art.</span>
                              {/* Historial de toda la tienda (2026-09-30): quién cobró. */}
                              {sale.user?.name && <span style={{ fontSize: 9, color: "var(--td-text-ghost)", maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>· {sale.user.name}</span>}
                              {sale.status === "returned" && <span style={{ fontSize: 9, fontWeight: 900, color: "#f87171", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.30)", borderRadius: 999, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Cancelada</span>}
                              {sale.status !== "returned" && sale.cancellation_status === "partial" && <span style={{ fontSize: 9, fontWeight: 900, color: "#fbbf24", background: "rgba(245,158,11,0.12)", border: "1px solid rgba(245,158,11,0.30)", borderRadius: 999, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Cancelada parcial</span>}
                            </div>
                          </div>
                          {/* Cancelada total: −$X en ROJO = lo que se regresó (el
                              total quedó en $0 por el edit-in-place y no decía
                              nada). SIMBÓLICO: no se suma a ningún total — el
                              corte ya lo descuenta (Joel 2026-06-12). */}
                          {sale.status === "returned" && (sale.cancelled_amount ?? 0) > 0 ? (
                            <span style={{ fontSize: 14, fontWeight: 900, color: "#f87171", flexShrink: 0 }}>−{fmt(sale.cancelled_amount ?? 0)}</span>
                          ) : (
                            <span style={{ fontSize: 14, fontWeight: 900, color: sale.status === "returned" ? "#f87171" : "var(--td-text-hi)", flexShrink: 0, textDecoration: sale.status === "returned" ? "line-through" : "none", opacity: sale.status === "returned" ? 0.6 : 1 }}>
                              {fmt(sale.total)}
                              {sale.cancellation_status === "partial" && (sale.cancelled_amount ?? 0) > 0 && (
                                <span style={{ display: "block", fontSize: 9, fontWeight: 800, color: "#f87171", textDecoration: "none" }}>−{fmt(sale.cancelled_amount ?? 0)} canc.</span>
                              )}
                            </span>
                          )}
                          </button>
                          <button type="button" onClick={e => {
                            e.stopPropagation();
                            // Reconstrucción FIEL del ticket desde la venta guardada:
                            // método(s), efectivo/dólares/cambio y TC de la venta — antes
                            // se perdían (solo se pasaba el método y se usaba el TC de hoy).
                            const sum = buildPaymentSummary(sale);
                            doPrintTicket({
                              id: sale.id,
                              total: sale.total,
                              paymentMethod: sum.methodLabel,
                              ...(sum.isMixed ? { paymentBreakdown: sum.lines } : {}),
                              ...(sale.customer?.name ? { customerName: sale.customer.name } : {}),
                              items: (sale.items || []).map(i => ({
                                name: i.product?.name || String(i.product_id), quantity: i.quantity,
                                // Precio final con el aumento incluido (2026-09-29).
                                ...finalPriceLine(i.price, i.quantity, i.surcharge_amount ?? 0),
                                ...((i.discount_amount ?? 0) > 0
                                  ? {
                                      discountAmount: i.discount_amount ?? 0,
                                      // Stacking: si promo y manual conviven, la etiqueta une ambos.
                                      discountLabel: [
                                        i.promo_name ? `Promo ${i.promo_name}`.trim() : "",
                                        (() => {
                                          const promoAmt = i.promo_name ? Math.min(i.discount_amount ?? 0, i.promo_amount ?? ((i.promo_free_qty ?? 0) * i.price)) : 0;
                                          const manualAmt = (i.discount_amount ?? 0) - promoAmt;
                                          return manualAmt > 0.005 ? `Desc.${i.discount_reason ? ` ${DISCOUNT_REASON_LABELS[i.discount_reason as keyof typeof DISCOUNT_REASON_LABELS] ?? i.discount_reason}` : ""}` : "";
                                        })(),
                                      ].filter(Boolean).join(" + "),
                                    }
                                  : {}),
                                ...(i.is_gift ? { isGift: true } : {}),
                              })),
                              soldAt: dateStr,
                              // Totales del ticket: Σ descuentos (v2 o legacy) + subtotal previo
                              // (Σ importes impresos: con los aumentos ya incluidos).
                              ...((sale.discount ?? 0) > 0 ? { discountAmount: sale.discount, subtotalBeforeDiscount: sale.subtotal + (sale.surcharge ?? 0) } : {}),
                              ...(activeStore?.name ? { storeName: activeStore.name } : {}),
                              ...(sale.user?.name ? { cashierName: sale.user.name } : {}),
                              ...(sum.cashReceived != null ? { amountReceived: sum.cashReceived } : {}),
                              ...(sum.usd > 0 ? { amountReceivedUsd: sum.usd } : {}),
                              ...(sum.exchangeRate != null ? { exchangeRate: sum.exchangeRate } : {}),
                              ...(sum.change != null && sum.change > 0 ? { change: sum.change } : {}),
                            });
                          }}
                            title="Reimprimir ticket" aria-label={`Reimprimir ticket #${sale.id}`}
                            style={{ flexShrink: 0, padding: 0, width: 32, height: 32, borderRadius: 9, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--td-text-lo)" }}
                            onMouseEnter={e => { e.currentTarget.style.background = "rgba(224,34,26,0.1)"; e.currentTarget.style.borderColor = "rgba(224,34,26,0.3)"; e.currentTarget.style.color = "#E0221A"; }}
                            onMouseLeave={e => { e.currentTarget.style.background = "var(--td-input-bg)"; e.currentTarget.style.borderColor = "var(--td-input-border)"; e.currentTarget.style.color = "var(--td-text-lo)"; }}>
                            <Printer size={13} />
                          </button>
                          {canFix && (
                            <button type="button" onClick={e => { e.stopPropagation(); setCorrectPaymentTarget(sale); }}
                              title="Corregir método de pago" aria-label={`Corregir método de pago del ticket #${sale.id}`}
                              style={{ flexShrink: 0, padding: 0, width: 32, height: 32, borderRadius: 9, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--td-text-lo)" }}
                              onMouseEnter={e => { e.currentTarget.style.background = "rgba(59,130,246,0.12)"; e.currentTarget.style.borderColor = "rgba(59,130,246,0.35)"; e.currentTarget.style.color = "#60a5fa"; }}
                              onMouseLeave={e => { e.currentTarget.style.background = "var(--td-input-bg)"; e.currentTarget.style.borderColor = "var(--td-input-border)"; e.currentTarget.style.color = "var(--td-text-lo)"; }}>
                              <ArrowLeftRight size={14} />
                            </button>
                          )}
                          {sale.status !== "returned" && (
                            <button type="button" onClick={e => { e.stopPropagation(); setCancelTarget({ kind: 'sale', sale }); }}
                              title="Cancelar venta" aria-label={`Cancelar venta #${sale.id}`}
                              style={{ flexShrink: 0, padding: 0, width: 32, height: 32, borderRadius: 9, background: "var(--td-input-bg)", border: "1px solid var(--td-input-border)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "var(--td-text-lo)" }}
                              onMouseEnter={e => { e.currentTarget.style.background = "rgba(239,68,68,0.12)"; e.currentTarget.style.borderColor = "rgba(239,68,68,0.35)"; e.currentTarget.style.color = "#f87171"; }}
                              onMouseLeave={e => { e.currentTarget.style.background = "var(--td-input-bg)"; e.currentTarget.style.borderColor = "var(--td-input-border)"; e.currentTarget.style.color = "var(--td-text-lo)"; }}>
                              <XCircle size={15} />
                            </button>
                          )}
                        </div>
                        {isOpen && (
                          <div style={{ borderTop: "1px solid var(--td-card-border)", padding: "12px 14px 14px", background: MUTED }}>
                            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                              {(sale.items || []).length === 0
                                ? <p style={{ fontSize: 10, color: "var(--td-text-ghost)", textAlign: "center", padding: "8px 0" }}>Sin detalle</p>
                                : (sale.items || []).map((item, idx) => {
                                  // Descuentos v2 + stacking (2026-07-17): promo y descuento
                                  // manual CONVIVEN — parte promo derivada del snapshot
                                  // (free_qty × precio), el manual es el resto.
                                  const itemDisc = item.discount_amount ?? 0;
                                  // Aumento de precio (2026-09-29): suma al neto de la línea.
                                  const itemSur = item.surcharge_amount ?? 0;
                                  const itemNet = item.price * item.quantity - itemDisc + itemSur;
                                  const surReason = item.surcharge_reason
                                    ? (SURCHARGE_REASON_LABELS[item.surcharge_reason as keyof typeof SURCHARGE_REASON_LABELS] ?? item.surcharge_reason)
                                    : "";
                                  const promoPartAmt = item.promo_name ? Math.min(itemDisc, item.promo_amount ?? ((item.promo_free_qty ?? 0) * item.price)) : 0;
                                  const manualPartAmt = Math.max(0, Math.round((itemDisc - promoPartAmt) * 100) / 100);
                                  const discReason = item.discount_reason
                                    ? (DISCOUNT_REASON_LABELS[item.discount_reason as keyof typeof DISCOUNT_REASON_LABELS] ?? item.discount_reason)
                                    : "";
                                  return (
                                  <div key={idx} style={{ padding: "3px 0", borderBottom: idx < (sale.items || []).length - 1 ? "1px solid var(--td-divider)" : "none" }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                                      <span style={{ flex: 1, fontSize: 11, fontWeight: 700, color: "var(--td-text-hi)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                        {item.product?.name || `#${item.product_id}`}
                                        {item.is_gift && (
                                          <span data-testid="hist-gift-badge" style={{ marginLeft: 6, fontWeight: 900, color: GIFT_COLOR, textTransform: "uppercase", fontSize: 9, letterSpacing: "0.08em" }}>
                                            · Regalo{item.gift?.note ? ` (${item.gift.note})` : ""}
                                          </span>
                                        )}
                                        {item.comment && <span style={{ marginLeft: 6, fontWeight: 700, color: "#60A5FA" }}>· {item.comment}</span>}
                                      </span>
                                      {item.product?.sku && <span style={{ fontSize: 8, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.1em", flexShrink: 0 }}>{item.product.sku}</span>}
                                      <span style={{ fontSize: 10, color: "var(--td-text-ghost)", flexShrink: 0 }}>×{item.quantity}</span>
                                      <span style={{ fontSize: 10, fontWeight: 700, color: "var(--td-text-md)", flexShrink: 0, width: 52, textAlign: "right" }}>{fmt(item.price)}</span>
                                      <span style={{ fontSize: 11, fontWeight: 900, color: "var(--td-text-hi)", flexShrink: 0, width: 62, textAlign: "right", ...(itemDisc > 0 || itemSur > 0 ? { textDecoration: "line-through", color: "var(--td-text-ghost)", fontWeight: 700 } : {}) }}>{fmt(item.price * item.quantity)}</span>
                                    </div>
                                    {(itemDisc > 0 || itemSur > 0) && (
                                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 6, marginTop: 1, flexWrap: "wrap" }}>
                                        {promoPartAmt > 0 && (
                                          <span style={{ fontSize: 9, fontWeight: 900, color: "#34d399", background: "rgba(16,185,129,0.10)", border: "1px solid rgba(16,185,129,0.35)", borderRadius: 999, padding: "1px 7px" }}>
                                            Promo {item.promo_name ?? ""} −{fmt(promoPartAmt)}
                                          </span>
                                        )}
                                        {manualPartAmt > 0 && (
                                          <span style={{ fontSize: 9, fontWeight: 900, color: "#E0221A", background: "rgba(224,34,26,0.10)", border: "1px solid rgba(224,34,26,0.30)", borderRadius: 999, padding: "1px 7px" }}>
                                            Desc.{discReason ? ` ${discReason}` : ""} −{fmt(manualPartAmt)}
                                          </span>
                                        )}
                                        {itemSur > 0 && (
                                          <span
                                            title={[item.surcharge_note, sale.user?.name ? `Cobró: ${sale.user.name}` : ""].filter(Boolean).join(" · ")}
                                            style={{ fontSize: 9, fontWeight: 900, color: "#F59E0B", background: "rgba(245,158,11,0.10)", border: "1px solid rgba(245,158,11,0.35)", borderRadius: 999, padding: "1px 7px" }}
                                          >
                                            Aumento{surReason ? ` ${surReason}` : ""} +{fmt(itemSur)}{item.surcharge_note ? ` · ${item.surcharge_note}` : ""}
                                          </span>
                                        )}
                                        <span style={{ fontSize: 11, fontWeight: 900, color: "var(--td-text-hi)", flexShrink: 0, width: 62, textAlign: "right" }}>{fmt(itemNet)}</span>
                                      </div>
                                    )}
                                  </div>
                                  );
                                })}
                            </div>
                            {/* Detalle de lo cancelado (ADR-016) — snapshot + monto
                                regresado en rojo. Simbólico: el total ya lo descuenta. */}
                            {(sale.cancelled_items ?? []).length > 0 && (
                              <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "rgba(239,68,68,0.05)", border: "1px solid rgba(239,68,68,0.2)" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                  <p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "#f87171", textTransform: "uppercase", letterSpacing: "0.12em" }}>Cancelado · se regresó</p>
                                  <p style={{ margin: 0, fontSize: 12, fontWeight: 900, color: "#f87171" }}>−{fmt(sale.cancelled_amount ?? 0)}</p>
                                </div>
                                {(sale.cancelled_items ?? []).map((ci, ciIdx) => (
                                  <div key={ciIdx} style={{ display: "flex", alignItems: "center", gap: 8, padding: "2px 0", borderTop: "1px solid rgba(239,68,68,0.12)" }}>
                                    <span style={{ flex: 1, fontSize: 10, fontWeight: 700, color: "var(--td-text-md)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ci.name}</span>
                                    <span style={{ fontSize: 9, color: "var(--td-text-ghost)", flexShrink: 0 }}>×{ci.qty_cancelled || ci.quantity}</span>
                                    <span style={{ fontSize: 9, fontWeight: 700, color: "var(--td-text-ghost)", flexShrink: 0, width: 52, textAlign: "right" }}>{fmt(ci.price)}</span>
                                    <span style={{ fontSize: 10, fontWeight: 900, color: "#f87171", flexShrink: 0, width: 66, textAlign: "right" }}>−{fmt(ci.line_total)}</span>
                                  </div>
                                ))}
                                <p style={{ margin: "4px 0 0", fontSize: 8, color: "var(--td-text-ghost)" }}>
                                  Ya descontado del total y del corte — no se resta dos veces.
                                </p>
                              </div>
                            )}
                            {/* Cómo se pagó — método(s) + efectivo/dólares/cambio.
                                Antes el desglose de pago solo salía si había varios
                                métodos; el efectivo y los dólares no se veían nunca. */}
                            {(() => {
                              const pay = buildPaymentSummary(sale);
                              return (
                                <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "var(--td-input-bg)", border: "1px solid var(--td-card-border)" }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                    <span style={{ fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.12em" }}>Cómo se pagó</span>
                                    <span style={{ fontSize: 10, fontWeight: 900, color: "var(--td-text-hi)" }}>{pay.methodLabel}</span>
                                  </div>
                                  {pay.isMixed && pay.lines.map((l, li) => (
                                    <div key={li} style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-ghost)", marginTop: 3 }}><span>· {l.name}</span><span>{fmt(l.amount)}</span></div>
                                  ))}
                                  {pay.cashReceived != null && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-md)", marginTop: 3 }}><span>Recibido</span><span>{fmt(pay.cashReceived)}</span></div>
                                  )}
                                  {pay.hasUsd && pay.pesosCash != null && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-ghost)" }}><span>· Pesos</span><span>{fmt(pay.pesosCash)}</span></div>
                                  )}
                                  {pay.hasUsd && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#f59e0b" }}><span>· Dólares</span><span>${pay.usd.toFixed(2)} USD{pay.exchangeRate ? ` (≈ ${fmt(pay.usdAsMxn)} a $${pay.exchangeRate.toFixed(2)})` : ""}</span></div>
                                  )}
                                  {pay.change != null && pay.change > 0 && (
                                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, fontWeight: 900, color: "var(--td-text-hi)", marginTop: 3 }}><span>Cambio</span><span>{fmt(pay.change)}</span></div>
                                  )}
                                </div>
                              );
                            })()}
                            <div style={{ display: "flex", justifyContent: "flex-end", gap: 16, paddingTop: 8, borderTop: "1px solid var(--td-card-border)" }}>
                              {typeof discount === "number" && discount > 0 && <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>Descuento</p><p style={{ margin: "2px 0 0", fontSize: 12, fontWeight: 900, color: "#f59e0b" }}>-{fmt(discount)}</p></div>}
                              <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>Total</p><p style={{ margin: "2px 0 0", fontSize: 15, fontWeight: 900, color: "#E0221A" }}>{fmt(sale.total)}</p></div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  // ── PREVENTA ORDER (standalone o parte de un par mixto) ─────────
                  const order = entry.data;
                  const paidAmt = order.paid_amount ?? 0;
                  const balance = order.balance ?? 0;
                  const orderItems = order.items ?? [];

                  // Check if this presale is paired with a regular sale
                  const pair = mixedPairs.find(p => p.preSaleOrderId === order.id);
                  const pairedSale = pair
                    ? (historialEntries.find(e => e.type === 'sale' && e.data.id === pair.saleId)?.data as SaleDetail | undefined)
                    : undefined;
                  const isMixed = pairedSale != null;
                  // Igual que arriba: normalizado por si la venta ligada fue mixta.
                  const regularMethod = pairedSale ? buildPaymentSummary(pairedSale).methodLabel : "Efectivo";
                  const regularTotal = pairedSale?.total ?? 0;
                  const regularItems = pairedSale?.items ?? [];
                  const grandTotal = paidAmt + regularTotal;
                  // Cómo se pagó el folio (y su venta emparejada), con dólares,
                  // recibido y cambio (2026-12-07: los dólares de una mesa solo de
                  // preventa se guardan en el pago del folio).
                  const presalePay = buildPresalePaymentSummary(order, pairedSale);

                  return (
                    <div key={entryKey} style={{ background: isMixed ? "rgba(139,92,246,0.04)" : "rgba(245,158,11,0.04)", border: `1px solid ${isOpen ? (isMixed ? "rgba(139,92,246,0.45)" : "rgba(245,158,11,0.45)") : (isMixed ? "rgba(139,92,246,0.25)" : "rgba(245,158,11,0.2)")}`, borderRadius: 16, overflow: "hidden" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 14 }}>
                      <button type="button" onClick={() => setExpandedEntryKey(isOpen ? null : entryKey)} aria-expanded={isOpen}
                        style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10, padding: "10px 4px 10px 14px", background: "none", border: "none", cursor: "pointer", textAlign: "left", color: "inherit", font: "inherit" }}>
                        <ChevronRight size={12} style={{ flexShrink: 0, transform: isOpen ? "rotate(90deg)" : "none", transition: "transform 0.15s", color: isOpen ? (isMixed ? "#a78bfa" : "#f59e0b") : (isMixed ? "rgba(139,92,246,0.5)" : "rgba(245,158,11,0.5)") }} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                            <span style={{ fontSize: 8, fontWeight: 900, color: isMixed ? "#a78bfa" : "#f59e0b", background: isMixed ? "rgba(139,92,246,0.12)" : "rgba(245,158,11,0.12)", border: `1px solid ${isMixed ? "rgba(139,92,246,0.3)" : "rgba(245,158,11,0.3)"}`, borderRadius: 999, padding: "1px 6px", textTransform: "uppercase", letterSpacing: "0.1em", flexShrink: 0 }}>
                              {isMixed ? "Mixto" : "Preventa"}
                            </span>
                            <span style={{ fontSize: 10, fontWeight: 900, color: isMixed ? "#a78bfa" : "#f59e0b", fontFamily: "monospace" }}>{order.code}</span>
                            <span title={new Date(order.created_at).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })} style={{ fontSize: 12, fontWeight: 800, color: "var(--td-text-hi)", fontVariantNumeric: "tabular-nums" }}>{ticketTime(order.created_at)}</span>
                            {order.customer?.name && <span style={{ fontSize: 10, color: "var(--td-text-ghost)", maxWidth: 120, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{order.customer.name}</span>}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                            <span style={{ fontSize: 9, color: "var(--td-text-ghost)" }}>{orderItems.length} art. preventa{isMixed ? ` + ${regularItems.length} art. venta` : ""}</span>
                            {/* Status delivered (preventa 100% liquidada) resalta en verde */}
                            {order.status === "cancelled" ? (
                              <span style={{ fontSize: 9, fontWeight: 900, color: "#f87171", background: "rgba(239,68,68,0.12)", border: "1px solid rgba(239,68,68,0.30)", borderRadius: 999, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Cancelada</span>
                            ) : order.status === "delivered" ? (
                              <span style={{ fontSize: 9, fontWeight: 900, color: "#34d399", background: "rgba(52,211,153,0.1)", border: "1px solid rgba(52,211,153,0.3)", borderRadius: 999, padding: "2px 8px", textTransform: "uppercase", letterSpacing: "0.08em" }}>Liquidada · {fmt(paidAmt)} cobrado</span>
                            ) : (
                              <>
                                {paidAmt > 0 && <span style={{ fontSize: 9, color: "#34d399", fontWeight: 700 }}>Anticipo {fmt(paidAmt)}</span>}
                                {paidAmt === 0 && !isMixed && <span style={{ fontSize: 9, color: "var(--td-text-ghost)", fontStyle: "italic" }}>Sin anticipo</span>}
                                {balance > 0 && !isMixed && <span style={{ fontSize: 9, color: "#f59e0b", fontWeight: 700 }}>Pendiente {fmt(balance)}</span>}
                              </>
                            )}
                            {isMixed && regularTotal > 0 && <span style={{ fontSize: 9, color: "#E0221A", fontWeight: 700 }}>Venta {fmt(regularTotal)}</span>}
                          </div>
                        </div>
                        {/* Monto grande = lo cobrado HOY, no el valor total de la preventa.
                            Para liquidada/anticipo: paid_amount (lo que entró a caja hoy).
                            Para mixto: anticipo de preventa + venta regular = grandTotal. */}
                        <span style={{ fontSize: 14, fontWeight: 900, color: order.status === "cancelled" ? "#f87171" : order.status === "delivered" ? "#34d399" : (isMixed ? "#a78bfa" : "#f59e0b"), flexShrink: 0, textDecoration: order.status === "cancelled" ? "line-through" : "none", opacity: order.status === "cancelled" ? 0.6 : 1 }} title={`Valor total de la preventa: ${fmt(order.total ?? 0)}`}>
                          {fmt(isMixed ? grandTotal : paidAmt)}
                        </span>
                        </button>
                        <button type="button"
                          onClick={e => {
                            e.stopPropagation();
                            doPrintTicket({
                              total: isMixed ? grandTotal : paidAmt,
                              paymentMethod: presalePay.lines.length > 0 ? presalePay.methodLabel : (isMixed ? regularMethod : "Efectivo"),
                              ...(presalePay.isMixed ? { paymentBreakdown: presalePay.lines } : {}),
                              ...(presalePay.cashReceived != null ? { amountReceived: presalePay.cashReceived } : {}),
                              ...(presalePay.usd > 0 ? { amountReceivedUsd: presalePay.usd } : {}),
                              ...(presalePay.exchangeRate != null ? { exchangeRate: presalePay.exchangeRate } : {}),
                              ...(presalePay.change != null && presalePay.change > 0 ? { change: presalePay.change } : {}),
                              ...(order.customer?.name ? { customerName: order.customer.name } : {}),
                              ...(order.customer?.phone ? { customerPhone: order.customer.phone } : {}),
                              ...(order.customer?.email ? { customerEmail: order.customer.email } : {}),
                              items: isMixed ? regularItems.map(i => ({ name: i.product?.name || String(i.product_id), quantity: i.quantity, price: i.price })) : [],
                              soldAt: order.created_at,
                              preSaleCode: order.code,
                              preSaleItems: orderItems.map(i => ({ name: i.catalog?.product_name ?? `Artículo #${i.id}`, quantity: i.quantity, unitPrice: i.unit_price })),
                              preSaleAnticipo: paidAmt,
                              // delivered → el ticket muestra "SALDO $0 ✓ LIQUIDADO"
                              preSaleIsLiquidation: order.status === "delivered",
                            });
                          }}
                          title="Imprimir ticket" aria-label={`Imprimir ticket del folio ${order.code}`}
                          style={{ flexShrink: 0, padding: 0, width: 32, height: 32, borderRadius: 9, background: isMixed ? "rgba(139,92,246,0.08)" : "rgba(245,158,11,0.08)", border: `1px solid ${isMixed ? "rgba(139,92,246,0.2)" : "rgba(245,158,11,0.2)"}`, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: isMixed ? "rgba(139,92,246,0.6)" : "rgba(245,158,11,0.6)" }}
                          onMouseEnter={e => { e.currentTarget.style.background = isMixed ? "rgba(139,92,246,0.15)" : "rgba(245,158,11,0.15)"; e.currentTarget.style.color = isMixed ? "#a78bfa" : "#f59e0b"; }}
                          onMouseLeave={e => { e.currentTarget.style.background = isMixed ? "rgba(139,92,246,0.08)" : "rgba(245,158,11,0.08)"; e.currentTarget.style.color = isMixed ? "rgba(139,92,246,0.6)" : "rgba(245,158,11,0.6)"; }}>
                          <Printer size={13} />
                        </button>
                        {/* Folio sin entregas → cancelar completo. Con piezas ya
                            entregadas (liquidado o entrega parcial) → revertir la
                            última entrega y su cobro, para corregir un folio que
                            se cobró por error (Joel 2026-11-13; del 2026-06-13 a
                            esa fecha un folio liquidado no tenía botón). */}
                        {order.status !== "cancelled" && (
                          <button type="button" onClick={e => { e.stopPropagation(); setCancelTarget({ kind: 'presale', order }); }}
                            title={orderItems.some(it => it.status === "delivered") || order.status === "delivered" ? "Revertir la última entrega" : "Cancelar folio"}
                            aria-label={`${orderItems.some(it => it.status === "delivered") || order.status === "delivered" ? "Revertir entrega del" : "Cancelar"} folio ${order.code}`}
                            style={{ flexShrink: 0, padding: 0, width: 32, height: 32, borderRadius: 9, background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.22)", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", color: "rgba(239,68,68,0.7)" }}
                            onMouseEnter={e => { e.currentTarget.style.background = "rgba(239,68,68,0.18)"; e.currentTarget.style.color = "#f87171"; }}
                            onMouseLeave={e => { e.currentTarget.style.background = "rgba(239,68,68,0.08)"; e.currentTarget.style.color = "rgba(239,68,68,0.7)"; }}>
                            <XCircle size={15} />
                          </button>
                        )}
                      </div>
                      {isOpen && (
                        <div style={{ borderTop: `1px solid ${isMixed ? "rgba(139,92,246,0.15)" : "rgba(245,158,11,0.15)"}`, padding: "12px 14px 14px", background: MUTED }}>

                          {/* Preventa items section. El badge muestra lo COBRADO
                              (anticipo o liquidación) — no el precio total del
                              folio, que confundía (pagó $100 de anticipo, no $1,100). */}
                          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 0 6px", flexWrap: "wrap" }}>
                            <p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "#f59e0b", textTransform: "uppercase", letterSpacing: "0.12em" }}>★ Preventa · {order.code}</p>
                            <span style={{ padding: "1px 8px", borderRadius: 8, fontSize: 8, fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.08em", background: order.status === "delivered" ? "rgba(52,211,153,0.15)" : "rgba(245,158,11,0.15)", color: order.status === "delivered" ? "#34d399" : "#f59e0b", border: `1px solid ${order.status === "delivered" ? "rgba(52,211,153,0.3)" : "rgba(245,158,11,0.3)"}` }}>
                              {order.status === "delivered" ? "Liquidación" : "Anticipo"} {fmt(paidAmt)}
                            </span>
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                            {orderItems.length === 0
                              ? <p style={{ fontSize: 10, color: "var(--td-text-ghost)", textAlign: "center", padding: "8px 0" }}>Sin artículos</p>
                              : (() => {
                                  // Repartimos lo COBRADO (anticipo/liquidación = paidAmt) entre
                                  // los items proporcional a su precio, para que la columna de
                                  // montos sume el TOTAL COBRADO (ej. 100 preventa + 90 + 130 + 130 = 450).
                                  // El precio total del folio queda como referencia chica.
                                  const itemsSubtotal = orderItems.reduce((s, i) => s + (i.subtotal ?? 0), 0);
                                  return orderItems.map((item, idx) => {
                                    const itemPaid = itemsSubtotal > 0
                                      ? paidAmt * ((item.subtotal ?? 0) / itemsSubtotal)
                                      : (idx === 0 ? paidAmt : 0);
                                    return (
                                      <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0", borderBottom: idx < orderItems.length - 1 ? "1px solid var(--td-divider)" : "none" }}>
                                        <span style={{ flex: 1, fontSize: 11, fontWeight: 700, color: "var(--td-text-hi)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.catalog?.product_name ?? `Artículo #${item.id}`}</span>
                                        <span style={{ fontSize: 8, color: item.status === "delivered" ? "#34d399" : "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.08em", flexShrink: 0 }}>{item.status === "delivered" ? "Entregado" : "Pendiente"}</span>
                                        <span style={{ fontSize: 10, color: "var(--td-text-ghost)", flexShrink: 0 }}>×{item.quantity}</span>
                                        {/* Precio total del folio = referencia chica (NO es lo cobrado). */}
                                        <span style={{ fontSize: 9, fontWeight: 600, color: "var(--td-text-ghost)", flexShrink: 0, width: 76, textAlign: "right" }} title="Precio del producto — no es lo cobrado">precio {fmt(item.subtotal ?? 0)}</span>
                                        {/* Lo COBRADO de esta preventa — suma con los productos al total. */}
                                        <span style={{ fontSize: 11, fontWeight: 900, color: "#34d399", flexShrink: 0, width: 62, textAlign: "right" }} title="Lo cobrado (anticipo/liquidación)">{fmt(itemPaid)}</span>
                                      </div>
                                    );
                                  });
                                })()}
                          </div>

                          {/* Regular sale items section (only for mixed) */}
                          {isMixed && regularItems.length > 0 && (
                            <>
                              <p style={{ margin: "8px 0 6px", fontSize: 8, fontWeight: 900, color: "#E0221A", textTransform: "uppercase", letterSpacing: "0.12em" }}>Productos vendidos</p>
                              <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                                {regularItems.map((item, idx) => (
                                  <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, padding: "3px 0", borderBottom: idx < regularItems.length - 1 ? "1px solid var(--td-divider)" : "none" }}>
                                    <span style={{ flex: 1, fontSize: 11, fontWeight: 700, color: "var(--td-text-hi)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{item.product?.name || `#${item.product_id}`}</span>
                                    <span style={{ fontSize: 10, color: "var(--td-text-ghost)", flexShrink: 0 }}>×{item.quantity}</span>
                                    <span style={{ fontSize: 10, fontWeight: 700, color: "var(--td-text-md)", flexShrink: 0, width: 52, textAlign: "right" }}>{fmt(item.price)}</span>
                                    <span style={{ fontSize: 11, fontWeight: 900, color: "var(--td-text-hi)", flexShrink: 0, width: 62, textAlign: "right" }}>{fmt(item.price * item.quantity)}</span>
                                  </div>
                                ))}
                              </div>
                            </>
                          )}

                          {/* Cómo se pagó — igual que en una venta: método(s) +
                              efectivo, dólares y cambio. */}
                          {presalePay.lines.length > 0 && (
                            <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 10, background: "var(--td-input-bg)", border: "1px solid var(--td-card-border)" }}>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <span style={{ fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase", letterSpacing: "0.12em" }}>Cómo se pagó</span>
                                <span style={{ fontSize: 10, fontWeight: 900, color: "var(--td-text-hi)" }}>{presalePay.methodLabel}</span>
                              </div>
                              {presalePay.isMixed && presalePay.lines.map((l, li) => (
                                <div key={li} style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-ghost)", marginTop: 3 }}><span>· {l.name}</span><span>{fmt(l.amount)}</span></div>
                              ))}
                              {presalePay.cashReceived != null && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-md)", marginTop: 3 }}><span>Recibido</span><span>{fmt(presalePay.cashReceived)}</span></div>
                              )}
                              {presalePay.hasUsd && presalePay.pesosCash != null && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "var(--td-text-ghost)" }}><span>· Pesos</span><span>{fmt(presalePay.pesosCash)}</span></div>
                              )}
                              {presalePay.hasUsd && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, color: "#f59e0b" }}><span>· Dólares</span><span>${presalePay.usd.toFixed(2)} USD{presalePay.exchangeRate ? ` (≈ ${fmt(presalePay.usdAsMxn)} a $${presalePay.exchangeRate.toFixed(2)})` : ""}</span></div>
                              )}
                              {presalePay.change != null && presalePay.change > 0 && (
                                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9, fontWeight: 900, color: "var(--td-text-hi)", marginTop: 3 }}><span>Cambio</span><span>{fmt(presalePay.change)}</span></div>
                              )}
                            </div>
                          )}

                          {/* Totals */}
                          <div style={{ display: "flex", justifyContent: "flex-end", gap: 16, paddingTop: 8, borderTop: `1px solid ${isMixed ? "rgba(139,92,246,0.15)" : "rgba(245,158,11,0.15)"}` }}>
                            {paidAmt > 0 && <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>{order.status === "delivered" ? "Liquidación" : "Anticipo preventa"}</p><p style={{ margin: "2px 0 0", fontSize: 13, fontWeight: 900, color: "#34d399" }}>{fmt(paidAmt)}</p></div>}
                            {isMixed && regularTotal > 0 && <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>Productos</p><p style={{ margin: "2px 0 0", fontSize: 13, fontWeight: 900, color: "#E0221A" }}>{fmt(regularTotal)}</p></div>}
                            {!isMixed && balance > 0 && <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>Saldo</p><p style={{ margin: "2px 0 0", fontSize: 13, fontWeight: 900, color: "#f59e0b" }}>{fmt(balance)}</p></div>}
                            <div style={{ textAlign: "right" }}><p style={{ margin: 0, fontSize: 8, fontWeight: 900, color: "var(--td-text-ghost)", textTransform: "uppercase" }}>{isMixed ? "Total cobrado" : "Total preventa"}</p><p style={{ margin: "2px 0 0", fontSize: 13, fontWeight: 900, color: isMixed ? "#a78bfa" : "var(--td-text-hi)" }}>{fmt(isMixed ? grandTotal : (order.total ?? 0))}</p></div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
              }}
            />

            </div>
            </div>
        </div>
      )}

      {/* ══════════════ ATAJOS FLOTANTES: OTRAS VENTAS ABIERTAS ══════════════ */}
      {/* Solo con >1 mesa. Abajo-IZQUIERDA para no taparse con el panel de cobro;
          con muchas ventas en espera scrollea adentro y se puede plegar
          (OtherSalesDock, 2026-10-19). */}
      <OtherSalesDock
        mesas={dockSales}
        activeMesaId={activeMesaId}
        onSelect={setActiveMesaId}
        onRemove={removeMesa}
      />
    </div>
  );
}
