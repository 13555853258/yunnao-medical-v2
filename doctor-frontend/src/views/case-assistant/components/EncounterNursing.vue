<template>
  <div>
    <div class="ca-hint">
      护理任务创建后直接为“已派遣”，确认后直接为“已完成”，没有接单或执行中的中间状态。
      来源与任务上的“演示数据”标记必须保留展示：演示来源不代表真实人员或设备已经执行。
    </div>

    <div class="ca-toolbar">
      <el-button type="primary" :disabled="!canCreateTask || taskCreating" @click="openTaskDialog">新建护理任务</el-button>
      <el-button plain :disabled="isArchived || sourceCreating" @click="openSourceDialog">新建护理执行来源</el-button>
      <el-button :loading="tasksLoading" @click="refreshAll">刷新</el-button>
      <span class="ca-toolbar-label">任务状态</span>
      <el-select v-model="taskStatus" clearable placeholder="全部状态" style="width: 150px" @change="searchTasks">
        <el-option v-for="(label, value) in CARE_TASK_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
    </div>
    <div v-if="isArchived" class="ca-warn">
      住院病案已归档，护理执行来源与护理任务只读，不能新建或编辑来源，也不能确认任务完成。
    </div>
    <div v-else-if="!canCreateTask" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，不能再派发新的护理任务；已有任务仍可查看。
    </div>
    <div v-if="sourceError" class="ca-error" role="alert">{{ sourceError }}</div>

    <div class="ca-section-title">护理执行来源（{{ sources.length }}）</div>
    <div v-if="sources.length === 0" class="ca-meta" style="margin-bottom: 12px">该病区暂无护理执行来源；新建任务前需要先创建来源。</div>
    <div v-else class="source-list">
      <div v-for="source in sources" :key="source.source_id" class="source-item">
        <strong>{{ source.name }}</strong>
        <span class="ca-chip">{{ labelOf(CARE_SOURCE_TYPE_LABELS, source.source_type) }}</span>
        <span v-if="source.demo" class="ca-demo">演示数据</span>
        <span :class="source.enabled ? 'ca-meta' : 'ca-chip'">{{ source.enabled ? '已启用' : '已停用' }}</span>
        <span class="ca-meta">任务类别：{{ (source.task_categories || []).map((item) => labelOf(CARE_TASK_KIND_LABELS, item)).join('、') || '—' }}</span>
        <span class="ca-mono ca-meta">{{ source.source_id }}</span>
        <el-button size="small" text type="primary" style="margin-left: auto" :disabled="isArchived" @click="openSourceEdit(source)">编辑 / 启停</el-button>
      </div>
    </div>

    <div class="ca-section-title">护理任务</div>
    <div v-if="taskError" class="ca-error" role="alert">{{ taskError }}</div>
    <el-table v-loading="tasksLoading" :data="tasks" empty-text="暂无护理任务">
      <el-table-column label="任务名称" min-width="170">
        <template #default="{ row }">
          <div>{{ row.task_name }}</div>
          <div class="ca-meta ca-mono">{{ row.task_id }}</div>
        </template>
      </el-table-column>
      <el-table-column label="类型 / 优先级" min-width="120">
        <template #default="{ row }">
          <div>{{ labelOf(CARE_TASK_KIND_LABELS, row.task_kind) || '—' }}</div>
          <el-tag size="small" effect="plain" :type="CARE_PRIORITY_TONES[row.priority] || 'info'" style="margin-top: 3px">
            {{ labelOf(CARE_PRIORITY_LABELS, row.priority) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="要求" min-width="170">
        <template #default="{ row }"><span class="ca-pre">{{ row.requirements || '—' }}</span></template>
      </el-table-column>
      <el-table-column label="执行来源" min-width="160">
        <template #default="{ row }">
          <div>{{ row.source_name || '—' }}</div>
          <div class="ca-meta">
            {{ labelOf(CARE_SOURCE_TYPE_LABELS, row.source_type) }}
            <span v-if="row.demo" class="ca-demo" style="margin-left: 4px">演示数据</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="95">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="row.status === 'COMPLETED' ? 'success' : 'warning'">
            {{ labelOf(CARE_TASK_STATUS_LABELS, row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="期限 / 完成" min-width="160">
        <template #default="{ row }">
          <div>期限 {{ formatDateTime(row.due_at_ms) }}</div>
          <div v-if="row.status === 'COMPLETED'" class="ca-meta">
            完成 {{ formatDateTime(row.completed_at_ms) }} · {{ row.completed_by || '—' }}
          </div>
          <div v-else class="ca-meta">派遣 {{ formatDateTime(row.dispatched_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="120" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'DISPATCHED'"
            size="small"
            type="primary"
            :loading="confirmingId === row.task_id"
            :disabled="isArchived || (!!confirmingId && confirmingId !== row.task_id)"
            @click="confirmTask(row)"
          >确认完成</el-button>
          <span v-else class="ca-meta">已完成</span>
        </template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="tasks.length" :loading="tasksLoading" />

    <el-dialog v-model="sourceVisible" title="新建护理执行来源" width="540px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">来源隶属于当前病区。若为演示用途，请勾选“标记为演示数据”。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="来源名称（必填）" required>
          <el-input v-model="sourceForm.name" maxlength="128" placeholder="例如 病区模拟护士站" :disabled="sourceCreating" />
        </el-form-item>
        <el-form-item label="来源类型（必填）" required>
          <el-select v-model="sourceForm.source_type" style="width: 100%" :disabled="sourceCreating">
            <el-option v-for="(label, value) in CARE_SOURCE_TYPE_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="任务类别（必填，每行或逗号分隔）" required>
          <el-input v-model="sourceForm.task_categories" type="textarea" :rows="2" placeholder="例如 生命体征测量、用药护理；演示来源可使用 VITAL_SIGNS、NURSING_OBSERVATION 等类别" :disabled="sourceCreating" />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="sourceForm.enabled" :disabled="sourceCreating">启用该来源</el-checkbox>
          <el-checkbox v-model="sourceForm.demo" style="margin-left: 16px" :disabled="sourceCreating">标记为演示数据（demo）</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="sourceCreating" @click="sourceVisible = false">取消</el-button>
        <el-button type="primary" :loading="sourceCreating" @click="submitSource">创建来源</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="sourceEditVisible" title="编辑护理执行来源" width="520px" :close-on-click-modal="false">
      <div class="ca-dialog-tip">可以修改来源名称、任务类别或启停状态；来源上的演示数据标记不可修改。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="来源名称（必填）" required>
          <el-input v-model="sourceEditForm.name" maxlength="128" :disabled="sourceEditing" />
        </el-form-item>
        <el-form-item label="任务类别（必填，每行或逗号分隔）" required>
          <el-input v-model="sourceEditForm.task_categories" type="textarea" :rows="2" :disabled="sourceEditing" />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="sourceEditForm.enabled" :disabled="sourceEditing">启用该来源</el-checkbox>
        </el-form-item>
        <el-form-item label="修改原因（必填）" required>
          <el-input v-model="sourceEditForm.reason" maxlength="500" placeholder="例如 暂停该模拟来源" :disabled="sourceEditing" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="sourceEditing" @click="sourceEditVisible = false">取消</el-button>
        <el-button type="primary" :loading="sourceEditing" @click="submitSourceEdit">保存修改</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="taskVisible" title="新建护理任务" width="600px" :close-on-click-modal="false">
      <div v-if="enabledSources.length === 0" class="ca-dialog-warn">
        当前病区没有启用中的护理执行来源，请先创建来源后再派发任务。
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="执行来源（必填）" required>
          <el-select v-model="taskForm.source_id" placeholder="请选择护理执行来源" style="width: 100%" :disabled="taskCreating" @change="onTaskSourceChange">
            <el-option
              v-for="source in enabledSources"
              :key="source.source_id"
              :label="`${source.name} · ${labelOf(CARE_SOURCE_TYPE_LABELS, source.source_type)}${source.demo ? ' · 演示数据' : ''}`"
              :value="source.source_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="护理任务名称（必填）" required>
          <el-input v-model="taskForm.task_name" maxlength="128" placeholder="例如 测量体温、脉搏、呼吸、血压" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="任务类型（必填，来自所选来源允许的类别）" required>
          <el-select v-model="taskForm.task_kind" filterable placeholder="请先选择执行来源" style="width: 100%" :disabled="taskCreating || !taskForm.source_id || taskKindOptions.length === 0">
            <el-option v-for="item in taskKindOptions" :key="item" :label="`${labelOf(CARE_TASK_KIND_LABELS, item)}（${item}）`" :value="item" />
          </el-select>
          <div v-if="taskForm.source_id && taskKindOptions.length === 0" class="ca-meta" style="margin-top: 4px">
            所选来源没有配置任务类别，请先编辑来源补充类别。
          </div>
        </el-form-item>
        <el-form-item label="优先级（必填）" required>
          <el-select v-model="taskForm.priority" style="width: 100%" :disabled="taskCreating">
            <el-option v-for="(label, value) in CARE_PRIORITY_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
        </el-form-item>
        <el-form-item label="完成期限（必填）" required>
          <el-date-picker v-model="taskForm.due_at" type="datetime" placeholder="选择期限" style="width: 100%" :disabled="taskCreating" />
        </el-form-item>
        <el-form-item label="护理要求（可选，最多 2000 字）">
          <el-input v-model="taskForm.requirements" type="textarea" :rows="3" maxlength="2000" :disabled="taskCreating" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="taskCreating" @click="taskVisible = false">取消</el-button>
        <el-button type="primary" :loading="taskCreating" :disabled="enabledSources.length === 0 || taskKindOptions.length === 0" @click="submitTask">派发任务</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  confirmCareTask,
  createCareSource,
  createCareTask,
  listCareSources,
  listCareTasks,
  updateCareSource
} from '@/api/caseAssistant'
import {
  ACTIVE_ENCOUNTER_STATUSES,
  CARE_PRIORITY_LABELS,
  CARE_PRIORITY_TONES,
  CARE_SOURCE_TYPE_LABELS,
  CARE_TASK_KIND_LABELS,
  CARE_TASK_STATUS_LABELS,
  ENCOUNTER_STATUS_LABELS,
  formatDateTime,
  joinListInput,
  labelOf,
  splitListInput,
  toEpochMs
} from '@/utils/caseAssistant'
import CaPager from './CaPager.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const sources = ref([])
const tasks = ref([])
const tasksLoading = ref(false)
const sourceError = ref('')
const taskError = ref('')
const taskStatus = ref('')
const page = ref(1)
const limit = ref(20)
const confirmingId = ref('')

const sourceVisible = ref(false)
const sourceCreating = ref(false)
const sourceForm = reactive({ name: '', source_type: 'SIM_NURSE', task_categories: '', enabled: true, demo: false })

const sourceEditVisible = ref(false)
const sourceEditing = ref(false)
const sourceEditTarget = ref(null)
const sourceEditForm = reactive({ name: '', task_categories: '', enabled: true, reason: '' })

const taskVisible = ref(false)
const taskCreating = ref(false)
const taskForm = reactive({ source_id: '', task_name: '', task_kind: '生命体征测量', priority: 'NORMAL', due_at: null, requirements: '' })

const enabledSources = computed(() => sources.value.filter((source) => source.enabled !== false))
const isArchived = computed(() => props.encounter?.status === 'ARCHIVED')
const canCreateTask = computed(() => ACTIVE_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const selectedTaskSource = computed(() =>
  enabledSources.value.find((source) => source.source_id === taskForm.source_id) || null
)
const taskKindOptions = computed(() => {
  const categories = selectedTaskSource.value?.task_categories
  return Array.isArray(categories) ? categories.filter(Boolean) : []
})

let sourcesSeq = 0
async function loadSources() {
  const seq = ++sourcesSeq
  try {
    const data = await listCareSources({
      ward_id: props.encounter.ward_id,
      include_disabled: true,
      limit: 100,
      offset: 0
    })
    if (seq !== sourcesSeq) return
    sources.value = Array.isArray(data?.sources) ? data.sources : []
    sourceError.value = ''
  } catch (failure) {
    if (seq !== sourcesSeq) return
    sourceError.value = failure?.message || '加载护理执行来源失败'
  }
}

let tasksSeq = 0
async function loadTasks() {
  const seq = ++tasksSeq
  const encounterNo = props.encounter.encounter_no
  const limitValue = limit.value
  const offset = (page.value - 1) * limitValue
  tasksLoading.value = true
  taskError.value = ''
  try {
    const data = await listCareTasks({
      encounter_no: encounterNo,
      status: taskStatus.value || undefined,
      limit: limitValue,
      offset
    })
    if (seq !== tasksSeq) return
    tasks.value = Array.isArray(data?.tasks) ? data.tasks : []
  } catch (failure) {
    if (seq !== tasksSeq) return
    taskError.value = failure?.message || '加载护理任务失败'
  } finally {
    if (seq === tasksSeq) tasksLoading.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadSources(), loadTasks()])
}

function searchTasks() {
  if (page.value === 1) loadTasks()
  else page.value = 1
}

function openSourceDialog() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能新建护理执行来源')
    return
  }
  sourceForm.name = ''
  sourceForm.source_type = 'SIM_NURSE'
  sourceForm.task_categories = ''
  sourceForm.enabled = true
  sourceForm.demo = false
  sourceVisible.value = true
}

async function submitSource() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能新建护理执行来源')
    return
  }
  if (sourceCreating.value) return
  const name = sourceForm.name.trim()
  const categories = splitListInput(sourceForm.task_categories)
  if (!name) {
    ElMessage.warning('请填写来源名称')
    return
  }
  if (categories.length === 0) {
    ElMessage.warning('请至少填写一个任务类别')
    return
  }
  sourceCreating.value = true
  try {
    await createCareSource({
      name,
      source_type: sourceForm.source_type,
      ward_id: props.encounter.ward_id,
      task_categories: categories,
      enabled: sourceForm.enabled,
      demo: sourceForm.demo
    })
    ElMessage.success('护理执行来源已创建')
    sourceVisible.value = false
    await loadSources()
  } catch (failure) {
    ElMessage.error(failure?.message || '创建护理执行来源失败')
  } finally {
    sourceCreating.value = false
  }
}

function openSourceEdit(source) {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能编辑或启停护理执行来源')
    return
  }
  sourceEditTarget.value = source
  sourceEditForm.name = source.name || ''
  sourceEditForm.task_categories = joinListInput(source.task_categories || [])
  sourceEditForm.enabled = source.enabled !== false
  sourceEditForm.reason = ''
  sourceEditVisible.value = true
}

async function submitSourceEdit() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能编辑或启停护理执行来源')
    return
  }
  if (sourceEditing.value || !sourceEditTarget.value) return
  const name = sourceEditForm.name.trim()
  const categories = splitListInput(sourceEditForm.task_categories)
  if (!name) {
    ElMessage.warning('请填写来源名称')
    return
  }
  if (categories.length === 0) {
    ElMessage.warning('请至少填写一个任务类别')
    return
  }
  if (!sourceEditForm.reason.trim()) {
    ElMessage.warning('请填写修改原因')
    return
  }
  sourceEditing.value = true
  try {
    const data = await updateCareSource(sourceEditTarget.value.source_id, {
      name,
      task_categories: categories,
      enabled: sourceEditForm.enabled,
      reason: sourceEditForm.reason.trim()
    })
    const updated = data?.source
    if (updated) {
      sources.value = sources.value.map((item) =>
        item.source_id === updated.source_id ? { ...item, ...updated } : item
      )
    } else {
      await loadSources()
    }
    sourceEditVisible.value = false
    ElMessage.success('护理执行来源已更新')
  } catch (failure) {
    ElMessage.error(failure?.message || '更新护理执行来源失败')
    if (failure?.code === 40901) await loadSources()
  } finally {
    sourceEditing.value = false
  }
}

