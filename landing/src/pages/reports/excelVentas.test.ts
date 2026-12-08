import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import type { SaleDetail } from "@tadaima/api";
import { buildGroupedProducts, buildPaymentBreakdown } from "./buildReportData";
import { addVentasSheets } from "./excelVentas";
import type { PresaleFolioRow, PresaleRow, ReportExportParams } from "./reportTypes";

// Excel de Ventas en pestañas (2026-10-05): una tabla por pestaña, los tomos
// (Manga Nacional) en pestañas propias y los totales como fórmulas.
const METHODS: Record<string, { id: number; name: string }> = {
  cash: { id: 1, name: "Efectivo" },
  card: { id: 2, name: "Tarjeta Débito" },
  transfer: { id: 4, name: "Transferencia" },
};

let nextId = 1;
const sale = (method: keyof typeof METHODS, item: Record<string, unknown>, over: Partial<SaleDetail> = {}): SaleDetail => {
  const id = nextId++;
  const total = Number(item.total) - Number(item.discount_amount ?? 0);
  return {
    id, store_id: 1, user_id: 1, customer_id: null, draft_id: null,
    subtotal: Number(item.total), discount: Number(item.discount_amount ?? 0), surcharge: 0, total,
    commission_amount: method === "card" ? 5 : 0,
    status: "completed", cancellation_status: "none",
    customer: null, user: { id: 1, name: "Ana" },
    items: [{ id: id * 10, created_at: "2026-10-03T18:00:00Z", ...item }],
    payments: [{ id, payment_method_id: METHODS[method]!.id, terminal_id: null, amount: total, commission_amount: 0, payment_method: METHODS[method], created_at: "2026-10-03T18:00:00Z" }],
    sold_at: "2026-10-03T18:00:00Z", created_at: "2026-10-03T18:00:00Z",
    ...over,
  } as SaleDetail;
};

const sticker = { product_id: 1, product_name: "Sticker", quantity: 3, price: 30, total: 90, product: { id: 1, name: "Sticker", sku: "S", categories: ["Accesorios"] } };
const tomo = { product_id: 2, product_name: "Tomo 21", quantity: 2, price: 150, total: 300, product: { id: 2, name: "Tomo 21", sku: "T", product_type: "manga", categories: ["Manga"] } };
const etb = (over: Record<string, unknown> = {}) => ({ product_id: 3, product_name: "ETB", quantity: 1, price: 100, total: 100, product: { id: 3, name: "ETB", sku: "E", categories: ["TCG"] }, ...over });

const SALES: SaleDetail[] = [
  sale("cash", sticker),
  sale("cash", tomo),
  sale("card", etb()),
  sale("card", { ...tomo, quantity: 1, total: 150 }),
  sale("transfer", { ...tomo, quantity: 1, total: 150 }),
  sale("transfer", etb({ discount_amount: 50, benefit_type: "discount", discount_reason: "cortesia", discount_note: "cliente frecuente", total: 100 })),
];

const PRESALE: PresaleRow = {
  productId: 9, name: "Preventa X (Apartada)", entregado: false, qty: 2,
  apartado: 300, deuda: 700, pactado: 1000, costoReal: 800, costoNeto: 300, utilidad: 0,
};

const PRESALE_CASH: PresaleRow = {
  productId: 11, name: "Figura Y (Liquidada)", entregado: true, qty: 1,
  apartado: 400, deuda: 0, pactado: 400, costoReal: 250, costoNeto: 250, utilidad: 150,
};

const PRESALE_FOLIO: PresaleFolioRow = {
  productId: 9, productName: "Preventa X", folio: "PREV-00001", cliente: "Jorge González",
  total: 1000, anticipo: 300, pendiente: 700, estado: "Apartada", tienda: "Tadaima MACRO",
  fecha: "2026-10-03T18:00:00Z", method: "cash",
};

