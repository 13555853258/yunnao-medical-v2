<template>
  <div class="ca-page">
    <router-link class="ca-back-link" :to="backTarget.to">{{ backTarget.label }}</router-link>
    <div class="ca-page-head">
      <div>
        <h1>AI 病历助手</h1>
        <p>汇总病情、整理和检查病历文书都可以交给 AI 助手。AI 生成的是草稿或建议，需要你核对；提交和签署由你本人完成。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="capLoading || tasksLoading" @click="refreshAll">刷新</el-button>
      </div>
    </div>

    <div v-if="patientContextText" class="ca-hint ai-context-hint" role="status">
      {{ patientContextText }}
    </div>

    <div class="assistant-workbench">
      <div class="assistant-workbench-chat">
        <AssistantChatPanel
          :patient-id="initialPatientId"
          :encounter-no="initialEncounterNo"
          @task-created="handleChatTaskCreated"
          @open-task="openDetail"
          @open-document="handleOpenDocument"
        />
      </div>

      <div class="assistant-workbench-capabilities">
        <div class="ca-card">
          <div class="ca-card-head cap-card-head">
            <div>
              <h3>点击使用 AI 能力</h3>
              <p>点一下卡片就能开始；AI 给出的内容需要你核对。</p>
            </div>
            <div v-if="aiStatus" class="cap-ai-status" role="status">
              <span class="cap-ai-status-item">
                <span class="ca-meta">AI 写稿模型：</span>
                <el-tag size="small" effect="plain" :type="aiReadinessTone(aiStatus.document_generation)">
                  {{ aiReadinessText(aiStatus.document_generation) }}
                </el-tag>
              </span>
              <span class="cap-ai-status-item">
                <span class="ca-meta">AI 检查模型：</span>
                <el-tag size="small" effect="plain" :type="aiReadinessTone(aiStatus.quality_ai)">
                  {{ aiReadinessText(aiStatus.quality_ai) }}
                </el-tag>
              </span>
            </div>
          </div>
          <div v-if="capError" class="ca-error" role="alert">
            {{ capError }}
            <el-button size="small" text type="primary" @click="retryCapabilities">重试</el-button>
          </div>
          <div v-if="capLoading && capabilities.length === 0" class="ca-empty">正在加载 AI 功能…</div>
          <AssistantCapabilityFlow v-else :groups="capabilityGroups" @use="handleUseAction" />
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
      </div>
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
      :initial-workflow-rule="presetWorkflowRule"
      @created="handleCreated"
    />

    <AssistantDocumentActionDialog
      v-model="documentDialogVisible"
      :mode="documentDialogMode"
      :initial-encounter-no="initialEncounterNo"
      :ai-status="aiStatus"
      @open-document="handleOpenDocument"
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

        <template v-if="detailWorkflowSummary">
          <div class="ca-section-title">{{ detailResultSummary ? '处理结果' : '结果摘要' }}</div>
          <div class="task-result-summary wf-summary">
            <div v-if="detailWorkflowSummary.waitingForHuman" class="wf-blocked" role="status">
              归档要求还没满足，已停下来等你处理。请按归档要求补齐后，再重新发起归档。
            </div>
            <div v-if="detailWorkflowSummary.documentId" class="wf-row">
              <span class="wf-label">生成的草稿</span>
              <span class="wf-value">
                <strong>{{ detailWorkflowSummary.documentTitle }}</strong>
                <template v-if="detailWorkflowSummary.documentStatusText"> · {{ detailWorkflowSummary.documentStatusText }}</template>
                <template v-if="detailWorkflowSummary.documentVersionText"> · {{ detailWorkflowSummary.documentVersionText }}</template>
              </span>
            </div>
            <div v-if="detailWorkflowSummary.qualityPassed !== null" class="wf-row">
              <span class="wf-label">基础检查</span>
              <span class="wf-value">
                <el-tag size="small" effect="plain" :type="detailWorkflowSummary.qualityPassed ? 'success' : 'danger'">
                  {{ detailWorkflowSummary.qualityPassed ? '基础检查通过' : '基础检查未通过' }}
                </el-tag>
                <span class="ca-meta">
                  待改问题 {{ detailWorkflowSummary.blockerCount }} 项<template v-if="detailWorkflowSummary.defectCount !== null"> · 共发现 {{ detailWorkflowSummary.defectCount }} 项问题</template>
                </span>
              </span>
            </div>
            <div v-if="detailWorkflowSummary.documentId" class="wf-actions">
              <el-button type="primary" size="small" @click="openWorkflowDocument">打开这份草稿</el-button>
              <span class="ca-meta">草稿不会自动生效，请核对后检查、提交并签署。</span>
            </div>
            <div v-if="detailWorkflowSummary.archived" class="wf-row">
              <span class="wf-label">归档结果</span>
              <span class="wf-value">已完成归档</span>
            </div>
          </div>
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
import { getAssistantAiStatus } from '@/api/caseAssistant'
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
  DOCUMENT_STATUS_LABELS,
  DOC_TYPE_LABELS,
  actorRoleLabel,
  agentErrorCodeLabel,
  agentResultStatusLabel,
  agentRiskLevelLabel,
  agentTaskKindLabel,
  agentTaskStateLabel,
  agentTaskStateTone,
  formatDateTime,
  prettyJsonText
} from '@/utils/caseAssistant'
import { aiReadinessText, aiReadinessTone, documentSectionLabel } from '@/utils/documentLabels'
import {
  findAssistantCapabilityAction,
  resolveAssistantCapabilityGroups
} from '@/utils/assistantCapabilities'
import CaPager from './components/CaPager.vue'
import AssistantCapabilityFlow from './components/AssistantCapabilityFlow.vue'
import AssistantTaskCreateDialog from './components/AssistantTaskCreateDialog.vue'
import AssistantDocumentActionDialog from './components/AssistantDocumentActionDialog.vue'
import AssistantChatPanel from './components/AssistantChatPanel.vue'

