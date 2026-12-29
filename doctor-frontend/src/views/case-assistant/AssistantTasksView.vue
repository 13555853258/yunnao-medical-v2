<template>
  <div class="ca-page">
    <router-link class="ca-back-link" :to="{ name: 'InpatientHome' }">← 返回住院管理</router-link>
    <div class="ca-page-head">
      <div>
        <h1>AI 病历助手</h1>
        <p>AI 可以帮你汇总住院资料，并在这里查看处理进度。汇总结果仅供你核对参考，不会写入或修改正式病历。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="capLoading || tasksLoading" @click="refreshAll">刷新</el-button>
      </div>
    </div>

    <div v-if="patientContextText" class="ca-hint ai-context-hint" role="status">
      {{ patientContextText }}
    </div>

    <div class="ca-card">
      <div class="ca-card-head">
        <div>
          <h3>AI 能帮你做什么</h3>
          <p>AI 只会在你授权的范围内工作，汇总结果需要你核对。</p>
        </div>
      </div>
      <div v-if="capError" class="ca-error" role="alert">
        {{ capError }}
        <el-button size="small" text type="primary" @click="loadCapabilities">重试</el-button>
      </div>
      <div v-if="capLoading && capabilities.length === 0" class="ca-empty">正在加载 AI 功能…</div>
      <div v-else class="action-grid">
        <button
          v-for="action in actionCards"
          :key="action.kind"
          type="button"
          class="action-card"
          :class="{ disabled: !action.enabled }"
          :disabled="!action.enabled"
          @click="openCreateFor(action.kind)"
        >
          <div class="action-head">
            <strong>{{ action.title }}</strong>
            <el-tag size="small" effect="plain" :type="action.enabled ? 'success' : 'info'">
              {{ action.enabled ? '可用' : '暂不可用' }}
            </el-tag>
          </div>
          <div class="action-desc">{{ action.description }}</div>
          <div class="action-foot">
            <el-tag size="small" effect="plain" type="info">{{ action.tag }}</el-tag>
            <span v-if="!action.enabled" class="ca-warn-text">暂不可用：{{ action.reason }}</span>
          </div>
        </button>
        <div class="action-card action-guide-card">
          <div class="action-head">
            <strong>需要生成正式文书初稿？</strong>
          </div>
          <div class="action-desc">
            请到患者页「病历文书」使用「AI 生成文书初稿」，生成的初稿会保存为文书新版本，再由你核对、修改、检查和签署。
          </div>
          <div class="action-foot">
            <el-button
              v-if="initialEncounterNo"
              size="small"
              type="primary"
              plain
              @click="goEncounterDocuments"
            >前往该患者病历文书</el-button>
            <span v-else class="ca-meta">请从住院管理进入患者页 → 病历文书</span>
          </div>
        </div>
      </div>
      <details class="ca-tech-details cap-tech-details">
        <summary>技术信息（能力目录，仅供核对）</summary>
        <div v-if="sortedCapabilities.length === 0" class="ca-meta" style="margin-top: 6px">暂无能力目录数据</div>
        <div v-for="cap in sortedCapabilities" :key="`${cap.capability_id}-${cap.capability_version}`" class="cap-tech-item">
          <div class="ca-meta">能力编号：<span class="ca-mono">{{ cap.capability_id || '—' }}</span></div>
          <div class="ca-meta">
            名称：{{ cap.display_name || '—' }} · 版本：v{{ capabilityVersion(cap) || '—' }}
            · enabled={{ cap.enabled ? 'true' : 'false' }}
          </div>
          <div class="ca-meta">风险等级：{{ cap.risk_level || '—' }}（{{ agentRiskLevelLabel(cap.risk_level) }}）</div>
          <div class="ca-meta">不可用原因：{{ cap.unavailable_reason || '—' }}</div>
          <div v-if="cap.description" class="ca-meta">说明：{{ cap.description }}</div>
        </div>
      </details>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar">
        <span class="ca-toolbar-label">处理状态</span>
        <el-select v-model="stateFilter" clearable placeholder="全部状态" style="width: 190px" @change="search">
          <el-option v-for="(label, value) in AGENT_TASK_STATE_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button :loading="tasksLoading" @click="loadTasks">刷新任务</el-button>
        <span class="ca-meta">这里只显示你发起的处理记录；可逐页查看历史。</span>
      </div>
      <div v-if="tasksError" class="ca-error" role="alert">{{ tasksError }}</div>
      <el-table v-loading="tasksLoading" :data="tasks" empty-text="暂无 AI 处理记录">
        <el-table-column label="处理事项" min-width="160">
          <template #default="{ row }">
            <div class="task-kind">{{ agentTaskKindLabel(row.task_kind) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="你的要求" min-width="220">
          <template #default="{ row }">
            <div class="ca-pre ca-meta">{{ row.goal || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="处理状态" min-width="180">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="agentTaskStateTone(row.state)">
              {{ agentTaskStateLabel(row.state) }}
            </el-tag>
            <div class="ca-meta" style="margin-top: 4px">
              结果：{{ agentResultStatusLabel(row.result_status) }}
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
      :initial-task-kind="presetTaskKind"
      @created="handleCreated"
    />

    <el-dialog v-model="detailVisible" title="AI 处理详情" width="760px" :close-on-click-modal="false">
      <template v-if="detailTask">
        <div class="det-head">
          <el-tag effect="plain" :type="agentTaskStateTone(detailTask.state)">
            {{ agentTaskStateLabel(detailTask.state) }}
          </el-tag>
          <span class="det-title">{{ agentTaskKindLabel(detailTask.task_kind) }}</span>
          <el-button size="small" :loading="detailLoading" @click="refreshDetail">刷新</el-button>
        </div>
        <div v-if="detailError" class="ca-dialog-error" role="alert">{{ detailError }}</div>
        <div v-if="detailTask.stop_requested" class="ca-warn" style="margin-top: 10px">
          已请求停止：还没开始的步骤会取消，已经开始的操作会继续完成并保留记录。
        </div>
        <div class="ca-kv-grid" style="margin-top: 10px">
          <div class="ca-kv">
            <span class="ca-kv-label">处理事项</span>
            <div class="ca-kv-value">{{ agentTaskKindLabel(detailTask.task_kind) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">你的要求</span>
            <div class="ca-kv-value ca-pre">{{ detailTask.goal || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">处理进度</span>
            <div class="ca-kv-value">{{ agentTaskStateLabel(detailTask.state) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">结果</span>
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
            <span class="ca-kv-label">发起人</span>
            <div class="ca-kv-value">{{ actorRoleLabel(detailTask.actor_role) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">发起人编号</span>
            <div class="ca-kv-value">{{ detailTask.actor_id || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">发起时间</span>
            <div class="ca-kv-value">{{ formatDateTime(detailTask.created_at_ms) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">更新时间</span>
            <div class="ca-kv-value">{{ formatDateTime(detailTask.updated_at_ms) }}</div>
          </div>
          <div v-if="detailTask.error_code" class="ca-kv ca-kv-full">
            <span class="ca-kv-label">未完成原因</span>
            <div class="ca-kv-value task-error-text">{{ agentErrorCodeLabel(detailTask.error_code) }}</div>
          </div>
        </div>

        <div v-if="detailTask.state === 'WAITING_REVIEW' || detailTask.state === 'WAITING_HUMAN'" class="ca-warn" style="margin-top: 10px">
          这项处理正在等待审核或你的确认，请不要重复提交；如果是高风险操作，需要由有资格的医生确认后才能继续。
        </div>
        <div v-if="detailTask.state === 'HUMAN_TAKEOVER'" class="ca-warn" style="margin-top: 10px">
          这项处理已转为手动处理，请直接在当前住院工作台继续处理。
        </div>
        <div v-if="canControl" class="det-actions">
          <el-button
            v-if="!detailTask.stop_requested"
            type="warning"
            plain
            :disabled="detailTask.state === 'HUMAN_TAKEOVER'"
            @click="openControl('STOP')"
          >停止处理</el-button>
          <el-button type="danger" plain @click="openControl('TAKE_OVER')">转为我手动处理</el-button>
        </div>

        <div v-if="detailTask.task_kind === 'DOCTOR_DOCUMENT_DRAFT'" class="ca-warn" style="margin-top: 10px">
          这是历史“试写文字”任务，仅生成参考文字，没有保存到任何正式文书；如需正式文书初稿请到「病历文书」使用「AI 生成文书初稿」。
        </div>

        <template v-if="detailResultSummary">
          <div class="ca-section-title">结果摘要</div>
          <div class="task-result-summary ca-pre">{{ detailResultSummary }}</div>
        </template>

        <template v-if="detailResultCitations.length">
          <div class="ca-section-title">内容依据（{{ detailResultCitations.length }}）</div>
          <div class="citation-list">
            <div v-for="(citation, index) in detailResultCitations" :key="index" class="citation-item">
              <div class="ca-meta">
                类型：{{ citationTypeLabel(citation) }} · 字段：{{ citationFieldLabel(citation) }}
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
              <span class="ca-kv-label">版本</span>
              <div class="ca-kv-value ca-mono">v{{ detailTask.version ?? '—' }}</div>
            </div>
            <div class="ca-kv">
              <span class="ca-kv-label">发起角色 / 编号</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.actor_role || '—' }} · {{ detailTask.actor_id || '—' }}</div>
            </div>
            <div class="ca-kv ca-kv-full">
              <span class="ca-kv-label">方案哈希</span>
              <div class="ca-kv-value ca-mono">{{ detailTask.plan_hash || '—' }}</div>
            </div>
            <div v-for="(citation, index) in detailResultCitations" :key="`tech-citation-${index}`" class="ca-kv ca-kv-full">
              <span class="ca-kv-label">依据 {{ index + 1 }}</span>
              <div class="ca-kv-value ca-mono">
                类型 {{ citation.type || citation.source_type || '—' }}
                · 编号 {{ citationIdText(citation) }}
                · 字段 {{ citation.field || citation.section || '—' }}
              </div>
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

    <el-dialog v-model="controlVisible" :title="controlAction === 'STOP' ? '停止处理' : '转为我手动处理'" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        {{ controlAction === 'STOP'
          ? '停止后不会开始新的步骤；已经开始的操作会继续完成并保留记录。'
          : '转为手动处理后，AI 不再继续执行；请你直接在当前住院工作台继续处理。' }}
      </div>
      <div v-if="controlError" class="ca-dialog-error" role="alert">{{ controlError }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="原因（必填）" required>
          <el-input v-model="controlReason" type="textarea" :rows="3" maxlength="500" placeholder="例如：我准备自己处理" :disabled="controlBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="controlBusy" @click="controlVisible = false">取消</el-button>
        <el-button :type="controlAction === 'STOP' ? 'warning' : 'danger'" :loading="controlBusy" @click="submitControl">确认{{ controlAction === 'STOP' ? '停止' : '转为手动处理' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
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
  agentErrorCodeLabel,
  agentResultStatusLabel,
  agentRiskLevelLabel,
  agentTaskKindLabel,
  agentTaskStateLabel,
  agentTaskStateTone,
  agentUnavailableReasonLabel,
  formatDateTime,
  prettyJsonText
} from '@/utils/caseAssistant'
import { documentSectionLabel } from '@/utils/documentLabels'
import CaPager from './components/CaPager.vue'
import AssistantTaskCreateDialog from './components/AssistantTaskCreateDialog.vue'

const props = defineProps({
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' }
})

const router = useRouter()

const patientContextText = computed(() => {
  const parts = []
  if (props.initialPatientId) parts.push(`患者编号 ${props.initialPatientId}`)
  if (props.initialEncounterNo) parts.push(`住院号 ${props.initialEncounterNo}`)
  return parts.length ? `当前患者：${parts.join('，')}；新建处理时会自动填好，可自行修改。` : ''
})

const ACTION_CAPABILITY_ID = 'doctor.inpatient_clinical.read'
const ACTION_DEFS = [
  {
    kind: 'DOCTOR_INPATIENT_SUMMARY',
    title: '汇总住院资料',
    description: '把住院期间的病历、医嘱、检查结果汇总成一页，方便快速了解病情',
    tag: '只查看，不会修改病历'
  }
]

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
const presetTaskKind = ref('')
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
    capError.value = failure?.message || '加载 AI 功能失败'
  } finally {
    if (seq === capSeq) capLoading.value = false
  }
}

const sortedCapabilities = computed(() =>
  [...capabilities.value].sort((a, b) => String(a.capability_id).localeCompare(String(b.capability_id))
    || Number(b.capability_version || 0) - Number(a.capability_version || 0))
)

const capabilityMap = computed(() => {
  const map = {}
  for (const item of capabilities.value || []) {
    if (!item?.capability_id) continue
    const current = map[item.capability_id]
    if (!current || Number(item.capability_version || 0) > Number(current.capability_version || 0)) {
      map[item.capability_id] = item
    }
  }
  return map
})

function actionAvailability() {
  const capability = capabilityMap.value[ACTION_CAPABILITY_ID]
  if (!capability) {
    return { enabled: false, reason: '管理员尚未开放' }
  }
  if (capability.enabled !== true) {
    return {
      enabled: false,
      reason: agentUnavailableReasonLabel(capability.unavailable_reason) || '管理员尚未开放'
    }
  }
  return { enabled: true, reason: '' }
}

const actionCards = computed(() =>
  ACTION_DEFS.map((item) => ({ ...item, ...actionAvailability() }))
)

function capabilityVersion(cap) {
  const version = cap?.capability_version ?? cap?.version
  return version === undefined || version === null || version === '' ? '' : String(version)
}

function openCreateFor(kind) {
  const availability = actionAvailability()
  if (!availability.enabled) {
    ElMessage.warning(`暂不可用：${availability.reason}`)
    return
  }
  presetTaskKind.value = kind
  createVisible.value = true
}

function goEncounterDocuments() {
  if (!props.initialEncounterNo) return
  router?.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo: props.initialEncounterNo },
    query: { tab: 'documents', from: 'agent-tasks' }
  })
}

const CITATION_TYPE_LABELS = {
  encounter: '住院资料',
  document: '病历文书'
}

function citationTypeLabel(citation) {
  const raw = String(citation?.type ?? citation?.source_type ?? citation?.kind ?? '').trim()
  if (!raw) return '其他资料'
  const mapped = CITATION_TYPE_LABELS[raw.toLowerCase()]
  if (mapped) return mapped
  return /[\u3400-\u9fff]/.test(raw) ? raw : '其他资料'
}

function citationFieldLabel(citation) {
  const raw = String(citation?.field ?? citation?.section ?? '').trim()
  if (!raw) return '—'
  return documentSectionLabel(raw)
}

function citationIdText(citation) {
  const value = citation?.id ?? citation?.citation_id ?? citation?.evidence_id ?? citation?.source_id ?? ''
  return value === undefined || value === null || value === '' ? '—' : String(value)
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
      tasksError.value = failure?.message || '加载 AI 处理记录失败'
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
    ElMessage.info('还在处理中，请稍后点击“刷新”查看最新状态')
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
    if (!data?.task) throw new Error('未获取到详情，请重试')
    detailTask.value = data.task
    upsertTask(data.task)
    detailError.value = ''
    if (AGENT_ACTIVE_STATES.includes(data.task.state)) scheduleDetailPoll(taskId)
    else stopDetailPoll()
  } catch (failure) {
    if (seq !== detailSeq) return
    if (!fromPoll) detailError.value = failure?.message || '加载详情失败'
    if (AGENT_ACTIVE_STATES.includes(detailTask.value?.state) && fromPoll) {
      detailError.value = failure?.message || '刷新处理进度失败，已暂停自动刷新'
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
    controlError.value = '请填写原因'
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
    ElMessage.success(controlAction.value === 'STOP' ? '已请求停止处理' : '已转为你手动处理')
    if (detailTask.value && AGENT_ACTIVE_STATES.includes(detailTask.value.state)) {
      detailPollAttempts = 0
      scheduleDetailPoll(detailTask.value.task_id)
    }
    await loadTasks()
  } catch (failure) {
    controlError.value = failure?.message || '操作失败'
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
.ca-back-link { display: inline-block; margin-bottom: 8px; color: #167346; font-size: 13px; text-decoration: none; }
.ca-back-link:hover { text-decoration: underline; }
.ai-context-hint { margin-bottom: 12px; }
.action-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.action-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid #cfe0d3;
  border-radius: 4px;
  background: #f7fbf8;
  color: #242724;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.action-card:hover:not(:disabled) { border-color: #287c39; box-shadow: 0 2px 8px rgba(40, 124, 57, 0.12); }
.action-card.disabled { border-color: #e1e7e2; background: #f7f8f7; color: #68716b; cursor: not-allowed; }
.action-guide-card { border-color: #dfe3df; background: #fafcfa; cursor: default; }
.action-guide-card:hover { border-color: #dfe3df; box-shadow: none; }
.action-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.action-head strong { font-size: 15px; }
.action-desc { font-size: 13px; line-height: 1.65; color: #34443a; }
.action-card.disabled .action-desc { color: #7c8b80; }
.action-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: auto; }
.cap-tech-details { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #e1e7e2; color: #68716b; font-size: 12px; }
.cap-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
.cap-tech-item { margin-top: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; line-height: 1.65; }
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
.citation-list { margin-top: 6px; }
.citation-item { margin-bottom: 8px; padding: 6px 8px; border-left: 2px solid #cbd3ce; background: #fafcfa; }
.ca-tech-details { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #e1e7e2; }
.ca-tech-details summary { color: #68716b; font-size: 13px; line-height: 1.6; cursor: pointer; user-select: none; }
.tech-kv-grid { margin-top: 6px; }
.tech-json-title { margin: 10px 0 2px; color: #4f5a52; font-size: 13px; }
.det-json { max-height: 240px; margin: 4px 0 8px; padding: 10px; overflow: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .action-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
