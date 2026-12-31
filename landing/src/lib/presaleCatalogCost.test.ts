import { describe, expect, it } from "vitest";
import { costFieldPlaceholder, costPayload, initialCostInput } from "./presaleCatalogCost";

describe("initialCostInput", () => {
  it("muestra el costo que llegó del servidor", () => {
    expect(initialCostInput({ cost: 500 })).toBe("500");
    expect(initialCostInput({ cost: 0 })).toBe("0");
  });

  it("queda vacío sin costo, sin permiso o en un alta", () => {
    expect(initialCostInput({ cost: null })).toBe("");
    expect(initialCostInput(undefined)).toBe("");
  });
});

describe("costPayload", () => {
  // Bug 2026-12-30 (OP-18 Wave 2, Centro): se cambió la fecha de llegada, el costo
  // viajó en null y Caja ya no dejó cobrar los folios.
  it("al editar no manda el costo si nadie tocó el campo", () => {
    expect(costPayload("", "")).toEqual({});
    expect(costPayload("500", "500")).toEqual({});
  });

  it("al editar manda el costo capturado o corregido", () => {
    expect(costPayload("500", "")).toEqual({ cost: 500 });
    expect(costPayload("480.50", "500")).toEqual({ cost: 480.5 });
  });

  it("al editar manda null cuando quien lo ve lo borra a propósito", () => {
    expect(costPayload("", "500")).toEqual({ cost: null });
  });

  it("en un alta manda siempre lo capturado", () => {
    expect(costPayload("500", null)).toEqual({ cost: 500 });
    expect(costPayload("", null)).toEqual({ cost: null });
  });
});

describe("costFieldPlaceholder", () => {
  it("avisa que ya hay costo cuando el usuario no lo puede ver", () => {
    expect(costFieldPlaceholder({ cost: null, has_real_cost: true })).toBe("Ya capturado. Vacío no lo cambia");
  });

  it("pide el costo cuando falta, cuando se ve y en un alta", () => {
    for (const catalog of [{ cost: null, has_real_cost: false }, { cost: 500, has_real_cost: true }, undefined]) {
      expect(costFieldPlaceholder(catalog)).toBe("Costo real del producto");
    }
  });
});
