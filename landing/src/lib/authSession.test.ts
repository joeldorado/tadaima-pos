import { describe, expect, it } from "vitest";
import type { User } from "@tadaima/api";
import { createSession, type Session, type SessionState } from "../../../packages/auth/src/session";

const ADMIN = { id: 1, name: "Admin" } as User;
const GERENTE = { id: 2, name: "Gerente" } as User;

/** El token que comparten todas las pestañas del navegador, con aviso a las demás. */
function sharedToken(initial: string | null = null) {
  let token = initial;
  const tabs = new Set<() => void>();
  return {
    peek: () => token,
    forTab: () => {
      let listener: (() => void) | null = null;
      const write = (next: string | null): void => {
        token = next;
        tabs.forEach(notify => { if (notify !== listener) notify(); });
      };
      return {
        get: () => token,
        set: (next: string) => { write(next); },
        clear: () => { write(null); },
        subscribe: (onChange: () => void) => {
          listener = onChange;
          tabs.add(onChange);
          return () => { tabs.delete(onChange); };
        },
      };
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

const flush = (): Promise<void> => new Promise(resolve => { setTimeout(resolve, 0); });

/** Una pestaña con su sesión; `events` guarda el orden en que limpia y pinta. */
function openTab(shared: ReturnType<typeof sharedToken>, api: Partial<Parameters<typeof createSession>[0]["api"]> = {}) {
  const events: string[] = [];
  let state: SessionState = { user: null, isLoading: true };
  const storage = shared.forTab();
  const session: Session = createSession({
    storage: () => storage,
    api: {
      login: email => Promise.resolve(email === "admin" ? { token: "t-admin", user: ADMIN } : { token: "t-gerente", user: GERENTE }),
      logout: () => Promise.resolve(),
      me: () => Promise.resolve(session.token() === "t-gerente" ? GERENTE : ADMIN),
      ...api,
    },
    onStart: user => { events.push(`empieza ${user.name}`); },
    onEnd: () => { events.push("termina"); },
    publish: next => { state = next; events.push(`pinta ${next.isLoading ? "cargando" : next.user?.name ?? "entrada"}`); },
  });
  const disconnect = session.connect();
  return { session, events, disconnect, state: () => state };
}

describe("una sola pestaña", () => {
  it("avisa quién entra antes de pintar su primera pantalla", async () => {
    const shared = sharedToken();
    const tab = openTab(shared);

    await tab.session.login("admin", "x");

    expect(tab.events).toEqual(["termina", "pinta entrada", "empieza Admin", "pinta Admin"]);
    expect(shared.peek()).toBe("t-admin");
  });

  it("al abrir sin sesión limpia lo que haya quedado de la anterior", () => {
    const tab = openTab(sharedToken());

    expect(tab.events).toEqual(["termina", "pinta entrada"]);
  });

  it("al cerrar sesión limpia antes de pintar la entrada, aunque el servidor no conteste", async () => {
    const shared = sharedToken();
    const tab = openTab(shared, { logout: () => Promise.reject(new Error("sin red")) });
    await tab.session.login("admin", "x");
    tab.events.length = 0;

    await tab.session.logout();

    expect(tab.events).toEqual(["termina", "pinta entrada"]);
    expect(shared.peek()).toBeNull();
  });

  it("un 401 cierra la sesión y limpia", async () => {
    const shared = sharedToken();
    const tab = openTab(shared);
    await tab.session.login("admin", "x");
    tab.events.length = 0;

    tab.session.expire();

    expect(tab.events).toEqual(["termina", "pinta entrada"]);
    expect(shared.peek()).toBeNull();
  });

  it("al recargar retoma la sesión guardada", async () => {
    const tab = openTab(sharedToken("t-admin"));

    await flush();

    expect(tab.events).toEqual(["pinta cargando", "empieza Admin", "pinta Admin"]);
  });

  it("si al recargar no hay red pide entrar de nuevo, sin tirar lo guardado por esa cuenta", async () => {
    const shared = sharedToken("t-admin");
    const tab = openTab(shared, { me: () => Promise.reject(new Error("sin red")) });

    await flush();

    expect(tab.events).toEqual(["pinta cargando", "pinta entrada"]);

    // Aunque ya haya red, volver a recargar sigue pidiendo entrar.
    const reloaded = openTab(shared);
    await flush();
    expect(reloaded.events).toEqual(["pinta entrada"]);
  });

  it("si al recargar el servidor ya no reconoce la sesión, limpia y pide entrar", async () => {
    const shared = sharedToken("t-admin");
    // El cliente del API avisa el 401 (`expire`) antes de rechazar la petición.
    const tab = openTab(shared, { me: () => Promise.resolve().then(() => { tab.session.expire(); throw new Error("401"); }) });

    await flush();

    expect(tab.events).toEqual(["pinta cargando", "termina", "pinta entrada"]);
    expect(shared.peek()).toBeNull();
  });

  it("la respuesta tardía de la sesión anterior no pisa a quien acaba de entrar", async () => {
    const slowMe = deferred<User>();
    const tab = openTab(sharedToken("t-admin"), { me: () => slowMe.promise });

    await tab.session.login("gerente", "x");
    slowMe.resolve(ADMIN);
    await flush();

    expect(tab.state()).toEqual({ user: GERENTE, isLoading: false });
    expect(tab.events).not.toContain("empieza Admin");
  });
});

describe("varias pestañas", () => {
  it("cerrar sesión en una la cierra y la limpia en las demás", async () => {
    const shared = sharedToken("t-admin");
    const first = openTab(shared);
    const second = openTab(shared);
    await flush();
    second.events.length = 0;

    await first.session.logout();

    expect(second.events).toEqual(["termina", "pinta entrada"]);
  });

  it("entrar con otra cuenta en una limpia las demás de inmediato y las pasa a la cuenta nueva", async () => {
    const shared = sharedToken("t-admin");
    const first = openTab(shared);
    const second = openTab(shared);
    await flush();
    second.events.length = 0;

    await first.session.login("gerente", "x");
    await flush();

    expect(second.events).toEqual(["termina", "pinta cargando", "empieza Gerente", "pinta Gerente"]);
  });

  it("si no puede confirmar la cuenta nueva se cierra, sin sacar a la otra pestaña", async () => {
    const shared = sharedToken("t-admin");
    let online = true;
    const first = openTab(shared);
    const second = openTab(shared, { me: () => (online ? Promise.resolve(ADMIN) : Promise.reject(new Error("sin red"))) });
    await flush();
    online = false;

    await first.session.login("gerente", "x");
    await flush();

    expect(second.state()).toEqual({ user: null, isLoading: false });
    expect(second.events).toContain("termina");
    expect(shared.peek()).toBe("t-gerente");
    expect(first.state().user).toEqual(GERENTE);
  });

  it("un 401 en una pestaña que está en la entrada (contraseña equivocada) no saca a las demás", async () => {
    const shared = sharedToken();
    const first = openTab(shared);
    const second = openTab(shared);
    await first.session.login("admin", "x");
    second.events.length = 0;

    second.session.expire();

    expect(shared.peek()).toBe("t-admin");
    expect(first.state().user).toEqual(ADMIN);
    expect(second.events).toEqual([]);
  });

  it("un 401 de la cuenta anterior no saca a quien ya entró en otra pestaña", async () => {
    const shared = sharedToken("t-admin");
    const silent = { ...shared, forTab: () => ({ ...shared.forTab(), subscribe: () => () => {} }) };
    const first = openTab(shared);
    // Esta pestaña aún no se entera del cambio cuando llega su 401.
    const second = openTab(silent);
    await flush();
    await first.session.login("gerente", "x");

    second.session.expire();

    expect(shared.peek()).toBe("t-gerente");
    expect(first.state().user).toEqual(GERENTE);
    expect(second.state()).toEqual({ user: null, isLoading: false });
  });

  it("una pestaña que está en la entrada no reacciona a lo que pase en otra", async () => {
    const shared = sharedToken();
    const first = openTab(shared);
    const second = openTab(shared);
    second.events.length = 0;

    await first.session.login("admin", "x");
    await first.session.logout();

    expect(second.events).toEqual([]);
  });

  it("si cierran sesión mientras se retoma la guardada, la respuesta ya no cuenta", async () => {
    const shared = sharedToken("t-admin");
    const slowMe = deferred<User>();
    const first = openTab(shared);
    await flush();
    const second = openTab(shared, { me: () => slowMe.promise });

    await first.session.logout();
    slowMe.resolve(ADMIN);
    await flush();

    expect(second.state()).toEqual({ user: null, isLoading: false });
  });

  it("si una abre sin red, las que ya estaban trabajando siguen", async () => {
    const shared = sharedToken("t-admin");
    const working = openTab(shared);
    await flush();
    working.events.length = 0;

    const second = openTab(shared, { me: () => Promise.reject(new Error("sin red")) });
    await flush();

    expect(second.state()).toEqual({ user: null, isLoading: false });
    expect(working.events).toEqual([]);
    expect(working.session.token()).toBe("t-admin");
  });

  it("cerrar sesión no deja token guardado aunque otra pestaña haya abierto sin red", async () => {
    const shared = sharedToken("t-admin");
    const working = openTab(shared);
    const alsoWorking = openTab(shared);
    await flush();
    openTab(shared, { me: () => Promise.reject(new Error("sin red")) });
    await flush();

    await working.session.logout();

    expect(shared.peek()).toBeNull();
    expect(alsoWorking.state()).toEqual({ user: null, isLoading: false });
  });

  it("un cierre de sesión que tarda no saca a quien entró después", async () => {
    const shared = sharedToken("t-admin");
    const slowLogout = deferred<void>();
    const first = openTab(shared, { logout: () => slowLogout.promise });
    const second = openTab(shared);
    await flush();
    const closing = first.session.logout();
    await second.session.logout();
    await first.session.login("gerente", "x");
    first.events.length = 0;

    slowLogout.resolve();
    await closing;

    expect(shared.peek()).toBe("t-gerente");
    expect(first.state().user).toEqual(GERENTE);
    expect(first.events).toEqual([]);
  });

  it("mientras no se entera de que entró otra cuenta, sigue mandando su propio token", async () => {
    const shared = sharedToken("t-admin");
    const silent = { ...shared, forTab: () => ({ ...shared.forTab(), subscribe: () => () => {} }) };
    const first = openTab(shared);
    const second = openTab(silent);
    await flush();

    await first.session.login("gerente", "x");

    expect(shared.peek()).toBe("t-gerente");
    expect(second.session.token()).toBe("t-admin");
  });

  it("deja de seguir a las otras pestañas al desconectarse", async () => {
    const shared = sharedToken("t-admin");
    const first = openTab(shared);
    const second = openTab(shared);
    await flush();
    second.disconnect();
    second.events.length = 0;

    await first.session.logout();

    expect(second.events).toEqual([]);
  });
});
