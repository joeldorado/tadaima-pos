// Tablas por producto del Excel de Ventas (Efectivo, Tarjeta, Transferencias,
// cada una normal o solo Manga) · Preventas · Devoluciones. TOTAL, IVA, neto y
// utilidad van como FÓRMULAS de Excel (con el valor ya calculado).
import { isTomoLine } from "@/lib/productKind";
import type { GroupedProduct, PresaleFolioRow, PresaleRow } from "./reportTypes";
import { fmt, fmtDate } from "./reportFormat";
import {
  AMBER, GRAY, GREEN, MONEY_FMT, RED, SKY, align, cellMoney, sectionHeader, subHeader, cellName, cellQty, cellRef, fill, font, rowRange, sumFormula,
  totalLabel, totalMoney, totalQty, type CellStyle, type SheetBuilder,
} from "./excelSheet";

/** Azul cielo = producto SIN costo capturado (Ruben, 2026-12-21). Solo para quien ve costos: sin el
 *  permiso el costo llega vacío y se pintaría todo. Un regalo va en costo 0 a propósito. */
const NO_COST_FILL = fill(SKY);
const withNoCostFill = (s: CellStyle): CellStyle => ({ ...s, fill: NO_COST_FILL });

/** Fila del encabezado de las tablas en cada pestaña (abajo del título y periodo). */
export const FIRST_TABLE_ROW = 4;
export const FIRST_DATA_ROW = FIRST_TABLE_ROW + 2;

const lc = (n: string) => n.toLowerCase();
export const isCardMethod = (n: string): boolean =>
  ["tarjeta", "credit", "debito", "débito", "tpv", "terminal"].some((k) => lc(n).includes(k));
export const isTransferMethod = (n: string): boolean =>
  ["transfer", "deposit", "spei"].some((k) => lc(n).includes(k));
/** Efectivo y dólares: lo que entra al cajón físico. */
export const isCashLike = (n: string): boolean =>
  ["efectivo", "cash", "dolar", "dólar", "usd"].some((k) => lc(n).includes(k));

// Manga Nacional = tomos (product_type 'manga') y paquetes de tomos (2026-11-30, `isTomoLine`).
const MANGA_BLUE = "1D4ED8";
const MANGA_FILL = fill("DBEAFE");
export const isManga = (g: GroupedProduct): boolean => isTomoLine(g);
const cellNameManga: CellStyle = { font: font({ bold: true, color: MANGA_BLUE }), alignment: align("left", "middle", true) };

/** Un paquete lleva su SKU junto al nombre (2026-11-30): «Paquete Frieren 1-3 (PAQT-0001)». */
const nameWithSku = (g: GroupedProduct): string => (g.product_type === "bundle" && g.sku ? `${g.name} (${g.sku})` : g.name);

export const displayName = (g: GroupedProduct) => (g.show_cost_tag ? `${nameWithSku(g)} · Costo ${fmt(g.cost_tag ?? 0)}` : nameWithSku(g));

/** Piezas y venta del producto cobradas con los métodos que cumplen `pred`. */
function methodPart(g: GroupedProduct, pred: (name: string) => boolean): { qty: number; revenue: number } {
  let qty = 0;
  let revenue = 0;
  // Incluye los "(Devuelto)" negativos de devoluciones legacy: netean contra su venta.
  for (const [name, data] of Object.entries(g.payment_breakdown)) {
    if (!pred(name)) continue;
    qty += data.qty;
    revenue += data.revenue;
  }
  return { qty, revenue };
}

/** Costo por PIEZAS del método (costo unitario × piezas), no por ingresos. */
const costByPieces = (g: GroupedProduct, qty: number) => (g.total_quantity ? (g.total_cost / g.total_quantity) * qty : 0);

/** Columna numérica de una tabla por producto. `formula` = fórmula del renglón (si no, valor). */
interface ColumnSpec {
  key: string;
  header: string;
  qty?: boolean;
  color: string;
  /** Si se provee, sobreescribe `color` según el valor calculado (ej. rojo cuando es negativo). */
  colorFn?: (v: number) => string;
  bold?: boolean;
  /** Valor ya calculado del renglón (también es el `cached` de la fórmula). */
  value: (g: GroupedProduct) => number;
  formula?: (r: number, ref: (key: string, r: number) => string) => string;
  /** Si true, la fila de TOTAL deja esta celda vacía (ej. Costo Unitario no se suma). */
  noSum?: boolean;
}

