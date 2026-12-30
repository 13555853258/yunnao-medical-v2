<template>
  <el-dialog
    :model-value="modelValue"
    title="编辑病案资料"
    width="760px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-help-row">
      <span class="ca-meta">说明</span>
      <CaHelpTip
        label="编辑病案资料说明"
        text="保存会生成新的病案版本。过敏史、慢病史、预防接种史列表留空时，请选择“明确为无”或“来源未提供”；文本或身份字段留空将标记为“来源未提供”并清除对应内容。若希望保留来源状态，请不要修改该字段。"
      />
    </div>
    <div class="ca-meta" style="margin-bottom: 10px">
      患者编号：<span class="ca-mono">{{ caseData.patient_id || '—' }}</span>
      · 病案号：<span class="ca-mono">{{ caseData.case_no || '—' }}</span>
    </div>
    <div v-if="conflict" class="ca-dialog-warn" role="alert">
      病案版本已变化（可能其他医生刚保存过）。你的输入已保留，没有覆盖任何数据。
      请先点击“刷新最新病案”；刷新后未修改的字段会自动保留他人的最新值，只会保存你修改过的字段。
      <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="refreshing" :disabled="saving" @click="requestRefresh">
        刷新最新病案
      </el-button>
    </div>
    <div v-if="conflictRefreshed && !conflict" class="ca-dialog-tip">
      已加载最新病案版本 v{{ caseData.version }}。你没有修改的字段会自动保留最新值；再次保存只会写入你修改过的字段。
    </div>

    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <div class="ca-form-grid">
        <el-form-item :label="`${CASE_FIELD_LABELS.display_name}`">
          <el-input v-model="form.display_name" maxlength="128" clearable :disabled="saving" />
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.gender">
          <el-select v-model="form.gender" placeholder="请选择性别" style="width: 100%" :disabled="saving">
            <el-option v-for="item in PATIENT_GENDER_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="年龄（1-150，留空表示不修改）">
          <el-input-number v-model="form.age" :min="1" :max="150" :controls="false" style="width: 100%" placeholder="1-150" :disabled="saving" />
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.identity_no">
          <el-input v-model="form.identity_no" maxlength="128" clearable :disabled="saving" />
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.contact" class="ca-form-grid-full">
          <el-input v-model="form.contact" maxlength="128" clearable :disabled="saving" />
        </el-form-item>

        <el-form-item label="过敏史（每行一项或逗号分隔）" class="ca-form-grid-full">
          <el-input v-model="form.allergies" type="textarea" :rows="2" placeholder="例如：青霉素；如明确无过敏史请留空并选择“明确为无”" :disabled="saving" />
          <div class="list-state-row">
            <span class="ca-meta">字段状态</span>
            <el-select v-model="form.listStates.allergies" size="small" style="width: 200px" :disabled="saving" @change="onListStateChange('allergies')">
              <el-option v-for="item in LIST_STATE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <span v-if="form.listStates.allergies === 'KNOWN_NONE'" class="ca-meta">保存时忽略并清空上方文本</span>
          </div>
        </el-form-item>
        <el-form-item label="慢性病史（每行一项或逗号分隔）" class="ca-form-grid-full">
          <el-input v-model="form.chronic_diseases" type="textarea" :rows="2" placeholder="例如：高血压、2 型糖尿病" :disabled="saving" />
          <div class="list-state-row">
            <span class="ca-meta">字段状态</span>
            <el-select v-model="form.listStates.chronic_diseases" size="small" style="width: 200px" :disabled="saving" @change="onListStateChange('chronic_diseases')">
              <el-option v-for="item in LIST_STATE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <span v-if="form.listStates.chronic_diseases === 'KNOWN_NONE'" class="ca-meta">保存时忽略并清空上方文本</span>
          </div>
        </el-form-item>

        <el-form-item :label="CASE_FIELD_LABELS.past_history" class="ca-form-grid-full">
          <el-input v-model="form.past_history" type="textarea" :rows="2" maxlength="4000" :disabled="saving" />
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.personal_history" class="ca-form-grid-full">
          <el-input v-model="form.personal_history" type="textarea" :rows="2" maxlength="4000" :disabled="saving" />
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.family_history" class="ca-form-grid-full">
          <el-input v-model="form.family_history" type="textarea" :rows="2" maxlength="4000" :disabled="saving" />
        </el-form-item>
        <el-form-item label="预防接种史（每行一项或逗号分隔）" class="ca-form-grid-full">
          <el-input v-model="form.immunizations" type="textarea" :rows="2" placeholder="例如：乙肝疫苗；如明确无接种史请留空并选择“明确为无”" :disabled="saving" />
          <div class="list-state-row">
            <span class="ca-meta">字段状态</span>
            <el-select v-model="form.listStates.immunizations" size="small" style="width: 200px" :disabled="saving" @change="onListStateChange('immunizations')">
              <el-option v-for="item in LIST_STATE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <span v-if="form.listStates.immunizations === 'KNOWN_NONE'" class="ca-meta">保存时忽略并清空上方文本</span>
          </div>
        </el-form-item>
        <el-form-item :label="CASE_FIELD_LABELS.history_summary" class="ca-form-grid-full">
          <el-input v-model="form.history_summary" type="textarea" :rows="2" maxlength="4000" :disabled="saving" />
        </el-form-item>
        <el-form-item label="修改原因（必填）" class="ca-form-grid-full" required>
          <el-input v-model="form.reason" maxlength="500" placeholder="例如：核对患者身份与过敏史" :disabled="saving" />
        </el-form-item>
      </div>
    </el-form>
    <div v-if="editError" class="ca-dialog-error" role="alert">{{ editError }}</div>

    <template #footer>
      <el-button :disabled="saving" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="saving" @click="submit">保存病案资料</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { updateCase } from '@/api/caseAssistant'
