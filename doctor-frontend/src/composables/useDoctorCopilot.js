import { computed, onUnmounted, reactive, ref, watch } from 'vue'
import { ElMessageBox } from 'element-plus'
import { streamNote } from '../api/noteCompletions'

const historyKeys = ['chief_complaint', 'present_illness', 'past_history']
const keys = [...historyKeys, 'physical_examination', 'diagnosis', 'treatment']
const labels = {
  chief_complaint: '主诉', present_illness: '现病史', past_history: '既往史',
  physical_examination: '体格检查', diagnosis: '医生填写的诊断', treatment: '医嘱',
  profile: '健康档案', triage: '导诊摘要',
}

export function useDoctorCopilot({ visit, form, chart, saving, conflict, completed }) {
  const enabled = ref(false)
  const busy = ref(false)
  const message = ref('')
  const suggestions = ref({})
  const active = ref('')
  const reports = ref('')
  const composing = ref(false)
  const undo = ref(null)
  const allowed = computed(() => !!chart.value && !saving.value && !conflict.value && !completed.value)
  const fields = computed(() => Object.fromEntries(keys.map(k => [k, form.value[k] || ''])))
  const emptyKeys = computed(() => historyKeys.filter(k => !form.value[k] && suggestions.value[k]))
  const status = computed(() => {
    if (!enabled.value) return message.value
    const key = active.value
    if (suggestions.value[key]) return '灰字待核对，Tab 采纳，Esc 忽略'
    if (key === 'physical_examination' && !form.value[key]?.trim()) return '录入查体所见后可整理格式'
    if (key === 'diagnosis' && !form.value[key]?.trim()) return '请先填写诊断，再生成医嘱建议'
    if (key === 'treatment') {
      if (!form.value.diagnosis?.trim()) return '填写诊断后可生成医嘱建议'
      if (busy.value) return '正在根据诊断拟写医嘱…'
      if (!message.value || message.value === '暂无新建议') return '可输入医嘱要点或重新生成'
    }
    return busy.value ? '正在整理病历…' : message.value || '灰字待核对，Tab 采纳，Esc 忽略'
  })
  const ready = computed(() => enabled.value && allowed.value)
  // Only flag a duration change when the same symptom and its old duration
  // appeared together exactly once in the history. Never apply it silently.
  function checkDuration(after, history) {
    const pattern = /^([\u4e00-\u9fa5]{1,12})(\d+)(小时|天|周|个月)$/
    const next = after.match(pattern)
    if (!next) return
    const matches = history.match(new RegExp(next[1] + '[0-9]+' + next[3], 'g'))
    if (matches?.length !== 1 || matches[0] === after) return
    const before = matches[0]
    suggestions.value.present_illness = {
      text: history.replace(before, after), label: '主诉已修改，请核对时长',
      quote: before + ' → ' + after, local: true,
    }
  }
  const dismissed = new Map()
  let timer, controller, lastSnapshot
  let count = 0
  let disposed = false
  let applying = false

  function stop() {
    clearTimeout(timer)
    controller?.abort()
    controller = null
    busy.value = false
  }

  function clear() {
    stop()
    suggestions.value = {}
    message.value = ''
    undo.value = null
    lastSnapshot = null
    dismissed.clear()
  }

  watch(() => visit.value?.encounter_id, () => {
    enabled.value = false
    active.value = ''
    reports.value = ''
    composing.value = false
    count = 0
    clear()
  }, { flush: 'sync' })

  async function toggle() {
    if (enabled.value) {
      composing.value = false
      enabled.value = false
      clear()
      return
    }
    const target = visit.value
    const consent = await ElMessageBox.confirm(
      '本次接诊期间，编辑后将自动把主诉、现病史、既往史、体格检查、诊断、医嘱、导诊摘要、过敏史、慢性病和本次已阅检查摘要发送给配置的模型。请确认已获授权并移除可识别身份的信息。候选需核对后采纳，可随时关闭。',
      '开启本次接诊的 AI 补全？',
      { confirmButtonText: '开启补全', cancelButtonText: '取消' },
    ).then(() => true, () => false)
    if (!disposed && consent && target === visit.value && allowed.value) {
      enabled.value = true
      request()
    }
  }

  function request(manual = false) {
    if (!ready.value || composing.value) return
    const data = { version: visit.value.version, fields: fields.value, active_field: active.value }
    const snapshot = JSON.stringify([data.fields, data.version, reports.value])
    if (!manual && snapshot === lastSnapshot) return
    stop()
    if (count >= 30) {
      message.value = '本次接诊补全次数已用完，可继续手动填写'
      return
    }
    count++
    if (manual) dismissed.clear()
    const current = new AbortController()
    controller = current
    const timeout = setTimeout(() => current.abort(), 38_000)
    busy.value = true
    message.value = ''
    const live = () => controller === current && ready.value
    streamNote(visit.value.encounter_id, data, current.signal, (event) => {
      if (!live() || current.signal.aborted) return
      const { field, text, source, quote } = event
      const education = field === 'treatment'
      if (education && (event.kind !== 'education' || source !== 'diagnosis' ||
          !data.fields.diagnosis.trim() || !data.fields.diagnosis.includes(quote))) return
      if (['physical_examination', 'diagnosis'].includes(field) &&
          (!data.fields[field].trim() || source !== field)) return
      const label = /^report_[0-4]$/.test(source) ? '本次已阅报告' : labels[source]
      if (!keys.includes(field) || typeof text !== 'string' || !text.trim() || text.length > 2000 ||
          suggestions.value[field]?.local ||
          !label || typeof quote !== 'string' || !quote || dismissed.get(field) === text ||
          text === form.value[field] || data.fields[field] !== form.value[field]) return
      suggestions.value[field] = { text, label, quote, education, verbatim: text === quote && ['profile', 'triage'].includes(source) }
    }).then(() => {
      if (!live()) return
      lastSnapshot = snapshot
      if (!Object.keys(suggestions.value).length) message.value = '暂无新建议'
    }).catch(error => {
      if (!live()) return
      if (error.code === 40901) {
        clear()
        enabled.value = false
        message.value = '病历版本已变更，请核对最新病历'
      } else {
        message.value = current.signal.aborted || error.code === 50401
          ? '病历补全超时，可重试或继续手动填写' : '补全未完成，可重试或继续手动填写'
      }
    }).finally(() => {
      clearTimeout(timeout)
      if (controller === current) {
        controller = null
        busy.value = false
      }
    })
  }

  function schedule() {
    stop()
    message.value = ''
    if (ready.value && !composing.value) timer = setTimeout(request, 600)
  }

  watch([allowed, () => visit.value?.version, reports], () => {
    clear()
    if (ready.value) schedule()
  }, { flush: 'sync' })

  watch(fields, (next, previous) => {
    if (!ready.value || applying) return
    undo.value = null
    const changed = keys.filter(k => next[k] !== previous[k])
    if (!changed.length) return
    const key = changed[0]
    const candidate = suggestions.value[key]
    if (changed.length === 1 && historyKeys.includes(key) && candidate && next[key].startsWith(previous[key]) &&
        candidate.text.startsWith(next[key]) && candidate.text.length > next[key].length) return
    suggestions.value = {}
    if (key === 'chief_complaint') checkDuration(next[key], next.present_illness)
    dismissed.clear()
    lastSnapshot = null
    schedule()
  }, { flush: 'sync' })

  function dismiss(key) {
    const candidate = suggestions.value[key]
    if (candidate) dismissed.set(key, candidate.text)
    delete suggestions.value[key]
  }

  function accept(key) {
    if (!ready.value || composing.value) return
    const selected = key ? [key] : emptyKeys.value
    if (!selected.length || !selected.every(k => suggestions.value[k])) return
    const previous = {}
    // These exact source values are already in the request context. Let the
    // stream finish the remaining fields when the doctor accepts them early.
    const fromContext = selected.every(k => !form.value[k] && suggestions.value[k].verbatim)
    const replacing = selected.some(k => !suggestions.value[k].text.startsWith(form.value[k]))
    applying = true
    for (const k of selected) {
      previous[k] = form.value[k]
      form.value[k] = suggestions.value[k].text
      delete suggestions.value[k]
    }
    applying = false
    undo.value = previous
    if (replacing || selected.includes('diagnosis')) suggestions.value = {}
    if (selected.includes('chief_complaint')) checkDuration(form.value.chief_complaint, form.value.present_illness)
    if (!fromContext) schedule()
  }

  function revert() {
    if (!ready.value || !undo.value) return
    const previous = undo.value
    applying = true
    for (const k of Object.keys(previous)) {
      dismissed.set(k, form.value[k])
      form.value[k] = previous[k]
    }
    applying = false
    undo.value = null
    suggestions.value = {}
    schedule()
  }

  function composition(value) {
    if (!enabled.value) return
    composing.value = value
    if (value) stop()
    else if (ready.value) schedule()
  }

  onUnmounted(() => {
    disposed = true
    enabled.value = false
    stop()
  })
  return reactive({ enabled, busy, message, status, allowed, suggestions, emptyKeys, active, reports, undo,
    toggle, accept, dismiss, revert, composition, refresh: () => request(true) })
}
