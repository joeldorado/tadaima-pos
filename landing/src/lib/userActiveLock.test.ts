import { describe, expect, it } from "vitest";
import { userActiveLockReason } from "./userActiveLock";

describe("userActiveLockReason", () => {
  it("un administrador cambia el estado de otra cuenta", () => {
    expect(userActiveLockReason({ isNew: false, isOwnAccount: false, isAdmin: true })).toBeNull();
  });

  it("nadie desactiva su propia cuenta, tampoco un administrador", () => {
    expect(userActiveLockReason({ isNew: false, isOwnAccount: true, isAdmin: true })).toMatch(/tu propia cuenta/);
    expect(userActiveLockReason({ isNew: false, isOwnAccount: true, isAdmin: false })).toMatch(/tu propia cuenta/);
  });

  it("a un gerente le dice cómo dar de baja, porque el servidor ignora ese cambio al editar", () => {
    expect(userActiveLockReason({ isNew: false, isOwnAccount: false, isAdmin: false })).toMatch(/Eliminar/);
  });

  it("al crear una cuenta cualquiera elige si nace activa", () => {
    expect(userActiveLockReason({ isNew: true, isOwnAccount: false, isAdmin: false })).toBeNull();
  });
});
