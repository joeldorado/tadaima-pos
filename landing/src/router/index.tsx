import { createBrowserRouter, type RouteObject } from 'react-router-dom'
import { useAuth } from '@tadaima/auth'
import { canAccessAdmin } from '@tadaima/permissions'
import { Layout } from '@/layouts/Layout'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RouteErrorScreen } from '@/components/CrashScreen'
import { LoginPage } from '@/pages/LoginPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { SellPage } from '@/pages/SellPage'
import { SalesPage } from '@/pages/SalesPage'
import { CashCutsPage } from '@/pages/CashCutsPage'
import { ProductsPage } from '@/pages/ProductsPage'
import { StockSearchPage } from '@/pages/StockSearchPage'
import { ClientsPage } from '@/pages/ClientsPage'
import { TransfersPage } from '@/pages/TransfersPage'
import { PreSalesPage } from '@/pages/PreSalesPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { DemoWalkthroughPage } from '@/pages/DemoWalkthroughPage'
import { StoresPage } from '@/pages/StoresPage'
import { AdminPage } from '@/pages/AdminPage'
import { LayawaysPage } from '@/pages/LayawaysPage'
import { OnlineCatalogPage } from '@/pages/OnlineCatalogPage'
import { SuppliesPage } from '@/pages/SuppliesPage'
import { IncomePage } from '@/pages/IncomePage'
import { PromosPage } from '@/pages/PromosPage'
import { BundlesPage } from '@/pages/BundlesPage'
import { DocsPage } from '@/pages/DocsPage'
import { TadaimaUsPage } from '@/pages/TadaimaUsPage'
import TarjetaTadaimaPage from '@/pages/TarjetaTadaimaPage'
import { EstadisticaPage } from '@/pages/EstadisticaPage'

function IndexPage() {
  const { user } = useAuth()
  if (user && canAccessAdmin(user.roles ?? [])) return <AdminPage />
  return <DashboardPage />
}

// Política de privacidad: pública y solo texto — lazy para no cargarla en el
// bundle principal del POS.
const privacyRoute = {
  lazy: async () => ({
    Component: (await import('@/pages/PrivacyPolicyPage')).PrivacyPolicyPage,
  }),
}

const appRoutes: RouteObject[] = [
  {
    path: '/login',
    Component: LoginPage,
  },
  { path: '/privacidad', ...privacyRoute },
  { path: '/politicas', ...privacyRoute },
  {
    // Catálogo de cadena (v2): una sola URL global. Los paths con slug se
    // conservan como alias (links viejos) y rinden el mismo catálogo global.
    path: '/catalogo',
    Component: OnlineCatalogPage,
  },
  {
    path: '/catalogo/:catalogUrl',
    Component: OnlineCatalogPage,
  },
  {
    path: '/tienda-online',
    Component: OnlineCatalogPage,
  },
  {
    path: '/tienda-online/:catalogUrl',
    Component: OnlineCatalogPage,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <Layout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, Component: IndexPage },
      { path: 'caja', Component: SellPage },
      { path: 'sales',     element: <ProtectedRoute requiresPage="sales"><SalesPage /></ProtectedRoute> },
      { path: 'cortes',    element: <ProtectedRoute requiresPage="cash_cuts"><CashCutsPage /></ProtectedRoute> },
      { path: 'products',  element: <ProtectedRoute requiresPage="products"><ProductsPage /></ProtectedRoute> },
      { path: 'buscar-tiendas', element: <ProtectedRoute requiresPage="stock_search"><StockSearchPage /></ProtectedRoute> },
      { path: 'transfers', element: <ProtectedRoute requiresPage="transfers"><TransfersPage /></ProtectedRoute> },
      { path: 'insumos', element: <ProtectedRoute requiresPage="supplies"><SuppliesPage /></ProtectedRoute> },
      { path: 'ingresos', element: <ProtectedRoute requiresPage="cash_cuts"><IncomePage /></ProtectedRoute> },
      { path: 'promos',  element: <ProtectedRoute requiresPage="promos"><PromosPage /></ProtectedRoute> },
      // Paquetes: combos de productos con stock propio por tienda (los 3 roles).
      { path: 'paquetes', element: <ProtectedRoute requiresPage="bundles"><BundlesPage /></ProtectedRoute> },
      { path: 'clients',   element: <ProtectedRoute requiresPage="clients"><ClientsPage /></ProtectedRoute> },
      { path: 'pre-sales', element: <ProtectedRoute requiresPage="presales"><PreSalesPage /></ProtectedRoute> },
      { path: 'reports',   element: <ProtectedRoute requiresPage="reports"><ReportsPage /></ProtectedRoute> },
      { path: 'estadistica', element: <ProtectedRoute requiresPage="estadistica"><EstadisticaPage /></ProtectedRoute> },
      { path: 'settings',  element: <ProtectedRoute requiresPage="settings"><SettingsPage /></ProtectedRoute> },
      { path: 'stores',    element: <ProtectedRoute requiresPage="stores"><StoresPage /></ProtectedRoute> },
      { path: 'admin',     element: <ProtectedRoute requiresPage="admin"><AdminPage /></ProtectedRoute> },
      // TadaimaUS: módulo admin de la tienda US (misma implementación que el
      // tab de AdminPage, con página y entrada de menú propias — solo admin).
      { path: 'tadaima-us', element: <ProtectedRoute requiresPage="admin"><TadaimaUsPage /></ProtectedRoute> },
      { path: 'tarjeta-tadaima', element: <ProtectedRoute requiresPage="admin"><TarjetaTadaimaPage /></ProtectedRoute> },
      { path: 'layaways',  Component: LayawaysPage },
      { path: 'documentacion', element: <ProtectedRoute requiresPage="docs"><DocsPage /></ProtectedRoute> },
      // Walkthrough QA para demos al cliente. Admin only (gate adicional
      // dentro del componente). No tiene link en nav — accesible por URL.
      { path: 'demo',      Component: DemoWalkthroughPage },
    ],
  },
]

// Un solo límite de error para TODAS las rutas (2026-12-08): sin él, un fallo al
// pintar mostraba la pantalla de desarrollador de React Router, en inglés y sin
// salida. También recibe las direcciones que no existen (404).
export const router = createBrowserRouter([
  { errorElement: <RouteErrorScreen />, children: appRoutes },
])
