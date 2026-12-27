<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>病历助手智能体任务</h1>
        <p>查看当前医生可用的智能体能力，创建一次性任务并跟踪执行。任务结果始终为候选内容或未确认草稿，不替代医生签署与住院核心流程。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="capLoading || tasksLoading" @click="refreshAll">刷新</el-button>
        <el-button type="primary" @click="createVisible = true">创建智能体任务</el-button>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-card-head">
        <div>
          <h3>医生可见能力目录</h3>
          <p>仅当能力 enabled=true 时才允许创建对应任务；能力不可用时展示服务端原因，不绕过限制。</p>
        </div>
      </div>
      <div v-if="capError" class="ca-error" role="alert">
        {{ capError }}
        <el-button size="small" text type="primary" @click="loadCapabilities">重试</el-button>
      </div>
      <div v-if="capLoading && capabilities.length === 0" class="ca-empty">正在加载能力目录…</div>
      <div v-else-if="capabilities.length === 0 && !capError" class="ca-empty">当前账号没有可见的智能体能力。</div>
      <div v-else class="cap-grid">
        <div v-for="cap in sortedCapabilities" :key="`${cap.capability_id}-${cap.capability_version}`" class="cap-card">
          <div class="cap-head">
            <strong>{{ cap.display_name || cap.capability_id }}</strong>
            <el-tag size="small" effect="plain" :type="cap.enabled ? 'success' : 'info'">
              {{ cap.enabled ? '已启用' : '不可用' }}
            </el-tag>
          </div>
          <div class="ca-meta">
            <span class="ca-mono">{{ cap.capability_id }}</span> · v{{ cap.capability_version }} ·
            风险 {{ cap.risk_level || '—' }}
          </div>
          <div class="ca-meta">{{ cap.description || '无描述' }}</div>
          <div v-if="!cap.enabled" class="ca-warn-text" style="margin-top: 4px">
            不可用原因：{{ cap.unavailable_reason || '服务端未启用' }}
          </div>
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
        <span class="ca-meta">任务按本人身份隔离；列表不返回 total，可继续尝试下一页直至空页。</span>
      </div>
      <div v-if="tasksError" class="ca-error" role="alert">{{ tasksError }}</div>
      <el-table v-loading="tasksLoading" :data="tasks" empty-text="暂无智能体任务">
        <el-table-column label="任务 / 类型" min-width="230">
          <template #default="{ row }">
            <div>{{ labelOf(AGENT_TASK_KIND_LABELS, row.task_kind) }}</div>
            <div class="ca-meta"><span class="ca-mono">{{ row.task_id }}</span> · {{ row.task_kind }}</div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="150">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="AGENT_TASK_STATE_TONES[row.state] || 'info'">
              {{ labelOf(AGENT_TASK_STATE_LABELS, row.state) }}
            </el-tag>
            <div class="ca-meta" style="margin-top: 4px">
              v{{ row.version }} · 结果 {{ row.result_status || '—' }}
              <span v-if="row.stop_requested"> · 已请求停止</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="目标 / 绑定" min-width="260">
          <template #default="{ row }">
            <div class="ca-pre">{{ row.goal }}</div>
            <div class="ca-meta">
              患者 <span class="ca-mono">{{ row.patient_id || '—' }}</span> ·
              住院 <span class="ca-mono">{{ row.encounter_no || '—' }}</span>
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
      @created="handleCreated"
    />

    <el-dialog v-model="detailVisible" title="智能体任务详情" width="760px" :close-on-click-modal="false">
      <template v-if="detailTask">
        <div class="det-head">
          <el-tag effect="plain" :type="AGENT_TASK_STATE_TONES[detailTask.state] || 'info'">
            {{ labelOf(AGENT_TASK_STATE_LABELS, detailTask.state) }}
          </el-tag>
          <span class="ca-meta">
            <span class="ca-mono">{{ detailTask.task_id }}</span> · v{{ detailTask.version }} ·
            {{ labelOf(AGENT_TASK_KIND_LABELS, detailTask.task_kind) }}
          </span>
          <el-button size="small" :loading="detailLoading" @click="refreshDetail">刷新</el-button>
        </div>
        <div v-if="detailError" class="ca-dialog-error" role="alert">{{ detailError }}</div>
        <div v-if="detailTask.stop_requested" class="ca-warn">已请求停止：尚未开始的步骤会被取消，已经开始的权威调用会完成并保留事实。</div>
        <div class="ca-kv-grid" style="margin-top: 10px">
          <div class="ca-kv ca-kv-full">
            <span class="ca-kv-label">任务目标</span>
            <div class="ca-kv-value ca-pre">{{ detailTask.goal }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">绑定患者 / 住院周期</span>
            <div class="ca-kv-value">
              <span class="ca-mono">{{ detailTask.patient_id || '—' }}</span> /
              <span class="ca-mono">{{ detailTask.encounter_no || '—' }}</span>
            </div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">方案哈希</span>
            <div class="ca-kv-value ca-mono">{{ detailTask.plan_hash || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">结果状态</span>
            <div class="ca-kv-value">{{ detailTask.result_status || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">错误码</span>
            <div class="ca-kv-value ca-mono">{{ detailTask.error_code || '—' }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">创建 / 更新</span>
            <div class="ca-kv-value">{{ formatDateTime(detailTask.created_at_ms) }} / {{ formatDateTime(detailTask.updated_at_ms) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">发起身份</span>
            <div class="ca-kv-value ca-mono">{{ detailTask.actor_role }} · {{ detailTask.actor_id }}</div>
          </div>
        </div>

        <div v-if="detailTask.state === 'WAITING_REVIEW' || detailTask.state === 'WAITING_HUMAN'" class="ca-warn" style="margin-top: 10px">
          任务正在等待独立审核或真人确认，前端不能绕过。请勿重复创建同一任务；如属于固定 L3 医嘱方案，须由具备资格的医生按服务端方案哈希与证据哈希完成确认。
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

        <div class="ca-section-title">结果内容（result_json，候选/权威结果均以 result_status 为准）</div>
        <pre class="det-json">{{ prettyJson(detailTask.result_json) }}</pre>
        <div class="ca-section-title">执行步骤（steps_json）</div>
        <pre class="det-json">{{ prettyJson(detailTask.steps_json) }}</pre>
      </template>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="controlVisible" :title="controlAction === 'STOP' ? '停止智能体任务' : '人工接管任务'" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">
        {{ controlAction === 'STOP'
          ? '停止后不会开始新的动作；已经开始的权威调用允许完成并保留事实。'
          : '接管后任务转为 HUMAN_TAKEOVER，后续请按人工流程处理，不能继续由智能体执行。' }}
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
  AGENT_TASK_KIND_LABELS,
  AGENT_TASK_STATE_LABELS,
  AGENT_TASK_STATE_TONES,
  AGENT_TERMINAL_STATES,
  formatDateTime,
  labelOf,
  prettyJsonText
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import AssistantTaskCreateDialog from './components/AssistantTaskCreateDialog.vue'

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

let tasksSeq = 0
async function loadTasks() {
  const seq = ++tasksSeq
  tasksLoading.value = true
  tasksError.value = ''
  try {
    const data = await listAgentTasks({
      state: stateFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== tasksSeq) return
    tasks.value = Array.isArray(data?.tasks) ? data.tasks : []
  } catch (failure) {
    if (seq !== tasksSeq) return
    tasks.value = []
    tasksError.value = failure?.message || '加载智能体任务失败'
  } finally {
    if (seq === tasksSeq) tasksLoading.value = false
  }
}

function search() {
  if (page.value === 1) loadTasks()
  else page.value = 1
}

async function refreshAll() {
  await Promise.all([loadCapabilities(), loadTasks()])
}

function upsertTask(task) {
  if (!task?.task_id) return
  const index = tasks.value.findIndex((item) => item.task_id === task.task_id)
  if (index >= 0) {
    const next = [...tasks.value]
    next[index] = { ...next[index], ...task }
    tasks.value = next
  }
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
    if (!data?.task) throw new Error('服务端未返回任务详情')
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
  upsertTask(task)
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
  stopDetailPoll()
  capSeq += 1
  tasksSeq += 1
  detailSeq += 1
})
</script>

<style scoped>
.cap-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.cap-card { padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.cap-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.det-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.det-actions { display: flex; gap: 8px; margin-top: 12px; }
.det-json { max-height: 240px; margin: 4px 0 8px; padding: 10px; overflow: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
@media (max-width: 720px) {
  .cap-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
