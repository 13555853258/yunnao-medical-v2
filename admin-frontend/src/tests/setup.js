import { vi } from 'vitest'

if (typeof globalThis.localStorage?.clear !== 'function') {
  const values = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return values.size },
      clear() { values.clear() },
      getItem(key) { return values.has(String(key)) ? values.get(String(key)) : null },
      key(index) { return [...values.keys()][index] ?? null },
      removeItem(key) { values.delete(String(key)) },
      setItem(key, value) { values.set(String(key), String(value)) }
    }
  })
}

vi.mock('element-plus', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    ElMessage: {
      error: vi.fn(),
      success: vi.fn(),
      warning: vi.fn(),
      info: vi.fn()
    }
  }
})

vi.mock('@element-plus/icons-vue', () => ({
  DataAnalysis: { template: '<span class="icon"></span>' },
  ArrowDown: { template: '<span class="icon"></span>' },
  CircleCheckFilled: { template: '<span class="icon"></span>' },
  ArrowRight: { template: '<span class="icon"></span>' },
  Lock: { template: '<span class="icon"></span>' },
  User: { template: '<span class="icon"></span>' },
  FirstAidKit: { template: '<span class="icon"></span>' },
  Right: { template: '<span class="icon"></span>' },
  Plus: { template: '<span class="icon"></span>' },
  Download: { template: '<span class="icon"></span>' },
  Upload: { template: '<span class="icon"></span>' }
}))
