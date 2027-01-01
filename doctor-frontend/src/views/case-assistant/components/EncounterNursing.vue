<template>
  <div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="!canOperate" @click="openCreate">新建护理任务</el-button>
      <el-button :loading="tasksLoading" @click="loadTasks">刷新</el-button>
      <span class="ca-toolbar-label">任务状态</span>
      <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 160px" @change="searchTasks">
        <el-option v-for="(label, value) in NURSING_TASK_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <span class="ca-meta">当前显示 {{ tasks.length }} 条。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="护理任务说明" text="护理任务由医生创建后进入真实护士站执行队列，执行、完成、核对与异常结果由护士记录；医生可以创建、查询和改派任务，不能代替护士直接“确认完成”。" />
    </div>

    <div v-if="isClosed" class="ca-warn">
      当前住院记录已处于终末或归档状态，护理任务只读，不能新建或改派。
    </div>
    <div v-else-if="!canOperate" class="ca-warn">
      当前住院状态为“{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}”，仅可查看护理任务，不能新建或改派（仅已入院/在院状态可派发）。
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="tasksLoading" :data="tasks" empty-text="暂无护理任务">
      <el-table-column label="任务" min-width="200">
        <template #default="{ row }">
          <div>{{ row.title }}</div>
          <div class="ca-meta">
            任务编号 <span class="ca-mono">{{ row.task_id }}</span> ·
            {{ labelOf(DOCTOR_TASK_TYPE_LABELS, row.task_type) }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 优先级" min-width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="NURSING_TASK_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(NURSING_TASK_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            {{ labelOf(PRIORITY_LABELS, row.priority) }} · v{{ row.version }}
            <span v-if="row.demo" class="ca-demo" style="margin-left: 4px">演示数据</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="要求 / 来源" min-width="190">
        <template #default="{ row }">
          <div class="ca-pre">{{ row.requirements || '—' }}</div>
          <div class="ca-meta">
            来源：{{ nursingTaskSourceLabel(row.source_type) }}
            <template v-if="row.source_id"> · 来源编号 <span class="ca-mono">{{ row.source_id }}</span></template>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="执行人员" min-width="160">
        <template #default="{ row }">
          <div>负责人工号：<span class="ca-mono">{{ row.assigned_staff_id || '待分派' }}</span></div>
          <div v-if="row.primary_staff_id || row.checker_staff_id" class="ca-meta">
            执行人工号 <span class="ca-mono">{{ row.primary_staff_id || '—' }}</span>
            · 核对人工号 <span class="ca-mono">{{ row.checker_staff_id || '—' }}</span>
          </div>
          <div v-if="row.double_check_required" class="ca-meta">需要双人核对</div>
        </template>
      </el-table-column>
      <el-table-column label="计划 / 期限" min-width="175">
        <template #default="{ row }">
          <div>计划 {{ formatDateTime(row.planned_at_ms) }}</div>
          <div class="ca-meta">期限 {{ formatDateTime(row.due_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="执行结果" min-width="190">
        <template #default="{ row }">
          <template v-if="row.completed_at_ms || row.result_json">
            <div>{{ formatDateTime(row.completed_at_ms) }}</div>
            <div class="ca-meta">
              {{ resultSummary(row) }}
              <el-tag v-if="row.abnormal" size="small" type="danger" effect="plain" style="margin-left: 4px">异常</el-tag>
            </div>
          </template>
          <span v-else class="ca-meta">尚未执行完成</span>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="95" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="canOperate && ['PENDING', 'IN_PROGRESS'].includes(row.status)"
            size="small"
            type="primary"
            link
            @click="openAssign(row)"
          >改派</el-button>
          <span v-else class="ca-meta">—</span>
        </template>
      </el-table-column>
    </el-table>

    <CaPager v-model:page="page" v-model:limit="limit" :count="tasks.length" :loading="tasksLoading" may-have-more />

    <EncounterNursingTaskDialog
      v-model="taskVisible"
      :encounter="encounter"
      :disabled="isClosed || !canOperate"
      @created="loadTasks"
    />
    <EncounterNursingAssignDialog
      v-model="assignVisible"
      :task="assignTarget"
      :disabled="isClosed || !canOperate"
      @updated="onAssigned"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { listDoctorNursingTasks } from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  DOCTOR_TASK_TYPE_LABELS,
  ENCOUNTER_STATUS_LABELS,
  NURSING_TASK_STATUS_LABELS,
  NURSING_TASK_STATUS_TONES,
  PRIORITY_LABELS,
  formatDateTime,
  labelOf,
  parseJsonObject
} from '@/utils/caseAssistant'
import { nursingTaskSourceLabel } from '@/utils/encounterLabels'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'
import EncounterNursingTaskDialog from './EncounterNursingTaskDialog.vue'
import EncounterNursingAssignDialog from './EncounterNursingAssignDialog.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const tasks = ref([])
const tasksLoading = ref(false)
const error = ref('')
const statusFilter = ref('')
const page = ref(1)
const limit = ref(20)
const taskVisible = ref(false)
const assignVisible = ref(false)
const assignTarget = ref(null)

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
// 后端 CreateNursingTask 仅允许 IN_HOSPITAL / ADMITTED；已出院、归档及其他关闭状态只读。
const canOperate = computed(() => ['ADMITTED', 'IN_HOSPITAL'].includes(props.encounter?.status))

let tasksSeq = 0
async function loadTasks() {
  const seq = ++tasksSeq
  const encounterNo = props.encounter.encounter_no
  tasksLoading.value = true
  error.value = ''
  try {
    const data = await listDoctorNursingTasks({
      encounter_no: encounterNo,
      status: statusFilter.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== tasksSeq) return
    tasks.value = Array.isArray(data?.tasks) ? data.tasks : []
  } catch (failure) {
    if (seq !== tasksSeq) return
    tasks.value = []
    error.value = failure?.message || '加载护理任务失败'
  } finally {
    if (seq === tasksSeq) tasksLoading.value = false
  }
}

function searchTasks() {
  if (page.value === 1) loadTasks()
  else page.value = 1
}

function openCreate() {
  if (isClosed.value) {
    ElMessage.warning('住院记录已归档或终止，不能派发新的护理任务')
    return
  }
  if (!canOperate.value) {
    ElMessage.warning('当前住院状态不能派发新的护理任务')
    return
  }
  taskVisible.value = true
}

function openAssign(task) {
  if (!canOperate.value) {
    ElMessage.warning('当前住院状态不能改派护理任务')
    return
  }
  assignTarget.value = task
  assignVisible.value = true
}

async function onAssigned(updated) {
  if (updated?.task_id) {
    tasks.value = tasks.value.map((item) =>
      item.task_id === updated.task_id ? { ...item, ...updated } : item
    )
  }
  await loadTasks()
}

function resultSummary(row) {
  const data = parseJsonObject(row.result_json, {})
  const parts = []
  if (data.summary) parts.push(String(data.summary))
  if (data.outcome) parts.push(`结果 ${data.outcome}`)
  if (data.notes) parts.push(String(data.notes))
  return parts.join(' · ') || (row.result_json ? '已记录执行结果' : '—')
}

watch(page, () => loadTasks())
watch(limit, () => (page.value === 1 ? loadTasks() : (page.value = 1)))

onMounted(loadTasks)
</script>
