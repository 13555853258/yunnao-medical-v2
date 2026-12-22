<template>
  <div class="schedule-page">
    <section class="schedule-panel" aria-labelledby="schedule-title">
      <header class="schedule-heading">
        <h1 id="schedule-title">门诊排班</h1>
        <el-button :disabled="busy !== ''" @click="loadSchedule(true)">刷新排班</el-button>
      </header>

      <div class="control-row">
        <div class="week-controls">
          <el-button :disabled="busy !== ''" @click="selectWeek(addDays(weekStart, -7))">上一周</el-button>
          <label class="field">
            <span>排班周</span>
            <el-date-picker
              :model-value="weekStart"
              type="date"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
              :clearable="false"
              :disabled="busy !== ''"
              @update:model-value="selectWeek"
            />
          </label>
          <el-button :disabled="busy !== ''" @click="selectWeek(addDays(weekStart, 7))">下一周</el-button>
          <strong>{{ weekStart }} 至 {{ weekEnd }}</strong>
        </div>
        <label class="field">
          <span>科室</span>
          <el-select :model-value="department" :disabled="busy !== ''" @change="selectDepartment">
            <el-option label="全部科室" value="" />
            <el-option v-for="name in departments" :key="name" :label="name" :value="name" />
          </el-select>
        </label>
      </div>

      <div v-if="error" class="notice error" role="alert">{{ error }}</div>
      <div v-if="busy" class="notice" role="status">{{ busy }}</div>
      <div v-if="issues.length" class="notice issues" role="status">
        <strong>请核对排班规则</strong>
        <ul><li v-for="issue in issues" :key="issue">{{ issue }}</li></ul>
      </div>

      <div class="control-row schedule-actions">
        <div class="view-controls">
          <el-radio-group v-model="view">
            <el-radio-button value="week">周排班</el-radio-button>
            <el-radio-button value="day">按日期</el-radio-button>
            <el-radio-button value="doctor">按医生</el-radio-button>
          </el-radio-group>
          <el-select v-if="view === 'day'" v-model="selectedDate" aria-label="查看日期">
            <el-option v-for="date in dates" :key="date" :label="dayLabel(date)" :value="date" />
          </el-select>
          <el-select
            v-if="view === 'doctor'"
            v-model="selectedDoctor"
            aria-label="查看医生"
            placeholder="选择医生"
            filterable
          >
            <el-option
              v-for="doctor in visibleDoctors"
              :key="doctor.doctor_id"
              :label="doctor.name"
              :value="doctor.doctor_id"
            />
          </el-select>
        </div>
        <span v-if="current" class="status" :class="{ published: current.status === 'PUBLISHED' }">
          {{ current.status === 'PUBLISHED' ? '已发布' : '草稿' }} · 第 {{ current.revision }} 版
        </span>
      </div>

      <div v-if="groups.length" class="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">科室</th>
              <th scope="col">时段</th>
              <th v-for="date in visibleDates" :key="date" scope="col">
                <button type="button" class="date-link" @click="viewDate(date)">{{ dayLabel(date) }}</button>
              </th>
            </tr>
          </thead>
          <tbody v-for="group in groups" :key="group.department">
            <tr v-for="row in group.rows" :key="row.timeSlot">
              <th v-if="row.timeSlot === 'AM'" scope="rowgroup" rowspan="2">
                <button
                  v-if="!department"
                  type="button"
                  class="doctor-link"
                  :disabled="busy !== ''"
                  @click="selectDepartment(group.department)"
                >{{ group.department }}</button>
                <span v-else>{{ group.department }}</span>
                <small v-if="!department" class="row-status" :class="{ published: group.status === 'PUBLISHED' }">
                  {{ group.status === 'PUBLISHED' ? '已发布' : '草稿' }}
                </small>
              </th>
              <th scope="row">{{ slotLabels[row.timeSlot] }}</th>
              <td v-for="cell in row.cells" :key="cell.date">
                <div
                  v-for="slot in cell.slots"
                  :key="slot.doctor_id"
                  class="slot"
                >
                  <button type="button" class="doctor-link" @click="viewDoctor(slot.doctor_id)">
                    {{ doctorName(slot.doctor_id) }}
                  </button>
                  <span v-if="view !== 'week' || canEdit">{{ slot.capacity }} 个号</span>
                  <el-button
                    v-if="canEdit"
                    link
                    :disabled="busy !== ''"
                    @click="openSlot(slot, cell.date, row.timeSlot)"
                  >编辑</el-button>
                </div>
                <span v-if="!cell.slots.length" class="no-shifts">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!busy && !error" class="schedule-empty">
        {{ view === 'doctor' && schedules.length ? '请选择要查看的医生' : '本周暂无排班' }}
      </p>

      <div v-if="canEdit" class="draft-actions">
        <span v-if="dirty" class="unsaved" role="status">有未保存的调整</span>
        <el-button :disabled="busy !== ''" @click="openSlot(undefined, selectedDate, 'AM')">添加班次</el-button>
        <el-button :disabled="!dirty || busy !== ''" @click="saveDraft">保存草稿</el-button>
        <el-button type="primary" :disabled="dirty || rulesChanged || busy !== ''" @click="confirmPublish">
          发布排班
        </el-button>
      </div>
    </section>

    <section v-if="department && !loadFailed && current?.status !== 'PUBLISHED'" class="schedule-panel" aria-labelledby="rule-title">
      <header class="schedule-heading">
        <h2 id="rule-title">排班规则</h2>
      </header>
      <div class="rule-form">
        <label>
          <span>参与排班的医生</span>
          <el-select
            v-model="candidateIds"
            placeholder="选择医生"
            multiple
            filterable
            :multiple-limit="40"
            :disabled="busy !== ''"
          >
            <el-option
              v-for="doctor in departmentDoctors"
              :key="doctor.doctor_id"
              :label="`${doctor.name}${doctor.title ? ` · ${doctor.title}` : ''}`"
              :value="doctor.doctor_id"
            />
          </el-select>
        </label>
        <label>
          <span>用文字描述排班要求</span>
          <el-input
            v-model="ruleText"
            type="textarea"
            :rows="4"
            :maxlength="2000"
            :disabled="busy !== ''"
            placeholder="例如：周一到周五上午每天至少安排 1 位医生，每场放 12 个号，每人最多排 3 班。"
          />
        </label>
        <div class="rule-actions">
          <el-button type="primary" :disabled="!candidateIds.length || !ruleText.trim() || busy !== ''" @click="generateDraft">
            {{ current ? '重新生成草稿' : '生成排班草稿' }}
          </el-button>
          <el-button v-if="current && rulesChanged" :disabled="busy !== ''" @click="resetRules(current)">
            恢复草稿规则
          </el-button>
        </div>
        <p v-if="current && rulesChanged" class="unsaved">规则已变更，重新生成草稿后可发布。</p>
      </div>
    </section>

    <el-dialog v-model="slotDialog" :title="editingSlot ? '编辑班次' : '添加班次'" width="470px">
      <el-form label-position="top">
        <el-form-item label="出诊医生">
          <el-select v-model="slotForm.doctor_id" filterable placeholder="选择医生">
            <el-option
              v-for="doctor in current?.doctors"
              :key="doctor.doctor_id"
              :label="doctor.name"
              :value="doctor.doctor_id"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="出诊日期">
          <el-select v-model="slotForm.date">
            <el-option v-for="date in dates" :key="date" :label="dayLabel(date)" :value="date" />
          </el-select>
        </el-form-item>
        <el-form-item label="出诊时段">
          <el-radio-group v-model="slotForm.time_slot">
            <el-radio-button value="AM">上午</el-radio-button>
            <el-radio-button value="PM">下午</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="可预约号数">
          <el-input-number v-model="slotForm.capacity" :min="1" :max="10000" :precision="0" />
        </el-form-item>
      </el-form>
      <p v-if="slotError" class="slot-error" role="alert">{{ slotError }}</p>
      <template #footer>
        <div class="slot-actions">
          <el-button v-if="editingSlot" type="danger" plain @click="removeSlot">删除班次</el-button>
          <div>
            <el-button @click="slotDialog = false">取消</el-button>
            <el-button type="primary" @click="applySlot">确认调整</el-button>
          </div>
        </div>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  generateScheduleDraft, getDepartmentSchedule, getScheduleDoctors, getScheduleWeek,
  publishSchedule, saveScheduleDraft,
  type Schedule, type ScheduleDirectoryDoctor, type ScheduleSlot, type TimeSlot,
} from '@/api/scheduling'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'

