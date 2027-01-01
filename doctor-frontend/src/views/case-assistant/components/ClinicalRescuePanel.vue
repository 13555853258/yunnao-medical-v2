<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），抢救记录只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">启动抢救</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示本次住院的抢救记录。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="抢救记录说明" :text="RESCUE_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无抢救记录">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">
              抢救团队工号：<el-tag v-for="member in teamOf(row)" :key="member" size="small" effect="plain" style="margin-right: 4px">{{ member }}</el-tag>
              <span v-if="teamOf(row).length === 0">—</span>
            </div>
            <div class="ca-section-title">抢救经过（{{ entriesOf(row).length }} 条）</div>
            <div v-if="entriesOf(row).length === 0" class="ca-meta">尚未补录抢救经过</div>
            <div v-for="item in entriesOf(row)" :key="item.entry_id || item.recorded_at_ms" class="sp-entry">
              <div class="ca-meta">
                {{ formatDateTime(item.occurred_at_ms) }} ·
                参与抢救工号 {{ (item.participant_ids || []).join('、') || '—' }} ·
                记录人工号 {{ item.recorded_by || '—' }}
              </div>
              <div class="ca-pre">{{ contentText(item.content) }}</div>
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                业务编号 <span class="ca-mono">{{ row.business_no }}</span> ·
                开始 {{ formatDateTime(dataOf(row).started_at_ms) }} · 更新 {{ formatDateTime(row.updated_at_ms) }}
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="抢救原因 / 团队" min-width="230">
        <template #default="{ row }">
          <strong class="ca-pre">{{ dataOf(row).reason || '抢救' }}</strong>
          <div class="ca-meta">团队工号 {{ teamOf(row).join('、') || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 版本" min-width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">经过 {{ entriesOf(row).length }} 条 · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="起止 / 转归" min-width="200">
        <template #default="{ row }">
          <div>开始 {{ formatDateTime(dataOf(row).started_at_ms) }}</div>
          <div class="ca-meta">结束 {{ formatDateTime(dataOf(row).ended_at_ms) }}</div>
          <div v-if="dataOf(row).outcome" class="ca-meta">转归：{{ dataOf(row).outcome }}</div>
          <div v-if="dataOf(row).summary" class="ca-pre">{{ dataOf(row).summary }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="190" fixed="right">
        <template #default="{ row }">
          <template v-if="row.status === 'IN_PROGRESS'">
            <el-button size="small" type="primary" link :disabled="isClosed" @click="openEntry(row)">补录经过</el-button>
            <el-button size="small" type="success" link :disabled="isClosed" @click="openComplete(row)">结束抢救</el-button>
          </template>
          <span v-else class="ca-meta">已结束，只读</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="启动抢救" width="640px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="启动抢救说明" text="启动后立即进入进行中状态，需在抢救过程中持续补录经过并完成结束复核。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="参与抢救团队医生工号（必填，用逗号或换行分隔）" required>
            <el-input v-model="createForm.team_ids" maxlength="500" placeholder="DOC_001, DOC_002" :disabled="creating" />
          </el-form-item>
          <el-form-item label="抢救开始时间（必填）" required>
            <el-date-picker v-model="createForm.started_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="抢救原因（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.reason" type="textarea" :rows="2" maxlength="2000" placeholder="例如 突发心跳呼吸骤停" :disabled="creating" />
          </el-form-item>
          <el-form-item label="初始评估与抢救措施（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.initial_note" type="textarea" :rows="3" maxlength="2000" placeholder="例如 立即胸外按压、开放气道、建立静脉通路" :disabled="creating" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">确认启动抢救</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="entryVisible" title="补录抢救经过" width="640px" :close-on-click-modal="false">
      <div v-if="entryTarget" class="ca-dialog-tip">
        记录编号 <span class="ca-mono">{{ entryTarget.record_id }}</span> · {{ dataOf(entryTarget).reason || '抢救' }} · v{{ entryTarget.version }}
      </div>
      <div v-if="entryError" class="ca-dialog-error" role="alert">{{ entryError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitEntry">
        <div class="sp-grid">
          <el-form-item label="发生时间（必填）" required>
            <el-date-picker v-model="entryForm.occurred_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="参与抢救医生工号（必填，用逗号或换行分隔）" required>
            <el-input v-model="entryForm.participant_ids" maxlength="500" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="抢救经过内容（必填）" required class="sp-grid-full">
            <el-input v-model="entryForm.note" type="textarea" :rows="3" maxlength="4000" placeholder="例如 静脉推注肾上腺素 1 mg，继续胸外按压" :disabled="submitting" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="entryVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitEntry">保存抢救经过</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="completeVisible" title="结束抢救并复核" width="640px" :close-on-click-modal="false">
      <div v-if="completeTarget" class="ca-dialog-tip">
        记录编号 <span class="ca-mono">{{ completeTarget.record_id }}</span> · 开始 {{ formatDateTime(dataOf(completeTarget).started_at_ms) }} · v{{ completeTarget.version }}
      </div>
      <div v-if="completeError" class="ca-dialog-error" role="alert">{{ completeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitComplete">
        <div class="sp-grid">
          <el-form-item label="抢救结束时间（必填）" required>
            <el-date-picker v-model="completeForm.ended_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="抢救转归（必填）" required>
            <el-input v-model="completeForm.outcome" maxlength="128" placeholder="例如 ROSC / 死亡 / 转 ICU" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="参与复核医生工号（必填，至少 1 名，用逗号或换行分隔）" required class="sp-grid-full">
            <el-input v-model="completeForm.reviewer_ids" maxlength="500" placeholder="DOC_002" :disabled="submitting" />
          </el-form-item>
          <el-form-item label="抢救总结（必填）" required class="sp-grid-full">
            <el-input v-model="completeForm.summary" type="textarea" :rows="4" maxlength="8000" :disabled="submitting" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="completeVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitComplete">确认结束并复核</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  appendDoctorRescueEntry,
  completeDoctorRescue,
  createDoctorRescue
} from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const RESCUE_GUIDE_TEXT = '抢救记录启动后进入进行中状态，抢救经过按时间补录；结束时必须填写转归、总结和至少一名参与复核医生，系统会记录结束复核。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({ encounter: props.encounter, resourceType: 'RESCUE' })

function dataOf(row) {
  return recordDataOf(row)
}

function teamOf(row) {
  const team = dataOf(row).team_ids
  return Array.isArray(team) ? team.map((item) => String(item)) : []
}

function entriesOf(row) {
  const entries = dataOf(row).entries
  return Array.isArray(entries) ? entries.filter((item) => item && typeof item === 'object') : []
}

function contentText(content) {
  if (content && typeof content === 'object' && content.note) return String(content.note)
  return typeof content === 'string' ? content : prettyJsonText(content || {})
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

// ---------------------------------------------------------------------------
// 启动抢救
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  team_ids: '',
  started_at: null,
  reason: '',
  initial_note: ''
})

function openCreate() {
  Object.assign(createForm, {
    team_ids: '',
    started_at: new Date(),
    reason: '',
    initial_note: ''
  })
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  const teamIds = splitListInput(createForm.team_ids)
  if (teamIds.length === 0) {
    createError.value = '请填写至少一名参与抢救的医生工号'
    return null
  }
  const startedAt = toEpochMs(createForm.started_at)
  if (!startedAt) {
    createError.value = '请填写抢救开始时间'
    return null
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写抢救原因'
    return null
  }
  if (!createForm.initial_note.trim()) {
    createError.value = '请填写初始评估与抢救措施'
    return null
  }
  creating.value = true
  try {
    await createDoctorRescue({
      encounter_no: props.encounter.encounter_no,
      reason: createForm.reason.trim(),
      team_ids: teamIds,
      started_at_ms: startedAt,
      initial_json: JSON.stringify({ note: createForm.initial_note.trim() })
    })
    createVisible.value = false
    ElMessage.success('已启动抢救记录')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '启动抢救失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 补录经过与结束复核
// ---------------------------------------------------------------------------
const submitting = ref(false)
const entryVisible = ref(false)
const entryError = ref('')
const entryTarget = ref(null)
const entryForm = reactive({ occurred_at: null, participant_ids: '', note: '' })

function openEntry(row) {
  entryTarget.value = row
  Object.assign(entryForm, { occurred_at: new Date(), participant_ids: '', note: '' })
  entryError.value = ''
  entryVisible.value = true
}

async function submitEntry() {
  if (submitting.value || !entryTarget.value) return null
  entryError.value = ''
  const occurredAt = toEpochMs(entryForm.occurred_at)
  if (!occurredAt) {
    entryError.value = '请填写发生时间'
    return null
  }
  const participantIds = splitListInput(entryForm.participant_ids)
  if (participantIds.length === 0) {
    entryError.value = '请填写至少一名参与抢救的医生工号'
    return null
  }
  if (!entryForm.note.trim()) {
    entryError.value = '请填写抢救经过内容'
    return null
  }
  submitting.value = true
  try {
    await appendDoctorRescueEntry(entryTarget.value.record_id, {
      occurred_at_ms: occurredAt,
      participant_ids: participantIds,
      content_json: JSON.stringify({ note: entryForm.note.trim() }),
      expected_version: entryTarget.value.version
    })
    entryVisible.value = false
    ElMessage.success('已补录抢救经过')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      entryError.value = '抢救记录版本已变化，已刷新列表；请关闭后重新打开再补录。'
      await loadRecords()
    } else {
      entryError.value = failure?.message || '补录抢救经过失败'
    }
    return null
  } finally {
    submitting.value = false
  }
}

const completeVisible = ref(false)
const completeError = ref('')
const completeTarget = ref(null)
const completeForm = reactive({ ended_at: null, outcome: '', reviewer_ids: '', summary: '' })

function openComplete(row) {
  completeTarget.value = row
  Object.assign(completeForm, { ended_at: new Date(), outcome: '', reviewer_ids: '', summary: '' })
  completeError.value = ''
  completeVisible.value = true
}

async function submitComplete() {
  if (submitting.value || !completeTarget.value) return null
  completeError.value = ''
  const endedAt = toEpochMs(completeForm.ended_at)
  if (!endedAt) {
    completeError.value = '请填写抢救结束时间'
    return null
  }
  const startedAt = Number(dataOf(completeTarget.value).started_at_ms || 0)
  if (startedAt > 0 && endedAt < startedAt) {
    completeError.value = '抢救结束时间不能早于开始时间'
    return null
  }
  if (!completeForm.outcome.trim()) {
    completeError.value = '请填写抢救转归'
    return null
  }
  const reviewerIds = splitListInput(completeForm.reviewer_ids)
  if (reviewerIds.length === 0) {
    completeError.value = '请填写至少一名参与复核的医生工号'
    return null
  }
  if (!completeForm.summary.trim()) {
    completeError.value = '请填写抢救总结'
    return null
  }
  submitting.value = true
  try {
    await completeDoctorRescue(completeTarget.value.record_id, {
      ended_at_ms: endedAt,
      outcome: completeForm.outcome.trim(),
      summary: completeForm.summary.trim(),
      reviewer_ids: reviewerIds,
      expected_version: completeTarget.value.version
    })
    completeVisible.value = false
    ElMessage.success('已完成抢救并复核')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      completeError.value = '抢救记录版本已变化，已刷新列表；请关闭后重新打开确认最新状态。'
      await loadRecords()
    } else {
      completeError.value = failure?.message || '结束抢救失败'
    }
    return null
  } finally {
    submitting.value = false
  }
}

onMounted(loadRecords)
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
.sp-detail { padding: 8px 16px 10px; }
.sp-entry { margin-bottom: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