interface ProductTable {
  col: number;
  totalText: string;
  columns: ColumnSpec[];
  /** Columna cuya celda azul de Manga suma al cuadro del resumen. */
  mangaKey: string;
  /** El usuario ve costos: marca en azul cielo los renglones sin costo. */
  canViewCost: boolean;
}

/** Celda con el subtotal de manga de una tabla (para el cuadro del resumen). */
export interface MangaSubtotal {
  ref: string;
  value: number;
}

export interface TableResult {
  /** Siguiente fila libre. */
  next: number;
  manga: MangaSubtotal | null;
  /** Celda del TOTAL de cada columna (por `key`) y su valor; vacío si la tabla no tiene renglones. */
  totals: Record<string, MangaSubtotal>;
}

export const tableWidth = (t: Pick<ProductTable, "columns">): number => t.columns.length + 1;

export function drawTableHeaders(sh: SheetBuilder, t: ProductTable, subBg: string, nameHeader = "Producto", headerRow = FIRST_TABLE_ROW + 1): void {
  const style: CellStyle = { font: font({ bold: true, color: "FFFFFF" }), fill: fill(subBg), alignment: align("center", "middle", true) };
  sh.set(headerRow, t.col, nameHeader, style);
  t.columns.forEach((c, i) => sh.set(headerRow, t.col + 1 + i, c.header, style));
  sh.height(headerRow, 20);
}

/** Renglón de resumen (TOTAL / Manga): SUM de cada columna sobre `rows`. */
function sumRow(
  sh: SheetBuilder, r: number, t: ProductTable, label: string, rows: readonly number[], groups: readonly GroupedProduct[],
  styles: { label: CellStyle; qty: CellStyle; money: (color: string) => CellStyle },
): void {
  sh.set(r, t.col, label, styles.label);
  t.columns.forEach((c, i) => {
    if (c.noSum) return; // columnas informativas (ej. Costo Unitario) no se suman
    const value = groups.reduce((a, g) => a + c.value(g), 0);
    const cached = c.qty ? Number(value.toFixed(1)) : value;
    const color = c.colorFn ? c.colorFn(value) : c.color;
    const style = c.qty ? styles.qty : styles.money(color);
    if (rows.length > 0) sh.setF(r, t.col + 1 + i, sumFormula(t.col + 1 + i, rows), cached, style);
    else sh.set(r, t.col + 1 + i, 0, style);
  });
  sh.height(r, 20);
}

const totalStyles = { label: totalLabel, qty: totalQty, money: totalMoney };
const mangaStyles = {
  label: { font: font({ bold: true, color: MANGA_BLUE }), fill: MANGA_FILL, alignment: align("left") } as CellStyle,
  qty: { font: font({ bold: true, color: MANGA_BLUE }), fill: MANGA_FILL, alignment: align("center") } as CellStyle,
  money: (): CellStyle => ({ numFmt: MONEY_FMT, font: font({ bold: true, color: MANGA_BLUE }), fill: MANGA_FILL, alignment: align("right") }),
};

/**
 * Tabla por producto y TOTAL; con `mangaRow`, además el renglón azul "Manga
 * Nacional (incluido)". Los productos ya vienen ordenados por categoría A-Z,
 * sin encabezado ni subtotal por categoría: el orden queda implícito (Ruben
 * 2026-10-03). `groups` ya viene filtrado a los productos de la tabla.
 */