const slotLabels = { AM: '上午', PM: '下午' }
const timeSlots = ['AM', 'PM'] as const
const weekdayLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

const weekStart = ref(addDays(mondayOf(shanghaiDate()), 7))
const weekEnd = computed(() => addDays(weekStart.value, 6))
const dates = computed(() => weekdayLabels.map((_, index) => addDays(weekStart.value, index)))
const department = ref('')
const directory = ref<ScheduleDirectoryDoctor[]>([])
const schedules = ref<Schedule[]>([])
const current = computed(() => department.value ? schedules.value[0] : undefined)
const departments = computed(() => Array.from(new Set(directory.value.map(doctor => doctor.department))).sort(
  (first, second) => first.localeCompare(second, 'zh-CN'),
))
const departmentDoctors = computed(() => directory.value.filter(doctor => doctor.department === department.value))

const busy = ref('')
const error = ref('')
const issues = ref<string[]>([])
const loadFailed = ref(false)
const candidateIds = ref<string[]>([])
const ruleText = ref('')
const draftSlots = ref<ScheduleSlot[]>([])
const canEdit = computed(() => current.value?.status === 'DRAFT')
const dirty = computed(() => canEdit.value && JSON.stringify(draftSlots.value) !== JSON.stringify(current.value?.slots))
const rulesChanged = computed(() => {
  if (current.value?.status === 'PUBLISHED') return false
  const savedIds = current.value?.doctors.map(doctor => doctor.doctor_id) ?? []
  return ruleText.value.trim() !== (current.value?.rule_text ?? '')
    || savedIds.length !== candidateIds.value.length
    || savedIds.some(id => !candidateIds.value.includes(id))
})

