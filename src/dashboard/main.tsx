import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import '../index.css'
import Dashboard from './Dashboard'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Dashboard />
    <Toaster
      theme="dark"
      position="bottom-right"
      toastOptions={{
        style: {
          background: '#161616',
          border: '1px solid rgba(255,255,255,0.1)',
          color: '#fff',
          fontFamily: "'Google Sans', 'Roboto', sans-serif",
        }
      }}
    />
  </StrictMode>,
)
