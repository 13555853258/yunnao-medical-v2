import { defineConfig } from 'vitest/config'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    testTimeout: 20000,
    setupFiles: ['./src/tests/setup.js'],
    include: ['src/tests/**/*.test.{js,mjs,ts}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['src/**/*.{js,ts,vue}'],
      exclude: ['src/main.ts', 'src/tests/**', 'src/views/**', 'src/router/**', 'src/components/**', 'src/layouts/**', 'src/types/**', 'src/App.vue', 'src/env.d.ts']
    }
  }
})
