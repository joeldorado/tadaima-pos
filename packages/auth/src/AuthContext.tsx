import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  login as apiLogin,
  logout as apiLogout,
  me,
  setOnUnauthorized,
  setTokenGetter,
} from '@tadaima/api'
import type { User } from '@tadaima/api'
import { createSession } from './session'
import type { SessionState } from './session'
import type { AuthContextValue, TokenStorage } from './types'

// ─── Context ──────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextValue | null>(null)

// ─── Provider ─────────────────────────────────────────────────────────────────

interface AuthProviderProps {
  storage: TokenStorage
  /** Entró alguien (login, recarga u otra pestaña). Se llama antes de pintar su primera pantalla. */
  onSessionStart: (user: User) => void
  /** No hay sesión (logout, 401, otra pestaña o al abrir). Se llama antes de pintar la entrada. */
  onSessionEnd: () => void
  children: ReactNode
}

export function AuthProvider({ storage, onSessionStart, onSessionEnd, children }: AuthProviderProps): React.JSX.Element {
  const [state, setState] = useState<SessionState>({ user: null, isLoading: true })

  // Stable ref so the session always reads the current props without re-creating
  // itself (avoids re-firing on inline object literals and arrow functions).
  const latest = { storage, onSessionStart, onSessionEnd }
  const propsRef = useRef(latest)
  propsRef.current = latest

  const [session] = useState(() => createSession({
    storage: () => propsRef.current.storage,
    api: { login: apiLogin, logout: apiLogout, me },
    onStart: user => { propsRef.current.onSessionStart(user) },
    onEnd: () => { propsRef.current.onSessionEnd() },
    publish: setState,
  }))

  // Register API client callbacks and restore session — runs once on mount.
  useEffect(() => {
    // Wire token read into apiClient request interceptor. It is this tab's own token,
    // not the stored one, which another tab may have already replaced.
    setTokenGetter(session.token)

    // 401 responses must clear BOTH storage and React state so the UI
    // immediately reflects the unauthenticated status without a page reload.
    setOnUnauthorized(session.expire)

    const disconnect = session.connect()

    return () => {
      // Cleanup: reset module-level singletons so a subsequent mount
      // (e.g. React Strict Mode double-invoke, tests) starts from a clean state.
      disconnect()
      setTokenGetter(() => null)
      setOnUnauthorized(() => {})
    }
  }, [session])

  const value = useMemo<AuthContextValue>(
    () => ({ ...state, login: session.login, logout: session.logout }),
    [state, session],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within <AuthProvider>')
  }
  return ctx
}
