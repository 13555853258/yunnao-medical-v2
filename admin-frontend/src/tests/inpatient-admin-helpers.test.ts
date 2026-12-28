import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import {
  AUTH_REASON_LABELS,
  formatAuthReasons,
  normalizeJsonObject,
  slicePage,
  toMs,
  translateAuthReason
} from '@/views/inpatient-admin/shared'
import { payloadFingerprint, useIdempotentRequest } from '@/views/inpatient-admin/useIdempotentRequest'
import AdminListPager from '@/views/inpatient-admin/AdminListPager.vue'

describe('住院管理共用工具', () => {
  it('分页探测只展示前 limit 条并正确计算 hasMore（满页不误判有下一页）', () => {
    expect(slicePage([1, 2, 3], 2)).toEqual({ items: [1, 2], hasMore: true })
    expect(slicePage([1, 2], 2)).toEqual({ items: [1, 2], hasMore: false })
    expect(slicePage([1], 2)).toEqual({ items: [1], hasMore: false })
    expect(slicePage(undefined, 2)).toEqual({ items: [], hasMore: false })
  })

  it('JSON 对象规范化与时间转换', () => {
    expect(normalizeJsonObject('')).toBeNull()
    expect(normalizeJsonObject('', '{}')).toBe('{}')
    expect(normalizeJsonObject('{"b":2,"a":1}')).toBe('{"b":2,"a":1}')
    expect(normalizeJsonObject('[1]')).toBeNull()
    expect(normalizeJsonObject('{bad')).toBeNull()
    expect(toMs(null)).toBe(0)
    expect(toMs(new Date(1234))).toBe(1234)
    expect(toMs('invalid')).toBe(0)
  })

  it('授权原因码中文映射且未知码保留原文', () => {
    const knownCodes = [
      'credential_missing',
      'credential_found',
      'staff_kind_mismatch',
      'credential_not_active',
      'credential_outside_validity',
      'action_not_permitted',
      'doctor_ward_assignment',
      'temporary_coverage',
      'ward_scope_missing'
    ]
    for (const code of knownCodes) {
      expect(AUTH_REASON_LABELS[code]).toBeTruthy()
      expect(translateAuthReason(code)).not.toBe(code)
      expect(translateAuthReason(code)).toMatch(/[\u4e00-\u9fa5]/)
    }
    expect(formatAuthReasons(['credential_missing', 'unknown_reason', ''])).toEqual(['未找到人员资质档案', 'unknown_reason'])
  })

  it('幂等编号与提交载荷及作用域绑定', () => {
    let token = 'token-a'
    const idem = useIdempotentRequest(() => token)
    const first = idem.take({ b: 2, a: 1, ignore: undefined })
    expect(first).toBeTruthy()
    expect(idem.take({ a: 1, b: 2 })).toBe(first)
    expect(payloadFingerprint({ a: 1, b: [1, 2] })).toBe(payloadFingerprint({ b: [1, 2], a: 1 }))

    const changed = idem.take({ a: 1, b: 3 })
    expect(changed).not.toBe(first)
    expect(idem.take({ a: 1, b: 3 })).toBe(changed)

    idem.reset()
    expect(idem.peek()).toBe('')
    const afterReset = idem.take({ a: 1, b: 3 })
    expect(afterReset).not.toBe(changed)

    token = 'token-b'
    const afterToken = idem.take({ a: 1, b: 3 })
    expect(afterToken).not.toBe(afterReset)
    expect(idem.peek()).toBe(afterToken)
    idem.reset()
    expect(idem.peek()).toBe('')
  })

  it('AdminListPager 仅在 hasNext 时允许下一页', async () => {
    const wrapper = mount(AdminListPager, {
      props: { page: 1, limit: 20, count: 20, hasNext: false },
      global: { plugins: [ElementPlus] }
    })
    const buttons = wrapper.findAll('button')
    expect(buttons[1].attributes('disabled')).toBeDefined()
    await wrapper.setProps({ hasNext: true })
    expect(buttons[1].attributes('disabled')).toBeUndefined()
    await buttons[1].trigger('click')
    expect(wrapper.emitted('update:page')?.[0]).toEqual([2])
    await wrapper.setProps({ page: 1, hasNext: false })
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})
