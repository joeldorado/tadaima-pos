import React, { useEffect } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router-dom'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { createSystemLog } from '@tadaima/api'
import {
  CRASH_LOG_ACTION,
  crashHint,
  crashSignature,
  describeCrash,
  isPublicPath,
  serializeCrashReport,
  shouldReportCrash,
  type CrashHint,
} from '@/lib/crashReport'
import { queryClient, queryPersister } from '@/lib/queryClient'
import { dropPersistedCache } from '@/lib/queryPersist'

/**
 * Pantalla que ve el usuario cuando una pantalla truena (2026-12-08). Reemplaza la
 * pantalla de desarrollador de React Router («Unexpected Application Error!») y el
 * stack crudo del ErrorBoundary de App. Colores fijos: también se pinta fuera del
 * ThemeProvider. Reglas y textos del log en `lib/crashReport.ts`.
 *
 * Al aparecer tira la copia de datos guardada en el navegador y las consultas que
 * ninguna pantalla está leyendo (2026-12-11): si la pantalla tronó por datos
 * guardados, la consulta nunca llega a pedir nuevos y recargar repetiría el fallo.
 * El carrito no vive ahí (zustand + localStorage).
 */

const LAST_REPORT_KEY = 'tadaima-crash-last'

const PAGE_BG = '#0a0a0a'
const INK = '#f5f5f4'
const INK_SOFT = '#a8a29e'
const BRAND_RED = '#E0221A'
const WARN = '#FBBF24'
const PANEL_BORDER = 'rgba(255,255,255,0.12)'

const HINT_TEXT: Record<CrashHint, string> = {
  translator:
    'Parece que el traductor del navegador (o una extensión) cambió la página. Elige «No traducir nunca este sitio» y recarga.',
  'stale-version': 'Hay una versión nueva del sistema. Recarga para usarla.',
}

/** Tope de espera de la limpieza del caché antes de recargar de todos modos. */
const CACHE_DROP_TIMEOUT_MS = 1500

function dropCache(): Promise<void> {
  return dropPersistedCache(queryClient, queryPersister)
}

/** Recarga cuando el caché ya se limpió (o al vencer el tope: recargar nunca se queda colgado). */
function reload(): void {
  const timeout = new Promise<void>(resolve => {
    window.setTimeout(resolve, CACHE_DROP_TIMEOUT_MS)
  })
  void Promise.race([dropCache(), timeout]).then(() => {
    window.location.reload()
  })
}

/** Manda el error a la bitácora una vez por ventana (solo con sesión: POS, no catálogo). */
function reportCrash(error: unknown, pathname: string): void {
  if (isPublicPath(pathname)) return
  const signature = crashSignature(error, pathname)
  const now = Date.now()
  try {
    if (!shouldReportCrash(window.sessionStorage.getItem(LAST_REPORT_KEY), signature, now)) return
    window.sessionStorage.setItem(LAST_REPORT_KEY, serializeCrashReport(signature, now))
  } catch {
    // Sin sessionStorage (modo privado estricto): se manda igual, sin dedupe.
  }
  createSystemLog(CRASH_LOG_ACTION, describeCrash(error, pathname)).catch((reportError: unknown) => {
    console.warn('No se pudo registrar el error de pantalla', reportError)
  })
}

interface ScreenShellProps {
  title: string
  children: React.ReactNode
}

function ScreenShell({ title, children }: ScreenShellProps): React.JSX.Element {
  return (
    <main
      className="min-h-screen flex items-center px-6 py-12 sm:px-12"
      style={{ background: PAGE_BG, color: INK }}
    >
      <section className="w-full max-w-xl mx-auto" aria-labelledby="crash-title">
        <div className="flex items-center gap-3 mb-6">
          <span
            className="flex h-11 w-11 items-center justify-center rounded-xl"
            style={{ background: 'rgba(224,34,26,0.14)', border: `1px solid ${BRAND_RED}` }}
          >
            <AlertTriangle size={22} color={BRAND_RED} aria-hidden="true" />
          </span>
          <span className="text-[11px] font-black uppercase tracking-[0.3em]" style={{ color: INK_SOFT }}>
            Tadaima POS
          </span>
        </div>
        <h1 id="crash-title" className="text-3xl sm:text-4xl font-black leading-tight mb-4">
          {title}
        </h1>
        {children}
      </section>
    </main>
  )
}

