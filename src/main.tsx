import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.js'
import { registerServiceWorker } from './lib/pwa.js'
import './index.css'

registerServiceWorker()
// Watchdog in index.html stands down once the bundle has loaded.
document.documentElement.dataset.biyaniMounted = '1'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
