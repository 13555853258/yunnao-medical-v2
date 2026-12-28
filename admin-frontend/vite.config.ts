import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

export const DEFAULT_GATEWAY_URL = 'http://127.0.0.1:8080'
export const DEFAULT_ADMIN_GATEWAY_URL = 'http://127.0.0.1:8090'

// 管理网关（8090）除 /v1/inpatient/admin/* 外，还独占以下 agent 管理接口；
// 当前管理端页面尚未调用，提前保留代理映射以便后续接入。
export const ADMIN_GATEWAY_ADMIN_PATH_PREFIXES = [
  '/admin/medical-record-assistant/capabilities',
  '/admin/medical-record-assistant/continuous-authorizations',
  '/admin/medical-record-assistant/tasks',
  '/admin/medical-record-assistant/authorized-actions',
  '/admin/medical-record-assistant/emergency-stops',
  '/admin/medical-record-assistant/pilot-audit-exports',
  '/admin/medical-record-assistant/shadow-comparisons'
]

export interface GatewayProxyEntry {
  target: string
  changeOrigin: boolean
}

/**
 * 双网关代理表（按对象键顺序参与 Vite 前缀匹配）：
 * - /v1/inpatient/admin* -> 管理网关（VITE_ADMIN_GATEWAY_URL，默认 8090），必须排在 /v1 之前；
 * - /admin/medical-record-assistant 下 8090 专属 agent 管理子路径 -> 管理网关，必须排在 /admin 之前；
 * - 其余 /v1*、/admin*（排班、知识库、医生-病区/患者授权、归档索引重建等）-> 业务网关（VITE_GATEWAY_URL，默认 8080）。
 */
export function buildGatewayProxy(env: Record<string, string | undefined>): Record<string, GatewayProxyEntry> {
  const businessGateway: GatewayProxyEntry = {
    target: env.VITE_GATEWAY_URL || DEFAULT_GATEWAY_URL,
    changeOrigin: true
  }
  const adminGateway: GatewayProxyEntry = {
    target: env.VITE_ADMIN_GATEWAY_URL || DEFAULT_ADMIN_GATEWAY_URL,
    changeOrigin: true
  }
  const proxy: Record<string, GatewayProxyEntry> = {
    '/v1/inpatient/admin': adminGateway,
    '/v1': businessGateway
  }
  for (const prefix of ADMIN_GATEWAY_ADMIN_PATH_PREFIXES) {
    proxy[prefix] = adminGateway
  }
  proxy['/admin'] = businessGateway
  return proxy
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const gatewayProxy = buildGatewayProxy(env)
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
        ...gatewayProxy
      }
    },
    preview: {
      proxy: { ...gatewayProxy }
    }
  }
})
