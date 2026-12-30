import React from 'react'
import { RouterProvider } from 'react-router-dom'
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client'
import { AuthProvider } from '@tadaima/auth'
import { StoreProvider } from '@/contexts/StoreContext'
import { ThemeProvider } from '@/contexts/ThemeContext'
import { router } from '@/router'
import { localStorageTokenStorage } from '@/lib/tokenStorage'
import { queryClient, queryPersister, sessionCache } from '@/lib/queryClient'
import { buildPersistOptions, currentBuildId } from '@/lib/queryPersist'
import { AppToaster } from '@/components/AppToaster'
import { CrashScreen } from '@/components/CrashScreen'

// Caché guardado por versión: un build nuevo no lee lo que guardó el anterior.
const PERSIST_OPTIONS = buildPersistOptions(queryPersister, currentBuildId())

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
        persistOptions={PERSIST_OPTIONS}
      >
        <ThemeProvider>
          <AuthProvider
            storage={localStorageTokenStorage}
            onSessionStart={user => { sessionCache.start(user.id) }}
            onSessionEnd={sessionCache.end}
          >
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
