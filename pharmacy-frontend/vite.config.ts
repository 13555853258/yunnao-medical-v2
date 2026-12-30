import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

const apiTarget = process.env.VITE_API_BASE_URL || 'http://localhost:8080'

export default defineConfig({
  plugins: [vue()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    port: process.env.VITE_PHARMACY_API_MODE === 'unified' ? 5179 : 5175,
    proxy: {
      '/v1': { target: process.env.VITE_API_BASE_URL || 'http://127.0.0.1:8080', changeOrigin: true },
      '/api': { target: apiTarget, changeOrigin: true },
      '/upload': { target: apiTarget, changeOrigin: true },
    },
  },
})
