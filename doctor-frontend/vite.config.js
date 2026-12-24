import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  base: '/doctor/',
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/v1': { target: process.env.VITE_API_BASE_URL || 'http://127.0.0.1:8080', changeOrigin: true },
      '/api': {
        target: process.env.VITE_API_BASE_URL || 'http://localhost:8080',
        changeOrigin: true
      }
    }
  }
})
