import type { TokenStorage } from '@tadaima/auth'

const TOKEN_KEY = 'tadaima_token'

export const localStorageTokenStorage: TokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => { localStorage.setItem(TOKEN_KEY, token) },
  clear: () => { localStorage.removeItem(TOKEN_KEY) },
  subscribe: onChange => {
    // `key` null = otra pestaña vació todo el almacén.
    const onStorage = (event: StorageEvent): void => {
      if (event.key === TOKEN_KEY || event.key === null) onChange()
    }
    // Página que el navegador tenía congelada (botón Atrás): no recibió los avisos.
    const onPageShow = (event: PageTransitionEvent): void => {
      if (event.persisted) onChange()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onPageShow)
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onPageShow)
    }
  },
}
