<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），MDT 记录只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">创建 MDT</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">成员意见与关闭操作需要当前登录医生在成员名单内。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="多学科讨论说明" :text="MDT_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无 MDT 讨论">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">
              计划时间 {{ formatDateTime(dataOf(row).planned_at_ms) }} · v{{ row.version }}
            </div>
            <div class="ca-meta" style="margin-top: 6px">
              成员工号：<el-tag v-for="member in membersOf(row)" :key="member" size="small" effect="plain" style="margin-right: 4px">{{ member }}</el-tag>
              <span v-if="membersOf(row).length === 0">—</span>
            </div>
            <div class="ca-meta" style="margin-top: 6px">
              病情摘要：<span class="ca-pre">{{ dataOf(row).patient_summary || '—' }}</span>
            </div>
            <div class="sp-subtitle">成员意见（{{ opinionsOf(row).length }} 条 / 独立作者 {{ mdtOpinionSummary(row).authorCount }} 名）</div>
            <div v-if="opinionsOf(row).length === 0" class="ca-meta">尚未提交意见</div>
            <div v-for="item in opinionsOf(row)" :key="item.opinion_id || `${item.author_id}-${item.recorded_at_ms}`" class="sp-opinion">
              <div class="ca-meta">
                <strong>作者工号 {{ item.author_id || '—' }}</strong> · {{ formatDateTime(item.recorded_at_ms) }}
              </div>
              <div class="ca-pre">{{ item.opinion || '—' }}</div>
              <div class="ca-meta">建议：<span class="ca-pre">{{ item.recommendation || '—' }}</span></div>
            </div>
            <div v-if="dataOf(row).common_opinion" class="ca-hint" style="margin-top: 10px">
              <strong>共同意见：</strong>{{ dataOf(row).common_opinion }}
              <span v-if="dataOf(row).closed_at_ms">（关闭人工号 {{ dataOf(row).closed_by || '—' }} · {{ formatDateTime(dataOf(row).closed_at_ms) }}）</span>
            </div>
            <div v-if="followupsOf(row).length > 0" class="ca-meta" style="margin-top: 6px">
              后续事项：{{ followupsOf(row).join('；') }}
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                业务编号 <span class="ca-mono">{{ row.business_no }}</span>
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="团队 / 目的" min-width="230">
        <template #default="{ row }">
          <div><strong>{{ dataOf(row).team_name || 'MDT 讨论' }}</strong></div>
          <div class="ca-pre">{{ dataOf(row).purpose || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 意见进度" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            意见 {{ opinionsOf(row).length }} 条 · 独立作者 {{ mdtOpinionSummary(row).authorCount }} 名 · v{{ row.version }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="计划时间" min-width="150">
        <template #default="{ row }">{{ formatDateTime(dataOf(row).planned_at_ms) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="210" fixed="right">
        <template #default="{ row }">
          <template v-if="row.status === 'IN_PROGRESS'">
            <el-button size="small" type="primary" link :disabled="isClosed" @click="openOpinion(row)">提交意见</el-button>
            <el-button
              size="small"
              type="success"
              link
              :disabled="isClosed || mdtOpinionSummary(row).authorCount < 2"
              :title="mdtOpinionSummary(row).authorCount < 2 ? '至少需要两名成员分别提交意见后才能关闭' : ''"
              @click="openClose(row)"
            >汇总关闭</el-button>
          </template>
          <span v-else class="ca-meta">已结束，只读</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="创建多学科讨论（MDT）" width="680px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="创建 MDT 说明" text="至少填写两名参与成员工号（逗号或换行分隔），且各位成员不能重复；计划时间必须晚于当前时间。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <div class="sp-grid">
          <el-form-item label="团队名称（必填）" required>
            <el-input v-model="createForm.team_name" maxlength="256" placeholder="例如 胰腺肿瘤 MDT 团队" :disabled="creating" />
          </el-form-item>
          <el-form-item label="计划讨论时间（必填，需晚于当前时间）" required>
            <el-date-picker v-model="createForm.planned_at" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="creating" />
          </el-form-item>
          <el-form-item label="参与成员医生工号（必填，至少 2 名，用逗号或换行分隔）" required class="sp-grid-full">
            <el-input v-model="createForm.member_ids" type="textarea" :rows="2" placeholder="DOC_001&#10;DOC_002" :disabled="creating" />
          </el-form-item>
          <el-form-item label="讨论目的（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.purpose" type="textarea" :rows="2" maxlength="2000" :disabled="creating" />
          </el-form-item>
          <el-form-item label="患者病情摘要（必填）" required class="sp-grid-full">
            <el-input v-model="createForm.patient_summary" type="textarea" :rows="3" maxlength="4000" :disabled="creating" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">创建 MDT</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="opinionVisible" title="提交 MDT 意见" width="640px" :close-on-click-modal="false">
      <div v-if="opinionTarget" class="ca-dialog-tip">
        {{ dataOf(opinionTarget).team_name || 'MDT' }} · 提交后增加为第 {{ opinionsOf(opinionTarget).length + 1 }} 条意见 · v{{ opinionTarget.version }}
      </div>
      <div v-if="opinionError" class="ca-dialog-error" role="alert">{{ opinionError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitOpinion">
        <el-form-item label="本专业意见（必填）" required>
          <el-input v-model="opinionForm.opinion" type="textarea" :rows="4" maxlength="8000" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="建议措施（必填）" required>
          <el-input v-model="opinionForm.recommendation" type="textarea" :rows="3" maxlength="4000" :disabled="submitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="opinionVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitOpinion">提交意见</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="closeVisible" title="汇总意见并关闭 MDT" width="640px" :close-on-click-modal="false">
      <div v-if="closeTarget" class="ca-dialog-tip">
        {{ dataOf(closeTarget).team_name || 'MDT' }} · 已收集 {{ mdtOpinionSummary(closeTarget).authorCount }} 名成员独立意见 · v{{ closeTarget.version }}
      </div>
      <div v-if="closeError" class="ca-dialog-error" role="alert">{{ closeError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitClose">
        <el-form-item label="共同意见（必填）" required>
          <el-input v-model="closeForm.common_opinion" type="textarea" :rows="4" maxlength="8000" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="后续事项（可选，每行一条）">
          <el-input v-model="closeForm.followup_items" type="textarea" :rows="2" placeholder="例如 完善术前评估" :disabled="submitting" />
        </el-form-item>
        <el-form-item label="关闭原因（必填）" required>
          <el-input v-model="closeForm.reason" maxlength="500" :disabled="submitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="closeVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitClose">确认关闭 MDT</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  appendDoctorMdtOpinion,
  closeDoctorMdt,
  createDoctorMdt
} from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  formatDateTime,
  labelOf,
  mdtOpinionSummary,
  prettyJsonText,
  recordDataOf,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const MDT_GUIDE_TEXT = '多学科讨论（MDT）创建后进入进行中状态；仅成员名单内的医生可提交意见与关闭讨论。每名成员只能提交一次意见，至少两名独立成员提交意见后才可汇总共同意见并关闭。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'MDT'
})

function dataOf(row) {
  return recordDataOf(row)
}

function membersOf(row) {
  const members = dataOf(row).member_ids
  return Array.isArray(members) ? members.map((item) => String(item)) : []
}

function opinionsOf(row) {
  return mdtOpinionSummary(row).opinions
}

function followupsOf(row) {
  const items = dataOf(row).followup_items
  return Array.isArray(items) ? items.map((item) => String(item)).filter(Boolean) : []
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

// ---------------------------------------------------------------------------
// 创建 MDT
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({
  team_name: '',
  member_ids: '',
  planned_at: null,
  purpose: '',
  patient_summary: ''
})

function openCreate() {
  Object.assign(createForm, {
    team_name: '',
    member_ids: '',
    planned_at: null,
    purpose: '',
    patient_summary: ''
  })
  createError.value = ''
  createVisible.value = true
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.team_name.trim()) {
    createError.value = '请填写 MDT 团队名称'
    return null
  }
  const members = splitListInput(createForm.member_ids)
  if (members.length < 2) {
    createError.value = 'MDT 至少需要两名参与成员（医生工号不能重复）'
    return null
  }
  const plannedAt = toEpochMs(createForm.planned_at)
  if (!plannedAt || plannedAt <= Date.now()) {
    createError.value = '请填写晚于当前时间的计划讨论时间'
    return null
  }
  if (!createForm.purpose.trim()) {
    createError.value = '请填写讨论目的'
    return null
  }
  if (!createForm.patient_summary.trim()) {
    createError.value = '请填写患者病情摘要'
    return null
  }
  creating.value = true
  try {
    await createDoctorMdt({
      encounter_no: props.encounter.encounter_no,
      team_name: createForm.team_name.trim(),
      member_ids: members,
      purpose: createForm.purpose.trim(),
      patient_summary: createForm.patient_summary.trim(),
      planned_at_ms: plannedAt
    })
    createVisible.value = false
    ElMessage.success('已创建 MDT 讨论')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '创建 MDT 失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 提交意见 / 关闭讨论
// ---------------------------------------------------------------------------
const submitting = ref(false)
const opinionVisible = ref(false)
const opinionError = ref('')
const opinionTarget = ref(null)
const opinionForm = reactive({ opinion: '', recommendation: '' })

function openOpinion(row) {
  opinionTarget.value = row
  opinionForm.opinion = ''
  opinionForm.recommendation = ''
  opinionError.value = ''
  opinionVisible.value = true
}

async function submitOpinion() {
  if (submitting.value || !opinionTarget.value) return null
  opinionError.value = ''
  if (!opinionForm.opinion.trim()) {
    opinionError.value = '请填写本专业意见'
    return null
  }
  if (!opinionForm.recommendation.trim()) {
    opinionError.value = '请填写建议措施'
    return null
  }
  submitting.value = true
  try {
    await appendDoctorMdtOpinion(opinionTarget.value.record_id, {
      opinion: opinionForm.opinion.trim(),
      recommendation: opinionForm.recommendation.trim(),
      expected_version: opinionTarget.value.version
    })
    opinionVisible.value = false
    ElMessage.success('已提交 MDT 意见')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      opinionError.value = 'MDT 版本已变化（可能已有其他成员提交意见），已刷新列表；请关闭后重新打开该 MDT 再提交。'
      await loadRecords()
    } else {
      opinionError.value = failure?.message || '提交 MDT 意见失败'
    }
    return null
  } finally {
    submitting.value = false
  }
}

const closeVisible = ref(false)
const closeError = ref('')
const closeTarget = ref(null)
const closeForm = reactive({ common_opinion: '', followup_items: '', reason: '' })

function openClose(row) {
  const summary = mdtOpinionSummary(row)
  if (summary.authorCount < 2) {
    ElMessage.warning('至少需要两名成员分别提交意见后才能汇总关闭')
    return
  }
  closeTarget.value = row
  closeForm.common_opinion = ''
  closeForm.followup_items = ''
  closeForm.reason = ''
  closeError.value = ''
  closeVisible.value = true
}

async function submitClose() {
  if (submitting.value || !closeTarget.value) return null
  closeError.value = ''
  if (!closeForm.common_opinion.trim()) {
    closeError.value = '请填写共同意见'
    return null
  }
  if (!closeForm.reason.trim()) {
    closeError.value = '请填写关闭原因'
    return null
  }
  submitting.value = true
  try {
    await closeDoctorMdt(closeTarget.value.record_id, {
      common_opinion: closeForm.common_opinion.trim(),
      followup_items: splitListInput(closeForm.followup_items),
      reason: closeForm.reason.trim(),
      expected_version: closeTarget.value.version
    })
    closeVisible.value = false
    ElMessage.success('已关闭 MDT 讨论')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      closeError.value = 'MDT 版本已变化，已刷新列表；请关闭后重新打开确认最新意见与版本。'
      await loadRecords()
    } else {
      closeError.value = failure?.message || '关闭 MDT 失败'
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
.sp-subtitle { margin: 12px 0 6px; color: #34443a; font-size: 13px; font-weight: 600; }
.sp-opinion { margin-bottom: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .sp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
