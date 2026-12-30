import type { User } from '@tadaima/api'
import type { TokenStorage } from './types'

/**
 * Reglas de la sesión del POS, sin React (`AuthProvider` solo la conecta a la pantalla).
 *
 * - Quien usa la sesión se entera de que empieza o termina ANTES de que se pinte algo
 *   (`onStart` / `onEnd`): ahí se tiran los datos de la cuenta anterior.
 * - Cada pestaña trabaja con su propio token; el guardado es de todas. Si en otra cierran
 *   sesión o entra otra cuenta, la sesión de esta se acabó: se tira lo suyo y, si hay
 *   token nuevo, vuelve a preguntar quién es.
 * - Una pestaña solo borra el token guardado si es el de su sesión: el de otra persona no
 *   se toca.
 */

/**
 * Lo que queda guardado cuando una pestaña abre y no puede confirmar quién es (sin red,
 * servidor caído). La próxima vez se pide entrar, pero nadie cerró la sesión: las pestañas
 * que ya estaban trabajando siguen y lo guardado por esa cuenta se conserva.
 */
const UNCONFIRMED = ''

export interface SessionState {
  user: User | null
  isLoading: boolean
}

export interface SessionApi {
  login(email: string, password: string): Promise<{ token: string; user: User }>
  logout(): Promise<unknown>
  me(): Promise<User>
}

export interface SessionOptions {
  storage: () => TokenStorage
  api: SessionApi
  onStart: (user: User) => void
  onEnd: () => void
  publish: (state: SessionState) => void
}

export interface Session {
  /** Retoma la sesión guardada y sigue los cambios de otras pestañas. Regresa cómo soltarla. */
  connect: () => () => void
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
  /** El servidor respondió 401: la sesión ya no vale. */
  expire: () => void
  /** El token que manda ESTA pestaña, aunque el guardado ya sea de otra cuenta. */
  token: () => string | null
}

const LOADING: SessionState = { user: null, isLoading: true }
const SIGNED_OUT: SessionState = { user: null, isLoading: false }

export function createSession({ storage, api, onStart, onEnd, publish }: SessionOptions): Session {
  // null = está en la entrada. Una respuesta que llega cuando ya es otro es de la sesión
  // anterior y no cuenta.
  let ownToken: string | null = null

  const open = (token: string, user: User): void => {
    ownToken = token
    onStart(user)
    publish({ user, isLoading: false })
  }

  const close = (): void => {
    ownToken = null
    onEnd()
    publish(SIGNED_OUT)
  }

  const dropOwnToken = (): void => {
    const saved = storage().get()
    if (saved === ownToken || saved === UNCONFIRMED) storage().clear()
  }

  const resume = async (token: string, onFailure: () => void): Promise<void> => {
    ownToken = token
    publish(LOADING)
    try {
      const user = await api.me()
      if (ownToken === token) open(token, user)
    } catch {
      // Un 401 ya pasó por `expire`; aquí llega sobre todo la falta de red.
      if (ownToken !== token) return
      onFailure()
      ownToken = null
      publish(SIGNED_OUT)
    }
  }

  const followOtherTabs = (): void => {
    const current = storage().get()
    if (ownToken === null || current === ownToken || current === UNCONFIRMED) return
    if (current === null) {
      close()
      return
    }
    onEnd()
    // Si no se puede confirmar la cuenta nueva, esta pestaña se queda en la entrada sin
    // borrar el token: es de la otra pestaña, que sigue trabajando.
    void resume(current, () => {})
  }

  return {
    connect: () => {
      const saved = storage().get()
      // Sin sesión no debe quedar nada de la anterior, aunque se haya cerrado a medio borrar.
      if (saved === null) close()
      // No se avisa `onEnd`: si vuelve la misma cuenta conserva lo suyo; si es otra,
      // `onStart` lo tira.
      else if (saved === UNCONFIRMED) publish(SIGNED_OUT)
      else void resume(saved, () => { if (storage().get() === saved) storage().set(UNCONFIRMED) })
      return storage().subscribe?.(followOtherTabs) ?? (() => {})
    },
    login: async (email, password) => {
      const { token, user } = await api.login(email, password)
      storage().set(token)
      open(token, user)
    },
    logout: async () => {
      const closing = ownToken
      try {
        await api.logout()
      } catch (error: unknown) {
        // Aunque el servidor no conteste, aquí se cierra igual.
        console.warn('[auth] No se pudo avisar al servidor del cierre de sesión', error)
      }
      // Mientras contestaba pudo entrar otra cuenta en esta pestaña: esa sesión sigue.
      if (ownToken !== closing) return
      dropOwnToken()
      close()
    },
    expire: () => {
      // Sin sesión propia no hay nada que cerrar: es una contraseña equivocada en la entrada.
      if (ownToken === null) return
      dropOwnToken()
      close()
    },
    token: () => ownToken,
  }
}
