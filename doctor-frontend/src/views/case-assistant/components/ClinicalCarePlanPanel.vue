<template>
  <div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="护理计划" name="plans">
        <div class="ca-toolbar">
          <el-button type="primary" :disabled="isClosed" @click="openPlanCreate">新建护理计划</el-button>
          <el-button :loading="plansLoading" @click="loadPlans">刷新</el-button>
          <span class="ca-meta">计划包含护理诊断、目标与措施，并记录创建人、生效时间与版本。</span>
        </div>
        <div v-if="plansError" class="ca-error" role="alert">{{ plansError }}</div>
        <el-table v-loading="plansLoading" :data="plans" empty-text="暂无护理计划">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="cp-detail">
                <details class="ca-tech-details">
                  <summary>技术信息（仅供核对）</summary>
                  <div class="ca-meta">
                    计划编号 <span class="ca-mono">{{ row.care_plan_id || '—' }}</span> ·
                    状态 {{ clinicalLabelOr(CARE_PLAN_STATUS_LABELS, row.status, '其他状态') }} ·
                    版本 v{{ row.version }}
                  </div>
                  <pre class="cp-json">目标：{{ prettyJson(row.goals_json) }}
措施：{{ prettyJson(row.interventions_json) }}</pre>
                </details>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="护理诊断" min-width="190">
            <template #default="{ row }">
              <div class="ca-pre">{{ row.nursing_diagnosis }}</div>
            </template>
          </el-table-column>
          <el-table-column label="目标 / 措施" min-width="250">
            <template #default="{ row }">
              <div>目标：{{ joinJsonList(row.goals_json) }}</div>
              <div class="ca-meta">措施：{{ joinJsonList(row.interventions_json) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="状态" min-width="110">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ clinicalLabelOr(CARE_PLAN_STATUS_LABELS, row.status, '其他状态') }}
              </el-tag>
              <div class="ca-meta" style="margin-top: 3px">v{{ row.version }}</div>
            </template>
          </el-table-column>
          <el-table-column label="生效 / 更新" min-width="170">
            <template #default="{ row }">
              <div>生效 {{ formatDateTime(row.effective_from_ms) }}</div>
              <div class="ca-meta">更新 {{ formatDateTime(row.updated_at_ms) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="105" fixed="right">
            <template #default="{ row }">
              <el-button v-if="row.status === 'ACTIVE' && !isClosed" size="small" type="primary" link @click="openPlanComplete(row)">结束计划</el-button>
              <span v-else class="ca-meta">—</span>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="健康教育" name="education">
        <div class="ca-toolbar">
          <el-button type="primary" :disabled="isClosed" @click="openEducationCreate">记录健康教育</el-button>
          <el-button :loading="educationLoading" @click="loadEducation">刷新</el-button>
          <span class="ca-meta">记录宣教主题、内容、患者理解程度及下次复评时间。</span>
        </div>
        <div v-if="educationError" class="ca-error" role="alert">{{ educationError }}</div>
        <el-table v-loading="educationLoading" :data="educationRecords" empty-text="暂无健康教育记录">
          <el-table-column type="expand">
            <template #default="{ row }">
              <div class="cp-detail">
                <details class="ca-tech-details">
                  <summary>技术信息（仅供核对）</summary>
                  <div class="ca-meta">
                    记录编号 <span class="ca-mono">{{ row.education_id || row.record_id || '—' }}</span> ·
                    宣教人工号 <span class="ca-mono">{{ row.delivered_by || '—' }}</span>
                  </div>
                  <pre class="cp-json">宣教内容原始数据：{{ prettyJson(row.content_json) }}
患者反馈原始数据：{{ prettyJson(row.patient_response_json) }}</pre>
                </details>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="主题 / 内容" min-width="240">
            <template #default="{ row }">
              <div>{{ row.topic }}</div>
              <div class="ca-meta ca-pre">{{ educationContent(row) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="理解程度" min-width="120">
            <template #default="{ row }">{{ clinicalLabelOr(UNDERSTANDING_LEVEL_LABELS, row.understanding_level, '未评估') }}</template>
          </el-table-column>
          <el-table-column label="患者反馈" min-width="180">
            <template #default="{ row }"><span class="ca-pre">{{ educationResponse(row) }}</span></template>
          </el-table-column>
          <el-table-column label="宣教 / 复评时间" min-width="175">
            <template #default="{ row }">
              <div>{{ formatDateTime(row.delivered_at_ms) }}</div>
              <div class="ca-meta">复评 {{ formatDateTime(row.next_review_at_ms) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="宣教人工号" min-width="120">
            <template #default="{ row }"><span class="ca-mono">{{ row.delivered_by || '—' }}</span></template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="planCreateVisible" title="新建护理计划" width="620px" :close-on-click-modal="false">
      <div v-if="planCreateError" class="ca-dialog-error" role="alert">{{ planCreateError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitPlanCreate">
        <el-form-item label="护理诊断（必填）" required>
          <el-input v-model="planForm.nursing_diagnosis" maxlength="1000" placeholder="例如 清理呼吸道无效" :disabled="saving" />
        </el-form-item>
        <el-form-item label="护理目标（必填，每行一条）" required>
          <el-input v-model="planForm.goals" type="textarea" :rows="2" :disabled="saving" />
        </el-form-item>
        <el-form-item label="护理措施（必填，每行一条）" required>
          <el-input v-model="planForm.interventions" type="textarea" :rows="3" :disabled="saving" />
        </el-form-item>
        <el-form-item label="生效时间（可选，默认当前时间）">
          <el-date-picker v-model="planForm.effective_from" type="datetime" placeholder="可留空" style="width: 100%" :disabled="saving" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="planCreateVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitPlanCreate">创建计划</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="planCompleteVisible" title="结束护理计划" width="500px" :close-on-click-modal="false">
      <div v-if="planCompleteTarget" class="ca-dialog-tip">
        护理诊断：{{ planCompleteTarget.nursing_diagnosis }} · v{{ planCompleteTarget.version }}
      </div>
      <div v-if="planCompleteError" class="ca-dialog-error" role="alert">{{ planCompleteError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitPlanComplete">
        <el-form-item label="结束方式（必填）" required>
          <el-select v-model="planCompleteForm.status" style="width: 100%" :disabled="saving">
            <el-option label="已完成目标" value="COMPLETED" />
            <el-option label="取消计划" value="CANCELLED" />
          </el-select>
        </el-form-item>
        <el-form-item label="原因（必填）" required>
          <el-input v-model="planCompleteForm.reason" maxlength="500" :disabled="saving" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="planCompleteVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitPlanComplete">确认结束</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="educationCreateVisible" title="记录健康教育" width="620px" :close-on-click-modal="false">
      <div v-if="educationCreateError" class="ca-dialog-error" role="alert">{{ educationCreateError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitEducationCreate">
        <div class="cp-grid">
          <el-form-item label="宣教主题（必填）" required>
            <el-input v-model="educationForm.topic" maxlength="256" placeholder="例如 低盐饮食与每日血压监测" :disabled="saving" />
          </el-form-item>
          <el-form-item label="患者理解程度（必填）" required>
            <el-select v-model="educationForm.understanding_level" style="width: 100%" :disabled="saving">
              <el-option v-for="(label, value) in UNDERSTANDING_LEVEL_LABELS" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="宣教内容（必填）" required class="cp-grid-full">
            <el-input v-model="educationForm.content" type="textarea" :rows="3" :disabled="saving" />
          </el-form-item>
          <el-form-item label="患者/家属反馈（可选）" class="cp-grid-full">
            <el-input v-model="educationForm.response" type="textarea" :rows="2" :disabled="saving" />
          </el-form-item>
          <el-form-item label="宣教时间（必填）" required>
            <el-date-picker v-model="educationForm.delivered_at" type="datetime" style="width: 100%" :disabled="saving" />
          </el-form-item>
          <el-form-item label="下次复评时间（可选）">
            <el-date-picker v-model="educationForm.next_review_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="saving" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="saving" @click="educationCreateVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitEducationCreate">保存宣教记录</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  completeDoctorCarePlan,
  createDoctorCarePlan,
  listDoctorCarePlans,
  listDoctorEducation,
  recordDoctorEducation
} from '@/api/inpatient'
import {
  CARE_PLAN_STATUS_LABELS,
  CLOSED_ENCOUNTER_STATUSES,
  UNDERSTANDING_LEVEL_LABELS,
  formatDateTime,
  parseJsonObject,
  prettyJsonText,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'
import { clinicalErrorMessage, clinicalLabelOr } from '@/utils/clinicalLabels'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const activeTab = ref('plans')
const saving = ref(false)
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

const plans = ref([])
const plansLoading = ref(false)
const plansError = ref('')

let plansSeq = 0
async function loadPlans() {
  const seq = ++plansSeq
  plansLoading.value = true
  plansError.value = ''
  try {
    const data = await listDoctorCarePlans({
      encounter_no: props.encounter.encounter_no,
      include_ended: true,
      limit: 100,
      offset: 0
    })
    if (seq !== plansSeq) return
    plans.value = Array.isArray(data?.plans) ? data.plans : []
  } catch (failure) {
    if (seq !== plansSeq) return
    plans.value = []
    plansError.value = clinicalErrorMessage(failure, '加载护理计划失败')
  } finally {
    if (seq === plansSeq) plansLoading.value = false
  }
}

function jsonItemText(item) {
  if (typeof item === 'string') return item
  if (item && typeof item === 'object') {
    return item.text || item.content || item.description || item.name || item.label || item.goal || item.intervention || '详见技术信息'
  }
  return String(item ?? '')
}

function joinJsonList(raw) {
  let value = raw
  try {
    value = JSON.parse(raw || '[]')
  } catch {
    value = raw
  }
  if (Array.isArray(value)) {
    return value.map(jsonItemText).filter(Boolean).join('；') || '—'
  }
  if (value && typeof value === 'object') return jsonItemText(value) || '—'
  return value ? String(value) : '—'
}

function prettyJson(raw) {
  return prettyJsonText(raw || '')
}

const planCreateVisible = ref(false)
const planCreateError = ref('')
const planForm = reactive({ nursing_diagnosis: '', goals: '', interventions: '', effective_from: null })

function openPlanCreate() {
  planForm.nursing_diagnosis = ''
  planForm.goals = ''
  planForm.interventions = ''
  planForm.effective_from = null
  planCreateError.value = ''
  planCreateVisible.value = true
}

async function submitPlanCreate() {
  if (saving.value) return
  planCreateError.value = ''
  const goals = splitListInput(planForm.goals)
  const interventions = splitListInput(planForm.interventions)
  if (!planForm.nursing_diagnosis.trim()) {
    planCreateError.value = '请填写护理诊断'
    return
  }
  if (goals.length === 0) {
    planCreateError.value = '请至少填写一条护理目标'
    return
  }
  if (interventions.length === 0) {
    planCreateError.value = '请至少填写一条护理措施'
    return
  }
  saving.value = true
  try {
    await createDoctorCarePlan({
      encounter_no: props.encounter.encounter_no,
      nursing_diagnosis: planForm.nursing_diagnosis.trim(),
      goals_json: JSON.stringify(goals),
      interventions_json: JSON.stringify(interventions),
      effective_from_ms: toEpochMs(planForm.effective_from) || undefined
    })
    planCreateVisible.value = false
    ElMessage.success('护理计划已创建')
    await loadPlans()
  } catch (failure) {
    planCreateError.value = clinicalErrorMessage(failure, '创建护理计划失败')
  } finally {
    saving.value = false
  }
}

const planCompleteVisible = ref(false)
const planCompleteError = ref('')
const planCompleteTarget = ref(null)
const planCompleteForm = reactive({ status: 'COMPLETED', reason: '' })

function openPlanComplete(plan) {
  planCompleteTarget.value = plan
  planCompleteForm.status = 'COMPLETED'
  planCompleteForm.reason = ''
  planCompleteError.value = ''
  planCompleteVisible.value = true
}

async function submitPlanComplete() {
  if (saving.value || !planCompleteTarget.value) return
  planCompleteError.value = ''
  if (!planCompleteForm.reason.trim()) {
    planCompleteError.value = '请填写结束原因'
    return
  }
  saving.value = true
  try {
    await completeDoctorCarePlan(planCompleteTarget.value.care_plan_id, {
      status: planCompleteForm.status,
      expected_version: planCompleteTarget.value.version,
      reason: planCompleteForm.reason.trim()
    })
    planCompleteVisible.value = false
    ElMessage.success('护理计划已结束')
    await loadPlans()
  } catch (failure) {
    planCompleteError.value = clinicalErrorMessage(failure, '结束护理计划失败')
    if (failure?.code === 40901) await loadPlans()
  } finally {
    saving.value = false
  }
}

const educationRecords = ref([])
const educationLoading = ref(false)
const educationError = ref('')

let educationSeq = 0
async function loadEducation() {
  const seq = ++educationSeq
  educationLoading.value = true
  educationError.value = ''
  try {
    const data = await listDoctorEducation({
      encounter_no: props.encounter.encounter_no,
      limit: 100,
      offset: 0
    })
    if (seq !== educationSeq) return
    educationRecords.value = Array.isArray(data?.records) ? data.records : []
  } catch (failure) {
    if (seq !== educationSeq) return
    educationRecords.value = []
    educationError.value = clinicalErrorMessage(failure, '加载健康教育记录失败')
  } finally {
    if (seq === educationSeq) educationLoading.value = false
  }
}

function educationContent(row) {
  const data = parseJsonObject(row.content_json, {})
  return data.content || data.summary || '—'
}

function educationResponse(row) {
  const data = parseJsonObject(row.patient_response_json, {})
  return data.response || data.feedback || '—'
}

const educationCreateVisible = ref(false)
const educationCreateError = ref('')
const educationForm = reactive({
  topic: '',
  content: '',
  response: '',
  understanding_level: 'PARTIAL',
  delivered_at: null,
  next_review_at: null
})

function openEducationCreate() {
  educationForm.topic = ''
  educationForm.content = ''
  educationForm.response = ''
  educationForm.understanding_level = 'PARTIAL'
  educationForm.delivered_at = new Date()
  educationForm.next_review_at = null
  educationCreateError.value = ''
  educationCreateVisible.value = true
}

async function submitEducationCreate() {
  if (saving.value) return
  educationCreateError.value = ''
  if (!educationForm.topic.trim()) {
    educationCreateError.value = '请填写宣教主题'
    return
  }
  if (!educationForm.content.trim()) {
    educationCreateError.value = '请填写宣教内容'
    return
  }
  const delivered = toEpochMs(educationForm.delivered_at)
  if (!delivered) {
    educationCreateError.value = '请选择宣教时间'
    return
  }
  saving.value = true
  try {
    await recordDoctorEducation({
      encounter_no: props.encounter.encounter_no,
      topic: educationForm.topic.trim(),
      content_json: JSON.stringify({ content: educationForm.content.trim() }),
      delivered_at_ms: delivered,
      understanding_level: educationForm.understanding_level,
      patient_response_json: JSON.stringify({ response: educationForm.response.trim() }),
      next_review_at_ms: toEpochMs(educationForm.next_review_at) || 0
    })
    educationCreateVisible.value = false
    ElMessage.success('健康教育记录已保存')
    await loadEducation()
  } catch (failure) {
    educationCreateError.value = clinicalErrorMessage(failure, '保存健康教育记录失败')
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  loadPlans()
  loadEducation()
})
</script>

<style scoped>
.cp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.cp-grid-full { grid-column: 1 / -1; }
.cp-detail { padding: 8px 16px 10px; }
.cp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .cp-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
