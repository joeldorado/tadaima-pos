import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { localStorageTokenStorage } from "./tokenStorage";

const TOKEN_KEY = "tadaima_token";

let page: EventTarget;

function send(type: string, props: Record<string, unknown>): void {
  page.dispatchEvent(Object.assign(new Event(type), props));
}

beforeEach(() => {
  page = new EventTarget();
  vi.stubGlobal("window", page);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("localStorageTokenStorage.subscribe", () => {
  it("avisa cuando otra pestaña cambia la sesión o vacía el almacén", () => {
    const onChange = vi.fn();
    const unsubscribe = localStorageTokenStorage.subscribe?.(onChange);

    send("storage", { key: TOKEN_KEY });
    send("storage", { key: null });

    expect(onChange).toHaveBeenCalledTimes(2);
    unsubscribe?.();
  });

  it("no avisa por los demás datos guardados (carrito, borradores, tema)", () => {
    const onChange = vi.fn();
    const unsubscribe = localStorageTokenStorage.subscribe?.(onChange);

    send("storage", { key: "tadaima-cart-draft" });
    send("storage", { key: "td-theme" });

    expect(onChange).not.toHaveBeenCalled();
    unsubscribe?.();
  });

  it("avisa cuando el navegador regresa a una página que estaba congelada", () => {
    const onChange = vi.fn();
    const unsubscribe = localStorageTokenStorage.subscribe?.(onChange);

    send("pageshow", { persisted: false });
    expect(onChange).not.toHaveBeenCalled();
    send("pageshow", { persisted: true });

    expect(onChange).toHaveBeenCalledTimes(1);
    unsubscribe?.();
  });

  it("deja de avisar al cancelar", () => {
    const onChange = vi.fn();
    const unsubscribe = localStorageTokenStorage.subscribe?.(onChange);

    unsubscribe?.();
    send("storage", { key: TOKEN_KEY });
    send("pageshow", { persisted: true });

    expect(onChange).not.toHaveBeenCalled();
  });
});
