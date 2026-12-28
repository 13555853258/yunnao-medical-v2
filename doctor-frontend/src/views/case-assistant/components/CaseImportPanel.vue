<template>
  <div>
    <div class="ca-card-head" style="margin-bottom: 10px">
      <div>
        <h3>从健康档案导入</h3>
        <p>导入前会先比对现有病案资料，由您核对确认后再写入，不会直接覆盖。</p>
      </div>
      <el-button
        type="primary"
        plain
        :loading="importing"
        :disabled="accepting || discarding || refreshingCase"
        @click="startImport"
      >
        {{ candidate ? '重新导入' : '从健康档案导入' }}
      </el-button>
    </div>

    <div v-if="error" class="ca-error">{{ error }}</div>
    <div v-if="!candidate && !importing" class="ca-empty">
      尚未发起导入。点击“从健康档案导入”后，可比对健康档案与住院病案资料，再选择需要采纳的字段。
    </div>

    <template v-if="candidate">
      <div class="ca-toolbar" style="margin-bottom: 8px">
        <el-tag size="small" effect="plain" :type="IMPORT_STATUS_TONES[candidate.status] || 'info'">
          {{ importStatusLabel(candidate.status) }}
        </el-tag>
        <span class="ca-meta">获取时间：{{ formatDateTime(candidate.fetched_at_ms) }}</span>
      </div>
      <details class="ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta">候选编号：<span class="ca-mono">{{ candidate.candidate_id }}</span></div>
        <div v-if="candidate.source_snapshot_id" class="ca-meta">
          来源快照：<span class="ca-mono">{{ candidate.source_snapshot_id }}</span>
        </div>
        <div v-if="candidate.source_version" class="ca-meta">来源版本：{{ candidate.source_version }}</div>
      </details>

      <div v-if="staleDiffFields.length > 0" class="ca-warn" role="alert" style="margin-bottom: 10px">
        <div>
          病案资料已更新，请重新生成导入候选。当前候选基于生成时的旧数据，继续接受会覆盖之后的人工修改
          （涉及字段：{{ staleDiffFields.map((field) => caseFieldLabel(field)).join('、') }}）。
        </div>
        <div style="margin-top: 8px; display: flex; gap: 8px; flex-wrap: wrap">
          <el-button
            size="small"
            type="primary"
            :loading="importing"
            :disabled="accepting || discarding || refreshingCase"
            @click="startImport"
          >重新生成导入候选</el-button>
          <el-button
            size="small"
            :loading="refreshingCase"
            :disabled="accepting || discarding || importing"
            @click="refreshLatestCase"
          >刷新病案</el-button>
        </div>
      </div>

      <div v-if="candidate.status === 'IMPORT_FAILED'" class="ca-warn">
        读取健康档案失败：标记为“读取失败”的字段表示情况未知，不能据此判断为“无过敏”或“无既往史”。
        可以稍后重试导入，或在病案资料中人工补录。
      </div>
      <div v-else-if="candidate.status === 'NO_CHANGES'" class="ca-hint">
        健康档案资料与住院病案当前值一致，没有需要确认的差异字段。
      </div>
      <div v-else-if="candidate.status === 'ACCEPTED'" class="ca-hint">
        已采纳选定字段并生成新的病案版本。
      </div>
      <div v-else-if="candidate.status === 'DISCARDED'" class="ca-hint">
        该候选已放弃，病案未发生任何变化。
      </div>

      <div v-if="unavailableStates.length > 0" class="ca-meta" style="margin-bottom: 10px">
        健康档案中标记为“来源未提供”“读取失败”或“明确为无”的字段：
        <span v-for="item in unavailableStates" :key="item.field" class="ca-chip" style="margin: 2px 4px 2px 0">
          {{ caseFieldLabel(item.field) }}：{{ fieldStateLabel(item.state) }}
        </span>
      </div>

      <template v-if="diffFields.length > 0">
        <div class="ca-section-title">
          字段差异（{{ diffFields.length }} 项）
          <template v-if="candidate.status === 'PENDING'">
            <el-button size="small" text type="primary" :disabled="accepting || discarding" @click="selectAll">全选</el-button>
            <el-button size="small" text :disabled="accepting || discarding || selectedFields.length === 0" @click="selectedFields = []">清空选择</el-button>
          </template>
        </div>
        <div class="ca-diff-row" style="color: #68716b; font-size: 12px">
          <div v-if="candidate.status === 'PENDING'">选择字段</div>
          <div v-else>字段</div>
          <div>健康档案来源值</div>
          <div>住院病案当前值</div>
        </div>
        <div v-for="field in diffFields" :key="field" class="ca-diff-row">
          <div>
            <el-checkbox
              v-if="candidate.status === 'PENDING'"
              :model-value="selectedFields.includes(field)"
              :disabled="accepting || discarding || !selectableFields.includes(field)"
              @change="toggleField(field, $event)"
            >
              <span class="ca-diff-label">{{ caseFieldLabel(field) }}</span>
            </el-checkbox>
            <span v-else class="ca-diff-label">{{ caseFieldLabel(field) }}</span>
            <div v-if="candidate.field_states?.[field]" class="ca-meta" style="margin-top: 4px">
              来源状态：{{ fieldStateLabel(candidate.field_states[field]) }}
            </div>
          </div>
          <div>
            <span :class="{ 'ca-pre': CASE_LONG_TEXT_FIELDS.includes(field) }">{{ sourceValueText(field) }}</span>
          </div>
          <div>
            <span :class="{ 'ca-pre': CASE_LONG_TEXT_FIELDS.includes(field) }">{{ currentValueText(field) }}</span>
            <div v-if="staleDiffFields.includes(field)" class="ca-meta" style="margin-top: 4px">
              生成候选时的旧值：{{ snapshotValueText(field) }}
            </div>
          </div>
        </div>
      </template>
      <div v-else-if="candidate.status === 'PENDING'" class="ca-empty">未发现字段差异。</div>

      <div v-if="candidate.status === 'PENDING'" class="ca-toolbar" style="margin: 14px 0 0">
        <el-button
          type="primary"
          :disabled="selectedFields.length === 0 || discarding || refreshingCase || staleDiffFields.length > 0"
          :loading="accepting"
          @click="openAccept"
        >接受所选字段（{{ selectedFields.length }}）</el-button>
        <el-button :disabled="accepting || refreshingCase" :loading="discarding" @click="discardVisible = true">放弃候选</el-button>
        <span class="ca-meta">只有来源状态为“已提供”或“明确为无”的字段可以接受。</span>
      </div>
    </template>

    <el-dialog v-model="acceptVisible" title="接受导入字段" width="500px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-tip">
        将把以下 {{ selectedFields.length }} 个字段更新到住院病案并生成新的病案版本：
        {{ selectedFieldLabels }}
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="接受原因（必填）" required>
          <el-input v-model="acceptReason" maxlength="500" placeholder="例如：患者确认过敏史以来源资料为准" :disabled="accepting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="accepting" @click="acceptVisible = false">取消</el-button>
        <el-button type="primary" :loading="accepting" :disabled="accepting || refreshingCase" @click="confirmAccept">确认接受</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="discardVisible" title="放弃导入候选" width="480px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-warn">放弃后该候选不再可用，住院病案不会发生变化。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="放弃原因（必填）" required>
          <el-input v-model="discardReason" maxlength="500" placeholder="例如：来源资料与患者实际情况不符" :disabled="discarding" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="discarding" @click="discardVisible = false">取消</el-button>
        <el-button type="danger" :loading="discarding" :disabled="discarding || accepting" @click="confirmDiscard">确认放弃</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  acceptCaseImport,
  createCaseImport,
  discardCaseImport,
  getCase,
  getCaseImport
} from '@/api/caseAssistant'
import {
  CASE_FIELD_LABELS,
  CASE_FIELD_ORDER,
  CASE_LONG_TEXT_FIELDS,
  FIELD_STATE_LABELS,
  IMPORT_STATUS_LABELS,
  IMPORT_STATUS_TONES,
  findStaleImportFields,
  formatDateTime,
  genderDisplayText,
  profileFieldRawText,
  profileValueText,
  translateCaseAssistantMessage
} from '@/utils/caseAssistant'

