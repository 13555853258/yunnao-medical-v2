<template>
  <div class="ca-page">
    <router-link class="ca-back-link" :to="{ name: 'InpatientHome' }">← 返回住院管理</router-link>
    <div class="ca-page-head">
      <div>
        <h1>病历助手智能体任务</h1>
        <p>查看当前医生可用的病历助手能力，创建一次性辅助任务并跟踪执行进度。任务结果仅作为候选内容或未确认草稿，需由医生审核确认，不替代医生签署与住院核心流程。通用创建弹窗当前仅开放住院临床资料汇总与未确认文书草稿，其余能力标注为业务内能力、暂不开放独立创建。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="capLoading || tasksLoading" @click="refreshAll">刷新</el-button>
        <el-button type="primary" @click="createVisible = true">创建智能体任务</el-button>
      </div>
    </div>

    <div v-if="patientContextText" class="ca-hint ai-context-hint" role="status">
      {{ patientContextText }}
    </div>

    <div class="ca-card">
      <div class="ca-card-head">
        <div>
          <h3>可用能力</h3>
          <p>仅可对当前已启用的能力创建任务；暂不可用的能力会说明原因，暂不能发起。标注“可创建任务”的能力可在本页通用创建弹窗中发起，其余能力为业务内能力、暂不开放独立创建。</p>
        </div>
      </div>
      <div v-if="capError" class="ca-error" role="alert">
        {{ capError }}
        <el-button size="small" text type="primary" @click="loadCapabilities">重试</el-button>
      </div>
      <div v-if="capLoading && capabilities.length === 0" class="ca-empty">正在加载能力目录…</div>
      <div v-else-if="capabilities.length === 0 && !capError" class="ca-empty">当前账号暂无可用的病历助手能力。</div>
      <div v-else class="cap-grid">
        <div v-for="cap in sortedCapabilities" :key="`${cap.capability_id}-${cap.capability_version}`" class="cap-card">
          <div class="cap-head">
            <strong>{{ cap.display_name || '病历助手能力' }}</strong>
            <div class="cap-tags">
              <el-tag size="small" effect="plain" :type="isAgentCreatableCapability(cap.capability_id) ? 'success' : 'info'">
                {{ agentCapabilityCreateLabel(cap.capability_id) }}
              </el-tag>
              <el-tag size="small" effect="plain" :type="cap.enabled ? 'success' : 'info'">
                {{ cap.enabled ? '已启用' : '暂不可用' }}
              </el-tag>
            </div>
          </div>
          <div class="ca-meta">
            <template v-if="capabilityVersion(cap)">版本 v{{ capabilityVersion(cap) }} · </template>
            <span :class="`risk-${agentRiskLevelTone(cap.risk_level)}`">风险：{{ agentRiskLevelLabel(cap.risk_level) }}</span>
          </div>
          <div class="ca-meta">{{ cap.description || '暂无说明' }}</div>
          <div v-if="!cap.enabled" class="ca-warn-text" style="margin-top: 4px">
            {{ capabilityUnavailableText(cap) }}
          </div>
          <div class="ca-meta cap-id">能力编号：<span class="ca-mono">{{ cap.capability_id || '—' }}</span></div>
        </div>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar">
        <span class="ca-toolbar-label">任务状态</span>
        <el-select v-model="stateFilter" clearable placeholder="全部状态" style="width: 190px" @change="search">
          <el-option v-for="(label, value) in AGENT_TASK_STATE_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button :loading="tasksLoading" @click="loadTasks">刷新任务</el-button>
        <span class="ca-meta">仅显示当前账号发起的任务；可逐页查看历史记录。</span>
      </div>
      <div v-if="tasksError" class="ca-error" role="alert">{{ tasksError }}</div>
      <el-table v-loading="tasksLoading" :data="tasks" empty-text="暂无智能体任务">
        <el-table-column label="任务类型 / 目标" min-width="250">
          <template #default="{ row }">
            <div class="task-kind">{{ agentTaskKindLabel(row.task_kind) }}</div>
            <div class="ca-pre ca-meta">{{ row.goal || '—' }}</div>
            <div class="ca-meta">任务编号：<span class="ca-mono">{{ row.task_id || '—' }}</span></div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="170">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="agentTaskStateTone(row.state)">
              {{ agentTaskStateLabel(row.state) }}
            </el-tag>
            <div class="ca-meta" style="margin-top: 4px">
              版本 v{{ row.version }} · 结果：{{ agentResultStatusLabel(row.result_status) }}
              <span v-if="row.stop_requested"> · 已请求停止</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="患者 / 住院号" min-width="210">
          <template #default="{ row }">
            <div>患者编号：{{ row.patient_id || '—' }}</div>
            <div class="ca-meta">
              住院号：
              <router-link
                v-if="row.encounter_no"
                class="task-encounter-link"
                :to="encounterRoute(row)"
              >{{ row.encounter_no }}</router-link>
              <span v-else>—</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="创建 / 更新" min-width="165">
          <template #default="{ row }">
            <div>{{ formatDateTime(row.created_at_ms) }}</div>
            <div class="ca-meta">{{ formatDateTime(row.updated_at_ms) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="105" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link @click="openDetail(row)">查看详情</el-button>
          </template>
        </el-table-column>
      </el-table>
      <CaPager v-model:page="page" v-model:limit="limit" :count="tasks.length" :loading="tasksLoading" may-have-more />
    </div>

    <AssistantTaskCreateDialog
      v-model="createVisible"
      :capabilities="capabilities"
      :initial-encounter-no="initialEncounterNo"
      :initial-patient-id="initialPatientId"
      @created="handleCreated"
    />

    <el-dialog v-model="detailVisible" title="智能体任务详情" width="760px" :close-on-click-modal="false">
      <template v-if="detailTask">
        <div class="det-head">
          <el-tag effect="plain" :type="agentTaskStateTone(detailTask.state)">
            {{ agentTaskStateLabel(detailTask.state) }}
          </el-tag>
          <span class="det-title">{{ agentTaskKindLabel(detailTask.task_kind) }}</span>
          <span class="ca-meta">版本 v{{ detailTask.version }}</span>
          <el-button size="small" :loading="detailLoading" @click="refreshDetail">刷新</el-button>
        </div>
        <div v-if="detailError" class="ca-dialog-error" role="alert">{{ detailError }}</div>
        <div v-if="detailTask.stop_requested" class="ca-warn" style="margin-top: 10px">
          已请求停止：尚未开始的步骤将被取消，已经开始的操作会继续完成并保留记录。
        </div>
        <div class="ca-kv-grid" style="margin-top: 10px">
          <div class="ca-kv">
            <span class="ca-kv-label">任务类型</span>
            <div class="ca-kv-value">{{ agentTaskKindLabel(detailTask.task_kind) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">状态</span>
            <div class="ca-kv-value">{{ agentTaskStateLabel(detailTask.state) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">结果说明</span>
            <div class="ca-kv-value">{{ agentResultStatusLabel(detailTask.result_status) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">患者编号</span>
            <div class="ca-kv-value">{{ detailTask.patient_id || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">住院号</span>
            <div class="ca-kv-value">
              <router-link
                v-if="detailTask.encounter_no"
                class="task-encounter-link"
                :to="encounterRoute(detailTask)"
              >{{ detailTask.encounter_no }}</router-link>
              <span v-else>—</span>
            </div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">操作人</span>
            <div class="ca-kv-value">
              <div>{{ actorRoleLabel(detailTask.actor_role) }}</div>
              <div class="ca-meta">操作人编号：{{ detailTask.actor_id || '—' }}</div>
            </div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">创建 / 更新</span>
            <div class="ca-kv-value">{{ formatDateTime(detailTask.created_at_ms) }} / {{ formatDateTime(detailTask.updated_at_ms) }}</div>
          </div>
          <div v-if="detailTask.error_code" class="ca-kv ca-kv-full">
            <span class="ca-kv-label">错误说明</span>
            <div class="ca-kv-value task-error-text">{{ agentErrorCodeLabel(detailTask.error_code) }}</div>
          </div>
        </div>

        <div v-if="detailTask.state === 'WAITING_REVIEW' || detailTask.state === 'WAITING_HUMAN'" class="ca-warn" style="margin-top: 10px">
          任务正在等待独立审核或医生确认，请勿重复创建同一任务；如属于高风险（L3）任务，须由具备资格的医生完成确认后方可继续。
        </div>
        <div v-if="detailTask.state === 'HUMAN_TAKEOVER'" class="ca-warn" style="margin-top: 10px">
          该任务已转由人工处理。需要医生人工接管的任务，请直接在当前住院工作台继续处理。
        </div>
        <div v-if="canControl" class="det-actions">
          <el-button
            v-if="!detailTask.stop_requested"
            type="warning"
            plain
            :disabled="detailTask.state === 'HUMAN_TAKEOVER'"
            @click="openControl('STOP')"
          >停止任务</el-button>
          <el-button type="danger" plain @click="openControl('TAKE_OVER')">人工接管</el-button>
        </div>

        <template v-if="detailResultSummary">
          <div class="ca-section-title">结果摘要</div>
          <div class="task-result-summary ca-pre">{{ detailResultSummary }}</div>
        </template>

        <template v-if="detailResultCitations.length">
          <div class="ca-section-title">引用来源（{{ detailResultCitations.length }}）</div>
          <div class="citation-list">
            <div v-for="(citation, index) in detailResultCitations" :key="index" class="citation-item">
              <div class="ca-meta">
                类型：{{ citationTypeText(citation) }} · 编号：{{ citationIdText(citation) }} · 字段：{{ citationFieldText(citation) }}
              </div>
              <div v-if="citation.quote || citation.excerpt" class="ca-pre" style="font-size: 13px">
                {{ citation.quote || citation.excerpt }}
              </div>
            </div>
          </div>
        </template>

        <details class="ca-tech-details">
          <summary>技术信息（仅供核对）</summary>
          <div class="ca-kv-grid tech-kv-grid">
            <div class="ca-kv">
              <span class="ca-kv-label">任务编号</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.task_id || '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">任务类型代码</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.task_kind || '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">状态代码</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.state || '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">结果状态代码</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.result_status || '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">错误代码</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.error_code || '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">发起角色 / 编号</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.actor_role || '—' }} · {{ detailTask.actor_id || '—' }}</div>
            </div>
            <div class="ca-kv ca-kv-full">
              <span class="ca-kv-label">方案哈希</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.plan_hash || '—' }}</div>
            </div>
          </div>
          <div class="tech-json-title">原始结果数据</div>
          <pre class="det-json">{{ prettyJson(detailTask.result_json) }}</pre>
          <div class="tech-json-title">原始执行步骤</div>
          <pre class="det-json">{{ prettyJson(detailTask.steps_json) }}</pre>
        </details>
      </template>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="controlVisible" :title="controlAction === 'STOP' ? '停止智能体任务' : '人工接管任务'" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        {{ controlAction === 'STOP'
          ? '停止后不会开始新的步骤；已经开始的正式操作会继续完成并保留记录。'
          : '接管后任务将转由医生人工处理，智能体不再继续执行；需要医生人工接管的任务，请直接在当前住院工作台继续处理。' }}
      </div>
      <div v-if="controlError" class="ca-dialog-error" role="alert">{{ controlError }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="操作原因（必填）" required>
          <el-input v-model="controlReason" type="textarea" :rows="3" maxlength="500" placeholder="例如 医生决定改用人工流程" :disabled="controlBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="controlBusy" @click="controlVisible = false">取消</el-button>
        <el-button :type="controlAction === 'STOP' ? 'warning' : 'danger'" :loading="controlBusy" @click="submitControl">确认{{ controlAction === 'STOP' ? '停止' : '接管' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  controlAgentTask,
  getAgentTask,
  listAgentCapabilities,
  listAgentTasks
} from '@/api/agentTasks'
import {
  AGENT_ACTIVE_STATES,
  AGENT_TASK_STATE_LABELS,
  AGENT_TERMINAL_STATES,
  actorRoleLabel,
  agentCapabilityCreateLabel,
  agentErrorCodeLabel,
  agentResultStatusLabel,
  agentRiskLevelLabel,
  agentRiskLevelTone,
  agentTaskKindLabel,
  agentTaskStateLabel,
  agentTaskStateTone,
  agentUnavailableReasonLabel,
  formatDateTime,
  isAgentCreatableCapability,
  prettyJsonText
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import AssistantTaskCreateDialog from './components/AssistantTaskCreateDialog.vue'

const props = defineProps({
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' }
})

const patientContextText = computed(() => {
  const parts = []
  if (props.initialPatientId) parts.push(`患者编号 ${props.initialPatientId}`)
  if (props.initialEncounterNo) parts.push(`住院号 ${props.initialEncounterNo}`)
  return parts.length ? `当前患者上下文：${parts.join('，')}；创建任务时将自动预填，可自行修改。` : ''
})

const capabilities = ref([])
const capLoading = ref(false)
const capError = ref('')
const tasks = ref([])
const tasksLoading = ref(false)
const tasksError = ref('')
const stateFilter = ref('')
const page = ref(1)
const limit = ref(20)
const createVisible = ref(false)
const detailVisible = ref(false)
const detailTask = ref(null)
const detailLoading = ref(false)
const detailError = ref('')
const controlVisible = ref(false)
const controlAction = ref('STOP')
const controlReason = ref('')
const controlError = ref('')
const controlBusy = ref(false)

let capSeq = 0
async function loadCapabilities() {
  const seq = ++capSeq
  capLoading.value = true
  capError.value = ''
  try {
    const data = await listAgentCapabilities()
    if (seq !== capSeq) return
    capabilities.value = Array.isArray(data?.capabilities) ? data.capabilities : []
  } catch (failure) {
    if (seq !== capSeq) return
    capabilities.value = []
    capError.value = failure?.message || '加载智能体能力目录失败'
  } finally {
    if (seq === capSeq) capLoading.value = false
  }
}

const sortedCapabilities = computed(() =>
  [...capabilities.value].sort((a, b) => String(a.capability_id).localeCompare(String(b.capability_id))
    || Number(b.capability_version || 0) - Number(a.capability_version || 0))
)

function capabilityVersion(cap) {
  const version = cap?.capability_version ?? cap?.version
  return version === undefined || version === null || version === '' ? '' : String(version)
}

function capabilityUnavailableText(cap) {
  const reason = agentUnavailableReasonLabel(cap?.unavailable_reason)
  return reason ? `暂不可用：${reason}` : '暂不可用'
}

function encounterRoute(row) {
  return {
    name: 'CaseAssistantEncounter',
    params: { encounterNo: row.encounter_no },
    query: { tab: 'clinical', from: 'agent-tasks' }
  }
}

let tasksSeq = 0
let tasksLoadingId = 0
let listRequestsInFlight = 0
let disposed = false
let taskPollTimer = null
const TASK_POLL_INTERVAL_MS = 5000
// 记录本地创建/详情/控制更新过的任务；列表接口迟到或暂时未返回时按版本合并，避免旧列表响应回退状态。
const recentTasks = new Map()

function taskIsActive(task) {
  return AGENT_ACTIVE_STATES.includes(String(task?.state || '').trim().toUpperCase())
}

function taskVersionOf(task) {
  const raw = task?.version
  if (raw === undefined || raw === null || raw === '') return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

function keepLocalOverList(incoming, local) {
  const incomingVersion = taskVersionOf(incoming)
  const localVersion = taskVersionOf(local)
  if (localVersion === null) return false
  if (incomingVersion === null) return true
  return localVersion > incomingVersion
}

function stopTaskPoll() {
  if (taskPollTimer) clearTimeout(taskPollTimer)
  taskPollTimer = null
}

function hasActiveTask() {
  return tasks.value.some(taskIsActive)
}

function scheduleTaskPoll() {
  stopTaskPoll()
  if (disposed || tasksLoading.value || listRequestsInFlight > 0) return
  if (!hasActiveTask()) return
  taskPollTimer = setTimeout(async () => {
    taskPollTimer = null
    if (disposed) return
    if (tasksLoading.value || listRequestsInFlight > 0) {
      ensureTaskPoll()
      return
    }
    await loadTasks({ silent: true })
  }, TASK_POLL_INTERVAL_MS)
}

function ensureTaskPoll() {
  if (disposed || taskPollTimer) return
  if (tasksLoading.value || listRequestsInFlight > 0) return
  if (!hasActiveTask()) return
  scheduleTaskPoll()
}

function mergeRecentTasks(list) {
  const next = Array.isArray(list)
    ? list.map((item) => (item && typeof item === 'object' ? { ...item } : item))
    : []
  if (page.value !== 1) return next
  const filterState = String(stateFilter.value || '').trim().toUpperCase()
  for (const [taskId, localTask] of recentTasks.entries()) {
    if (!localTask) continue
    const index = next.findIndex((item) => item?.task_id === taskId)
    if (index >= 0) {
      const incoming = next[index]
      if (keepLocalOverList(incoming, localTask)) {
        // 列表项版本低于本地详情/控制更新：保留本地较新状态，不删除本地覆盖记录。
        const merged = { ...incoming, ...localTask }
        next[index] = merged
        recentTasks.set(taskId, merged)
      } else {
        // 列表项版本已达到或超过本地记录：采用列表最新状态，并将覆盖记录同步到该最新状态，
        // 不直接删除 recentTasks，避免后续更旧的列表响应再次回退。
        const merged = { ...localTask, ...incoming }
        next[index] = merged
        recentTasks.set(taskId, merged)
      }
      continue
    }
    if (filterState && String(localTask.state || '').trim().toUpperCase() !== filterState) continue
    next.unshift(localTask)
  }
  return next
}

async function loadTasks({ silent = false } = {}) {
  const seq = ++tasksSeq
  listRequestsInFlight += 1
  const loadingId = silent ? 0 : ++tasksLoadingId
  if (!silent) {
    tasksLoading.value = true
    tasksError.value = ''
  }
  try {
    const data = await listAgentTasks({
      state: stateFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== tasksSeq) return
    const list = Array.isArray(data?.tasks) ? data.tasks : []
    tasks.value = mergeRecentTasks(list)
  } catch (failure) {
    if (seq !== tasksSeq) return
    if (!silent) {
      tasks.value = mergeRecentTasks([])
      tasksError.value = failure?.message || '加载智能体任务失败'
    }
  } finally {
    listRequestsInFlight = Math.max(0, listRequestsInFlight - 1)
    if (!silent && loadingId === tasksLoadingId) tasksLoading.value = false
    if (listRequestsInFlight === 0) {
      if (seq === tasksSeq) scheduleTaskPoll()
      else ensureTaskPoll()
    }
  }
}

function search() {
  if (page.value === 1) loadTasks()
  else page.value = 1
}

async function refreshAll() {
  await Promise.all([loadCapabilities(), loadTasks()])
}

function upsertTask(task, { remember = false } = {}) {
  if (!task?.task_id) return
  const index = tasks.value.findIndex((item) => item.task_id === task.task_id)
  if (remember || index >= 0) {
    recentTasks.set(task.task_id, { ...(recentTasks.get(task.task_id) || {}), ...task })
  }
  // 详情/控制/新建等本地更新后递增 tasksSeq，作废仍在途的列表请求，避免旧列表响应回退新状态。
  tasksSeq += 1
  if (index >= 0) {
    const next = [...tasks.value]
    next[index] = { ...next[index], ...task }
    tasks.value = next
  } else if (page.value === 1 && !stateFilter.value && remember) {
    tasks.value = [task, ...tasks.value]
  }
  if (!hasActiveTask()) stopTaskPoll()
  else ensureTaskPoll()
}

const canControl = computed(() =>
  Boolean(detailTask.value) &&
  !AGENT_TERMINAL_STATES.includes(detailTask.value.state) &&
  detailTask.value.state !== 'CANCELLED'
)

let detailTimer = null
let detailSeq = 0
let detailPollTaskId = ''
let detailPollAttempts = 0

function stopDetailPoll() {
  if (detailTimer) clearTimeout(detailTimer)
  detailTimer = null
}

function scheduleDetailPoll(taskId) {
  stopDetailPoll()
  if (!detailVisible.value || detailPollTaskId !== taskId) return
  if (!AGENT_ACTIVE_STATES.includes(detailTask.value?.state)) return
  if (detailPollAttempts >= 60) {
    detailError.value = ''
    ElMessage.info('任务仍在执行中，请稍后点击“刷新”查看最新状态')
    return
  }
  detailPollAttempts += 1
  detailTimer = setTimeout(() => {
    detailTimer = null
    void fetchDetail(taskId, true)
  }, 2000)
}

async function fetchDetail(taskId, fromPoll = false) {
  const seq = fromPoll ? detailSeq : ++detailSeq
  if (!fromPoll) detailLoading.value = true
  try {
    const data = await getAgentTask(taskId)
    if (seq !== detailSeq || detailTask.value?.task_id !== taskId) return
    if (!data?.task) throw new Error('未获取到任务详情，请重试')
    detailTask.value = data.task
    upsertTask(data.task)
    detailError.value = ''
    if (AGENT_ACTIVE_STATES.includes(data.task.state)) scheduleDetailPoll(taskId)
    else stopDetailPoll()
  } catch (failure) {
    if (seq !== detailSeq) return
    if (!fromPoll) detailError.value = failure?.message || '加载任务详情失败'
    if (AGENT_ACTIVE_STATES.includes(detailTask.value?.state) && fromPoll) {
      detailError.value = failure?.message || '轮询任务状态失败，已暂停自动轮询'
    }
  } finally {
    if (!fromPoll) detailLoading.value = false
  }
}

function openDetail(task) {
  stopDetailPoll()
  detailPollTaskId = task.task_id
  detailPollAttempts = 0
  detailTask.value = task
  detailError.value = ''
  detailVisible.value = true
  void fetchDetail(task.task_id)
}

function refreshDetail() {
  if (!detailTask.value?.task_id) return
  stopDetailPoll()
  detailPollTaskId = detailTask.value.task_id
  detailPollAttempts = 0
  void fetchDetail(detailTask.value.task_id)
}

function handleCreated(task) {
  // 先作废创建前仍在途的列表请求，避免旧列表响应覆盖刚创建的任务。
  stopTaskPoll()
  tasksSeq += 1
  tasksLoading.value = false
  upsertTask(task, { remember: true })
  void loadTasks()
  openDetail(task)
}

function openControl(action) {
  controlAction.value = action
  controlReason.value = ''
  controlError.value = ''
  controlVisible.value = true
}

async function submitControl() {
  if (controlBusy.value || !detailTask.value) return
  controlError.value = ''
  if (!controlReason.value.trim()) {
    controlError.value = '请填写操作原因'
    return
  }
  controlBusy.value = true
  try {
    const data = await controlAgentTask(detailTask.value.task_id, {
      action: controlAction.value,
      reason: controlReason.value.trim()
    })
    const task = data?.task
    if (task) {
      if (detailTask.value?.task_id === task.task_id) detailTask.value = task
      upsertTask(task)
    }
    controlVisible.value = false
    ElMessage.success(controlAction.value === 'STOP' ? '已请求停止任务' : '任务已转人工接管')
    if (detailTask.value && AGENT_ACTIVE_STATES.includes(detailTask.value.state)) {
      detailPollAttempts = 0
      scheduleDetailPoll(detailTask.value.task_id)
    }
    await loadTasks()
  } catch (failure) {
    controlError.value = failure?.message || '任务控制失败'
  } finally {
    controlBusy.value = false
  }
}

function resultObject(task) {
  const raw = task?.result_json
  if (!raw) return null
  let data = raw
  if (typeof raw === 'string') {
    try {
      data = JSON.parse(raw)
    } catch {
      return null
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  return data
}

function resultSummaryText(task) {
  const data = resultObject(task)
  if (!data) return ''
  for (const key of ['summary', 'output', 'content', 'message', 'title', 'draft_summary']) {
    const value = data[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return ''
}

const detailResultSummary = computed(() => resultSummaryText(detailTask.value))

const detailResultCitations = computed(() => {
  const data = resultObject(detailTask.value)
  const list = data?.citations
  if (!Array.isArray(list)) return []
  return list.filter((item) => item && typeof item === 'object')
})

function citationTypeText(citation) {
  const value = citation?.type ?? citation?.source_type ?? citation?.kind ?? ''
  return value === undefined || value === null || value === '' ? '—' : String(value)
}

function citationIdText(citation) {
  const value = citation?.id ?? citation?.citation_id ?? citation?.evidence_id ?? citation?.source_id ?? ''
  return value === undefined || value === null || value === '' ? '—' : String(value)
}

function citationFieldText(citation) {
  const value = citation?.field ?? citation?.section ?? ''
  return value === undefined || value === null || value === '' ? '—' : String(value)
}

function prettyJson(raw) {
  if (!raw) return '（暂无）'
  return prettyJsonText(raw)
}

watch(page, () => loadTasks())
watch(limit, () => (page.value === 1 ? loadTasks() : (page.value = 1)))
watch(detailVisible, (visible) => {
  if (!visible) stopDetailPoll()
})

onMounted(() => {
  loadCapabilities()
  loadTasks()
})
onBeforeUnmount(() => {
  disposed = true
  stopDetailPoll()
  stopTaskPoll()
  capSeq += 1
  tasksSeq += 1
  detailSeq += 1
})
</script>

<style scoped>
.cap-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.cap-card { padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.cap-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.cap-tags { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; }
.ca-back-link { display: inline-block; margin-bottom: 8px; color: #167346; font-size: 13px; text-decoration: none; }
.ca-back-link:hover { text-decoration: underline; }
.ai-context-hint { margin-bottom: 12px; }
.citation-list { margin-top: 6px; }
.citation-item { margin-bottom: 8px; padding: 6px 8px; border-left: 2px solid #cbd3ce; background: #fafcfa; }
.cap-id { margin-top: 4px; overflow-wrap: anywhere; }
.risk-info { color: #4f5a52; }
.risk-success { color: #167346; }
.risk-warning { color: #83530f; }
.risk-danger { color: #9c2a2a; }
.task-kind { font-weight: 600; color: #242724; line-height: 1.5; }
.task-encounter-link { color: #167346; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
.task-encounter-link:hover { color: #005128; }
.det-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.det-title { font-weight: 600; color: #242724; }
.det-actions { display: flex; gap: 8px; margin-top: 12px; }
.task-error-text { color: #9c2a2a; }
.task-result-summary { padding: 10px 12px; border: 1px solid #dfe3df; border-radius: 3px; background: #fafcfa; line-height: 1.7; }
.ca-tech-details { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #e1e7e2; }
.ca-tech-details summary { color: #68716b; font-size: 13px; line-height: 1.6; cursor: pointer; user-select: none; }
.tech-kv-grid { margin-top: 6px; }
.tech-json-title { margin: 10px 0 2px; color: #4f5a52; font-size: 13px; }
.det-json { max-height: 240px; margin: 4px 0 8px; padding: 10px; overflow: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .cap-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