export function drawProductTable(sh: SheetBuilder, t: ProductTable, groups: readonly GroupedProduct[], mangaRow = true, dataStartRow = FIRST_DATA_ROW): TableResult {
  if (groups.length === 0) return { next: dataStartRow, manga: null, totals: {} };
  const colOf = (key: string) => t.col + 1 + t.columns.findIndex((c) => c.key === key);
  const ref = (key: string, r: number) => cellRef(r, colOf(key));

  let r = dataStartRow;
  const productRows: number[] = [];
  const mangaRows: number[] = [];
  for (const g of groups) {
    const noCost = t.canViewCost && !g.is_gift && g.total_cost === 0 && g.total_quantity > 0;
    const nameStyle = noCost ? withNoCostFill(isManga(g) ? cellNameManga : cellName) : (isManga(g) ? cellNameManga : cellName);
    sh.set(r, t.col, displayName(g), nameStyle);
    t.columns.forEach((c, ci) => {
      const v = c.value(g);
      const color = c.colorFn ? c.colorFn(v) : c.color;
      const base = c.qty ? cellQty : cellMoney(color, c.bold);
      const style = noCost ? withNoCostFill(base) : base;
      const cached = c.qty ? Number(v.toFixed(1)) : v;
      if (c.formula) sh.setF(r, t.col + 1 + ci, c.formula(r, ref), cached, style);
      else sh.set(r, t.col + 1 + ci, cached, style);
    });
    sh.height(r, 20);
    productRows.push(r);
    if (isManga(g)) mangaRows.push(r);
    r++;
  }

  sumRow(sh, r, t, t.totalText, productRows, groups, totalStyles);
  const totals = Object.fromEntries(t.columns.map((c) => [
    c.key, { ref: ref(c.key, r), value: groups.reduce((a, g) => a + c.value(g), 0) },
  ]));
  if (!mangaRow) return { next: r + 1, manga: null, totals };
  const mRow = r + 1;
  sumRow(sh, mRow, t, "📘 MANGA NACIONAL (incluido)", mangaRows, groups.filter(isManga), mangaStyles);
  const mangaCol = t.columns.find((c) => c.key === t.mangaKey)!;
  return {
    next: mRow + 1,
    manga: { ref: ref(t.mangaKey, mRow), value: groups.filter(isManga).reduce((a, g) => a + mangaCol.value(g), 0) },
    totals,
  };
}

/** Efectivo y Transferencias: Producto · Cant · [Costo] · Venta · [Utilidad]. */
export function methodTable(col: number, pred: (n: string) => boolean, label: string, totalText: string, canViewCost: boolean): ProductTable {
  const qty = (g: GroupedProduct) => methodPart(g, pred).qty;
  const revenue = (g: GroupedProduct) => methodPart(g, pred).revenue;
  const cost = (g: GroupedProduct) => costByPieces(g, qty(g));
  return {
    col,
    totalText,
    mangaKey: "venta",
    canViewCost,
    columns: [
      { key: "qty", header: `Cant. ${label}`, qty: true, color: GRAY, value: qty },
      ...(canViewCost ? [{ key: "costoUnit", header: "Costo Unitario", color: GRAY, noSum: true, value: (g: GroupedProduct) => g.cost_tag ?? 0 }] : []),
      ...(canViewCost ? [{
        key: "costo", header: "Costo Producto", color: GRAY, value: cost,
        formula: (r: number, ref: (k: string, r: number) => string) => `${ref("qty", r)}*${ref("costoUnit", r)}`,
      }] : []),
      { key: "venta", header: `Venta ${label}`, color: GREEN, bold: true, value: revenue },
      ...(canViewCost ? [{
        key: "util", header: `Utilidad ${label}`, color: GREEN, colorFn: (v: number) => v < 0 ? RED : GREEN, bold: true,
        value: (g: GroupedProduct) => revenue(g) - cost(g),
        formula: (r: number, ref: (k: string, r: number) => string) => `${ref("venta", r)}-${ref("costo", r)}`,
      }] : []),
    ],
  };
}