const STALE_MESSAGE = '病案资料已更新，请重新生成导入候选'
const EXTRA_STATUS_LABELS = {
  CONFIRMED: '已确认',
  REJECTED: '已拒绝'
}

function caseFieldLabel(field) {
  if (field === 'patient_id') return '患者编号'
  return CASE_FIELD_LABELS[field] || '其他字段'
}

function importStatusLabel(status) {
  if (!status) return '状态未知'
  return IMPORT_STATUS_LABELS[status] || EXTRA_STATUS_LABELS[status] || '状态未知'
}

function fieldStateLabel(state) {
  if (!state) return '未说明'
  return FIELD_STATE_LABELS[state] || EXTRA_STATUS_LABELS[state] || '状态未知'
}

function readableFieldText(raw, field) {
  const text = profileFieldRawText(raw, field)
  if (!text) return ''
  if (field === 'gender') return genderDisplayText(text)
  return text
}

const props = defineProps({
  caseData: { type: Object, required: true }
})
const emit = defineEmits(['updated'])

const candidate = ref(null)
const importing = ref(false)
const refreshingCase = ref(false)
const fetchedCase = ref(null)
const error = ref('')
const selectedFields = ref([])
const accepting = ref(false)
const discarding = ref(false)
const acceptVisible = ref(false)
const acceptReason = ref('接受健康档案导入字段')
const discardVisible = ref(false)
const discardReason = ref('放弃本次导入候选')