const view = ref<'week' | 'day' | 'doctor'>('week')
const selectedDate = ref(weekStart.value)
const selectedDoctor = ref('')
const visibleDates = computed(() => view.value === 'day' ? [selectedDate.value] : dates.value)
const visibleDoctors = computed(() => Array.from(new Map(
  schedules.value.flatMap(schedule => schedule.doctors).map(doctor => [doctor.doctor_id, doctor] as const),
).values()))
const groups = computed(() => schedules.value
  .filter(schedule => view.value !== 'doctor' || schedule.doctors.some(doctor => doctor.doctor_id === selectedDoctor.value))
  .map(schedule => {
    const slots = canEdit.value ? draftSlots.value : schedule.slots
    const visibleSlots = view.value === 'doctor' ? slots.filter(slot => slot.doctor_id === selectedDoctor.value) : slots
    return {
      department: schedule.department,
      status: schedule.status,
      rows: timeSlots.map(timeSlot => ({
        timeSlot,
        cells: visibleDates.value.map(date => ({
          date,
          slots: visibleSlots.filter(slot => slot.date === date && slot.time_slot === timeSlot),
        })),
      })),
    }
  }))

const slotDialog = ref(false)
const editingSlot = ref('')
const slotError = ref('')
const slotForm = reactive<{ doctor_id: string; date: string; time_slot: TimeSlot; capacity?: number }>(
  { doctor_id: '', date: weekStart.value, time_slot: 'AM', capacity: 10 },
)

function dayLabel(date: string) {
  return `${date.slice(5)} ${weekdayLabels[dates.value.indexOf(date)] || ''}`
}

function doctorName(id: string) {
  return visibleDoctors.value.find(doctor => doctor.doctor_id === id)?.name || id
}

function viewDate(date: string) {
  selectedDate.value = date
  view.value = 'day'
}

function viewDoctor(id: string) {
  selectedDoctor.value = id
  view.value = 'doctor'
}

function resetRules(schedule?: Schedule) {
  candidateIds.value = schedule?.doctors.map(doctor => doctor.doctor_id) ?? []
  ruleText.value = schedule?.rule_text ?? ''
}

function resetEditor(schedule?: Schedule) {
  draftSlots.value = schedule?.slots.map(slot => ({ ...slot })) ?? []
  resetRules(schedule)
}

function ensureDoctorSelection() {
  if (visibleDoctors.value.some(doctor => doctor.doctor_id === selectedDoctor.value)) return
  selectedDoctor.value = visibleDoctors.value[0]?.doctor_id ?? ''
}

async function confirmDiscard(includeRules = true) {
  if (!dirty.value && (!includeRules || !rulesChanged.value)) return true
  const message = includeRules ? '当前排班有未保存的调整，是否放弃？' : '重新生成会覆盖当前未保存的班次调整。'
  return ElMessageBox.confirm(message, '放弃调整', {
    type: 'warning',
    confirmButtonText: '放弃调整',
    cancelButtonText: '继续编辑',
  }).then(() => true, () => false)
}