/** Tarjeta: IVA = Comisión × tasa; Neto = Bruto − Comisión − IVA; Utilidad = Neto − Costo. */
export function cardTable(col: number, canViewCost: boolean, ivaRate: number, totalText = "TOTAL TARJETA"): ProductTable {
  const part = (g: GroupedProduct) => methodPart(g, isCardMethod);
  const comm = (g: GroupedProduct) => g.commission_amount || 0;
  const net = (g: GroupedProduct) => part(g).revenue - comm(g) * (1 + ivaRate);
  const cost = (g: GroupedProduct) => costByPieces(g, part(g).qty);
  return {
    col,
    totalText,
    mangaKey: "bruto",
    canViewCost,
    columns: [
      { key: "qty", header: "Cant. Tarjeta", qty: true, color: GRAY, value: (g) => part(g).qty },
      { key: "bruto", header: "Bruto Tarjeta", color: GRAY, value: (g) => part(g).revenue },
      ...(canViewCost ? [{ key: "costoUnit", header: "Costo Unitario", color: GRAY, noSum: true, value: (g: GroupedProduct) => g.cost_tag ?? 0 }] : []),
      ...(canViewCost ? [{
        key: "costo", header: "Costo Producto", color: GRAY, value: cost,
        formula: (r: number, ref: (k: string, r: number) => string) => `${ref("qty", r)}*${ref("costoUnit", r)}`,
      }] : []),
      { key: "comm", header: "Comisión TPV", color: RED, value: comm },
      {
        key: "iva", header: `IVA (${Math.round(ivaRate * 100)}%)`, color: AMBER, value: (g) => comm(g) * ivaRate,
        formula: (r, ref) => `${ref("comm", r)}*${ivaRate}`,
      },
      {
        key: "neto", header: "Neto Tarjeta", color: GREEN, colorFn: (v: number) => v < 0 ? RED : GREEN, bold: true, value: net,
        formula: (r, ref) => `${ref("bruto", r)}-${ref("comm", r)}-${ref("iva", r)}`,
      },
      ...(canViewCost ? [{
        key: "util", header: "Utilidad Tarjeta", color: GREEN, colorFn: (v: number) => v < 0 ? RED : GREEN, bold: true,
        value: (g: GroupedProduct) => net(g) - cost(g),
        formula: (r: number, ref: (k: string, r: number) => string) => `${ref("neto", r)}-${ref("costo", r)}`,
      }] : []),
    ],
  };
}

/** Productos con movimiento en el método (preventas fuera: van en su propia tabla). */
export const withMethod = (groups: readonly GroupedProduct[], pred: (n: string) => boolean): GroupedProduct[] =>
  groups.filter((g) => {
    const { qty, revenue } = methodPart(g, pred);
    return qty !== 0 || revenue !== 0;
  });

export const PRESALE_COLS = (canViewCost: boolean, withCommission = false): number =>
  (canViewCost ? 8 : 5) + (withCommission ? 2 : 0);

/** ¿La tabla de Preventas lleva columnas de comisión? Solo si algún renglón la trae (Tarjeta). */
export const presaleHasCommission = (rows: readonly PresaleRow[]): boolean =>
  rows.some((r) => (r.comision ?? 0) > 0);

/** Totales de la fila "TOTAL PREVENTAS" (para enlazar con el Resumen). `null` si la tabla vino vacía. */
export interface PresaleTotals {
  apartado: MangaSubtotal;
  costoNeto?: MangaSubtotal;
  utilidad?: MangaSubtotal;
  /** Solo con comisión (Tarjeta, 2026-11-23): comisión TPV, su IVA y abonado neto (abonado − comisión − IVA). */
  comision?: MangaSubtotal;
  iva?: MangaSubtotal;
  neto?: MangaSubtotal;
}

export interface PresaleResult {
  /** Siguiente fila libre. */
  next: number;
  totals: PresaleTotals | null;
}

/**
 * Preventas (con su encabezado en la fila `top`): Producto · Cant ·
 * [Costo Unitario] · Abonado · Pendiente · Pactado(=Abonado+Pendiente) ·
 * [Comisión TPV · IVA] · [Costo · Utilidad]. Costo Unitario va justo después de la
 * cantidad, igual que en las tablas de productos regulares (methodTable/cardTable).
 *
 * Comisión (preventa con Tarjeta, 2026-11-23, autorizado por Pier): con
 * `ivaRate` y algún renglón con comisión, se agregan Comisión TPV e IVA
 * (= Comisión × tasa) y la Utilidad queda Abonado − Comisión − IVA − Costo,
 * igual que la tabla de Tarjeta. Sin comisión la tabla queda como siempre.
 */