interface ReloadButtonProps {
  label?: string
}

function ReloadButton({ label = 'Recargar' }: ReloadButtonProps): React.JSX.Element {
  return (
    <button
      type="button"
      onClick={reload}
      className="inline-flex items-center gap-2 rounded-xl px-6 py-3 text-sm font-black uppercase tracking-widest transition-transform hover:-translate-y-0.5 active:translate-y-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      style={{ background: BRAND_RED, color: '#fff' }}
    >
      <RefreshCw size={16} aria-hidden="true" />
      {label}
    </button>
  )
}

const SECONDARY_LINK_CLASS =
  'inline-flex items-center rounded-xl px-6 py-3 text-sm font-black uppercase tracking-widest transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

export interface CrashScreenProps {
  error: unknown
  /** Default: la ruta actual del navegador. */
  pathname?: string
}

export function CrashScreen({ error, pathname = window.location.pathname }: CrashScreenProps): React.JSX.Element {
  const isPos = !isPublicPath(pathname)
  const hint = crashHint(error)

  useEffect(() => {
    reportCrash(error, pathname)
  }, [error, pathname])

  // También cubre F5: el caché se limpia al aparecer la pantalla, no solo con el botón.
  useEffect(() => {
    void dropCache()
  }, [])

  return (
    <ScreenShell title="Algo falló en esta pantalla">
      <p className="text-base mb-6" style={{ color: INK_SOFT }}>
        {isPos ? 'Recarga para seguir. Tu carrito sigue guardado.' : 'Recarga la página para continuar.'}
      </p>

      {isPos && (
        <p
          className="rounded-xl px-4 py-3 text-sm font-bold mb-4"
          style={{ background: 'rgba(251,191,36,0.1)', border: `1px solid ${WARN}`, color: WARN }}
          role="alert"
        >
          Si estabas cobrando, revisa primero en Ventas si la venta quedó registrada. No la cobres dos veces.
        </p>
      )}

      {hint && (
        <p className="text-sm mb-4" style={{ color: INK }}>
          {HINT_TEXT[hint]}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 mt-8">
        <ReloadButton />
        {isPos && (
          <a href="/sales" className={SECONDARY_LINK_CLASS} style={{ border: `1px solid ${PANEL_BORDER}`, color: INK }}>
            Ver ventas
          </a>
        )}
      </div>

      <details className="mt-10 text-xs" style={{ color: INK_SOFT }}>
        <summary className="cursor-pointer font-bold uppercase tracking-widest">Detalle técnico</summary>
        <pre
          className="mt-3 whitespace-pre-wrap break-words rounded-lg p-4 font-mono"
          style={{ background: '#111', border: `1px solid ${PANEL_BORDER}` }}
        >
          {describeCrash(error, pathname)}
        </pre>
      </details>
    </ScreenShell>
  )
}

function NotFoundScreen(): React.JSX.Element {
  return (
    <ScreenShell title="Esta página no existe">
      <p className="text-base mb-6" style={{ color: INK_SOFT }}>
        Revisa la dirección o regresa al inicio.
      </p>
      <a href="/" className={SECONDARY_LINK_CLASS} style={{ background: BRAND_RED, color: '#fff' }}>
        Ir al inicio
      </a>
    </ScreenShell>
  )
}

/** `errorElement` del router: una dirección que no existe no es un fallo ni se registra. */
export function RouteErrorScreen(): React.JSX.Element {
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundScreen />
  return <CrashScreen error={error} />
}
