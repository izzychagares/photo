import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import { isPreview } from './lib/api'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import './index.css'
import App from './App.tsx'
import { UserProvider } from './lib/user.tsx'
import { ToastProvider } from './components/Toast.tsx'

// The preview runs inside an embedded page where the URL path isn't ours, so keep routes in memory.
const Router = isPreview ? MemoryRouter : BrowserRouter

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 10_000 } } })

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <Router>
        <UserProvider>
          <ToastProvider>
            <App />
          </ToastProvider>
        </UserProvider>
      </Router>
    </QueryClientProvider>
  </StrictMode>,
)
