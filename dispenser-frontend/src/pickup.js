export function normalizeCode(raw) {
  const text = raw.trim().toUpperCase()
  if (/^[A-Z0-9]{6}$/.test(text)) return 'PICK-' + text
  return /^PICK-[A-Z0-9]{6}$/.test(text) ? text : ''
}

async function request(token, signal, code, confirm) {
  const response = await fetch('/v1/dispenser/' + (code ? (confirm ? 'confirm' : 'preview') : 'status'), {
    method: code ? 'POST' : 'GET',
    cache: 'no-store',
    redirect: 'error',
    credentials: 'omit',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: code ? JSON.stringify({ pickup_code: code }) : undefined,
    signal,
  })
  const result = await response.json().catch(() => null)
  if (response.status === 401 || result?.code === 40101)
    throw Object.assign(Error('终端凭据无效，请联系工作人员重新启用。'), { lock: true })
  if (response.status === 429) throw Error('操作次数过多，请稍后重试。')
  if (!response.ok || result?.code !== 0) {
    const messages = {
      40001: '取药码不正确，请核对后重新输入。',
      40401: '未找到可取药的订单，请核对取药码及付款状态。',
      40901: '暂时无法核对取药信息，请联系药房。',
    }
    throw Error(messages[result?.code] || (confirm
      ? '尚未确认取药结果，请重新扫码核对订单状态。'
      : '取药服务暂时不可用，请联系工作人员。'))
  }
  return result.data
}

export async function verifyTerminal(token, signal) {
  const data = await request(token, signal)
  if (!data?.enabled) throw Error('此终端尚未启用，请联系工作人员。')
}

export async function redeem(code, token, confirm, signal) {
  const data = await request(token, signal, code, confirm)
  if (!['PAID', 'PICKED_UP'].includes(data?.status) || (confirm && data.status !== 'PICKED_UP')
      || !data.items?.length || !Array.isArray(data.items)
      || !data.items.every(item => Number.isInteger(item?.boxes) && item.boxes > 0)) {
    throw Error('取药单信息不完整，请联系药房。')
  }
  return data
}
