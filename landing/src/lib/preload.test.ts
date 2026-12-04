import { describe, expect, it } from "vitest";
import {
  batchPreloadConfirm,
  batchStockOk,
  hasSalePrice,
  isPreloadCreate,
  preloadNotice,
  preloadedLabel,
  priceRequirementMessage,
  productFormRequirements,
  tomosWithoutStock,
} from "./preload";

const base = { isAdmin: false, isEdit: false, name: "Figura", price: 100, cost: 0, locationsCount: 1 };

describe("productFormRequirements", () => {
  it("gerente y cajero dan de alta como siempre: precio y una ubicación", () => {
    expect(productFormRequirements(base).canSave).toBe(true);
    expect(productFormRequirements({ ...base, locationsCount: 0 })).toMatchObject({ inventoryOk: false, canSave: false });
    expect(productFormRequirements({ ...base, price: 0, cost: 80 })).toMatchObject({ priceOk: false, canSave: false });
  });

  it("el admin guarda sin ninguna ubicación", () => {
    expect(productFormRequirements({ ...base, isAdmin: true, locationsCount: 0 }).canSave).toBe(true);
  });

  it("el admin guarda con solo nombre y costo", () => {
    const r = productFormRequirements({ ...base, isAdmin: true, price: 0, cost: 250, locationsCount: 0 });
    expect(r).toEqual({ nameOk: true, priceOk: true, inventoryOk: true, canSave: true });
  });

  it("sin precio y sin costo no guarda ni el admin", () => {
    expect(productFormRequirements({ ...base, isAdmin: true, price: 0, cost: 0 }).canSave).toBe(false);
    expect(productFormRequirements({ ...base, isAdmin: true, price: undefined, cost: null }).priceOk).toBe(false);
  });

  it("el nombre vacío o de espacios bloquea a todos", () => {
    expect(productFormRequirements({ ...base, isAdmin: true, name: "   " }).canSave).toBe(false);
    expect(productFormRequirements({ ...base, name: undefined }).nameOk).toBe(false);
  });

  it("al editar no se exige ubicación, pero el no-admin sigue necesitando precio", () => {
    expect(productFormRequirements({ ...base, isEdit: true, locationsCount: 0 }).canSave).toBe(true);
    expect(productFormRequirements({ ...base, isEdit: true, price: 0, cost: 50 }).canSave).toBe(false);
    expect(productFormRequirements({ ...base, isEdit: true, isAdmin: true, price: 0, cost: 50 }).canSave).toBe(true);
  });

  it("el mensaje de precio depende del rol", () => {
    expect(priceRequirementMessage(true)).toBe("Captura el Precio Normal o el costo");
    expect(priceRequirementMessage(false)).toBe("Precio Normal es requerido");
  });
});

describe("isPreloadCreate / preloadNotice", () => {
  it("solo el alta del admin queda precargada", () => {
    expect(isPreloadCreate({ isAdmin: false, price: 0, totalStock: 0 })).toBe(false);
    expect(preloadNotice({ isAdmin: false, price: 0, totalStock: 0 })).toBeNull();
  });

  it("admin sin stock o sin precio → precargado", () => {
    expect(isPreloadCreate({ isAdmin: true, price: 100, totalStock: 0 })).toBe(true);
    expect(isPreloadCreate({ isAdmin: true, price: 0, totalStock: 5 })).toBe(true);
    expect(isPreloadCreate({ isAdmin: true, price: null, totalStock: 0 })).toBe(true);
  });

  it("admin con stock y precio → alta normal", () => {
    expect(isPreloadCreate({ isAdmin: true, price: 100, totalStock: 3 })).toBe(false);
    expect(preloadNotice({ isAdmin: true, price: 100, totalStock: 3 })).toBeNull();
  });

  it("el aviso dice qué le falta", () => {
    expect(preloadNotice({ isAdmin: true, price: 100, totalStock: 0 })).toContain("sin stock.");
    expect(preloadNotice({ isAdmin: true, price: 0, totalStock: 4 })).toContain("sin precio.");
    expect(preloadNotice({ isAdmin: true, price: 0, totalStock: 0 })).toContain("sin stock y sin precio");
  });
});

describe("alta de tomos por lote", () => {
  const conStock = { id: "a", totalStock: 3 };
  const enCero = { id: "b", totalStock: 0 };

  it("cuenta los tomos sin piezas", () => {
    expect(tomosWithoutStock([conStock, enCero])).toEqual([enCero]);
    expect(tomosWithoutStock([])).toEqual([]);
  });

  it("los demás roles siguen necesitando piezas en cada tomo (candado 2026-06-11)", () => {
    expect(batchStockOk(false, true, [conStock])).toBe(true);
    expect(batchStockOk(false, true, [conStock, enCero])).toBe(false);
    expect(batchStockOk(false, false, [conStock])).toBe(false);
  });

  it("el admin registra tomos en 0, aun sin tienda agregada", () => {
    expect(batchStockOk(true, false, [enCero])).toBe(true);
  });

  it("pide confirmar solo al admin y solo si hay tomos en 0", () => {
    expect(batchPreloadConfirm(false, [enCero])).toBeNull();
    expect(batchPreloadConfirm(true, [conStock])).toBeNull();
    expect(batchPreloadConfirm(true, [conStock, enCero])).toBe("1 tomo va sin stock. ¿Registrarlo como precargado?");
    expect(batchPreloadConfirm(true, [enCero, { id: "c", totalStock: 0 }]))
      .toBe("2 tomos van sin stock. ¿Registrarlos como precargados?");
  });
});

describe("preloadedLabel", () => {
  it("null cuando no está precargado", () => {
    expect(preloadedLabel({})).toBeNull();
    expect(preloadedLabel({ preloaded_at: null, preloaded_by_name: "Pier" })).toBeNull();
  });

  it("dice quién lo precargó cuando se sabe", () => {
    expect(preloadedLabel({ preloaded_at: "2026-12-04T10:00:00Z", preloaded_by_name: " Pier " })).toBe("Precargado · por Pier");
    expect(preloadedLabel({ preloaded_at: "2026-12-04T10:00:00Z", preloaded_by_name: null })).toBe("Precargado");
  });
});

describe("hasSalePrice", () => {
  it("sin ningún precio no se vende", () => {
    expect(hasSalePrice({})).toBe(false);
    expect(hasSalePrice({ price_a: 0, price_b: null })).toBe(false);
  });

  it("con cualquier nivel mayor a 0 sí", () => {
    expect(hasSalePrice({ price_a: 100 })).toBe(true);
    expect(hasSalePrice({ price_a: 0, price_b: 90 })).toBe(true);
  });
});
