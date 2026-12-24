import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// The browser only ever talks to same-origin paths (/engine, /estimator).
// The dev/preview server forwards them to the backend services, so no CORS
// configuration (and no wildcard origins) is needed on either service.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const engineTarget = env.ENGINE_PROXY_TARGET || 'http://127.0.0.1:8000'
  const estimatorTarget = env.ESTIMATOR_PROXY_TARGET || 'http://127.0.0.1:8002'

  const proxy = {
    '/engine': {
      target: engineTarget,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/engine/, ''),
      // Layout generation can take up to 90 s on a slow computer (engine REQUEST_TIMEOUT_S).
      timeout: 105_000,
      proxyTimeout: 105_000,
    },
    '/estimator': {
      target: estimatorTarget,
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/estimator/, ''),
      timeout: 30_000,
      proxyTimeout: 30_000,
    },
  }

  return {
    plugins: [react(), tailwindcss()],
    server: { proxy },
    preview: { proxy },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.js'],
      include: ['src/**/*.test.{js,jsx}'],
      css: false,
    },
  }
})