const props = defineProps({
  initialEncounterNo: { type: String, default: '' },
  initialPatientId: { type: String, default: '' },
  initialFrom: { type: String, default: '' },
  initialFromTab: { type: String, default: '' }
})

const router = useRouter()

const backTarget = computed(() => {
  if (props.initialFrom === 'encounter' && props.initialEncounterNo) {
    return {
      to: {
        name: 'CaseAssistantEncounter',
        params: { encounterNo: props.initialEncounterNo },
        query: { tab: props.initialFromTab || 'documents' }
      },
      label: '← 返回患者页'
    }
  }
  return { to: { name: 'InpatientHome' }, label: '← 返回住院管理' }
})

const patientContextText = computed(() => {
  const parts = []
  if (props.initialPatientId) parts.push(`患者编号 ${props.initialPatientId}`)
  if (props.initialEncounterNo) parts.push(`住院号 ${props.initialEncounterNo}`)
  return parts.length ? `当前患者：${parts.join('，')}；新建处理时会自动填好，可自行修改。` : ''
})

const CREATE_ACTION_PRESETS = {
  summary: { taskKind: 'DOCTOR_INPATIENT_SUMMARY', workflowRule: '' },
  treatment: { taskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW', workflowRule: 'INPATIENT_PROGRESS_V1' },
  archive: { taskKind: 'DOCTOR_TREATMENT_RECORD_WORKFLOW', workflowRule: 'ARCHIVE_SIGNED_RECORD_V1' }
}
const DOCUMENT_ACTION_MODES = ['generate', 'quality', 'revise']

const capabilities = ref([])
const capLoading = ref(false)
const capError = ref('')
const aiStatus = ref(null)
const tasks = ref([])
const tasksLoading = ref(false)
const tasksError = ref('')
const stateFilter = ref('')
const page = ref(1)
const limit = ref(20)
const createVisible = ref(false)
const presetTaskKind = ref('')
const presetWorkflowRule = ref('')
const documentDialogVisible = ref(false)
const documentDialogMode = ref('generate')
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
let aiStatusSeq = 0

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

// AI 模型就绪状态：失败或返回空时静默降级为 null，不阻塞能力流程与已有入口。
async function loadAiStatus() {
  const seq = ++aiStatusSeq
  try {
    const data = await getAssistantAiStatus()
    if (seq !== aiStatusSeq) return
    aiStatus.value = data && typeof data === 'object' && !Array.isArray(data) ? data : null
  } catch {
    if (seq !== aiStatusSeq) return
    aiStatus.value = null
  }
}

function retryCapabilities() {
  return Promise.all([loadCapabilities(), loadAiStatus()])
}

const sortedCapabilities = computed(() =>
  [...capabilities.value].sort((a, b) => String(a.capability_id).localeCompare(String(b.capability_id))
    || Number(b.capability_version || 0) - Number(a.capability_version || 0))
)

const capabilityGroups = computed(() =>
  resolveAssistantCapabilityGroups({ capabilities: capabilities.value, aiStatus: aiStatus.value })
)

function capabilityVersion(cap) {
  const version = cap?.capability_version ?? cap?.version
  return version === undefined || version === null || version === '' ? '' : String(version)
}

function handleUseAction(key) {
  const action = findAssistantCapabilityAction(capabilityGroups.value, key)
  if (!action) return
  if (!action.enabled) {
    ElMessage.warning(`暂不可用：${action.reason}`)
    return
  }
  const preset = CREATE_ACTION_PRESETS[key]
  if (preset) {
    presetTaskKind.value = preset.taskKind
    presetWorkflowRule.value = preset.workflowRule
    createVisible.value = true
    return
  }
  if (DOCUMENT_ACTION_MODES.includes(key)) {
    documentDialogMode.value = key
    documentDialogVisible.value = true
  }
}

function handleOpenDocument({ encounterNo, documentId } = {}) {
  if (!encounterNo || !documentId) return
  router.push({ name: 'CaseAssistantDocument', params: { encounterNo, documentId } })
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
    query: { tab: 'records', from: 'agent-tasks' }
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
  await Promise.all([loadCapabilities(), loadAiStatus(), loadTasks()])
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

// 对话提案确认后只把新任务并入列表并刷新，不自动弹窗；医生点“查看处理详情”才打开详情。
function handleChatTaskCreated(task) {
  if (!task?.task_id) return
  stopTaskPoll()
  tasksSeq += 1
  tasksLoading.value = false
  upsertTask(task, { remember: true })
  void loadTasks()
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
  const isTreatmentWorkflow = task?.task_kind === 'DOCTOR_TREATMENT_RECORD_WORKFLOW'
  for (const key of ['summary', 'output', 'content', 'message', 'title', 'draft_summary']) {
    // 诊疗记录整理任务的 output 是结构化工具结果 JSON，只展示中文摘要，不透出原始字段。
    if (isTreatmentWorkflow && key === 'output') continue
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

function parseJsonValue(value) {
  if (!value) return null
  if (typeof value === 'object') return Array.isArray(value) ? null : value
  if (typeof value !== 'string') return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function workflowDocumentTitle(document) {
  const docType = String(document?.doc_type ?? '').trim().toUpperCase()
  const typeLabel = DOC_TYPE_LABELS[docType] || ''
  const rawTitle = String(document?.title ?? '').trim()
  if (typeLabel && rawTitle && rawTitle !== typeLabel) return `${typeLabel} · ${rawTitle}`
  return typeLabel || rawTitle || '病历文书'
}

// 诊疗记录整理任务的结果：result_json.output 是 JSON 字符串，
// 内含 workflow_status 与 tool_results（按能力编号存生成结果/归档结果）。
// 结构缺失或异常时返回 null，不展示任何原始技术字段。
const detailWorkflowSummary = computed(() => {
  const task = detailTask.value
  if (!task || task.task_kind !== 'DOCTOR_TREATMENT_RECORD_WORKFLOW') return null
  const result = resultObject(task)
  if (!result) return null
  const output = parseJsonValue(result.output)
  if (!output) return null
  const toolResults = parseJsonValue(output.tool_results) || {}
  const generate = parseJsonValue(toolResults['doctor.treatment_record.generate'])
  const archiveResult = parseJsonValue(toolResults['doctor.inpatient.archive'])
  const document = parseJsonValue(generate?.document)
  const qualityRun = parseJsonValue(generate?.quality_run)
  const archive = parseJsonValue(archiveResult?.archive)
  const workflowStatus = String(output.workflow_status ?? '').trim().toUpperCase()
  const errorCode = String(task.error_code ?? '').trim().toUpperCase()
  const archiveBlocked = Boolean(archiveResult?.archive_blocked) || errorCode === 'ARCHIVE_GATE_BLOCKED'
  const waitingForHuman = workflowStatus === 'HUMAN_ACTION_REQUIRED' || archiveBlocked
  const archived = Boolean(archive) || archiveResult?.archived === true

  const documentId = String(document?.document_id ?? '').trim()
  const statusCode = String(document?.status ?? '').trim().toUpperCase()
  const documentStatusText = statusCode ? (DOCUMENT_STATUS_LABELS[statusCode] || '') : ''
  const versionRaw = document?.current_version ?? document?.version
  const documentVersionText = versionRaw === undefined || versionRaw === null || versionRaw === ''
    ? ''
    : `第 ${versionRaw} 版`

  let qualityPassed = null
  let blockerCount = 0
  let defectCount = null
  if (qualityRun) {
    const deterministic = String(qualityRun.deterministic_status ?? '').trim().toUpperCase()
    const rawBlockers = qualityRun.blocker_count
    const blockersNumber = rawBlockers === undefined || rawBlockers === null || rawBlockers === ''
      ? NaN
      : Number(rawBlockers)
    const hasBlockers = Number.isFinite(blockersNumber)
    if (deterministic === 'PASS') qualityPassed = true
    else if (deterministic === 'FAIL') qualityPassed = false
    else if (typeof qualityRun.passed === 'boolean') qualityPassed = qualityRun.passed
    else if (hasBlockers) qualityPassed = blockersNumber === 0
    blockerCount = hasBlockers ? Math.max(0, blockersNumber) : 0
    const rawDefects = qualityRun.defect_count
    const defectsNumber = rawDefects === undefined || rawDefects === null || rawDefects === ''
      ? NaN
      : Number(rawDefects)
    if (Number.isFinite(defectsNumber)) defectCount = Math.max(0, defectsNumber)
  }

  if (!documentId && !archived && !waitingForHuman && qualityPassed === null) return null

  return {
    documentId,
    documentTitle: document ? workflowDocumentTitle(document) : '',
    documentStatusText,
    documentVersionText,
    qualityPassed,
    blockerCount,
    defectCount,
    waitingForHuman,
    archived
  }
})

function openWorkflowDocument() {
  const encounterNo = String(detailTask.value?.encounter_no ?? '').trim()
  const documentId = detailWorkflowSummary.value?.documentId || ''
  if (!encounterNo || !documentId) return
  router.push({ name: 'CaseAssistantDocument', params: { encounterNo, documentId } })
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
  loadAiStatus()
  loadTasks()
})
onBeforeUnmount(() => {
  disposed = true
  stopDetailPoll()
  stopTaskPoll()
  capSeq += 1
  aiStatusSeq += 1
  tasksSeq += 1
  detailSeq += 1
})
</script>

<style scoped>
.ca-back-link { display: inline-block; margin-bottom: 8px; color: #167346; font-size: 13px; text-decoration: none; }
.ca-back-link:hover { text-decoration: underline; }
.ai-context-hint { margin-bottom: 12px; }
.assistant-workbench {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  align-items: start;
  margin-bottom: 16px;
}
.assistant-workbench-chat,
.assistant-workbench-capabilities { min-width: 0; }
.assistant-workbench .ca-card { margin-bottom: 0; }
.assistant-workbench-chat .assistant-chat-card { margin-bottom: 0; }
@media (max-width: 1100px) {
  .assistant-workbench { grid-template-columns: minmax(0, 1fr); }
}
.cap-card-head { flex-wrap: wrap; }
.cap-ai-status { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.cap-ai-status-item { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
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
.wf-summary { display: flex; flex-direction: column; gap: 8px; }
.wf-blocked { padding: 8px 10px; border: 1px solid #f0d9a8; border-radius: 3px; background: #fffaf0; color: #83530f; font-size: 13px; line-height: 1.6; }
.wf-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; color: #242724; font-size: 13px; }
.wf-label { flex: 0 0 auto; min-width: 68px; color: #68716b; }
.wf-value { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; }
.wf-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 2px; }
.citation-list { margin-top: 6px; }
.citation-item { margin-bottom: 8px; padding: 6px 8px; border-left: 2px solid #cbd3ce; background: #fafcfa; }
.ca-tech-details { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #e1e7e2; }
.ca-tech-details summary { color: #68716b; font-size: 13px; line-height: 1.6; cursor: pointer; user-select: none; }
.tech-kv-grid { margin-top: 6px; }
.tech-json-title { margin: 10px 0 2px; color: #4f5a52; font-size: 13px; }
.det-json { max-height: 240px; margin: 4px 0 8px; padding: 10px; overflow: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