function pickNewerCase(current, incoming) {
  if (!incoming) return current || null
  if (!current) return incoming
  const currentVersion = Number(current.version) || 0
  const incomingVersion = Number(incoming.version) || 0
  if (incomingVersion !== currentVersion) return incomingVersion > currentVersion ? incoming : current
  const currentUpdated = Number(current.updated_at_ms) || 0
  const incomingUpdated = Number(incoming.updated_at_ms) || 0
  if (incomingUpdated !== currentUpdated) return incomingUpdated > currentUpdated ? incoming : current
  // 版本与更新时间都相同时，优先采用新传入的数据（通常是刚拉取的服务端响应）。
  return incoming
}

// props.caseData 可能落后于服务端（例如其他医生刚修改过病案），这里与 getCase 结果取版本较新者。
const latestCase = computed(() => pickNewerCase(props.caseData, fetchedCase.value))

const diffFields = computed(() => {
  const diff = candidate.value?.diff_fields || {}
  const keys = Object.keys(diff).filter((field) => field !== 'patient_id')
  const ordered = CASE_FIELD_ORDER.filter((field) => keys.includes(field))
  const rest = keys.filter((field) => !CASE_FIELD_ORDER.includes(field))
  return [...ordered, ...rest]
})

const selectableFields = computed(() => {
  const states = candidate.value?.field_states || {}
  return diffFields.value.filter((field) => ['AVAILABLE', 'KNOWN_NONE'].includes(states[field]))
})

const selectedFieldLabels = computed(() =>
  selectedFields.value.map((field) => caseFieldLabel(field)).join('、')
)

// 候选 current_values 是生成时快照；若与最新病案当前值不一致，说明生成后病案被人工修改过，
// 此时接受会覆盖人工修改，必须阻止并要求重新生成候选。
const staleDiffFields = computed(() => {
  if (!candidate.value || candidate.value.status !== 'PENDING') return []
  const latest = latestCase.value
  if (!latest) return []
  return findStaleImportFields(candidate.value.current_values, diffFields.value, latest.profile || {})
})