async function perform(label: string, action: () => Promise<void>, onFailure?: () => void) {
  busy.value = label
  error.value = ''
  issues.value = []
  try {
    await action()
  } catch (problem) {
    error.value = problem instanceof Error ? problem.message : '排班操作失败，请重试'
    onFailure?.()
  } finally {
    busy.value = ''
  }
}

async function loadSchedule(refresh = false) {
  if (busy.value || (refresh && !await confirmDiscard())) return
  await perform('正在加载排班…', async () => {
    if (!directory.value.length) {
      const result = await getScheduleDoctors()
      directory.value = result.doctors
    }
    if (department.value) {
      const result = await getDepartmentSchedule({ week_start: weekStart.value, department: department.value })
      schedules.value = result.schedule ? [result.schedule] : []
      issues.value = result.issues
    } else {
      const result = await getScheduleWeek(weekStart.value)
      schedules.value = result.schedules
      issues.value = result.issues
    }
    resetEditor(current.value)
    ensureDoctorSelection()
    loadFailed.value = false
  }, () => { loadFailed.value = true })
}

async function selectWeek(value: string | null) {
  if (!value || busy.value) return
  const monday = mondayOf(value)
  if (monday === weekStart.value || !await confirmDiscard()) return
  weekStart.value = monday
  selectedDate.value = monday
  schedules.value = []
  resetEditor()
  await loadSchedule()
}

async function selectDepartment(value: string) {
  if (busy.value || department.value === value || !await confirmDiscard()) return
  department.value = value
  schedules.value = []
  resetEditor()
  await loadSchedule()
}

async function generateDraft() {
  const selected = current.value
  if (busy.value || !department.value || selected?.status === 'PUBLISHED' || !await confirmDiscard(false)) return
  const revision = selected ? { revision: selected.revision } : {}
  await perform('正在生成排班草稿…', async () => {
    const result = await generateScheduleDraft({
      week_start: weekStart.value,
      department: department.value,
      candidate_doctor_ids: candidateIds.value,
      rule_text: ruleText.value.trim(),
      ...revision,
    })
    issues.value = result.issues
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    resetEditor(result.schedule)
    ensureDoctorSelection()
    ElMessage.success('草稿已生成，请核对班次和号数')
  })
}

async function saveDraft() {
  const selected = current.value
  if (!selected || !dirty.value || busy.value) return
  await perform('正在保存草稿…', async () => {
    const result = await saveScheduleDraft({
      week_start: selected.week_start,
      department: selected.department,
      revision: selected.revision,
      slots: draftSlots.value,
    })
    issues.value = result.issues
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    draftSlots.value = result.schedule.slots.map(slot => ({ ...slot }))
    ElMessage.success('草稿已保存')
  })
}

async function confirmPublish() {
  const selected = current.value
  if (!selected || !canEdit.value || dirty.value || rulesChanged.value || busy.value) return
  const confirmed = await ElMessageBox.confirm(
    `发布 ${selected.department} ${selected.week_start} 起一周的排班？发布后患者可查询并预约开放的号源。`,
    '发布排班',
    { type: 'warning', confirmButtonText: '确认发布', cancelButtonText: '取消' },
  ).then(() => true, () => false)
  if (!confirmed) return
  await perform('正在发布排班…', async () => {
    const result = await publishSchedule({
      week_start: selected.week_start,
      department: selected.department,
      revision: selected.revision,
    })
    issues.value = result.issues
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    resetEditor(result.schedule)
    ElMessage.success('排班已发布')
  })
}

function slotKey(slot: Pick<ScheduleSlot, 'doctor_id' | 'date' | 'time_slot'>) {
  return JSON.stringify([slot.doctor_id, slot.date, slot.time_slot])
}

function openSlot(slot: ScheduleSlot | undefined, date: string, timeSlot: TimeSlot) {
  editingSlot.value = slot ? slotKey(slot) : ''
  slotError.value = ''
  Object.assign(slotForm, slot ?? { doctor_id: '', date, time_slot: timeSlot, capacity: 10 })
  slotDialog.value = true
}

