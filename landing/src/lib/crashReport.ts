/**
 * Qué decir y qué registrar cuando una pantalla truena (errorElement del router y
 * ErrorBoundary de App). Lógica pura, con test al lado; la pantalla vive en
 * `components/CrashScreen.tsx`.
 *
 * Caso de origen (2026-12-08, Caja Centro): Edge tradujo el POS (index.html decía
 * lang="en"), el traductor cambió los nodos de texto y React tronó con
 * «Failed to execute 'insertBefore' on 'Node'» justo después de cobrar. No había
 * pantalla de error propia ni rastro en ningún log.
 */

/** Acción en `system_logs` (alta en `backend/app/Support/ActivityGroups.php`). */
export const CRASH_LOG_ACTION = "client_error";

/** Tope de `description` en `POST /logs`. */
export const CRASH_LOG_MAX_LENGTH = 2000;

/** El mismo error en la misma pantalla no se vuelve a mandar dentro de esta ventana. */
export const CRASH_REPORT_COOLDOWN_MS = 60_000;

const STACK_LINES_IN_LOG = 8;

export type CrashHint = "translator" | "stale-version";

const HINT_LABELS: Record<CrashHint, string> = {
  translator: "traductor o extensión del navegador",
  "stale-version": "versión nueva sin recargar",
};

const PUBLIC_PATH_PREFIXES = ["/login", "/catalogo", "/tienda-online", "/privacidad", "/politicas"] as const;

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : "Error";
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  try {
    return JSON.stringify(error) ?? String(error);
  } catch {
    return String(error);
  }
}

/**
 * Pista de la causa. `translator`: algo ajeno a React movió nodos del DOM (el
 * traductor del navegador o una extensión). `stale-version`: un módulo con carga
 * diferida ya no existe porque hubo deploy y la pestaña sigue con el bundle viejo.
 */
export function crashHint(error: unknown): CrashHint | null {
  const message = errorMessage(error);
  if (/Failed to execute '(insertBefore|removeChild)' on 'Node'/.test(message)) return "translator";
  if (/dynamically imported module|Importing a module script failed/i.test(message)) return "stale-version";
  return null;
}

/** Pantallas sin sesión: ahí no se habla de cobros ni se manda log (no hay token). */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATH_PREFIXES.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** Texto del log: ruta, error, pista y el arranque del stack, dentro del tope del endpoint. */
export function describeCrash(error: unknown, pathname: string): string {
  const hint = crashHint(error);
  const headline = `${errorName(error)}: ${errorMessage(error)}`;
  // Chrome repite «Nombre: mensaje» como primera línea del stack: no va dos veces.
  const stack = error instanceof Error && error.stack
    ? error.stack.split("\n").filter(line => line.trim() !== headline).slice(0, STACK_LINES_IN_LOG).join("\n")
    : "";
  const parts = [
    `Ruta ${pathname}`,
    headline,
    hint ? `Pista: ${HINT_LABELS[hint]}` : "",
    stack,
  ].filter(part => part !== "");

  return parts.join("\n").slice(0, CRASH_LOG_MAX_LENGTH);
}

/** Identidad del error para no repetirlo: misma pantalla, mismo mensaje. */
export function crashSignature(error: unknown, pathname: string): string {
  return `${pathname}|${errorName(error)}|${errorMessage(error).slice(0, 200)}`;
}

interface LastCrashReport {
  signature: string;
  at: number;
}

function parseLastReport(raw: string | null): LastCrashReport | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { signature, at } = parsed as Partial<LastCrashReport>;
    return typeof signature === "string" && typeof at === "number" ? { signature, at } : null;
  } catch {
    return null;
  }
}

/** `previousRaw` es lo guardado por `serializeCrashReport` (o null si no hay). */
export function shouldReportCrash(previousRaw: string | null, signature: string, now: number): boolean {
  const previous = parseLastReport(previousRaw);
  if (!previous || previous.signature !== signature) return true;
  return now - previous.at > CRASH_REPORT_COOLDOWN_MS;
}

export function serializeCrashReport(signature: string, now: number): string {
  const report: LastCrashReport = { signature, at: now };
  return JSON.stringify(report);
}