export function drawPresales(
  sh: SheetBuilder, rows: readonly PresaleRow[], col: number, canViewCost: boolean,
  top = FIRST_TABLE_ROW, label = " 4. APARTADOS Y PREVENTAS", ivaRate?: number,
): PresaleResult {
  const withComm = ivaRate != null && presaleHasCommission(rows);
  const rate = ivaRate ?? 0;
  sectionHeader(sh, top, col, col + PRESALE_COLS(canViewCost, withComm) - 1, label, "AA66FF");
  subHeader(sh, top + 1, col, [
    "Producto", "Cant. Preventa", ...(canViewCost ? ["Costo Unitario"] : []), "Abonado", "Pendiente", "Pactado",
    ...(withComm ? ["Comisión TPV", `IVA (${Math.round(rate * 100)}%)`] : []),
    ...(canViewCost ? ["Costo Producto", "Utilidad"] : []),
  ], "CC88FF");
  const first = top + 2;
  const abonoCol = canViewCost ? col + 3 : col + 2; // columna de "Abonado" (se recorre 1 si hay Costo Unitario)
  const commCol = abonoCol + 3;
  const ivaCol = abonoCol + 4;
  const costCol = withComm ? abonoCol + 5 : abonoCol + 3; // "Costo Producto"
  const commOf = (p: PresaleRow) => (withComm ? p.comision ?? 0 : 0);
  const utilOf = (p: PresaleRow) => p.utilidad - commOf(p) * (1 + rate);
  let r = first;
  for (const p of rows) {
    // costoReal: una liquidada cuyo anticipo ya cubrió el costo queda en costoNeto 0 y sí tiene costo.
    const noCost = canViewCost && p.costoReal <= 0 && p.costoNeto === 0 && p.qty > 0;
    const s = (base: CellStyle): CellStyle => (noCost ? withNoCostFill(base) : base);
    sh.set(r, col, p.name, s(cellName));
    sh.set(r, col + 1, p.qty, s(cellQty));
    if (canViewCost) {
      const costoUnit = p.qty !== 0 ? p.costoNeto / p.qty : 0;
      sh.set(r, col + 2, costoUnit, s(cellMoney(GRAY))); // informativo: no entra a TOTAL PREVENTAS
    }
    sh.set(r, abonoCol, p.apartado, s(cellMoney(GREEN, true)));
    sh.set(r, abonoCol + 1, p.deuda, s(cellMoney(RED, true)));
    sh.setF(r, abonoCol + 2, `${cellRef(r, abonoCol)}+${cellRef(r, abonoCol + 1)}`, p.pactado, s(cellMoney(GRAY)));
    if (withComm) {
      sh.set(r, commCol, commOf(p), s(cellMoney(RED)));
      sh.setF(r, ivaCol, `${cellRef(r, commCol)}*${rate}`, commOf(p) * rate, s(cellMoney(AMBER)));
    }
    if (canViewCost) {
      sh.setF(r, costCol, `${cellRef(r, col + 1)}*${cellRef(r, col + 2)}`, p.costoNeto, s(cellMoney(GRAY)));
      // Modelo del dueño: apartada → costo = abono (utilidad $0); liquidada → venta − costo.
      // Con Tarjeta también resta la comisión y su IVA (los absorbe la tienda).
      const commPart = withComm ? `-${cellRef(r, commCol)}-${cellRef(r, ivaCol)}` : "";
      const util = utilOf(p);
      sh.setF(r, costCol + 1, `${cellRef(r, abonoCol)}${commPart}-${cellRef(r, costCol)}`, util, s(cellMoney(util < 0 ? RED : GREEN, true)));
    }
    sh.height(r, 20);
    r++;
  }
  if (rows.length === 0) return { next: r, totals: null };
  const all = rowRange(first, r - 1);
  const sum = (pick: (p: PresaleRow) => number) => rows.reduce((a, p) => a + pick(p), 0);
  const tApartado = sum((p) => p.apartado);
  const tCostoNeto = sum((p) => p.costoNeto);
  const tUtil = sum(utilOf);
  sh.set(r, col, "TOTAL PREVENTAS", totalLabel);
  sh.setF(r, col + 1, sumFormula(col + 1, all), sum((p) => p.qty), totalQty);
  // Costo Unitario no se suma: es informativo, igual que en las demás tablas.
  sh.setF(r, abonoCol, sumFormula(abonoCol, all), tApartado, totalMoney(GREEN));
  sh.setF(r, abonoCol + 1, sumFormula(abonoCol + 1, all), sum((p) => p.deuda), totalMoney(RED));
  sh.setF(r, abonoCol + 2, sumFormula(abonoCol + 2, all), sum((p) => p.pactado), totalMoney(GRAY));
  const totals: PresaleTotals = { apartado: { ref: cellRef(r, abonoCol), value: tApartado } };
  if (withComm) {
    const tComm = sum(commOf);
    sh.setF(r, commCol, sumFormula(commCol, all), tComm, totalMoney(RED));
    sh.setF(r, ivaCol, sumFormula(ivaCol, all), tComm * rate, totalMoney(AMBER));
    totals.comision = { ref: cellRef(r, commCol), value: tComm };
    totals.iva = { ref: cellRef(r, ivaCol), value: tComm * rate };
    totals.neto = {
      ref: `(${cellRef(r, abonoCol)}-${cellRef(r, commCol)}-${cellRef(r, ivaCol)})`,
      value: tApartado - tComm * (1 + rate),
    };
  }
  if (canViewCost) {
    sh.setF(r, costCol, sumFormula(costCol, all), tCostoNeto, totalMoney(GRAY));
    sh.setF(r, costCol + 1, sumFormula(costCol + 1, all), tUtil, totalMoney(tUtil < 0 ? RED : GREEN));
    totals.costoNeto = { ref: cellRef(r, costCol), value: tCostoNeto };
    totals.utilidad = { ref: cellRef(r, costCol + 1), value: tUtil };
  }
  sh.height(r, 20);
  return { next: r + 1, totals };
}

