import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/**
 * Cross-origin isolation lets the page share memory with the image worker
 * (SharedArrayBuffer), which is how a slow render is told to stop partway.
 * The FastAPI server sends the same headers (backend/app/main.py). They block
 * resources from other sites, and the app loads none.
 */
const ISOLATION_HEADERS = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    headers: ISOLATION_HEADERS,
    // In dev mode, forward backend routes to the FastAPI server.
    proxy: {
      '/api': 'http://127.0.0.1:8000',
      '/healthz': 'http://127.0.0.1:8000',
    },
  },
  preview: {
    headers: ISOLATION_HEADERS,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
})
