import React from 'react'
import { RouterProvider } from 'react-router-dom'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { AuthProvider } from '@tadaima/auth'
import { StoreProvider } from '@/contexts/StoreContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { router } from '@/router'
import { localStorageTokenStorage } from '@/lib/tokenStorage'
import { queryClient, queryPersister } from '@/lib/queryClient'
import { AppToaster } from '@/components/AppToaster'
import { CrashScreen } from '@/components/CrashScreen'

const ONE_DAY_MS = 24 * 60 * 60_000

interface ErrorBoundaryState { error: Error | null }

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null }
  static getDerivedStateFromError(error: Error): ErrorBoundaryState { return { error } }
  render() {
    if (this.state.error) return <CrashScreen error={this.state.error} />
    return this.props.children
  }
}

function App(): React.JSX.Element {
  return (
    <ErrorBoundary>
      <PersistQueryClientProvider
        client={queryClient}
        persistOptions={{ persister: queryPersister, maxAge: ONE_DAY_MS }}
      >
        <ThemeProvider>
          <AuthProvider storage={localStorageTokenStorage}>
            <StoreProvider>
              <RouterProvider router={router} />
              <AppToaster />
            </StoreProvider>
          </AuthProvider>
        </ThemeProvider>
      </PersistQueryClientProvider>
    </ErrorBoundary>
  )
}

export default App
