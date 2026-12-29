<template>
  <el-dialog
    :model-value="modelValue"
    title="导入门诊与健康档案资料"
    width="880px"
    append-to-body
    :close-on-click-modal="false"
    class="ca-dialog"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div v-if="loading" class="ca-empty">正在加载病案资料…</div>
    <div v-else-if="error" class="ca-error" role="alert">
      {{ error }}
      <el-button size="small" text type="primary" @click="load">重试</el-button>
    </div>
    <CaseImportPanel
      v-else-if="currentCase?.case_no"
      :case-data="currentCase"
      @updated="onUpdated"
    />
    <template #footer>
      <el-button @click="$emit('update:modelValue', false)">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue'
import { getCase } from '@/api/caseAssistant'
import CaseImportPanel from '@/views/case-assistant/components/CaseImportPanel.vue'
import '../case-assistant.css'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  caseNo: { type: String, default: '' },
  caseData: { type: Object, default: null },
  patientId: { type: String, default: '' }
})
const emit = defineEmits(['update:modelValue', 'updated'])

const currentCase = ref(null)
const loading = ref(false)
const error = ref('')
let seq = 0

async function load() {
  const target = String(props.caseNo || props.caseData?.case_no || '').trim()
  if (!target) {
    currentCase.value = null
    error.value = '当前记录没有关联病案号，无法导入门诊/健康档案资料'
    return
  }
  const current = ++seq
  loading.value = true
  error.value = ''
  try {
    const data = await getCase(target)
    if (current !== seq) return
    const item = data?.inpatient_case || data || null
    if (!item?.case_no) throw new Error('未获取到病案资料')
    currentCase.value = { ...(props.caseData || {}), ...item }
  } catch (failure) {
    if (current !== seq) return
    currentCase.value = null
    error.value = failure?.message || '加载病案资料失败'
  } finally {
    if (current === seq) loading.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) {
      seq += 1
      return
    }
    currentCase.value = null
    error.value = ''
    load()
  },
  { immediate: true }
)

watch(
  () => [props.caseNo, props.patientId],
  () => {
    if (props.modelValue) load()
  }
)

function onUpdated(updated) {
  if (updated) {
    currentCase.value = { ...(currentCase.value || {}), ...updated }
    emit('updated', updated)
  }
}
</script>

<style scoped>
.ca-empty {
  padding: 18px 0;
  color: #68716b;
  font-size: 13px;
  text-align: center;
}
</style>