import {
  CASE_ARRAY_FIELDS,
  CASE_FIELD_LABELS,
  CASE_LONG_TEXT_FIELDS,
  PATIENT_GENDER_OPTIONS,
  joinListInput,
  needsPatientGenderNormalization,
  normalizePatientGender,
  splitListInput,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  caseData: { type: Object, required: true }
})
const emit = defineEmits(['update:modelValue', 'saved', 'refresh-requested'])

const ARRAY_FIELDS = CASE_ARRAY_FIELDS
const LONG_TEXT_FIELDS = CASE_LONG_TEXT_FIELDS
const SHORT_TEXT_FIELDS = ['display_name', 'identity_no', 'contact']
const LIST_STATE_OPTIONS = [
  { value: 'AVAILABLE', label: '已提供' },
  { value: 'KNOWN_NONE', label: '明确为无' },
  { value: 'NOT_PROVIDED', label: '来源未提供' }
]

const form = reactive({
  display_name: '',
  gender: 'UNKNOWN',
  age: null,
  identity_no: '',
  contact: '',
  allergies: '',
  chronic_diseases: '',
  past_history: '',
  personal_history: '',
  family_history: '',
  immunizations: '',
  history_summary: '',
  listStates: { allergies: 'NOT_PROVIDED', chronic_diseases: 'NOT_PROVIDED', immunizations: 'NOT_PROVIDED' },
  reason: '人工维护病案资料'
})
const baseline = ref(null)
const saving = ref(false)
const conflict = ref(false)
const conflictRefreshed = ref(false)
const refreshing = ref(false)
const editError = ref('')
let refreshTimer = null

function normalizeGender(value) {
  return normalizePatientGender(value) || 'UNKNOWN'
}

function normalizeListState(state) {
  if (state === 'KNOWN_NONE' || state === 'AVAILABLE' || state === 'NOT_PROVIDED') return state
  return 'NOT_PROVIDED'
}

function normalizeAge(value) {
  const num = Number(value)
  return Number.isFinite(num) && num > 0 ? num : null
}

