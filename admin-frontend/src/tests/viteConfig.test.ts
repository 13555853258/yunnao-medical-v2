// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import viteConfig, {
  ADMIN_GATEWAY_ADMIN_PATH_PREFIXES,
  DEFAULT_ADMIN_GATEWAY_URL,
  DEFAULT_GATEWAY_URL,
  buildGatewayProxy
} from '../../vite.config'

describe('双网关 Vite 代理与部署配置', () => {
  it('默认代理顺序与目标：/v1/inpatient/admin 与 agent 管理子路径走 8090，其余 /v1 /admin 走 8080', () => {
    const proxy = buildGatewayProxy({})
    const keys = Object.keys(proxy)
    expect(keys.indexOf('/v1/inpatient/admin')).toBeGreaterThanOrEqual(0)
    expect(keys.indexOf('/v1/inpatient/admin')).toBeLessThan(keys.indexOf('/v1'))
    expect(proxy['/v1/inpatient/admin'].target).toBe(DEFAULT_ADMIN_GATEWAY_URL)
    expect(proxy['/v1/inpatient/admin'].target).toBe('http://127.0.0.1:8090')
    expect(proxy['/v1'].target).toBe(DEFAULT_GATEWAY_URL)
    expect(proxy['/v1'].target).toBe('http://127.0.0.1:8080')
    expect(proxy['/admin'].target).toBe('http://127.0.0.1:8080')
    for (const prefix of ADMIN_GATEWAY_ADMIN_PATH_PREFIXES) {
      expect(proxy[prefix].target).toBe('http://127.0.0.1:8090')
      expect(keys.indexOf(prefix)).toBeLessThan(keys.indexOf('/admin'))
    }
    expect(keys.indexOf('/admin/medical-record-assistant/tasks')).toBeLessThan(keys.indexOf('/admin'))
    expect(keys.indexOf('/admin/medical-record-assistant/continuous-authorizations')).toBeLessThan(keys.indexOf('/admin'))
  })

  it('支持通过 VITE_GATEWAY_URL 与 VITE_ADMIN_GATEWAY_URL 覆盖目标地址', () => {
    const proxy = buildGatewayProxy({
      VITE_GATEWAY_URL: 'http://biz.example:18080',
      VITE_ADMIN_GATEWAY_URL: 'http://adm.example:18090'
    })
    expect(proxy['/v1/inpatient/admin'].target).toBe('http://adm.example:18090')
    expect(proxy['/v1'].target).toBe('http://biz.example:18080')
    expect(proxy['/admin'].target).toBe('http://biz.example:18080')
    expect(proxy['/admin/medical-record-assistant/tasks'].target).toBe('http://adm.example:18090')
  })

  it('加载后的 vite 配置在 dev 与 preview 中都使用相同双网关代理映射', async () => {
    const config = typeof viteConfig === 'function'
      ? await viteConfig({ mode: 'test', command: 'serve' })
      : viteConfig
    const serverProxy = (config as { server?: { proxy?: Record<string, { target?: string }> } }).server?.proxy || {}
    const previewProxy = (config as { preview?: { proxy?: Record<string, { target?: string }> } }).preview?.proxy || {}
    for (const [name, proxy] of [['server', serverProxy], ['preview', previewProxy]] as const) {
      expect(proxy['/v1/inpatient/admin'].target, name).toBe('http://127.0.0.1:8090')
      expect(proxy['/v1'].target, name).toBe('http://127.0.0.1:8080')
      expect(proxy['/admin'].target, name).toBe('http://127.0.0.1:8080')
      expect(Object.keys(proxy).indexOf('/v1/inpatient/admin'), name).toBeLessThan(Object.keys(proxy).indexOf('/v1'))
    }
    expect(Object.keys(serverProxy)).toContain('/api')
    expect(Object.keys(serverProxy)).toContain('/upload')
  })

  it('nginx 配置包含双网关 location、透明代理头、X-Request-ID 透传与旧代理保留', () => {
    const nginx = readFileSync(resolve(process.cwd(), 'nginx-admin.conf'), 'utf8')
    expect(nginx).toMatch(/location \^~ \/v1\/inpatient\/admin\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8090;/)
    expect(nginx).toMatch(/location \/v1\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8080;/)
    expect(nginx).toMatch(/location \/admin\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8080;/)
    expect(nginx).toMatch(/location \/api\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8080\/api\/;/)
    expect(nginx).toMatch(/location \/upload\/ \{[\s\S]*?proxy_pass http:\/\/127\.0\.0\.1:8080\/upload\/;/)
    expect(nginx).toMatch(/location ~ \^\/admin\/medical-record-assistant\/\(capabilities\|continuous-authorizations\|tasks/)
    expect(nginx).toContain('X-Request-ID $http_x_request_id')
    expect(nginx).toContain('X-Forwarded-For $proxy_add_x_forwarded_for')
    expect(nginx).toContain('X-Forwarded-Proto $scheme')
    // /admin/ 必须保持普通前缀匹配，避免跳过 8090 专属子路径的正则 location
    expect(nginx).not.toMatch(/location \^~ \/admin\//)
  })

  it('部署说明与 README 记录了双网关变量、端口与路径拆分', () => {
    const deployDoc = readFileSync(resolve(process.cwd(), '部署说明-管理端.md'), 'utf8')
    const readme = readFileSync(resolve(process.cwd(), 'README.md'), 'utf8')
    for (const text of [deployDoc, readme]) {
      expect(text).toContain('VITE_ADMIN_GATEWAY_URL')
      expect(text).toContain('VITE_GATEWAY_URL')
      expect(text).toContain('8090')
      expect(text).toContain('/v1/inpatient/admin')
    }
    expect(deployDoc).toContain('nginx-admin.conf')
    expect(deployDoc).toContain('X-Request-ID')
  })
})
