import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const gatewayProxy = {
    target: env.VITE_GATEWAY_URL || 'http://127.0.0.1:8080',
    changeOrigin: true
  }
  return {
    plugins: [vue()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
    },
    server: {
      port: 5174,
      proxy: {
        '/api': { target: 'http://localhost:8080', changeOrigin: true },
        '/upload': { target: 'http://localhost:8080', changeOrigin: true },
        '/v1': gatewayProxy,
        '/admin': gatewayProxy
      }
    },
    preview: { proxy: { '/v1': gatewayProxy, '/admin': gatewayProxy } }
  }
})