const unavailableStates = computed(() => {
  const states = candidate.value?.field_states || {}
  return CASE_FIELD_ORDER
    .filter((field) => states[field] && states[field] !== 'AVAILABLE' && !diffFields.value.includes(field))
    .map((field) => ({ field, state: states[field] }))
})

async function loadCandidate(candidateId) {
  const data = await getCaseImport(candidateId)
  candidate.value = data?.candidate || null
}

async function fetchLatestCase() {
  if (typeof getCase !== 'function') return null
  try {
    const data = await getCase(props.caseData.case_no)
    const item = data?.inpatient_case || null
    if (item) fetchedCase.value = pickNewerCase(fetchedCase.value, item)
    return item
  } catch {
    return null
  }
}

async function startImport() {
  if (importing.value || accepting.value || discarding.value || refreshingCase.value) return
  importing.value = true
  error.value = ''
  acceptVisible.value = false
  try {
    const data = await createCaseImport(props.caseData.patient_id)
    const created = data?.candidate
    if (!created?.candidate_id) throw new Error('未获取到导入候选，请重试')
    candidate.value = created
    selectedFields.value = []
    // 创建响应通常已包含完整候选详情；仅在缺少字段时再读取一次。
    if (!created.field_states || !created.diff_fields) {
      try {
        await loadCandidate(created.candidate_id)
      } catch {
        // 保留创建响应中的候选
      }
    }
    // 若父组件 caseData 尚未刷新，重新生成后拉取最新病案，避免把新候选误判为旧快照。
    if (staleDiffFields.value.length > 0) await fetchLatestCase()
  } catch (failure) {
    error.value =
      translateCaseAssistantMessage(failure?.rawMessage || failure?.message, failure?.code) ||
      '发起导入失败'
    ElMessage.error(error.value)
  } finally {
    importing.value = false
  }
}

async function refreshLatestCase() {
  if (refreshingCase.value || accepting.value || discarding.value || importing.value) return
  refreshingCase.value = true
  error.value = ''
  try {
    const item = await fetchLatestCase()
    if (!item) {
      ElMessage.warning('未能获取最新病案资料，请稍后重试')
      return
    }
    emit('updated', item)
    if (staleDiffFields.value.length > 0) {
      error.value = STALE_MESSAGE
      ElMessage.warning(STALE_MESSAGE)
    } else {
      ElMessage.success('已刷新最新病案资料')
    }
  } finally {
    refreshingCase.value = false
  }
}

async function verifyCandidateFresh() {
  if (refreshingCase.value) return false
  refreshingCase.value = true
  let item = null
  try {
    item = await fetchLatestCase()
  } finally {
    refreshingCase.value = false
  }
  // 拉取最新病案失败时必须阻止接受，不能退回父组件可能已过期的 props.caseData 放行，
  // 否则旧候选仍可能覆盖服务端已被人工修改的病案资料。
  if (!item) {
    error.value = '无法获取最新病案资料，请刷新后重试'
    ElMessage.error(error.value)
    return false
  }
  if (staleDiffFields.value.length > 0) {
    error.value = STALE_MESSAGE
    ElMessage.warning(STALE_MESSAGE)
    return false
  }
  return true
}

function sourceValueText(field) {
  const state = candidate.value?.field_states?.[field]
  if (state === 'KNOWN_NONE') return '明确无（来源确认）'
  if (state === 'IMPORT_FAILED') return '读取失败'
  if (state === 'NOT_PROVIDED') return '来源未提供'
  const fromDiff = readableFieldText(candidate.value?.diff_fields?.[field], field)
  if (fromDiff) return fromDiff
  return profileValueText(candidate.value?.profile, candidate.value?.field_states, field)
}

