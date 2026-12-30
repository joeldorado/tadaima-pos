import React, { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
import { useAuth } from '@tadaima/auth'
import { getStores, getProducts } from '@tadaima/api'
import type { Store } from '@tadaima/api'

interface StoreContextValue {
  activeStore: Store | null
  stores: Store[]
  setActiveStore: (store: Store) => void
  isLoading: boolean
  /** Re-fetch stores from API (call after creating/editing a store) */
  refreshStores: () => Promise<void>
  /** Total product count — used to gate Caja access */
  productCount: number
  /** Re-fetch product count (call after creating/deleting a product) */
  refreshProductCount: () => Promise<void>
}

const StoreContext = createContext<StoreContextValue | null>(null)

export function StoreProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { user } = useAuth()
  const [stores, setStores] = useState<Store[]>([])
  const [activeStore, setActiveStore] = useState<Store | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [productCount, setProductCount] = useState(0)

  // Las tiendas y la tienda activa son de la cuenta que las cargó. Si entra otra (o
  // nadie) se tiran aquí, al pintar, y no en un efecto: el efecto corre después y
  // alcanzaría a salir la tienda de la persona anterior.
  const userId = user?.id
  const [loadedFor, setLoadedFor] = useState(userId)
  if (loadedFor !== userId) {
    setLoadedFor(userId)
    setStores([])
    setActiveStore(null)
    setProductCount(0)
    setIsLoading(false)
  }
  // Para ignorar una respuesta que llega cuando ya está otra cuenta. Es layout effect
  // para que el cambio valga desde que se pinta, sin un hueco en medio.
  const currentUserId = useRef(userId)
  useLayoutEffect(() => { currentUserId.current = userId }, [userId])

  const fetchStores = useCallback(async () => {
    if (!user) return
    setIsLoading(true)
    try {
      const list = await getStores({ active: true })
      if (currentUserId.current !== user.id) return
      const adminRoles = ['admin', 'super_admin', 'owner', 'dueño']
      const userIsAdmin = user.roles?.some(r => adminRoles.includes(r.toLowerCase()))
      // Hardening 2026-06-10 (plan QA): un gerente/cajero SIN tienda asignada
      // antes veía TODAS las tiendas (entraba al branch de admin). Ahora
      // fail-closed: no-admin sin store_id → lista vacía; el backend igual lo
      // bloquea, pero la UI ya no le ofrece tiendas ajenas. Corregir = asignarle
      // tienda en Admin → Usuarios.
      const visible = userIsAdmin
        ? list
        : list.filter(s => s.id === user.store_id)
      setStores(visible)
      // Auto-select only when there's exactly one option (single-store cashier)
      // Admins with multiple stores must pick explicitly in Caja
      if (visible.length === 1 && visible[0] !== undefined) {
        setActiveStore(prev => prev ?? visible[0]!)
      }
    } catch {
      // Silently fail
    } finally {
      if (currentUserId.current === user.id) setIsLoading(false)
    }
  }, [user?.id])

  const fetchProductCount = useCallback(async () => {
    if (!user) return
    try {
      const paginated = await getProducts()
      if (currentUserId.current === user.id) setProductCount(paginated.total)
    } catch {
      // Silently fail
    }
  }, [user?.id])

  // Initial load
  useEffect(() => {
    if (!user) return
    void fetchStores()
    void fetchProductCount()
  }, [user?.id])

  const refreshStores = useCallback(async () => {
    await fetchStores()
  }, [fetchStores])

  const refreshProductCount = useCallback(async () => {
    await fetchProductCount()
  }, [fetchProductCount])

  return (
    <StoreContext.Provider value={{
      activeStore, stores, setActiveStore, isLoading,
      refreshStores,
      productCount, refreshProductCount,
    }}>
      {children}
    </StoreContext.Provider>
  )
}

export function useActiveStore(): StoreContextValue {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useActiveStore must be used inside StoreProvider')
  return ctx
}
