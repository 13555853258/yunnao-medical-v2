export const statusTagType = (status) => {
  const map = { '待就诊': 'warning', '就诊中': 'primary', '已就诊': 'success', '已取消': 'danger' }
  return map[status] || 'info'
}

export const formatTime = (time) => {
  if (!time) return '-'
  return new Date(time).toLocaleString('zh-CN')
}

export const examStatusType = status => ({ '已完成': 'success', '待检查': 'warning', '已撤销': 'info' }[status] || 'info')

export const isAiReviewPassed = result =>
  ['safe', 'pass', 'passed', '通过', '审核通过'].includes(result?.reviewResult) &&
  Number(result.reviewScore) >= 80 &&
  !['warnings', 'drugInteractions', 'dosageIssues', 'allergyRisks'].some(field => result[field]?.length)

export const formatReviewIssue = item => {
  if (!item) return ''
  if (typeof item === 'string') return item
  const drug = item.drug || item.medicineName || item.name
  const issue = item.content || item.issue || item.reason || item.message || JSON.stringify(item)
  return drug ? `${drug}：${issue}` : issue
}

// 解析处方里的 drugs JSON 字符串
export const parseDrugs = (drugsStr) => {
  try {
    return JSON.parse(drugsStr) || []
  } catch (e) {
    return []
  }
}

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]))

export const getPatientInfoColumns = width => width < 560 ? 1 : width < 900 ? 2 : 4

export const buildPrescriptionHtml = (rx, registration, timeText) => {
  const drugs = parseDrugs(rx.drugs)
  const rows = drugs.map(d => `<tr><td>${escapeHtml(d.medicineName)}</td><td>${escapeHtml(d.specification)}</td><td>${escapeHtml(d.quantity)}${escapeHtml(d.unit)}</td><td>${escapeHtml(d.dosage)}</td></tr>`).join('')
  return `<!doctype html><html><head><title>处方单</title><style>body{font-family:Arial,"Microsoft YaHei";padding:40px;color:var(--yn-ink)}h1{text-align:center}table{width:100%;border-collapse:collapse;margin:24px 0}th,td{border:1px solid var(--yn-teal-mark);padding:10px;text-align:left}.meta{display:flex;justify-content:space-between;line-height:2}.total{text-align:right;font-size:18px}.sign{margin-top:55px;text-align:right}</style></head><body><h1>云脑诊疗平台处方单</h1><div class="meta"><span>患者：${escapeHtml(registration?.patientName)}</span><span>科室：${escapeHtml(registration?.departmentName)}</span><span>医生：${escapeHtml(registration?.doctorName)}</span></div><div class="meta"><span>处方编号：RX${String(rx.id).padStart(6,'0')}</span><span>开方时间：${escapeHtml(timeText)}</span></div><table><thead><tr><th>药品</th><th>规格</th><th>数量</th><th>用法用量</th></tr></thead><tbody>${rows}</tbody></table><div class="total">合计：¥${escapeHtml(rx.totalAmount)}</div><div class="sign">医师签名：________________</div></body></html>`
}
