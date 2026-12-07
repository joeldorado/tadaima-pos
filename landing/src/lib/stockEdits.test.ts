import { describe, expect, test } from "vitest";
import { changedStockEdits, stockChangedInfo, stockEditsFromRecord } from "./stockEdits";

const original = (pairs: Array<[number, number]>): Map<number, number> => new Map(pairs);

describe("changedStockEdits", () => {
  test("no manda nada cuando el usuario no tocó el stock", () => {
    const edits = changedStockEdits(original([[1, 3], [2, 0]]), [
      { warehouseId: 1, quantity: 3 },
      { warehouseId: 2, quantity: 0 },
    ]);
    expect(edits).toEqual([]);
  });

  test("manda solo el almacén que cambió, con lo que la pantalla veía", () => {
    const edits = changedStockEdits(original([[1, 3], [2, 7]]), [
      { warehouseId: 1, quantity: 5 },
      { warehouseId: 2, quantity: 7 },
    ]);
    expect(edits).toEqual([{ warehouseId: 1, quantity: 5, expected: 3 }]);
  });

  test("un almacén sin existencia guardada cuenta como 0", () => {
    const edits = changedStockEdits(original([[1, 3]]), [
      { warehouseId: 1, quantity: 3 },
      { warehouseId: 9, quantity: 0 },
      { warehouseId: 8, quantity: 4 },
    ]);
    expect(edits).toEqual([{ warehouseId: 8, quantity: 4, expected: 0 }]);
  });

  test("bajar a cero sí es un cambio", () => {
    const edits = changedStockEdits(original([[1, 3]]), [{ warehouseId: 1, quantity: 0 }]);
    expect(edits).toEqual([{ warehouseId: 1, quantity: 0, expected: 3 }]);
  });

  test("ignora renglones sin almacén o con cantidad inválida", () => {
    const edits = changedStockEdits(original([[1, 3]]), [
      { quantity: 9 },
      { warehouseId: 0, quantity: 9 },
      { warehouseId: 1, quantity: Number.NaN },
      { warehouseId: 2, quantity: -4 },
      { warehouseId: 3, quantity: null },
    ]);
    expect(edits).toEqual([]);
  });

  test("si un almacén viene repetido gana el último", () => {
    const edits = changedStockEdits(original([[1, 3]]), [
      { warehouseId: 1, quantity: 5 },
      { warehouseId: 1, quantity: 6 },
    ]);
    expect(edits).toEqual([{ warehouseId: 1, quantity: 6, expected: 3 }]);
  });
});

describe("stockEditsFromRecord", () => {
  test("compara los campos de texto del modal de tomos contra lo que se cargó", () => {
    const edits = stockEditsFromRecord({ 1: "3", 2: "7" }, { 1: "3", 2: "9", 5: "2" });
    expect(edits).toEqual([
      { warehouseId: 2, quantity: 9, expected: 7 },
      { warehouseId: 5, quantity: 2, expected: 0 },
    ]);
  });

  test("un campo vacío cuenta como 0", () => {
    expect(stockEditsFromRecord({ 1: "3" }, { 1: "" })).toEqual([{ warehouseId: 1, quantity: 0, expected: 3 }]);
    expect(stockEditsFromRecord({}, { 4: "" })).toEqual([]);
  });
});

describe("stockChangedInfo", () => {
  test("reconoce el rechazo del servidor y trae el stock actual", () => {
    const err = { status: 422, message: "El stock cambió", errors: { code: ["STOCK_CHANGED"], current: [2] } };
    expect(stockChangedInfo(err)).toEqual({ current: 2 });
  });

  test("otros errores no son un cambio de stock", () => {
    expect(stockChangedInfo({ status: 422, message: "x", errors: { quantity: ["requerido"] } })).toBeNull();
    expect(stockChangedInfo(new Error("sin red"))).toBeNull();
    expect(stockChangedInfo(null)).toBeNull();
  });

  test("sin número actual devuelve null en current", () => {
    expect(stockChangedInfo({ errors: { code: ["STOCK_CHANGED"] } })).toEqual({ current: null });
  });
});
