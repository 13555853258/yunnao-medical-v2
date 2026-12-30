<template>
  <el-dialog v-model="visible" title="编辑病案首页字段" width="720px" :close-on-click-modal="false">
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip
        label="编辑病案首页字段说明"
        text="仅可编辑首页字段；保存后首页状态回到“草稿”，需要重新确认诊断。手术、操作、处方、费用暂未接入外部系统，可人工补录并标记为“人工导入”，或保持“缺失”。"
      />
    </div>
    <div v-if="editConflict" class="ca-dialog-warn" role="alert">
      病案首页版本已变化，当前修改尚未保存。请先点击“刷新首页”载入最新内容；刷新后表单将重置为最新值，需要重新核对并修改后再保存。
      <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="reloading" :disabled="saving" @click="reloadForConflict">刷新首页</el-button>
    </div>
    <div v-if="editError" class="ca-dialog-error" role="alert">{{ editError }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitEdit">
      <div class="hp-grid">
        <template v-for="field in HOMEPAGE_EDITABLE_FIELDS" :key="field">
          <el-form-item :label="fieldLabel(field)">
            <template v-if="DATE_FIELDS.includes(field)">
              <el-date-picker v-model="editForm[field]" type="datetime" placeholder="留空表示缺失" style="width: 100%" :disabled="saving" />
            </template>
            <template v-else-if="field === 'gender'">
              <el-select v-model="editForm[field]" placeholder="请选择性别" style="width: 100%" :disabled="saving">
                <el-option v-for="item in PATIENT_GENDER_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </template>
            <template v-else-if="HOMEPAGE_EXTERNAL_FIELDS.includes(field)">
              <el-input v-model="editForm[field]" type="textarea" :rows="2" maxlength="2000" :placeholder="externalPlaceholder(field)" :disabled="saving" />
              <el-select v-model="editState[field]" size="small" style="width: 190px; margin-top: 6px" :disabled="saving">
                <el-option label="人工导入" value="MANUAL_IMPORT" />
                <el-option label="缺失" value="MISSING" />
              </el-select>
            </template>
            <template v-else-if="field === 'ward_id'">
              <el-input v-model="editForm[field]" maxlength="2000" placeholder="例如 WARD_001" :disabled="saving" />
              <div class="ca-meta" style="margin-top: 4px">请填写病区编号。</div>
            </template>
            <template v-else-if="field === 'attending_doctor_id'">
              <el-input v-model="editForm[field]" maxlength="2000" placeholder="例如 DOC_001" :disabled="saving" />
              <div class="ca-meta" style="margin-top: 4px">请填写主治医生工号。</div>
            </template>
            <template v-else>
              <el-input v-model="editForm[field]" maxlength="2000" :disabled="saving" />
            </template>
          </el-form-item>
        </template>
        <el-form-item label="修改原因（必填）" required class="hp-grid-full">
          <el-input v-model="editForm.reason" maxlength="500" placeholder="例如 根据出院记录修订转归" :disabled="saving" />
        </el-form-item>
      </div>
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="editConflict" @click="submitEdit">保存首页修订</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { getHomepage, updateHomepage } from '@/api/caseAssistant'
import {
  HOMEPAGE_EDITABLE_FIELDS,
  HOMEPAGE_EXTERNAL_FIELDS,
  HOMEPAGE_FIELD_LABELS,
  PATIENT_GENDER_LABELS,
  PATIENT_GENDER_OPTIONS,
  toEpochMs
} from '@/utils/caseAssistant'
import { HOMEPAGE_EDIT_FIELD_LABELS } from '@/utils/encounterLabels'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  encounter: { type: Object, required: true },
  homepage: { type: Object, default: null },
  archived: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'updated', 'reloaded', 'reload-failed'])

const DATE_FIELDS = ['admitted_at_ms', 'discharged_at_ms']
const saving = ref(false)
const reloading = ref(false)
const editConflict = ref(false)
const editError = ref('')
const editForm = reactive({ reason: '人工修订病案首页' })
const editState = reactive({})
const editBaseline = ref({ fields: {}, states: {} })

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value)
})

function normalizeGenderForForm(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return 'UNKNOWN'
  const upper = raw.toUpperCase()
  if (PATIENT_GENDER_LABELS[upper]) return upper
  if (raw === '男') return 'MALE'
  if (raw === '女') return 'FEMALE'
  if (raw === '其他') return 'OTHER'
  if (raw === '未知') return 'UNKNOWN'
  return raw
}

function fieldLabel(field) {
  return HOMEPAGE_EDIT_FIELD_LABELS[field] || HOMEPAGE_FIELD_LABELS[field] || field
}

function externalPlaceholder(field) {
  return {
    surgery: '如有手术，请填写手术名称、日期等（人工导入）',
    procedures: '如有操作，请填写操作名称、日期等（人工导入）',
    prescriptions: '如有处方信息，请填写并标记为人工导入',
    expenses: '如有费用信息，请填写并标记为人工导入'
  }[field] || '人工导入内容'
}

function fillEditFormFromHomepage(homepage = props.homepage) {
  if (!homepage) return
  const fields = homepage.fields || {}
  const states = homepage.field_states || {}
  editBaseline.value = { fields: { ...fields }, states: { ...states } }
  HOMEPAGE_EDITABLE_FIELDS.forEach((field) => {
    if (DATE_FIELDS.includes(field)) {
      const ms = Number(fields[field])
      editForm[field] = fields[field] !== undefined && fields[field] !== '' && Number.isFinite(ms) && ms > 0 ? new Date(ms) : null
    } else if (field === 'gender') {
      editForm[field] = normalizeGenderForForm(fields[field])
    } else {
      editForm[field] = fields[field] ?? ''
    }
    if (HOMEPAGE_EXTERNAL_FIELDS.includes(field)) {
      editState[field] = states[field] === 'MANUAL_IMPORT' ? 'MANUAL_IMPORT' : 'MISSING'
    }
  })
}

