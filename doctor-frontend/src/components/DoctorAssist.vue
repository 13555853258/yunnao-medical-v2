<script setup>
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { gateway } from '../api/online'

const props = defineProps({
  visit: { type: Object, required: true },
  fields: { type: Array, default: () => [] },
  form: { type: Object, default: () => ({}) },
  medicines: { type: Array, required: true },
  chart: Object,
  disabled: Boolean,
})
const emit = defineEmits(['apply'])
const groups = {
  questions: '建议追问',
  differential: '鉴别诊断参考',
  exams: '检查建议',
  medication_risks: '用药风险提示',
}
const busy = ref(false)
const error = ref('')
const result = ref()
const checked = ref([])
const source = ref('')
const online = computed(() => Boolean(props.visit.session_id))
const payload = computed(() => {
  const medicines = props.medicines.map(({ name, spec, dosage, frequency, duration }) => ({
    drug_name: name,
    spec,
    dosage,
    frequency,
    duration,
  }))
  if (online.value) return JSON.stringify({ medicines })
  return JSON.stringify({
    version: props.visit.version,
    ...Object.fromEntries(props.fields.map(({ key }) => [key, props.form[key] || ''])),
    allergies: props.chart?.allergies || [],
    chronic_diseases: props.chart?.chronic_diseases || [],
    medicines,
  })
})
const stale = computed(() => source.value !== payload.value)
const changes = computed(() =>
  props.fields.filter(
    ({ key }) => result.value?.draft[key]?.trim() && result.value.draft[key] !== props.form[key],
  ),
)
const ready = computed(
  () =>
    !props.disabled &&
    !busy.value &&
    props.chart &&
    (online.value || props.fields.some(({ key }) => props.form[key]?.trim())),
)

async function generate() {
  if (!ready.value) return
  const snapshot = payload.value
  const accepted = await ElMessageBox.confirm(
    online.value
      ? '将把主诉、近期问诊文字、过敏史、慢性病和待开药品发给配置的模型，不发送图片。请确认已获得授权，且对话中没有可识别个人身份的信息。'
      : '将把当前病历正文、过敏史、慢性病和待开药品发给配置的模型。请确认有权使用这些资料，并移除正文中的姓名、证件号码和联系方式。',
    '确认使用 AI 助手',
    { confirmButtonText: '生成参考建议', cancelButtonText: '取消', type: 'warning' },
  ).then(
    () => true,
    () => false,
  )
  if (!accepted || !ready.value || snapshot !== payload.value) return
  result.value = undefined
  checked.value = []
  error.value = ''
  busy.value = true
  source.value = snapshot
  try {
    const path = online.value
      ? '/doctor/sessions/' + encodeURIComponent(props.visit.session_id)
      : '/ai-triage/doctor/encounters/' + encodeURIComponent(props.visit.encounter_id)
    result.value = await gateway(path + '/assist', { method: 'POST', data: JSON.parse(snapshot) })
  } catch (e) {
    error.value = e.name === 'TimeoutError' || e.code === 50401
      ? 'AI 生成超时，已保留当前输入。请重试或继续手动填写。' : e.message
  } finally {
    busy.value = false
  }
}

function apply() {
  if (!result.value || props.disabled || stale.value) return
  const entries = changes.value
    .filter(({ key }) => checked.value.includes(key))
    .map(({ key }) => [key, result.value.draft[key]])
  if (!entries.length) return
  emit('apply', Object.fromEntries(entries))
  result.value = undefined
  checked.value = []
}
</script>

<template>
  <section class="assistant">
    <header>
      <h2>{{ online ? 'AI 问诊助手' : 'AI 门诊助手' }}</h2>
      <el-button type="primary" plain size="small" :disabled="!ready" :loading="busy" @click="generate"
        >生成建议</el-button
      >
    </header>
    <div class="body">
      <p v-if="error" role="alert">{{ error }}</p>
      <p v-else-if="busy">正在整理病历，您可以继续手动编辑。</p>
      <p v-else-if="!chart">请先读取健康档案并核对过敏史。</p>
      <p v-else-if="online && !result">
        根据近期问诊文字整理追问、鉴别诊断、检查及用药风险提示。建议仅医生可见。
      </p>
      <p v-else-if="!result">
        填写主诉后可整理病历，查看追问、鉴别诊断、检查及用药风险提示。请由医生核实。
      </p>
      <p v-else-if="stale" role="alert">病历或用药信息已更新，请重新生成建议。</p>
      <template v-else>
        <p>以下内容由 AI 生成，仅供核对。未提示风险也须自行审核。</p>
        <template v-for="(label, key) in groups" :key="key">
          <div v-if="result[key]?.length">
            <h3>{{ label }}</h3>
            <ul>
              <li v-for="(line, i) in result[key]" :key="i">{{ line }}</li>
            </ul>
          </div>
        </template>
        <template v-if="!online">
          <h3>病历草稿</h3>
          <p v-if="!changes.length">暂无可替换的病历内容。</p>
          <template v-else>
            <label v-for="field in changes" :key="field.key">
              <input v-model="checked" type="checkbox" :value="field.key" :disabled="disabled" />
              {{ field.label }}
              <span>{{ result.draft[field.key] }}</span>
            </label>
            <el-button size="small" :disabled="disabled || !checked.length" @click="apply"
              >替换所选字段</el-button
            >
            <p>只修改当前表单，需另行保存或签署。</p>
          </template>
        </template>
      </template>
    </div>
  </section>
</template>

<style scoped>
.assistant {
  border: 1px solid var(--yn-line);
  background: white;
}
header {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: space-between;
  min-height: 44px;
  padding: 6px 12px;
  background: var(--yn-teal-light);
  border-bottom: 1px solid var(--yn-line);
}
h2 {
  font-size: 16px;
}
h3 {
  font-size: 14px;
  margin: 12px 0 4px;
}
.body {
  padding: 12px;
  overflow-wrap: anywhere;
}
p {
  color: var(--yn-muted);
  font-size: 13px;
}
p[role='alert'] {
  color: #a23d29;
}
ul {
  padding-left: 18px;
}
label {
  display: block;
  padding: 6px 0;
  cursor: pointer;
}
input {
  accent-color: var(--yn-accent);
}
span {
  display: block;
  white-space: pre-wrap;
  margin: 2px 0 4px 18px;
}
.el-button + p {
  margin-top: 6px;
}
</style>
