import { describe, expect, it } from "vitest";
import {
  canCancelTransfer,
  cancelConfirmMessage,
  cancelledMessage,
  createdMessage,
  isInTransit,
  pendingLabel,
  willLeaveOriginOnCreate,
  type TransitTransfer,
} from "./transferTransit";

const base: TransitTransfer = {
  id: 48,
  status: "pending",
  in_transit: true,
  user_id: 7,
  from_warehouse: { name: "Tadaima Macro", store_id: 1 },
  to_warehouse: { name: "Tadaima CENTRO", store_id: 2 },
};

describe("isInTransit", () => {
  it("es true cuando está pendiente y sus piezas ya salieron del origen", () => {
    expect(isInTransit(base)).toBe(true);
  });

  it("un pendiente anterior al cambio (sin in_transit) no está en tránsito", () => {
    expect(isInTransit({ ...base, in_transit: false })).toBe(false);
    const { in_transit: _omit, ...viejo } = base;
    expect(isInTransit(viejo)).toBe(false);
  });

  it("recibido o cancelado nunca está en tránsito", () => {
    expect(isInTransit({ ...base, status: "completed" })).toBe(false);
    expect(isInTransit({ ...base, status: "cancelled" })).toBe(false);
  });
});

describe("pendingLabel", () => {
  it("dice «En tránsito» cuando las piezas ya salieron", () => {
    expect(pendingLabel(base)).toBe("En tránsito");
  });

  it("dice «Pendiente» en los traslados anteriores al cambio", () => {
    expect(pendingLabel({ ...base, in_transit: false })).toBe("Pendiente");
  });
});

describe("canCancelTransfer", () => {
  const nadie = { isAdmin: false, isManager: false, userId: 99, storeId: 3 };

  it("el admin siempre cancela", () => {
    expect(canCancelTransfer(base, { ...nadie, isAdmin: true })).toBe(true);
  });

  it("el gerente que lo creó cancela", () => {
    expect(canCancelTransfer(base, { ...nadie, isManager: true, userId: 7 })).toBe(true);
  });

  it("el gerente de la tienda origen cancela aunque no lo haya creado", () => {
    expect(canCancelTransfer(base, { ...nadie, isManager: true, storeId: 1 })).toBe(true);
  });

  it("el gerente de la tienda destino (no creador) no cancela", () => {
    expect(canCancelTransfer(base, { ...nadie, isManager: true, storeId: 2 })).toBe(false);
  });

  it("un cajero no cancela ni en la tienda origen", () => {
    expect(canCancelTransfer(base, { ...nadie, storeId: 1, userId: 7 })).toBe(false);
  });

  it("un gerente sin tienda que no lo creó no cancela", () => {
    expect(canCancelTransfer(base, { ...nadie, isManager: true, storeId: null })).toBe(false);
  });
});

describe("mensajes", () => {
  it("al crear uno en tránsito dice de dónde salieron las piezas", () => {
    expect(createdMessage(base)).toBe(
      "Traslado creado: las piezas salieron de Tadaima Macro y van en tránsito",
    );
  });

  it("al crear una solicitud a otra tienda dice que las piezas siguen en el origen", () => {
    expect(createdMessage({ ...base, in_transit: false })).toBe(
      "Solicitud creada: las piezas siguen en Tadaima Macro hasta que se reciba",
    );
  });

  it("sabe si el traslado saldrá en tránsito antes de crearlo", () => {
    const gerente = { isAdmin: false, isManager: true, userId: 7, storeId: 1 };
    expect(willLeaveOriginOnCreate({ ...gerente, isAdmin: true, storeId: null }, 2)).toBe(true);
    expect(willLeaveOriginOnCreate(gerente, 1)).toBe(true);
    expect(willLeaveOriginOnCreate(gerente, 2)).toBe(false);
    expect(willLeaveOriginOnCreate(gerente, null)).toBe(false);
  });

  it("al cancelar uno en tránsito avisa que las piezas regresan al origen", () => {
    expect(cancelConfirmMessage(base)).toBe(
      "¿Cancelar el traslado #48?\nLas piezas regresan al inventario de Tadaima Macro.",
    );
    expect(cancelledMessage(base)).toBe("Traslado cancelado: las piezas regresaron a Tadaima Macro");
  });

  it("al cancelar uno anterior al cambio no habla de piezas", () => {
    const viejo = { ...base, in_transit: false };
    expect(cancelConfirmMessage(viejo)).toBe("¿Cancelar el traslado #48?");
    expect(cancelledMessage(viejo)).toBe("Traslado cancelado");
  });

  it("sin nombre de almacén usa «la tienda origen»", () => {
    expect(cancelConfirmMessage({ ...base, from_warehouse: null })).toContain("la tienda origen");
  });
});