async function loadLatestHomepage() {
  try {
    const data = await getHomepage(props.encounter.encounter_no)
    const next = data?.homepage || null
    emit('reloaded', next)
    return next
  } catch (failure) {
    if (failure?.code === 40401) {
      emit('reloaded', null)
      return null
    }
    emit('reload-failed', failure?.message || '加载病案首页失败')
    return undefined
  }
}

async function reloadForConflict() {
  if (reloading.value || saving.value) return
  editError.value = ''
  reloading.value = true
  try {
    const next = await loadLatestHomepage()
    if (!next) {
      editError.value = next === null ? '病案首页不存在或尚未生成，无法继续修改' : '刷新最新首页失败，请稍后重试；当前修改尚未保存'
      return
    }
    fillEditFormFromHomepage(next)
    editConflict.value = false
    ElMessage.info(`已载入最新首页版本 v${next.version}，表单已重置为最新内容；请重新核对并修改后再保存`)
  } finally {
    reloading.value = false
  }
}

async function submitEdit() {
  if (saving.value || !props.homepage) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，病案首页只读')
    return
  }
  const reason = editForm.reason.trim()
  if (!reason) {
    ElMessage.warning('请填写修改原因')
    return
  }
  if (editConflict.value) {
    ElMessage.warning('病案首页版本已变化，请先刷新首页载入最新值并重新核对后再保存')
    return
  }
  const baselineFields = editBaseline.value?.fields || {}
  const baselineStates = editBaseline.value?.states || {}
  const fields = {}
  const fieldStates = {}
  const changedFields = []

  for (const field of HOMEPAGE_EDITABLE_FIELDS) {
    const rawBaseline = baselineFields[field]
    const baselineState = baselineStates[field] || ''
    let value
    let state
    let changed = false
    if (DATE_FIELDS.includes(field)) {
      const ms = toEpochMs(editForm[field])
      value = ms ? String(ms) : ''
      state = value ? 'MANUAL' : 'MISSING'
      const baselineValue = rawBaseline === undefined || rawBaseline === null || rawBaseline === '0' || rawBaseline === ''
        ? ''
        : String(rawBaseline)
      changed = value !== baselineValue
    } else if (HOMEPAGE_EXTERNAL_FIELDS.includes(field)) {
      value = String(editForm[field] ?? '').trim()
      state = editState[field] || 'MISSING'
      if (state === 'MANUAL_IMPORT' && !value) {
        editError.value = `“${fieldLabel(field)}”标记为人工导入时必须填写内容`
        return
      }
      if (state === 'MISSING' && value) {
        editError.value = `“${fieldLabel(field)}”填写了内容，请将状态改为“人工导入”`
        return
      }
      const baselineValue = rawBaseline === undefined || rawBaseline === null ? '' : String(rawBaseline)
      if (baselineState === 'NOT_CONNECTED' && state === 'MISSING' && !value) {
        changed = false
      } else {
        changed = value !== baselineValue || (state !== baselineState && ['MANUAL_IMPORT', 'MISSING'].includes(baselineState))
      }
    } else {
      value = String(editForm[field] ?? '').trim()
      if (field === 'gender' && value === 'UNKNOWN') value = 'UNKNOWN'
      state = value && !(field === 'gender' && value === 'UNKNOWN') ? 'MANUAL' : 'MISSING'
      const baselineValue = rawBaseline === undefined || rawBaseline === null ? '' : String(rawBaseline).trim()
      changed = value !== baselineValue
    }
    if (changed) {
      changedFields.push(field)
      fields[field] = value
      fieldStates[field] = state
    }
  }

  if (changedFields.length === 0) {
    ElMessage.warning('病案首页没有字段变化')
    return
  }
  saving.value = true
  editError.value = ''
  try {
    const data = await updateHomepage(props.encounter.encounter_no, {
      expected_version: props.homepage.version,
      fields,
      field_states: fieldStates,
      changed_fields: changedFields,
      reason
    })
    const next = data?.homepage || props.homepage
    emit('updated', next)
    ElMessage.success(`病案首页已保存为 v${next.version}`)
    visible.value = false
  } catch (failure) {
    if (failure?.code === 40901) {
      editConflict.value = true
      const next = await loadLatestHomepage()
      if (next) {
        ElMessage.warning(`病案首页版本已变化，已重新加载最新版本 v${next.version}；当前输入尚未保存，请点击“刷新首页”载入最新值后重新核对修改`)
      } else {
        ElMessage.warning('病案首页版本已变化，当前输入尚未保存，请刷新首页最新数据后重新核对修改')
      }
    } else {
      editError.value = failure?.message || '保存病案首页失败'
      ElMessage.error(editError.value)
    }
  } finally {
    saving.value = false
  }
}

watch(
  () => props.modelValue,
  (visibleValue) => {
    if (!visibleValue) return
    fillEditFormFromHomepage()
    editForm.reason = '人工修订病案首页'
    editConflict.value = false
    editError.value = ''
  }
)
</script>

<style scoped>
.hp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.hp-grid-full { grid-column: 1 / -1; }
@media (max-width: 640px) {
  .hp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