function buildBook(canViewCost = false, incomeMovements: ReportExportParams["incomeMovements"] = [], cardPresales: PresaleRow[] = [], usd = 0): ExcelJS.Workbook {
  const groupedProducts = buildGroupedProducts(SALES, [], ["all"], "2026-10-03", "2026-10-03", canViewCost);
  const params: ReportExportParams = {
    presaleRows: [PRESALE],
    presaleFolioRows: [PRESALE_FOLIO],
    presaleRowsByMethod: { cash: [PRESALE_CASH], card: cardPresales, transfer: [] },
    groupedProducts,
    regularProducts: groupedProducts,
    tomoProducts: [],
    paymentBreakdown: { ...buildPaymentBreakdown(SALES, [], ["all"], "2026-10-03", "2026-10-03"), ...(usd > 0 ? { usd } : {}) },
    invReport: null, topReport: null, custReport: null,
    from: "2026-10-03", to: "2026-10-03", today: "2026-10-03",
    activeTab: "ventas", canViewCost, ivaRate: 0.16,
    effectiveStoreId: null, selectedUserId: null, stores: [], users: [],
    supplyMovements: [],
    incomeMovements,
    title: "TADAIMA - CORTE DE CAJA",
  };
  const wb = new ExcelJS.Workbook();
  addVentasSheets(wb, params);
  return wb;
}
const sheet = (wb: ExcelJS.Workbook, name: string): ExcelJS.Worksheet => wb.getWorksheet(name)!;

/** Fila y columna de la primera celda con ese texto. */
function find(ws: ExcelJS.Worksheet, text: string): { row: number; col: number } {
  let hit: { row: number; col: number } | null = null;
  ws.eachRow((row, r) => row.eachCell((cell, c) => {
    if (!hit && typeof cell.value === "string" && cell.value.includes(text)) hit = { row: r, col: c };
  }));
  if (!hit) throw new Error(`No se encontró "${text}"`);
  return hit;
}

const result = (ws: ExcelJS.Worksheet, r: number, c: number): unknown => {
  const v = ws.getCell(r, c).value;
  return v && typeof v === "object" && "result" in v ? v.result : v;
};
const text = (ws: ExcelJS.Worksheet, r: number, c: number): string => {
  const v = ws.getCell(r, c).value;
  return typeof v === "string" ? v : "";
};
const formula = (ws: ExcelJS.Worksheet, r: number, c: number): string | undefined => {
  const v = ws.getCell(r, c).value;
  return v && typeof v === "object" && "formula" in v ? v.formula : undefined;
};

describe("Excel — dólares recibidos en el Resumen (2026-12-07)", () => {
  it("con dólares: fila informativa a la derecha, sin fórmula", () => {
    const ws = sheet(buildBook(true, [], [], 35), "Resumen");
    const at = find(ws, "Dólares recibidos:");
    expect(text(ws, at.row, at.col + 1)).toBe("US$35");
    expect(text(ws, at.row, at.col + 2)).toBe("(ya incluidos en Efectivo)");
    expect(formula(ws, at.row, at.col + 1)).toBeUndefined();
  });

  it("sin dólares: no aparece", () => {
    const ws = sheet(buildBook(true), "Resumen");
    expect(() => find(ws, "Dólares recibidos:")).toThrow();
  });

  it("los totales no cambian con o sin dólares", () => {
    const sin = sheet(buildBook(true), "Resumen");
    const con = sheet(buildBook(true, [], [], 35), "Resumen");
    const fin = find(sin, "TOTALES FINALES:");
    for (let c = 1; c <= 8; c++) expect(result(con, fin.row, c)).toEqual(result(sin, fin.row, c));
  });
});