function onTaskSourceChange() {
  taskForm.task_kind = taskKindOptions.value[0] || ''
}

function openTaskDialog() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能派发新的护理任务')
    return
  }
  if (!canCreateTask.value) {
    ElMessage.warning('当前住院状态不能派发新的护理任务')
    return
  }
  taskForm.source_id = enabledSources.value[0]?.source_id || ''
  taskForm.task_name = ''
  taskForm.task_kind = ''
  taskForm.priority = 'NORMAL'
  taskForm.due_at = new Date(Date.now() + 60 * 60 * 1000)
  taskForm.requirements = ''
  onTaskSourceChange()
  taskVisible.value = true
}

async function submitTask() {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能派发新的护理任务')
    return
  }
  if (taskCreating.value) return
  if (!canCreateTask.value) {
    ElMessage.warning('当前住院状态不能派发新的护理任务')
    return
  }
  if (!taskForm.source_id) {
    ElMessage.warning('请选择护理执行来源')
    return
  }
  if (!taskForm.task_name.trim()) {
    ElMessage.warning('请填写护理任务名称')
    return
  }
  if (!taskForm.task_kind.trim()) {
    ElMessage.warning('请选择任务类型')
    return
  }
  if (!taskKindOptions.value.includes(taskForm.task_kind)) {
    ElMessage.warning('所选护理来源不支持该任务类型，请从来源允许的任务类别中选择')
    return
  }
  const dueMs = toEpochMs(taskForm.due_at)
  if (!dueMs) {
    ElMessage.warning('请选择完成期限')
    return
  }
  taskCreating.value = true
  taskError.value = ''
  try {
    await createCareTask({
      encounter_no: props.encounter.encounter_no,
      task_name: taskForm.task_name.trim(),
      requirements: taskForm.requirements.trim() || undefined,
      task_kind: taskForm.task_kind.trim(),
      priority: taskForm.priority,
      due_at_ms: dueMs,
      source_id: taskForm.source_id
    })
    ElMessage.success('护理任务已派发')
    taskVisible.value = false
    await loadTasks()
  } catch (failure) {
    taskError.value = failure?.message || '创建护理任务失败'
    ElMessage.error(taskError.value)
  } finally {
    taskCreating.value = false
  }
}