function onListStateChange(field) {
  if (form.listStates[field] === 'KNOWN_NONE') {
    form[field] = ''
  }
}

function resetForm() {
  const profile = props.caseData?.profile || {}
  const states = props.caseData?.field_states || {}
  form.display_name = profile.display_name ?? ''
  form.gender = normalizeGender(profile.gender)
  form.age = normalizeAge(profile.age)
  form.identity_no = profile.identity_no ?? ''
  form.contact = profile.contact ?? ''
  ARRAY_FIELDS.forEach((field) => {
    form[field] = joinListInput(profile[field])
    form.listStates[field] = normalizeListState(states[field])
  })
  LONG_TEXT_FIELDS.forEach((field) => {
    form[field] = profile[field] ?? ''
  })
  form.reason = '人工维护病案资料'
  editError.value = ''
  conflict.value = false
  conflictRefreshed.value = false
  baseline.value = {
    gender: normalizeGender(profile.gender),
    age: normalizeAge(profile.age),
    shortTexts: SHORT_TEXT_FIELDS.reduce((acc, field) => {
      acc[field] = String(profile[field] ?? '').trim()
      return acc
    }, {}),
    arrays: ARRAY_FIELDS.reduce((acc, field) => {
      acc[field] = splitListInput(profile[field])
      return acc
    }, {}),
    listStates: ARRAY_FIELDS.reduce((acc, field) => {
      acc[field] = normalizeListState(states[field])
      return acc
    }, {}),
    longTexts: LONG_TEXT_FIELDS.reduce((acc, field) => {
      acc[field] = String(profile[field] ?? '').trim()
      return acc
    }, {})
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) resetForm()
  },
  { immediate: true }
)

watch(
  () => props.caseData?.version,
  (nextVersion, previousVersion) => {
    if (nextVersion !== previousVersion && conflict.value) {
      conflict.value = false
      conflictRefreshed.value = true
      refreshing.value = false
      clearTimeout(refreshTimer)
    }
  }
)

function submit() {
  if (saving.value) return
  const reason = form.reason.trim()
  if (!reason) {
    ElMessage.warning('请填写修改原因')
    return
  }
  if (conflict.value) {
    ElMessage.warning('病案版本已变化，请先刷新最新病案并核对后再保存')
    return
  }
  editError.value = ''
  const base = baseline.value || resetFormBaseline()
  const latestProfile = props.caseData.profile || {}
  const nextProfile = { ...latestProfile, patient_id: props.caseData.patient_id }
  const changedFields = []
  const fieldStates = {}

  // 身份与联系字段
  for (const field of SHORT_TEXT_FIELDS) {
    const value = String(form[field] ?? '').trim()
    if (value !== base.shortTexts[field]) {
      changedFields.push(field)
      nextProfile[field] = value
      fieldStates[field] = value ? 'AVAILABLE' : 'NOT_PROVIDED'
    }
  }

  // 性别（UNKNOWN 表示未指定，不允许以 AVAILABLE 提交 UNKNOWN；
  // 历史中文值“男/女”需要随保存规范化为英文枚举，即便医生没有手动切换下拉框）
  const rawLatestGender = String(latestProfile.gender ?? '').trim()
  const normalizedLatestGender = normalizeGender(rawLatestGender)
  const genderChanged = form.gender !== base.gender
  const genderNeedsNormalization =
    !genderChanged &&
    form.gender === normalizedLatestGender &&
    needsPatientGenderNormalization(rawLatestGender)
  if (genderChanged || genderNeedsNormalization) {
    changedFields.push('gender')
    nextProfile.gender = form.gender
    fieldStates.gender = form.gender === 'UNKNOWN' ? 'NOT_PROVIDED' : 'AVAILABLE'
  }

  // 年龄
  if (form.age !== null && form.age !== undefined && form.age !== '') {
    const nextAge = Number(form.age)
    if (!Number.isInteger(nextAge) || nextAge < 1 || nextAge > 150) {
      ElMessage.warning('年龄需为 1-150 的整数')
      return
    }
    if (nextAge !== base.age) {
      changedFields.push('age')
      nextProfile.age = nextAge
      fieldStates.age = 'AVAILABLE'
    }
  }

  // 列表字段（过敏史、慢病史、预防接种史）
  for (const field of ARRAY_FIELDS) {
    let state = normalizeListState(form.listStates[field])
    let nextList
    if (state === 'KNOWN_NONE') {
      // “明确为无”以字段状态为准：忽略并清空文本残留，不能被残留文本反转成 AVAILABLE。
      nextList = []
      form[field] = ''
    } else {
      nextList = splitListInput(form[field])
      if (state === 'AVAILABLE' && nextList.length === 0) {
        editError.value = `“${CASE_FIELD_LABELS[field]}”标记为“已提供”时必须填写内容；若明确没有请选择“明确为无”`
        return
      }
      if (nextList.length > 0) state = 'AVAILABLE'
    }
    const contentChanged = JSON.stringify(nextList) !== JSON.stringify(base.arrays[field])
    const stateChanged = state !== base.listStates[field]
    if (contentChanged || stateChanged) {
      changedFields.push(field)
      nextProfile[field] = nextList
      fieldStates[field] = state
    }
  }

  // 长文本字段（不支持 KNOWN_NONE，留空表示来源未提供并清空）
  for (const field of LONG_TEXT_FIELDS) {
    const value = String(form[field] ?? '').trim()
    if (value !== base.longTexts[field]) {
      changedFields.push(field)
      nextProfile[field] = value
      fieldStates[field] = value ? 'AVAILABLE' : 'NOT_PROVIDED'
    }
  }

  if (changedFields.length === 0) {
    ElMessage.warning('没有修改任何字段')
    return
  }
  save({ nextProfile, changedFields, fieldStates, reason })
}

