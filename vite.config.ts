import { defineConfig, Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleHttp } from './server/http.js'

/** Local dev: serve /api/* through the same router Vercel functions use. */
function apiDevPlugin(): Plugin {
  return {
    name: 'biyani-api-dev',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/')) {
          void handleHttp(req, res)
        } else {
          next()
        }
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), apiDevPlugin()],
})