describe("Excel de Ventas en pestañas", () => {
  it("arma 5 pestañas: Resumen · Efectivo · Tarjeta · Transferencias · Preventas", () => {
    const wb = buildBook();
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen", "Efectivo", "Tarjeta", "Transferencias", "Preventas",
    ]);
    for (const ws of wb.worksheets) {
      expect(ws.getCell(1, 1).value).toBe("TADAIMA - CORTE DE CAJA");
      expect(text(ws, 2, 1)).toContain("Periodo:");
    }
  });

  it("Efectivo: regulares arriba, Manga abajo con su propio encabezado, TOTAL FINAL al pie", () => {
    const wb = buildBook();
    const ef = sheet(wb, "Efectivo");
    // Sub-tabla de regulares: solo Sticker ($90)
    const totalReg = find(ef, "TOTAL EFECTIVO");
    expect(result(ef, totalReg.row, totalReg.col + 2)).toBe(90);
    expect(formula(ef, totalReg.row, totalReg.col + 2)).toMatch(/^SUM\(/);
    // Sub-tabla de manga con su propio encabezado
    expect(() => find(ef, "1. EFECTIVO — MANGA NACIONAL")).not.toThrow();
    expect(() => find(ef, "Tomo 21")).not.toThrow();
    // Renglón TOTAL FINAL EFECTIVO combina Ventas + Preventas + Manga
    // ($90 regulares + $400 preventa cash + $300 manga = $790)
    const fin = find(ef, "TOTAL FINAL EFECTIVO");
    expect(result(ef, fin.row, fin.col + 2)).toBe(790);
    expect(formula(ef, fin.row, fin.col + 2)).toMatch(/\+/); // suma de las 3 sub-tablas
    // Devoluciones a la derecha, misma fila que el encabezado de regulares
    const dev = find(ef, " 5. DEVOLUCIONES Y CANCELACIONES");
    expect(dev.row).toBe(find(ef, " 1. VENTAS EN EFECTIVO").row);
    // No existen pestañas separadas de Manga
    expect(wb.getWorksheet("Efectivo Manga")).toBeUndefined();
  });

  it("Tarjeta: regulares arriba, Manga abajo, TOTAL FINAL al pie; IVA como fórmula", () => {
    const wb = buildBook();
    const ta = sheet(wb, "Tarjeta");
    // ETB es regular; Tomo 21 va en la sub-tabla de manga
    expect(() => find(ta, "ETB")).not.toThrow();
    expect(() => find(ta, "Tomo 21")).not.toThrow();
    expect(() => find(ta, "2. TARJETA — MANGA NACIONAL")).not.toThrow();
    // IVA = comisión × 0.16 en la sub-tabla de regulares
    const neto = find(ta, "Neto Tarjeta");
    const dataRow = neto.row + 1;
    expect(formula(ta, dataRow, neto.col - 1)).toMatch(/\*0\.16$/);
    // Sub-tabla regulares: solo ETB $100
    const totalReg = find(ta, "TOTAL TARJETA");
    expect(result(ta, totalReg.row, totalReg.col + 2)).toBe(100);
    // TOTAL FINAL TARJETA combina ETB ($100) + Tomo ($150) = $250
    const fin = find(ta, "TOTAL FINAL TARJETA");
    expect(result(ta, fin.row, fin.col + 2)).toBe(250);
    expect(wb.getWorksheet("Tarjeta Manga")).toBeUndefined();
  });

  it("Transferencias: regulares arriba, Manga abajo, TOTAL FINAL al pie", () => {
    const wb = buildBook();
    const tr = sheet(wb, "Transferencias");
    expect(() => find(tr, "Tomo 21")).not.toThrow();
    expect(() => find(tr, "3. TRANSFERENCIAS — MANGA NACIONAL")).not.toThrow();
    // Sub-tabla regulares: solo ETB ($50 neto con descuento)
    expect(result(tr, find(tr, "TOTAL TRANSFERENCIAS").row, 3)).toBe(50);
    // TOTAL FINAL TRANSFERENCIAS = ETB ($50) + Tomo ($150) = $200
    expect(result(tr, find(tr, "TOTAL FINAL TRANSFERENCIAS").row, 3)).toBe(200);
    expect(wb.getWorksheet("Transferencias Manga")).toBeUndefined();
  });

  it("Efectivo: orden Ventas → Preventas → Manga (preventas de este método)", () => {
    const wb = buildBook();
    const ef = sheet(wb, "Efectivo");
    const ventasTitle = find(ef, "1. VENTAS EN EFECTIVO");
    const presTitle = find(ef, "1. EFECTIVO — APARTADOS Y PREVENTAS");
    const mangaTitle = find(ef, "1. EFECTIVO — MANGA NACIONAL");
    const finalTotal = find(ef, "TOTAL FINAL EFECTIVO");
    expect(presTitle.row).toBeGreaterThan(ventasTitle.row);
    expect(mangaTitle.row).toBeGreaterThan(presTitle.row);
    expect(finalTotal.row).toBeGreaterThan(mangaTitle.row);
    const row = find(ef, "Figura Y (Liquidada)");
    expect(result(ef, row.row, row.col + 2)).toBe(400); // Abonado
    // Tarjeta y Transferencias no tienen preventas este rango: sin tabla de preventas
    expect(wb.getWorksheet("Tarjeta")!.getCell(1, 1)).toBeDefined();
    expect(() => find(sheet(wb, "Tarjeta"), "APARTADOS Y PREVENTAS")).toThrow();
    expect(() => find(sheet(wb, "Transferencias"), "APARTADOS Y PREVENTAS")).toThrow();
  });

  it("Preventas es la última pestaña, con 3 tablas separadas por método (Efectivo · Tarjeta · Transferencias)", () => {
    const wb = buildBook();
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Resumen", "Efectivo", "Tarjeta", "Transferencias", "Preventas",
    ]);
    const pre = sheet(wb, "Preventas");
    const efHeader = find(pre, "1. EFECTIVO — APARTADOS Y PREVENTAS");
    const taHeader = find(pre, "2. TARJETA — APARTADOS Y PREVENTAS");
    const trHeader = find(pre, "3. TRANSFERENCIAS — APARTADOS Y PREVENTAS");
    expect(taHeader.row).toBeGreaterThan(efHeader.row);
    expect(trHeader.row).toBeGreaterThan(taHeader.row);
    // El folio PREV-00001 (efectivo) cae dentro de la tabla de Efectivo
    const group = find(pre, "Preventa X"); // encabezado del grupo de producto
    expect(group.row).toBeGreaterThan(efHeader.row);
    expect(group.row).toBeLessThan(taHeader.row);
    const row = { row: group.row + 1, col: group.col };
    expect(text(pre, row.row, row.col)).toBe("PREV-00001");
    expect(text(pre, row.row, row.col + 1)).toBe("Jorge González");
    expect(result(pre, row.row, row.col + 3)).toBe(300); // Anticipo
    expect(result(pre, row.row, row.col + 4)).toBe(700); // Pendiente
    expect(text(pre, row.row, row.col + 5)).toBe("Apartada");
    expect(text(pre, row.row, row.col + 8)).toBe("Efectivo");
    // No hay preventas de tarjeta/transferencia en el fixture: no aparece "4. OTRO MÉTODO"
    expect(() => find(pre, "OTRO MÉTODO")).toThrow();
  });

  it("Resumen muestra desglose regular+manga por método con totales y TOTALES FINALES (sin costos)", () => {
    const res = sheet(buildBook(), "Resumen");
    // Encabezados de bloque por método
    expect(() => find(res, "EFECTIVO")).not.toThrow();
    expect(() => find(res, "TARJETA")).not.toThrow();
    expect(() => find(res, "TRANSFERENCIAS")).not.toThrow();
    // Filas de regular y manga desglosadas
    expect(() => find(res, "Efectivo:")).not.toThrow();
    expect(() => find(res, "Efectivo Manga:")).not.toThrow();
    expect(() => find(res, "Tarjeta:")).not.toThrow();
    expect(() => find(res, "Tarjeta Manga:")).not.toThrow();
    // Egresos y Total efectivo bajo el bloque de Efectivo
    expect(() => find(res, "Egresos")).not.toThrow();
    expect(() => find(res, "Total efectivo")).not.toThrow();
    // TOTALES FINALES al pie
    expect(() => find(res, "TOTALES FINALES:")).not.toThrow();
    // Sin costos: col 3 (C) es Venta, cols Costo/Utilidad no aparecen
    const ef = find(res, "Efectivo:");
    expect(result(res, ef.row, 3)).toBe(90); // regulares efectivo (manga va en su propia fila)
  });

  it("Resumen trae descuentos y aumentos por método y Egresos", () => {
    const res = sheet(buildBook(), "Resumen");
    const t31 = find(res, "3.1 TRANSFERENCIAS — DESCUENTOS Y OFERTAS");
    expect(text(res, t31.row + 2, t31.col)).toContain("ETB ×1");
    expect(text(res, t31.row + 2, t31.col + 1)).toContain("cortesía · cliente frecuente");
    expect(find(res, "1.1 EFECTIVO — DESCUENTOS Y OFERTAS").col).toBe(1);
    expect(find(res, "2.1 TARJETA — DESCUENTOS Y OFERTAS").col).toBeGreaterThan(1);
    expect(() => find(res, "6. EGRESOS — INSUMOS DE OPERACIÓN")).not.toThrow();
  });

  it("sin permiso de costos no aparece costo ni utilidad en ninguna pestaña", () => {
    const wb = buildBook(false);
    wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((cell) => {
      if (typeof cell.value === "string") expect(cell.value).not.toMatch(/costo|utilidad/i);
    })));
  });

  it("con costos: Resumen de Tarjeta usa Neto (no Bruto) — Venta − Costo = Utilidad consistente", () => {
    const wb = buildBook(true);
    const ta = sheet(wb, "Tarjeta");
    const netoRow = find(ta, "Neto Tarjeta").row + 1; // fila de datos de ETB
    const netoCol = find(ta, "Neto Tarjeta").col;
    const brutoCol = find(ta, "Bruto Tarjeta").col;
    const netoVal = result(ta, netoRow, netoCol) as number;
    const brutoVal = result(ta, netoRow, brutoCol) as number;
    expect(netoVal).not.toBe(brutoVal); // la comisión sí descuenta algo en el fixture

    const res = sheet(wb, "Resumen");
    const tarjetaRow = find(res, "Tarjeta:");
    // El Resumen debe tomar el NETO (ya con comisión e IVA restados), no el bruto
    const venta = result(res, tarjetaRow.row, 4) as number;
    expect(venta).toBeCloseTo(netoVal, 5);
    expect(venta).not.toBeCloseTo(brutoVal, 5);
  });

  it("con costos: Resumen muestra Costo/Venta/Utilidad por método con desglose regular+manga", () => {
    const wb = buildBook(true);
    // Cada pestaña tiene columna Utilidad con fórmula en sub-tabla de regulares
    const ef = sheet(wb, "Efectivo");
    const utilHeader = find(ef, "Utilidad Efectivo");
    expect(formula(ef, find(ef, "TOTAL EFECTIVO").row, utilHeader.col)).toMatch(/^SUM\(/);
    expect(formula(ef, utilHeader.row + 1, utilHeader.col)).toMatch(/^[A-Z]+\d+-[A-Z]+\d+$/);
    // TOTAL FINAL EFECTIVO existe (combina regulares + manga)
    expect(() => find(ef, "TOTAL FINAL EFECTIVO")).not.toThrow();
    // Resumen: filas desglosadas por método (regular + manga) y totales finales
    const res = sheet(wb, "Resumen");
    // Encabezados de bloque presentes
    expect(() => find(res, "EFECTIVO")).not.toThrow();
    expect(() => find(res, "TARJETA")).not.toThrow();
    expect(() => find(res, "TRANSFERENCIAS")).not.toThrow();
    // Filas de método regular y manga presentes
    expect(() => find(res, "Efectivo:")).not.toThrow();
    expect(() => find(res, "Efectivo Manga:")).not.toThrow();
    // Egresos y Total efectivo presentes
    expect(() => find(res, "Egresos")).not.toThrow();
    expect(() => find(res, "Total efectivo")).not.toThrow();
    // TOTALES FINALES al pie
    expect(() => find(res, "TOTALES FINALES:")).not.toThrow();
    // Utilidad Total efectivo tiene fórmula que resta el total de egresos
    const totalEf = find(res, "Total efectivo");
    expect(formula(res, totalEf.row, 5)).toMatch(/E\d+-[A-Z]\d+/);
  });

  it("con costos: Costo Producto es fórmula Cant × Costo Unitario, no un valor plano", () => {
    const wb = buildBook(true);
    // Efectivo: tabla de regulares (Sticker) — Costo = Cant × Costo Unitario
    // (el fixture no define `cost`, así que el valor da $0 — exceljs omite la
    // propiedad `result` cuando el caché de una fórmula es 0, así que aquí solo
    // se valida la fórmula; el caso con valor real se cubre con la preventa abajo).
    const ef = sheet(wb, "Efectivo");
    const costoHdr = find(ef, "Costo Producto");
    const dataRow = costoHdr.row + 1;
    expect(formula(ef, dataRow, costoHdr.col)).toMatch(/^[A-Z]+\d+\*[A-Z]+\d+$/);

    // Tarjeta: tabla de regulares (ETB)
    const ta = sheet(wb, "Tarjeta");
    const costoHdrTa = find(ta, "Costo Producto");
    expect(formula(ta, costoHdrTa.row + 1, costoHdrTa.col)).toMatch(/^[A-Z]+\d+\*[A-Z]+\d+$/);

    // Preventas por método dentro de Efectivo: Figura Y, 1 pieza × $250 costo unitario = $250
    const presaleRow = find(ef, "Figura Y (Liquidada)");
    const costoCol = presaleRow.col + 6; // Producto·Cant·CostoUnitario·Abonado·Pendiente·Pactado·[Costo]
    expect(formula(ef, presaleRow.row, costoCol)).toMatch(/^[A-Z]+\d+\*[A-Z]+\d+$/);
    expect(result(ef, presaleRow.row, costoCol)).toBe(250);
  });

  it("Resumen suma las Preventas al subtotal y a TOTALES FINALES (Efectivo tiene preventa de $400 / costo $250 / utilidad $150)", () => {
    const wb = buildBook(true);
    const res = sheet(wb, "Resumen");
    const preRow = find(res, "Preventas:");
    expect(result(res, preRow.row, 3)).toBe(250); // Costo
    expect(result(res, preRow.row, 4)).toBe(400); // Venta (Abonado)
    expect(result(res, preRow.row, 5)).toBe(150); // Utilidad
    // Tarjeta y Transferencias no tienen preventas en el fixture: sin fila "Preventas:" en esos bloques
    const efBlock = find(res, "EFECTIVO");
    const taBlock = find(res, "TARJETA");
    expect(preRow.row).toBeGreaterThan(efBlock.row);
    expect(preRow.row).toBeLessThan(taBlock.row);
    // Orden del bloque (Ruben 2026-10-30): Efectivo → Preventas → Efectivo Manga
    expect(preRow.row).toBeGreaterThan(find(res, "Efectivo:").row);
    expect(preRow.row).toBeLessThan(find(res, "Efectivo Manga:").row);
    // Total efectivo (utilidad) ya incluye la utilidad de la preventa ($150)
    const totalEf = find(res, "Total efectivo");
    const egresos = find(res, "Egresos");
    expect(formula(res, totalEf.row, 5)).toContain(cellRefLike(res, egresos.row - 1, 5));
    // TOTALES FINALES incluye la preventa en Venta/Costo/Utilidad
    const finalRow = find(res, "TOTALES FINALES:");
    expect(result(res, finalRow.row, 4)).toBeGreaterThanOrEqual(400);
  });

  it("Ingresos: cada método suma lo suyo a su total y TOTALES FINALES los incluye una sola vez", () => {
    const income = (id: number, payment_method: "cash" | "card", amount: number): ReportExportParams["incomeMovements"][number] => ({
      id, register_session_id: 1, store_id: 1, type: "other", payment_method, amount, description: null,
      cash_movement_id: null, user: null, user_id: 1, created_at: "2026-10-03T18:00:00Z",
    });
    const utilFinal = (wb: ExcelJS.Workbook): number => {
      const res = sheet(wb, "Resumen");
      return result(res, find(res, "TOTALES FINALES:").row, 5) as number;
    };
    const base = utilFinal(buildBook(true));
    const wb = buildBook(true, [income(1, "cash", 100), income(2, "card", 50)]);
    const res = sheet(wb, "Resumen");

    expect(utilFinal(wb)).toBeCloseTo(base + 150, 2);
    expect(formula(res, find(res, "Total efectivo").row, 5)).toContain("+");
    expect(() => find(res, "Total tarjeta")).not.toThrow();
    expect(() => find(res, "Total Ingreso:")).not.toThrow();
    expect(() => find(res, "INGRESOS — DINERO QUE ENTRA")).not.toThrow();
  });

  it("TOTALES FINALES: la fórmula del Costo suma cada subtotal una sola vez y da su valor guardado", () => {
    const res = sheet(buildBook(true), "Resumen");
    const finalRow = find(res, "TOTALES FINALES:");
    const refs = (formula(res, finalRow.row, 3) ?? "").split("+");

    expect(refs).toHaveLength(3); // Efectivo + Tarjeta + Transferencias
    expect(new Set(refs).size).toBe(refs.length);
    // Excel y Sheets recalculan al abrir: la fórmula debe dar lo mismo que el valor guardado.
    // Una fórmula cuyo valor es $0 se guarda sin `result`.
    const guardado = (ref: string): number => {
      const v = res.getCell(ref).value;
      return v && typeof v === "object" && "formula" in v ? Number(v.result ?? 0) : Number(v);
    };
    const recalculado = refs.reduce((a, ref) => a + guardado(ref), 0);
    expect(recalculado).toBeCloseTo(Number(result(res, finalRow.row, 3)));
  });

  it("Efectivo con preventas: Devoluciones queda a la derecha de la tabla de Preventas, sin pisarla", () => {
    for (const canViewCost of [true, false]) {
      const ef = sheet(buildBook(canViewCost), "Efectivo");
      // Preventas termina en Pactado, o en Pactado · Costo Producto · Utilidad con costos.
      const ultimaColPreventas = find(ef, "Pactado").col + (canViewCost ? 2 : 0);

      expect(find(ef, " 5. DEVOLUCIONES Y CANCELACIONES").col).toBeGreaterThan(ultimaColPreventas);
    }
  });
});