function resetFormBaseline() {
  baseline.value = {
    gender: 'UNKNOWN',
    age: null,
    shortTexts: { display_name: '', identity_no: '', contact: '' },
    arrays: { allergies: [], chronic_diseases: [], immunizations: [] },
    listStates: { allergies: 'NOT_PROVIDED', chronic_diseases: 'NOT_PROVIDED', immunizations: 'NOT_PROVIDED' },
    longTexts: { past_history: '', personal_history: '', family_history: '', history_summary: '' }
  }
  return baseline.value
}

async function save({ nextProfile, changedFields, fieldStates, reason }) {
  saving.value = true
  editError.value = ''
  try {
    const data = await updateCase(props.caseData.case_no, {
      expected_version: props.caseData.version,
      profile: nextProfile,
      changed_fields: changedFields,
      field_states: fieldStates,
      reason
    })
    const updated = data?.inpatient_case
    ElMessage.success(`病案资料已保存为 v${updated?.version ?? '新版本'}`)
    emit('saved', updated)
    emit('update:modelValue', false)
  } catch (failure) {
    if (failure?.code === 40901) {
      conflict.value = true
      conflictRefreshed.value = false
      ElMessage.warning('病案版本已变化，你修改过的字段输入已保留；请刷新最新病案后重新确认保存')
    } else {
      editError.value =
        translateCaseAssistantMessage(failure?.rawMessage || failure?.message, failure?.code) ||
        '保存病案失败'
      ElMessage.error(editError.value)
    }
  } finally {
    saving.value = false
  }
}

function requestRefresh() {
  refreshing.value = true
  emit('refresh-requested')
  clearTimeout(refreshTimer)
  refreshTimer = setTimeout(() => { refreshing.value = false }, 5000)
}

onBeforeUnmount(() => clearTimeout(refreshTimer))
</script>

<style scoped>
.ca-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.ca-form-grid-full { grid-column: 1 / -1; }
.list-state-row { display: flex; align-items: center; gap: 8px; width: 100%; margin-top: 6px; }
@media (max-width: 640px) {
  .ca-form-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
