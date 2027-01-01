<template>
  <div>
    <div v-if="archiveError" class="ca-error" role="alert">
      {{ archiveError }}
      <el-button size="small" type="primary" link :loading="archiveLoading" @click="loadArchive">重新加载</el-button>
    </div>

    <div v-if="archiveLoading" class="ca-empty">正在查询归档信息…</div>
    <template v-else>
      <div v-if="archive" class="archive-card">
        <div class="archive-head">
          <div class="archive-tags">
            <strong>住院归档</strong>
            <el-tag size="small" effect="plain" :type="archive.status === 'READY' ? 'success' : 'warning'">
              {{ labelOf(ARCHIVE_STATUS_LABELS, archive.status) }}
            </el-tag>
            <span class="ca-chip">快照版本 v{{ archive.snapshot_version }}</span>
          </div>
          <div class="ca-inline-actions">
            <span class="ca-meta">操作人工号 <span class="ca-mono">{{ archive.created_by || '—' }}</span></span>
            <el-button size="small" plain :loading="archiveLoading" @click="loadArchive">刷新归档信息</el-button>
            <CaHelpTip label="归档说明" :text="ARCHIVE_GUIDE_TEXT" />
          </div>
        </div>
        <div class="ca-kv-grid">
          <div class="ca-kv">
            <span class="ca-kv-label">住院号</span>
            <div class="ca-kv-value"><span class="ca-mono">{{ archive.encounter_no || '—' }}</span></div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">病案号</span>
            <div class="ca-kv-value"><span class="ca-mono">{{ archive.case_no || '—' }}</span></div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">归档时间</span>
            <div class="ca-kv-value">{{ formatDateTime(archive.created_at_ms) }}</div>
          </div>
          <div class="ca-kv">
            <span class="ca-kv-label">操作人工号</span>
            <div class="ca-kv-value"><span class="ca-mono">{{ archive.created_by || '—' }}</span></div>
          </div>
        </div>
        <div v-if="archive.status === 'SUPERSEDED'" class="ca-warn" style="margin-top: 10px">
          该归档快照已被更新的快照取代，仅保留为历史记录。
        </div>
        <details v-if="hasArchiveTechInfo" class="ca-tech-details">
          <summary>技术信息（仅供核对）</summary>
          <div class="ca-meta">归档编号 <span class="ca-mono">{{ archive.archive_id || '—' }}</span></div>
          <div class="ca-meta">快照摘要 <span class="ca-mono tech-break">{{ archive.snapshot_hash || '—' }}</span></div>
          <details v-if="archive.manifest_json" class="ca-details">
            <summary>查看归档清单</summary>
            <pre class="ca-mono">{{ prettyJsonText(archive.manifest_json) }}</pre>
          </details>
        </details>
      </div>

      <div v-else-if="!archiveError" class="not-archived-card">
        <template v-if="canArchive">
          <div class="archive-meta-row">
            <span class="ca-meta">该住院记录尚未归档，已办理出院，可完成归档。</span>
            <CaHelpTip label="归档说明" :text="ARCHIVE_GUIDE_TEXT" />
          </div>
          <el-button type="primary" style="margin-top: 10px" :loading="archiving" :disabled="archiving" @click="openArchiveDialog">归档病案</el-button>
        </template>
        <template v-else>
          <div class="archive-meta-row">
            <span class="ca-meta">该住院记录尚未归档（当前状态：{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}）。</span>
            <CaHelpTip label="归档说明" :text="ARCHIVE_GUIDE_TEXT" />
          </div>
          <div class="ca-hint" style="margin: 10px 0 0">
            {{ encounter.status === 'ARCHIVED' ? '请刷新归档信息后再试。' : '请先办理出院并完成必需文书，出院后方可归档。' }}
          </div>
        </template>
      </div>

      <div v-if="archive" class="ca-section-title">归档导出</div>
      <template v-if="archive">
      <div class="ca-toolbar">
        <span class="ca-toolbar-label">导出类型</span>
        <el-select v-model="exportKind" style="width: 200px" :disabled="exportCreating">
          <el-option v-for="(label, value) in EXPORT_KIND_LABELS" :key="value" :label="label" :value="value" />
        </el-select>
        <el-button type="primary" :loading="exportCreating" @click="createExport">创建导出任务</el-button>
        <span class="ca-meta">文件生成完成后即可下载。</span>
      </div>
      <div v-if="exportError" class="ca-error" role="alert">{{ exportError }}</div>
      <el-table :data="exportTasks" empty-text="尚未创建导出任务">
        <el-table-column label="导出任务" min-width="190">
          <template #default="{ row }">
            <div>{{ labelOf(EXPORT_KIND_LABELS, row.export_kind) }}</div>
            <div class="ca-meta">任务编号 <span class="ca-mono">{{ row.task_id }}</span></div>
          </template>
        </el-table-column>
        <el-table-column label="状态" min-width="100">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="EXPORT_STATUS_TONES[row.status] || 'info'">
              {{ labelOf(EXPORT_STATUS_LABELS, row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="文件信息" min-width="220">
          <template #default="{ row }">
            <template v-if="row.status === 'READY'">
              <div>{{ row.file_name || '—' }}</div>
              <div class="ca-meta">{{ formatSize(row.content_size) }}</div>
            </template>
            <span v-else-if="row.status === 'FAILED'" class="ca-meta">生成失败，请稍后重试</span>
            <span v-else class="ca-meta">正在生成，页面将自动查询任务状态…</span>
          </template>
        </el-table-column>
        <el-table-column label="生成信息" min-width="180">
          <template #default="{ row }">
            <div class="ca-meta">创建 {{ formatDateTime(row.created_at_ms) }}</div>
            <div v-if="row.completed_at_ms" class="ca-meta">完成 {{ formatDateTime(row.completed_at_ms) }}</div>
            <details v-if="row.content_hash || row.error_code || row.content_type" class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div v-if="row.content_type" class="ca-meta">文件类型 <span class="ca-mono">{{ row.content_type }}</span></div>
              <div v-if="row.content_hash" class="ca-meta">文件校验值 <span class="ca-mono tech-break">{{ row.content_hash }}</span></div>
              <div v-if="row.error_code" class="ca-meta">错误码 <span class="ca-mono">{{ row.error_code }}</span></div>
            </details>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'READY'"
              size="small"
              type="primary"
              :loading="downloadingId === row.task_id"
              @click="downloadExport(row)"
            >下载文件</el-button>
            <el-button
              v-else-if="row.status === 'PENDING' || row.status === 'PROCESSING'"
              size="small"
              plain
              @click="refreshExport(row.task_id)"
            >刷新状态</el-button>
            <span v-else class="ca-meta">无可用文件</span>
          </template>
        </el-table-column>
      </el-table>
      </template>
    </template>

    <el-dialog v-model="archiveDialogVisible" title="归档病案" width="500px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="归档病案说明" text="归档前核对：已办理出院、必需文书已签署、时限已完成、病案首页已确认、文书检查通过且没有“必须先改”的问题。" />
      </div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitArchive">
        <el-form-item label="归档原因（必填）" required>
          <el-input v-model="archiveReason" maxlength="500" placeholder="例如 患者出院，病案完成归档" :disabled="archiving" />
        </el-form-item>
      </el-form>
      <div v-if="archiveFormError" class="ca-dialog-error" role="alert">{{ archiveFormError }}</div>
      <template #footer>
        <el-button :disabled="archiving" @click="archiveDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="archiving" @click="submitArchive">确认归档</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createArchive,
  createExportTask,
  getArchive,
  getExportContent,
  getExportTask
} from '@/api/caseAssistant'
import {
  ARCHIVE_STATUS_LABELS,
  ENCOUNTER_STATUS_LABELS,
  EXPORT_KIND_LABELS,
  EXPORT_STATUS_LABELS,
  EXPORT_STATUS_TONES,
  downloadBase64File,
  formatDateTime,
  labelOf,
  prettyJsonText
} from '@/utils/caseAssistant'
import { useCaseAssistantStore } from '@/stores/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const ARCHIVE_GUIDE_TEXT = '归档前会核对出院状态、必需文书签署、时限、病案首页确认、当前文书检查及“必须先改”的问题；核对通过后才能完成归档，归档后内容不可修改。'

const props = defineProps({
  encounter: { type: Object, required: true }
})
const emit = defineEmits(['status-changed'])
const store = useCaseAssistantStore()

const archive = ref(null)
const canArchive = computed(() => props.encounter?.status === 'DISCHARGED')
const hasArchiveTechInfo = computed(() =>
  Boolean(archive.value && (archive.value.archive_id || archive.value.snapshot_hash || archive.value.manifest_json))
)
const archiveLoading = ref(false)
const archiveError = ref('')
const archiveDialogVisible = ref(false)
const archiveFormError = ref('')
const archiving = ref(false)
const archiveReason = ref('病案归档')

const exportKind = ref('PDF')
const exportTasks = ref([])
const exportCreating = ref(false)
const exportError = ref('')
const downloadingId = ref('')

const timers = new Map()
const attempts = new Map()
let disposed = false

const EXPORT_PERSIST_FIELDS = [
  'task_id', 'archive_id', 'export_kind', 'status', 'error_code', 'file_name',
  'content_type', 'content_size', 'content_hash', 'created_at_ms', 'completed_at_ms'
]

function exportStorageKey() {
  if (!store.doctorId || !props.encounter?.encounter_no) return ''
  return `case_assistant_export_tasks_v1:${store.doctorId}:${props.encounter.encounter_no}`
}

function persistExportTasks() {
  const key = exportStorageKey()
  if (!key) return
  try {
    const items = exportTasks.value
      .filter((task) => task?.task_id)
      .map((task) => {
        const item = {}
        EXPORT_PERSIST_FIELDS.forEach((field) => {
          if (task[field] !== undefined && task[field] !== null) item[field] = task[field]
        })
        return item
      })
    if (items.length) localStorage.setItem(key, JSON.stringify(items))
    else localStorage.removeItem(key)
  } catch {
    // 本地存储不可用时仅保留当前会话任务
  }
}

function restoreExportTasks() {
  const key = exportStorageKey()
  if (!key) return []
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((item) => item && typeof item.task_id === 'string' && item.task_id)
  } catch {
    return []
  }
}

function resumePersistedPolls() {
  for (const task of exportTasks.value) {
    if (['PENDING', 'PROCESSING'].includes(task.status)) {
      attempts.set(task.task_id, 0)
      scheduleExportPoll(task.task_id)
    }
  }
}

function stopAllExportPolling() {
  timers.forEach((timer) => clearTimeout(timer))
  timers.clear()
  attempts.clear()
}

let identityEpoch = 0

function restoreExportTasksForDoctor() {
  identityEpoch += 1
  stopAllExportPolling()
  exportTasks.value = []
  if (!store.doctorId) return
  exportTasks.value = restoreExportTasks()
  if (exportTasks.value.length === 0) persistExportTasks()
  resumePersistedPolls()
}

function formatSize(size) {
  const num = Number(size)
  if (!Number.isFinite(num) || num <= 0) return '—'
  if (num < 1024) return `${num} B`
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`
  return `${(num / 1024 / 1024).toFixed(2)} MB`
}

let archiveSeq = 0
async function loadArchive() {
  if (!props.encounter?.encounter_no) return
  const seq = ++archiveSeq
  archiveLoading.value = true
  archiveError.value = ''
  try {
    const data = await getArchive(props.encounter.encounter_no)
    if (disposed || seq !== archiveSeq) return
    archive.value = data?.archive || null
  } catch (failure) {
    if (disposed || seq !== archiveSeq) return
    if (failure?.code === 40401) {
      archive.value = null
    } else {
      archive.value = null
      archiveError.value = failure?.message || '加载归档信息失败'
    }
  } finally {
    if (seq === archiveSeq) archiveLoading.value = false
  }
}

function updateExportTask(task) {
  if (!task?.task_id) return
  const index = exportTasks.value.findIndex((item) => item.task_id === task.task_id)
  if (index >= 0) {
    const next = [...exportTasks.value]
    next[index] = { ...next[index], ...task }
    exportTasks.value = next
  } else {
    exportTasks.value = [task, ...exportTasks.value]
  }
  persistExportTasks()
}

function stopExportPoll(taskId) {
  const timer = timers.get(taskId)
  if (timer) clearTimeout(timer)
  timers.delete(taskId)
}

function scheduleExportPoll(taskId) {
  if (disposed || timers.has(taskId)) return
  const count = attempts.get(taskId) || 0
  if (count >= 90) {
    stopExportPoll(taskId)
    ElMessage.info('导出任务仍在处理中，请稍后点击“刷新状态”')
    return
  }
  attempts.set(taskId, count + 1)
  const epoch = identityEpoch
  const timer = setTimeout(async () => {
    timers.delete(taskId)
    try {
      const data = await getExportTask(taskId)
      if (disposed || epoch !== identityEpoch) return
      const task = data?.task
      updateExportTask(task)
      if (task && ['PENDING', 'PROCESSING'].includes(task.status)) {
        scheduleExportPoll(taskId)
      } else {
        stopExportPoll(taskId)
      }
    } catch (failure) {
      if (disposed || epoch !== identityEpoch) return
      stopExportPoll(taskId)
      ElMessage.error(failure?.message || '查询导出任务失败')
    }
  }, 2000)
  timers.set(taskId, timer)
}

async function refreshExport(taskId) {
  const epoch = identityEpoch
  try {
    const data = await getExportTask(taskId)
    if (disposed || epoch !== identityEpoch) return
    updateExportTask(data?.task)
    if (data?.task && ['PENDING', 'PROCESSING'].includes(data.task.status)) {
      attempts.set(taskId, 0)
      scheduleExportPoll(taskId)
    } else {
      stopExportPoll(taskId)
    }
  } catch (failure) {
    if (disposed || epoch !== identityEpoch) return
    ElMessage.error(failure?.message || '刷新导出任务失败')
  }
}

async function createExport() {
  if (exportCreating.value || !archive.value) return
  exportCreating.value = true
  exportError.value = ''
  const epoch = identityEpoch
  try {
    const data = await createExportTask({
      archive_id: archive.value.archive_id,
      export_kind: exportKind.value
    })
    if (disposed || epoch !== identityEpoch) return
    const task = data?.task
    if (!task?.task_id) throw new Error('未获取到导出任务编号，请重试')
    updateExportTask(task)
    ElMessage.success('导出任务已创建')
    if (['PENDING', 'PROCESSING'].includes(task.status)) {
      attempts.set(task.task_id, 0)
      scheduleExportPoll(task.task_id)
    }
  } catch (failure) {
    exportError.value = failure?.message || '创建导出任务失败'
    ElMessage.error(exportError.value)
  } finally {
    exportCreating.value = false
  }
}

async function downloadExport(task) {
  if (downloadingId.value) return
  downloadingId.value = task.task_id
  try {
    const content = await getExportContent(task.task_id)
    if (!content?.file_name || !content?.content) throw new Error('导出内容缺失')
    const result = await downloadBase64File({
      fileName: content.file_name,
      contentType: content.content_type,
      content: content.content,
      contentHash: content.content_hash
    })
    if (!result.downloaded) {
      ElMessage.error('导出文件校验不一致，已阻止下载；请联系管理员或重新生成导出任务')
    } else if (content.content_hash && result.hashVerified === null) {
      ElMessage.warning(`已开始下载 ${content.file_name}，当前环境无法自动校验文件完整性，请核对文件来源`)
    } else {
      ElMessage.success(`已开始下载 ${content.file_name}`)
    }
  } catch (failure) {
    ElMessage.error(failure?.message || '下载导出文件失败')
  } finally {
    downloadingId.value = ''
  }
}

function openArchiveDialog() {
  archiveReason.value = '病案归档'
  archiveFormError.value = ''
  archiveDialogVisible.value = true
}

async function submitArchive() {
  if (archiving.value) return
  const reason = archiveReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写归档原因')
    return
  }
  archiving.value = true
  archiveFormError.value = ''
  try {
    const data = await createArchive(props.encounter.encounter_no, { reason })
    const result = data?.archive
    if (!result) throw new Error('未获取到归档结果，请重试')
    archive.value = result
    archiveError.value = ''
    archiveDialogVisible.value = false
    ElMessage.success(`归档完成，快照版本 v${result.snapshot_version}`)
    emit('status-changed')
  } catch (failure) {
    archiveFormError.value = failure?.message || '归档失败'
    if (failure?.code === 40901 || failure?.code === 40401) {
      loadArchive()
    }
  } finally {
    archiving.value = false
  }
}

watch(
  () => props.encounter?.encounter_no,
  () => {
    archiveSeq += 1
    archive.value = null
    archiveError.value = ''
    archiveFormError.value = ''
    archiveDialogVisible.value = false
    exportError.value = ''
    exportCreating.value = false
    downloadingId.value = ''
    restoreExportTasksForDoctor()
    loadArchive()
  }
)

watch(
  () => store.doctorId,
  () => {
    restoreExportTasksForDoctor()
  }
)

onMounted(() => {
  restoreExportTasksForDoctor()
  loadArchive()
})
onBeforeUnmount(() => {
  disposed = true
  identityEpoch += 1
  stopAllExportPolling()
})
</script>

<style scoped>
.archive-card { margin-bottom: 16px; padding: 14px 16px; border: 1px solid #b9d1be; border-radius: 3px; background: #f7fbf8; }
.archive-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 10px; }
.archive-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.not-archived-card { padding: 16px; border: 1px dashed #cbd3ce; border-radius: 3px; background: #fafcfa; }
.archive-meta-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-details summary { color: #35553d; font-size: 13px; cursor: pointer; }
.ca-details pre { margin: 8px 0 0; padding: 8px; max-height: 200px; overflow: auto; border: 1px solid #e1e7e2; background: #fff; white-space: pre-wrap; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; line-height: 1.7; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
.tech-break { overflow-wrap: anywhere; }
</style>