/** Dirección de celda (ej. "E12") para comparar contra una fórmula que la referencia. */
function cellRefLike(ws: ExcelJS.Worksheet, row: number, col: number): string {
  return ws.getCell(row, col).address;
}

describe("buildGroupedProducts — detalle de descuentos por ticket", () => {
  it("guarda el ticket, el método principal y el motivo", () => {
    const rows = buildGroupedProducts(SALES, [], ["all"], "2026-10-03", "2026-10-03", false);
    const entry = rows.find(r => r.name === "ETB")!.discount_entries?.[0];
    expect(entry).toEqual(expect.objectContaining({ bucket: "transfer", kind: "manual", reason: "cortesia", amount: 50, cashier: "Ana" }));
  });

  describe("preventa con Tarjeta: comisión en la tabla de Preventas (2026-11-23, Pier)", () => {
    const PRESALE_CARD: PresaleRow = {
      productId: 12, name: "Figura Z (Liquidada)", entregado: true, qty: 1,
      apartado: 700, deuda: 0, pactado: 700, costoReal: 800, costoNeto: 560, utilidad: 140, comision: 24.5,
    };

    it("Tarjeta: la tabla de Preventas suma Comisión TPV e IVA y la utilidad los resta", () => {
      const tj = sheet(buildBook(true, [], [PRESALE_CARD]), "Tarjeta");
      const top = find(tj, "2. TARJETA — APARTADOS Y PREVENTAS");
      const row = find(tj, "Figura Z (Liquidada)").row;
      // Columnas con costo: Producto · Cant · CostoU · Abonado · Pendiente · Pactado · Comisión · IVA · Costo · Utilidad
      const comCol = top.col + 6;
      expect(text(tj, top.row + 1, comCol)).toBe("Comisión TPV");
      expect(result(tj, row, comCol)).toBeCloseTo(24.5);
      expect(result(tj, row, comCol + 1)).toBeCloseTo(3.92);
      expect(result(tj, row, comCol + 3)).toBeCloseTo(140 - 24.5 * 1.16);
      expect(formula(tj, row, comCol + 3)).toContain("-");
    });

    it("Resumen: la fila Preventas de Tarjeta es el abonado neto (abonado − comisión − IVA)", () => {
      const res = sheet(buildBook(true, [], [PRESALE_CARD]), "Resumen");
      const tarjeta = find(res, "Tarjeta").row;
      let preRow = -1;
      res.eachRow((r, n) => { if (preRow < 0 && n > tarjeta && String(r.getCell(2).value ?? "").startsWith("Preventas")) preRow = n; });
      expect(preRow).toBeGreaterThan(0);
      expect(result(res, preRow, 4)).toBeCloseTo(700 - 24.5 * 1.16);
      expect(formula(res, preRow, 4)).toContain("'Tarjeta'!");
    });

    it("sin comisión la tabla de Preventas queda como siempre (sin columnas nuevas)", () => {
      const tj = sheet(buildBook(true, [], [{ ...PRESALE_CARD, comision: 0 }]), "Tarjeta");
      const top = find(tj, "2. TARJETA — APARTADOS Y PREVENTAS").row;
      let hasComm = false;
      tj.getRow(top + 1).eachCell((c) => { if (String(c.value).includes("Comisión")) hasComm = true; });
      expect(hasComm).toBe(false);
    });
  });
});