export const PRESALE_FOLIO_COLS = 9;
const METHOD_LABEL: Record<PresaleFolioRow["method"], string> = { cash: "Efectivo", card: "Tarjeta", transfer: "Transferencia", other: "Otro" };
const METHOD_COLOR: Record<PresaleFolioRow["method"], string> = { cash: GREEN, card: "3388CC", transfer: "CC9944", other: GRAY };
const PRODUCT_HDR_FILL = fill("3D2A5C");
const cellFolio: CellStyle = { font: font({ bold: true }), alignment: align("left") };
const cellPlain: CellStyle = { alignment: align("left") };
const cellEstado = (liquidada: boolean): CellStyle => ({ font: font({ bold: true, color: liquidada ? GREEN : AMBER }), alignment: align("center") });
const cellMethod = (m: PresaleFolioRow["method"]): CellStyle => ({ font: font({ bold: true, color: METHOD_COLOR[m] }), alignment: align("center") });

/**
 * Preventas POR FOLIO (rediseño 2026-10-09): un renglón por folio+producto+pago,
 * agrupado por PRODUCTO y, dentro de cada producto, por método de pago
 * (Efectivo → Tarjeta → Transferencia — ya vienen ordenados por
 * `sortPresaleFolioRows`). Columnas: Folio · Cliente · Total · Anticipo ·
 * Pendiente · Estado · Tienda · Fecha · Método.
 */