function currentValueText(field) {
  const latest = latestCase.value
  if (latest?.profile) {
    return profileValueText(latest.profile, latest.field_states, field)
  }
  const raw = candidate.value?.current_values?.[field]
  const text = readableFieldText(raw, field)
  if (text) return text
  return profileValueText(props.caseData.profile, props.caseData.field_states, field)
}

function snapshotValueText(field) {
  const raw = candidate.value?.current_values?.[field]
  const text = readableFieldText(raw, field)
  if (text) return text
  if (field === 'gender') return '未知'
  return '（空）'
}

function toggleField(field, checked) {
  if (accepting.value || discarding.value) return
  if (checked) {
    if (!selectedFields.value.includes(field)) selectedFields.value = [...selectedFields.value, field]
  } else {
    selectedFields.value = selectedFields.value.filter((item) => item !== field)
  }
}

function selectAll() {
  if (accepting.value || discarding.value) return
  selectedFields.value = [...selectableFields.value]
}

async function openAccept() {
  if (accepting.value || discarding.value || importing.value || refreshingCase.value) return
  if (selectedFields.value.length === 0) {
    ElMessage.warning('请先选择要接受的字段')
    return
  }
  if (!(await verifyCandidateFresh())) return
  acceptReason.value = '接受健康档案导入字段'
  acceptVisible.value = true
}

async function confirmAccept() {
  if (accepting.value || discarding.value) return
  const reason = acceptReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写接受原因')
    return
  }
  if (selectedFields.value.length === 0) {
    ElMessage.warning('请先选择要接受的字段')
    acceptVisible.value = false
    return
  }
  if (!(await verifyCandidateFresh())) {
    acceptVisible.value = false
    return
  }
  accepting.value = true
  try {
    const data = await acceptCaseImport(candidate.value.candidate_id, {
      case_no: props.caseData.case_no,
      selected_fields: [...selectedFields.value],
      reason
    })
    const updated = data?.inpatient_case
    const acceptedCount = selectedFields.value.length
    error.value = ''
    ElMessage.success(`已接受 ${acceptedCount} 个字段`)
    acceptVisible.value = false
    selectedFields.value = []
    if (updated) fetchedCase.value = pickNewerCase(fetchedCase.value, updated)
    emit('updated', updated)
    try {
      await loadCandidate(candidate.value.candidate_id)
    } catch {
      if (candidate.value) candidate.value = { ...candidate.value, status: 'ACCEPTED' }
    }
  } catch (failure) {
    const message =
      translateCaseAssistantMessage(failure?.rawMessage || failure?.message, failure?.code) ||
      failure?.message ||
      '接受导入字段失败'
    ElMessage.error(message)
    if (failure?.code === 40901) {
      error.value = '病案或候选版本已变化，请刷新病案后重新发起导入并确认。'
      await fetchLatestCase()
    }
  } finally {
    accepting.value = false
  }
}

async function confirmDiscard() {
  if (discarding.value || accepting.value) return
  const reason = discardReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写放弃原因')
    return
  }
  discarding.value = true
  try {
    const data = await discardCaseImport(candidate.value.candidate_id, { reason })
    candidate.value = { ...candidate.value, status: data?.status || 'DISCARDED' }
    selectedFields.value = []
    discardVisible.value = false
    ElMessage.success('已放弃该导入候选')
  } catch (failure) {
    const message =
      translateCaseAssistantMessage(failure?.rawMessage || failure?.message, failure?.code) ||
      failure?.message ||
      '放弃导入候选失败'
    ElMessage.error(message)
  } finally {
    discarding.value = false
  }
}

watch(
  () => props.caseData?.case_no,
  (next, previous) => {
    if (next === previous) return
    candidate.value = null
    fetchedCase.value = null
    error.value = ''
    selectedFields.value = []
    acceptVisible.value = false
    discardVisible.value = false
  }
)
</script>

<style scoped>
.ca-tech-details { margin: 6px 0 10px; color: #68716b; font-size: 12px; line-height: 1.7; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