async function confirmTask(task) {
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能确认护理任务完成')
    return
  }
  if (confirmingId.value) return
  try {
    await ElMessageBox.confirm(
      `确认护理任务“${task.task_name}”已完成吗？确认后状态将变为已完成。`,
      '确认护理任务完成',
      {
        type: 'warning',
        confirmButtonText: '确认完成',
        cancelButtonText: '取消',
        customClass: 'pumch-workbench-overlay ca-overlay'
      }
    )
  } catch {
    return
  }
  if (isArchived.value) {
    ElMessage.warning('住院病案已归档，不能确认护理任务完成')
    return
  }
  if (confirmingId.value) return
  confirmingId.value = task.task_id
  try {
    const data = await confirmCareTask(task.task_id)
    const updated = data?.task
    if (updated) {
      tasks.value = tasks.value.map((item) => item.task_id === updated.task_id ? { ...item, ...updated } : item)
    } else {
      await loadTasks()
    }
    ElMessage.success('护理任务已完成')
  } catch (failure) {
    ElMessage.error(failure?.message || '确认护理任务完成失败')
  } finally {
    confirmingId.value = ''
  }
}

watch(page, () => loadTasks())
watch(limit, () => {
  if (page.value === 1) loadTasks()
  else page.value = 1
})

onMounted(refreshAll)
</script>

<style scoped>
.source-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
.source-item { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 13px; }
</style>