export function drawPresaleFolios(sh: SheetBuilder, rows: readonly PresaleFolioRow[], col: number, top = FIRST_TABLE_ROW, label = " 4. APARTADOS Y PREVENTAS"): number {
  const w = PRESALE_FOLIO_COLS;
  sectionHeader(sh, top, col, col + w - 1, label, "AA66FF");
  subHeader(sh, top + 1, col, ["Folio", "Cliente", "Total", "Anticipo", "Pendiente", "Estado", "Tienda", "Fecha", "Método"], "CC88FF");

  let r = top + 2;
  let lastProduct: string | null = null;
  let productRows: number[] = [];
  let productAnticipo = 0;
  const allAnticipoRows: number[] = [];

  const closeProductGroup = () => {
    if (lastProduct === null || productRows.length === 0) return;
    sh.set(r, col, `Total ${lastProduct}`, totalLabel);
    sh.setF(r, col + 3, sumFormula(col + 3, productRows), productAnticipo, totalMoney(GREEN));
    sh.height(r, 18);
    r++;
  };

  for (const row of rows) {
    if (row.productName !== lastProduct) {
      closeProductGroup();
      sh.merge(r, col, col + w - 1);
      sh.set(r, col, row.productName, { font: font({ bold: true, color: "FFFFFF" }), fill: PRODUCT_HDR_FILL, alignment: align("left") });
      sh.height(r, 20);
      r++;
      lastProduct = row.productName;
      productRows = [];
      productAnticipo = 0;
    }
    sh.set(r, col, row.folio, cellFolio);
    sh.set(r, col + 1, row.cliente, cellPlain);
    sh.set(r, col + 2, row.total, cellMoney(GRAY));
    sh.set(r, col + 3, row.anticipo, cellMoney(GREEN, true));
    sh.set(r, col + 4, row.pendiente, cellMoney(RED));
    sh.set(r, col + 5, row.estado, cellEstado(row.estado === "Liquidada"));
    sh.set(r, col + 6, row.tienda, cellPlain);
    sh.set(r, col + 7, fmtDate(row.fecha), cellPlain);
    sh.set(r, col + 8, METHOD_LABEL[row.method], cellMethod(row.method));
    sh.height(r, 20);
    productRows.push(r);
    productAnticipo += row.anticipo;
    allAnticipoRows.push(r);
    r++;
  }
  closeProductGroup();

  if (allAnticipoRows.length === 0) return r;
  r++; // separa el total general del último subtotal de producto
  sh.set(r, col, "TOTAL PREVENTAS", totalLabel);
  const totalTotal = rows.reduce((a, p) => a + p.total, 0);
  const totalAnticipo = rows.reduce((a, p) => a + p.anticipo, 0);
  const totalPendiente = rows.reduce((a, p) => a + p.pendiente, 0);
  sh.set(r, col + 2, totalTotal, totalMoney(GRAY));
  sh.setF(r, col + 3, sumFormula(col + 3, allAnticipoRows), totalAnticipo, totalMoney(GREEN));
  sh.set(r, col + 4, totalPendiente, totalMoney(RED));
  sh.height(r, 20);
  return r + 1;
}

export const RETURN_COLS = 3;

/** Devoluciones (con su encabezado en la fila `top`): Producto · Cant. Devuelta · Monto Devuelto. */
export function drawReturns(sh: SheetBuilder, groups: readonly GroupedProduct[], col: number, top = FIRST_TABLE_ROW): number {
  sectionHeader(sh, top, col, col + RETURN_COLS - 1, " 5. DEVOLUCIONES Y CANCELACIONES", "FF7755");
  subHeader(sh, top + 1, col, ["Producto", "Cant. Devuelta", "Monto Devuelto"], "FF8866");
  const returned = groups.filter((g) => (g.returned_quantity || 0) > 0 || (g.returned_revenue || 0) > 0);
  const first = top + 2;
  let r = first;
  for (const g of returned) {
    sh.set(r, col, displayName(g), cellName);
    sh.set(r, col + 1, g.returned_quantity || 0, { font: font({ bold: true, color: RED }), alignment: align("center") });
    sh.set(r, col + 2, g.returned_revenue || 0, cellMoney(RED, true));
    sh.height(r, 20);
    r++;
  }
  if (returned.length === 0) return r;
  const all = rowRange(first, r - 1);
  sh.set(r, col, "TOTAL DEVOLUCIONES", totalLabel);
  sh.setF(r, col + 1, sumFormula(col + 1, all), returned.reduce((a, g) => a + (g.returned_quantity || 0), 0), totalQty);
  sh.setF(r, col + 2, sumFormula(col + 2, all), returned.reduce((a, g) => a + (g.returned_revenue || 0), 0), totalMoney(RED));
  sh.height(r, 20);
  return r + 1;
}