function applySlot() {
  const { doctor_id, date, time_slot, capacity } = slotForm
  if (!doctor_id || !dates.value.includes(date) || capacity === undefined
    || !Number.isInteger(capacity) || capacity < 1 || capacity > 10000) {
    slotError.value = '请选择医生和出诊日期，并填写 1 至 10000 的整数号数。'
    return
  }
  const slot = { doctor_id, date, time_slot, capacity }
  if (draftSlots.value.some(item => slotKey(item) === slotKey(slot) && slotKey(item) !== editingSlot.value)) {
    slotError.value = '这名医生在所选时段已有班次。'
    return
  }
  if (editingSlot.value) {
    draftSlots.value = draftSlots.value.map(item => slotKey(item) === editingSlot.value ? slot : item)
  } else {
    draftSlots.value = [...draftSlots.value, slot]
  }
  slotDialog.value = false
}

function removeSlot() {
  draftSlots.value = draftSlots.value.filter(slot => slotKey(slot) !== editingSlot.value)
  slotDialog.value = false
}

function beforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value && !rulesChanged.value) return
  event.preventDefault()
  event.returnValue = true
}

onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void loadSchedule()
})
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<style scoped>
.schedule-page {
  --schedule-green: #26776a;
  --schedule-border: #d7e2df;
  --el-color-primary: var(--schedule-green);
  display: grid;
  gap: 22px;
  color: #202928;
}
.schedule-panel { background: #fff; border: 1px solid var(--schedule-border); padding: 24px; }
.schedule-heading, .control-row, .view-controls, .week-controls, .draft-actions, .slot-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.schedule-heading, .control-row, .slot-actions { justify-content: space-between; }
.schedule-heading h1, .schedule-heading h2 {
  border-left: 4px solid var(--schedule-green);
  padding-left: 12px;
  font-size: 22px;
}
.control-row { margin-top: 20px; }
.field { display: inline-flex; align-items: center; gap: 8px; }
.field .el-select, .view-controls .el-select { width: 180px; }
.field .el-date-editor { width: 145px; }
.week-controls .el-button, .draft-actions .el-button { margin: 0; }
.schedule-actions { border-top: 1px solid var(--schedule-border); padding-top: 18px; }
.status, .row-status { color: #715516; }
.published { color: var(--schedule-green); }
.row-status { display: block; margin-top: 4px; font-weight: 400; }
.table-scroll { margin-top: 16px; overflow: auto; }
table { border-collapse: collapse; width: 100%; min-width: 790px; font-size: 14px; }
th, td { border: 1px solid var(--schedule-border); padding: 12px; text-align: left; }
thead th { background: var(--schedule-green); color: #fff; white-space: nowrap; }
tbody th { white-space: nowrap; }
td { min-width: 90px; vertical-align: top; }
.slot { display: grid; grid-template-columns: 1fr auto; gap: 4px 6px; align-items: baseline; }
.slot + .slot { border-top: 1px solid var(--schedule-border); margin-top: 6px; padding-top: 6px; }
.slot span { font-size: 12px; white-space: nowrap; color: #52625f; }
.slot .el-button { justify-self: start; grid-column: 1 / -1; min-height: 20px; }
.doctor-link, .date-link { border: 0; background: transparent; padding: 0; color: inherit; cursor: pointer; text-align: left; font-weight: 700; }
.doctor-link:hover, .date-link:hover { text-decoration: underline; }
.no-shifts { color: #697973; }
.schedule-empty { text-align: center; padding: 50px 16px; color: #52625f; }
.draft-actions { justify-content: flex-end; border-top: 1px solid var(--schedule-border); margin-top: 16px; padding-top: 16px; }
.unsaved { color: #715516; margin-right: auto; }
.rule-form { display: grid; gap: 16px; margin-top: 18px; }
.rule-form label { display: grid; gap: 8px; }
.rule-actions { display: flex; flex-wrap: wrap; gap: 12px; }
.rule-actions .el-button { margin: 0; }
.notice { margin-top: 16px; border-left: 3px solid var(--schedule-green); background: #edf6f3; padding: 12px; }
.notice ul { padding-left: 24px; margin-bottom: 0; }
.error { border-color: #993636; background: #fff3f3; color: #8e3030; }
.issues { border-color: #917027; background: #fffbef; color: #6d541e; }
.slot-error { color: #8e3030; }
.slot-actions { justify-content: flex-end; }
.slot-actions > .el-button { margin-right: auto; }
</style>
