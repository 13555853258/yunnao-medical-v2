<template>
  <div class="schedule-page">
    <section class="schedule-panel" aria-labelledby="schedule-title">
      <header class="schedule-heading schedule-heading-main">
        <h1 id="schedule-title">门诊排班</h1>
        <el-button :disabled="busy !== ''" @click="loadSchedule(true)">刷新排班</el-button>
      </header>

      <div class="control-row schedule-filter-row">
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
        <label v-if="!combinedMode" class="field">
          <span>科室</span>
          <el-select :model-value="department" :disabled="busy !== ''" @change="selectDepartment">
            <el-option label="全部科室" value="" />
            <el-option v-for="name in departments" :key="name" :label="name" :value="name" />
          </el-select>
        </label>
        <el-checkbox :model-value="combinedMode" :disabled="busy !== ''" @update:model-value="selectScheduleMode($event === true)">全院统一排班</el-checkbox>
      </div>

      <div v-if="error" class="notice error" role="alert">{{ error }}</div>
      <div v-if="busy" class="notice" role="status">{{ busy }}</div>
      <div v-if="issues.length" class="notice issues" role="status">
        <strong>请核对排班规则</strong>
        <ul><li v-for="issue in issues" :key="issue">{{ issue }}</li></ul>
      </div>
      <div v-if="agentSummary" class="notice agent-summary" role="status">
        <strong>排班助手</strong>
        <p>{{ agentSummary }}</p>
      </div>

      <section v-if="combinedMode" class="global-schedule-rules" aria-labelledby="combined-rule-title">
        <header class="schedule-heading">
          <h2 id="combined-rule-title">全院统一排班</h2>
          <span class="history-note">输入一条总规则生成全部科室，之后可拆分为各科室草稿分别调整。</span>
        </header>
        <div class="rule-form">
          <p class="global-scope">本周将覆盖 {{ combinedDepartments.length }} 个科室、{{ combinedDoctorCount }} 位医生。</p>
          <ul class="department-summary" aria-label="参与排班的科室">
            <li v-for="name in combinedDepartments" :key="name">{{ name }}</li>
          </ul>
          <details class="global-scope-options">
            <summary>调整参与科室和候选医生</summary>
            <label>
              <span>参与科室</span>
              <el-select v-model="combinedDepartments" multiple filterable :multiple-limit="20" placeholder="选择至少两个科室" :disabled="busy !== ''">
                <el-option v-for="name in departments" :key="name" :label="name" :value="name" />
              </el-select>
            </label>
            <div v-for="name in combinedDepartments" :key="name" class="combined-department">
              <strong>{{ name }}的候选医生</strong>
              <el-select v-model="combinedCandidates[name]" multiple filterable :multiple-limit="40" placeholder="默认纳入本科室全部医生" :aria-label="`${name}的候选医生`" :disabled="busy !== ''">
                <el-option v-for="doctor in directory" :key="doctor.doctor_id" :label="`${doctor.name} · ${doctor.department}`" :value="doctor.doctor_id" />
              </el-select>
            </div>
          </details>
          <div class="combined-constraints">
            <label class="field"><span>最多连续出诊天数</span><el-input-number v-model="maxConsecutiveWorkDays" :min="1" :max="7" :precision="0" :disabled="busy !== ''" /></label>
            <label class="field"><span>每周至少休息天数</span><el-input-number v-model="minRestDaysPerWeek" :min="0" :max="7" :precision="0" :disabled="busy !== ''" /></label>
            <label class="field"><span>工作量均衡权重</span><el-input-number v-model="balanceWeight" :min="0" :max="10" :precision="0" :disabled="busy !== ''" /></label>
            <label class="field"><span>避免连续出诊权重</span><el-input-number v-model="consecutiveWeight" :min="0" :max="10" :precision="0" :disabled="busy !== ''" /></label>
          </div>
          <p class="history-note">轮休天数可留空。权重为 0 时关闭对应偏好。</p>
          <label>
            <span>本周统一规则</span>
            <el-input v-model="combinedRuleText" type="textarea" :rows="4" :maxlength="2000" :disabled="busy !== '' || combinedPlan?.status === 'SPLIT'" placeholder="例如：所有科室周一至周五上午和下午各安排 2 位医生，每场 12 个号；周末休息。" />
          </label>
          <p class="global-rule-note">人数要求按每个科室分别计算。未写号源数时默认每位医生每个时段 12 个号。</p>
          <div class="rule-actions">
            <el-button v-if="combinedPlan?.status !== 'SPLIT'" type="primary" :disabled="!combinedCanGenerate || busy !== ''" @click="generateCombinedDraft">
              {{ combinedPlan ? '重新生成全院草稿' : '生成全院排班草稿' }}
            </el-button>
            <el-button v-if="combinedPlan?.status === 'DRAFT'" :disabled="!combinedCanManage || busy !== ''" @click="splitCombinedDraft">
              拆分为各科室草稿
            </el-button>
            <el-button v-if="combinedCanManage || combinedPlan?.status === 'SPLIT'" type="primary" plain :disabled="busy !== '' || (combinedPlan?.status !== 'SPLIT' && combinedChanged)" @click="publishCombinedDraft">
              统一发布全院排班
            </el-button>
          </div>
          <p v-if="combinedLockConflict" class="unsaved" role="status">所选科室或候选医生有变更，请先解锁对应班次。</p>
          <p v-else-if="combinedCanManage && combinedChanged" class="unsaved" role="status">设置有变更，重新生成草稿后可发布。</p>
          <p v-if="combinedPlan?.status === 'SPLIT'" class="split-notice" role="status">全院结果已拆分为各科室草稿。各科室修改完成后，返回全院总表核对，再统一发布全部科室。</p>
          <div v-if="combinedPlan" class="combined-result">
            <strong>{{ combinedPlan.status === 'PUBLISHED' ? '全院排班已发布' : combinedPlan.status === 'SPLIT' ? '已拆分为科室草稿' : '全院排班草稿' }} · 第 {{ combinedPlan.plan_revision }} 版</strong>
            <span v-for="schedule in combinedPlan.schedules" :key="schedule.department">{{ schedule.department }}：{{ schedule.slots.length }} 个班次</span>
          </div>
        </div>
      </section>

      <section v-if="!combinedMode && department && !loadFailed && current?.status !== 'PUBLISHED'" class="schedule-panel" aria-labelledby="rule-title">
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

      <section v-if="!combinedMode && !department && combinedPlan?.status === 'SPLIT'" class="global-schedule-rules" aria-labelledby="hospital-review-title">
        <header class="schedule-heading">
          <h2 id="hospital-review-title">全院排班核对</h2>
          <span class="history-note">请核对下方各科室的最新草稿。确认无误后统一发布全部 {{ combinedPlan.schedules.length }} 个科室。</span>
        </header>
        <div class="rule-actions">
          <el-button type="primary" :disabled="busy !== ''" @click="publishCombinedDraft">统一发布全院排班</el-button>
        </div>
      </section>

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
        <div v-if="current" class="schedule-version-actions">
          <span class="status" :class="{ published: current.status === 'PUBLISHED' }">
            {{ current.status === 'PUBLISHED' ? '已发布' : '草稿' }} · 第 {{ current.revision }} 版
          </span>
          <el-button :disabled="busy !== ''" @click="toggleHistory">版本历史</el-button>
        </div>
      </div>

      <div v-if="groups.length" class="table-scroll">
        <table :class="{ 'day-view-table': view === 'day' }">
          <thead>
            <tr>
              <th scope="col">科室</th>
              <th scope="col">时段</th>
              <th v-for="date in visibleDates" :key="date" scope="col">
                <button type="button" class="date-link" @click="viewDate(date)">{{ dayLabel(date) }}</button>
              </th>
              <th v-if="view === 'day'" scope="col">时段总号数</th>
              <th v-if="view === 'day'" scope="col">全天总号数</th>
            </tr>
          </thead>
          <tbody
            v-for="group in groups"
            :key="group.department"
            class="department-group"
            :style="departmentStyle(group.department)"
          >
            <tr v-for="row in group.rows" :key="row.timeSlot">
              <th v-if="row.timeSlot === 'AM'" class="department-label" scope="rowgroup" rowspan="2">
                <button
                  v-if="!department && !combinedMode"
                  type="button"
                  class="doctor-link"
                  :disabled="busy !== ''"
                  @click="selectDepartment(group.department)"
                >{{ group.department }}</button>
                <span v-else>{{ group.department }}</span>
                <button
                  v-if="!department"
                  type="button"
                  class="row-status"
                  :class="{ published: group.status === 'PUBLISHED' }"
                  :disabled="busy !== ''"
                  @click.stop="openDepartmentFromOverview(group.department)"
                >
                  {{ group.status === 'PUBLISHED' ? '已发布' : '草稿' }}
                </button>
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
                  <span v-if="homeDepartments.get(slot.doctor_id) && homeDepartments.get(slot.doctor_id) !== group.department">
                    原科室 {{ homeDepartments.get(slot.doctor_id) }}
                  </span>
                  <span v-if="view !== 'week' || canEdit || combinedMode">{{ slot.capacity }} 个号</span>
                  <el-button
                    v-if="canEdit"
                    link
                    @click="openSlot(slot, cell.date, row.timeSlot)"
                  >修改</el-button>
                  <el-button
                    v-if="combinedCanManage"
                    link
                    :disabled="busy !== ''"
                    @click="editCombinedSlot(group.department, slot)"
                  >修改</el-button>
                </div>
                <span v-if="!cell.slots.length" class="no-shifts">—</span>
              </td>
              <td v-if="view === 'day'" class="day-period-total">{{ row.cells[0]?.capacityTotal ?? 0 }} 个号</td>
              <td v-if="view === 'day' && row.timeSlot === 'AM'" class="day-total-cell" rowspan="2">
                {{ group.dayTotals.allDay }} 个号
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else-if="!busy && !error" class="schedule-empty">
        {{ view === 'doctor' && schedules.length ? '请选择要查看的医生' : combinedMode ? '本周暂无联合排班' : '本周暂无排班' }}
      </p>

      <div v-if="canEdit" class="draft-actions">
        <span v-if="dirty" class="unsaved" role="status">
          有未保存的调整
        </span>
        <el-button :disabled="busy !== ''" @click="openSlot(undefined, selectedDate, 'AM')">添加班次</el-button>
        <el-button v-if="!combinedMode" :disabled="busy !== ''" @click="returnToHospitalOverview">
          {{ dirty ? '保存并返回全院总表' : '返回全院总表' }}
        </el-button>
      </div>
    </section>

    <section v-if="historyOpen && department && current" class="schedule-panel history-panel" aria-labelledby="history-title">
      <header class="schedule-heading">
        <h2 id="history-title">排班版本历史</h2>
        <el-button :disabled="historyLoading" @click="refreshHistory">刷新历史</el-button>
      </header>
      <div v-if="historyLoading" class="notice" role="status">正在加载版本历史…</div>
      <div v-if="historyError" class="notice error" role="alert">{{ historyError }}</div>
      <template v-if="!historyLoading && !historyError && revisions.length">
        <div class="history-controls">
          <label class="field">
            <span>选择版本</span>
            <el-select v-model="selectedRevision" :disabled="historyLoading || previewLoading" @change="loadRevisionPreview">
              <el-option
                v-for="item in revisions"
                :key="item.revision"
                :label="revisionLabel(item)"
                :value="item.revision"
              />
            </el-select>
          </label>
          <div class="history-buttons">
            <el-button :disabled="selectedRevision === undefined || selectedRevision === current.revision || historyLoading || previewLoading" @click="compareWithCurrent">
              与当前版本比较
            </el-button>
            <el-button
              type="primary"
              plain
              :disabled="selectedRevision === undefined || selectedRevision === current.revision || current.status === 'PUBLISHED' || busy !== '' || historyLoading || previewLoading"
              @click="confirmRestoreRevision"
            >恢复为新草稿</el-button>
          </div>
        </div>

        <p v-if="selectedRevision === current.revision" class="history-note">当前选择的是正在查看的版本。</p>
        <p v-else-if="current.status === 'PUBLISHED'" class="history-note">当前周已发布。恢复操作需先由业务流程处理已发布排班。</p>
        <p v-if="previewLoading" class="history-note" role="status">正在读取所选版本…</p>

        <div v-if="revisionPreview" class="revision-preview">
          <div class="revision-summary">
            <strong>第 {{ revisionPreview.revision }} 版</strong>
            <span>{{ revisionPreview.status === 'PUBLISHED' ? '已发布' : '草稿' }}</span>
            <span>{{ revisionPreview.slots.length }} 个班次</span>
            <span v-if="selectedRevisionMeta">{{ revisionMetaLabel(selectedRevisionMeta) }}</span>
          </div>
          <p v-if="revisionPreview.rule_text" class="revision-rule">规则：{{ revisionPreview.rule_text }}</p>
          <ul class="revision-slot-list">
            <li v-for="slot in revisionPreview.slots" :key="slotKey(slot)">
              {{ slotSummary(slot) }}
            </li>
          </ul>
        </div>

        <div v-if="revisionDiff" class="revision-diff" aria-live="polite">
          <h3>第 {{ revisionDiff.from_revision }} 版与当前第 {{ revisionDiff.to_revision }} 版差异</h3>
          <p v-if="!revisionDiff.added.length && !revisionDiff.removed.length && !revisionDiff.changed.length" class="history-note">
            两个版本的班次相同。
          </p>
          <ul v-else>
            <li v-for="(slot, index) in revisionDiff.added" :key="`added-${index}`" class="diff-added">新增：{{ slotSummary(slot) }}</li>
            <li v-for="(slot, index) in revisionDiff.removed" :key="`removed-${index}`" class="diff-removed">移除：{{ slotSummary(slot) }}</li>
            <li v-for="(item, index) in revisionDiff.changed" :key="`changed-${index}`" class="diff-changed">
              调整：{{ slotSummary(item.before) }} → {{ slotSummary(item.after) }}
            </li>
          </ul>
        </div>
      </template>
      <p v-else-if="!historyLoading && !historyError" class="schedule-empty">暂无可查看的版本历史</p>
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
  compareScheduleRevisions, generateCombinedScheduleDraft, generateScheduleDraft, getCombinedSchedule, getDepartmentSchedule, getScheduleDoctors,
  getScheduleRevision, getScheduleRevisions, getScheduleWeek,
  publishCombinedSchedulePlan, restoreScheduleRevision, saveScheduleDraft, splitCombinedScheduleDraft,
  type Schedule, type ScheduleDiff, type ScheduleDirectoryDoctor, type ScheduleRevision,
  type ScheduleSlot, type TimeSlot, type CombinedSchedulePlan, type CombinedScheduleSlot, type SchedulePreference,
} from '@/api/scheduling'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'

const slotLabels = { AM: '上午', PM: '下午' }
const timeSlots = ['AM', 'PM'] as const
const weekdayLabels = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']
const combinedWeekKey = 'schedule_combined_week'
const savedCombinedWeek = sessionStorage.getItem(combinedWeekKey)

const weekStart = ref(savedCombinedWeek || addDays(mondayOf(shanghaiDate()), 7))
const weekEnd = computed(() => addDays(weekStart.value, 6))
const dates = computed(() => weekdayLabels.map((_, index) => addDays(weekStart.value, index)))
const department = ref('')
const combinedMode = ref(!!savedCombinedWeek)
const combinedDepartments = ref<string[]>([])
const combinedCandidates = reactive<Record<string, string[]>>({})
const combinedRuleText = ref('')
const maxConsecutiveWorkDays = ref<number>()
const minRestDaysPerWeek = ref<number>()
const balanceWeight = ref<number>(0)
const consecutiveWeight = ref<number>(0)
const combinedPlan = ref<CombinedSchedulePlan | null>(null)
const combinedLockedAssignments = ref<CombinedScheduleSlot[]>([])
const combinedCanManage = computed(() => combinedMode.value && !loadFailed.value
  && combinedPlan.value?.status === 'DRAFT' && combinedPlan.value.week_start === weekStart.value)
const directory = ref<ScheduleDirectoryDoctor[]>([])
const schedules = ref<Schedule[]>([])
const current = computed(() => !combinedMode.value && department.value ? schedules.value[0] : undefined)
const departments = computed(() => Array.from(new Set(directory.value.map(doctor => doctor.department))).sort(
  (first, second) => first.localeCompare(second, 'zh-CN'),
))
const combinedDoctorCount = computed(() => combinedDepartments.value.reduce(
  (total, name) => total + (combinedCandidates[name]?.length ?? 0), 0,
))
const departmentColorIndexes: Record<string, number> = {
  '全科/呼吸内科': 0,
  '皮肤科': 1,
  '消化内科': 2,
  '心内科门诊': 3,
  '肾内科门诊': 4,
  '血液科门诊': 5,
  '神经内科': 6,
  '普外科': 7,
  '骨科': 8,
  '妇科': 9,
}
const departmentPalette = [
  { accent: '#176b48', fill: '#e8f3ed', alternate: '#f3f8f5', border: '#bdd4c5' },
  { accent: '#286996', fill: '#eaf1f8', alternate: '#f4f8fb', border: '#c2d2e1' },
  { accent: '#96620f', fill: '#faf2df', alternate: '#fdf9f0', border: '#e1d2ab' },
  { accent: '#9a3d3d', fill: '#f8e9e8', alternate: '#fcf5f4', border: '#e1c2bf' },
  { accent: '#286f6c', fill: '#e7f3f1', alternate: '#f3f8f7', border: '#bdd5d1' },
  { accent: '#644b8c', fill: '#f0ebf6', alternate: '#f8f5fb', border: '#d0c5df' },
  { accent: '#8d3f67', fill: '#f8eaf0', alternate: '#fcf6f8', border: '#dfc1cf' },
  { accent: '#9a5425', fill: '#f8eee5', alternate: '#fcf8f4', border: '#dfc8b5' },
  { accent: '#465d82', fill: '#e9eef5', alternate: '#f5f7fa', border: '#c3cddb' },
  { accent: '#62702b', fill: '#eff1e4', alternate: '#f7f8f2', border: '#cfd4b8' },
]
function departmentStyle(name: string) {
  const knownIndex = departmentColorIndexes[name]
  const index = knownIndex ?? Math.max(0, departments.value.indexOf(name))
  const color = departmentPalette[index % departmentPalette.length]!
  return {
    '--department-accent': color.accent,
    '--department-fill': color.fill,
    '--department-fill-alternate': color.alternate,
    '--department-border': color.border,
  }
}
const departmentDoctors = computed(() => directory.value.filter(doctor => doctor.department === department.value))
const homeDepartments = computed(() => new Map(directory.value.map(doctor => [doctor.doctor_id, doctor.department])))

const busy = ref('')
const error = ref('')
const issues = ref<string[]>([])
const agentSummary = ref('')
const loadFailed = ref(false)
const candidateIds = ref<string[]>([])
const ruleText = ref('')
const draftSlots = ref<ScheduleSlot[]>([])
const lockedAssignments = ref<ScheduleSlot[]>([])
const canEdit = computed(() => current.value?.status === 'DRAFT')
const dirty = computed(() => canEdit.value && JSON.stringify(draftSlots.value) !== JSON.stringify(current.value?.slots))
const locksChanged = computed(() => canEdit.value
  && assignmentSignature(lockedAssignments.value) !== assignmentSignature(current.value?.locked_assignments ?? []))
const rulesChanged = computed(() => {
  if (current.value?.status === 'PUBLISHED') return false
  const savedIds = current.value?.doctors.map(doctor => doctor.doctor_id) ?? []
  return ruleText.value.trim() !== (current.value?.rule_text ?? '')
    || savedIds.length !== candidateIds.value.length
    || savedIds.some(id => !candidateIds.value.includes(id))
})
const combinedPreferences = computed(() => {
  const preferences: SchedulePreference[] = []
  if (balanceWeight.value) preferences.push({ type: 'BALANCE_WORKLOAD', weight: balanceWeight.value })
  if (consecutiveWeight.value) preferences.push({ type: 'AVOID_CONSECUTIVE_DAYS', weight: consecutiveWeight.value })
  return preferences
})
const combinedLockConflict = computed(() => combinedLockedAssignments.value.some(slot =>
  !combinedDepartments.value.includes(slot.department) || !combinedCandidates[slot.department]?.includes(slot.doctor_id),
))
const combinedCanGenerate = computed(() => combinedMode.value && !loadFailed.value && !combinedLockConflict.value
  && combinedPlan.value?.status !== 'SPLIT'
  && combinedDepartments.value.length >= 2 && combinedDepartments.value.every(name => combinedCandidates[name]?.length)
  && !!combinedRuleText.value.trim())
const combinedChanged = computed(() => {
  const plan = combinedPlan.value
  if (!plan) return combinedDepartments.value.length > 0 || !!combinedRuleText.value.trim()
    || maxConsecutiveWorkDays.value !== undefined || minRestDaysPerWeek.value !== undefined
    || combinedPreferences.value.length > 0

  return plan.rule_text !== combinedRuleText.value.trim()
    || plan.schedules.length !== combinedDepartments.value.length
    || plan.schedules.some(schedule => {
      const ids = combinedCandidates[schedule.department] ?? []
      return !combinedDepartments.value.includes(schedule.department) || ids.length !== schedule.doctors.length
        || schedule.doctors.some(doctor => !ids.includes(doctor.doctor_id))
    })
    || (plan.rest_constraints.max_consecutive_work_days ?? undefined) !== maxConsecutiveWorkDays.value
    || (plan.rest_constraints.min_rest_days_per_week ?? undefined) !== minRestDaysPerWeek.value
    || plan.preferences.length !== combinedPreferences.value.length
    || plan.preferences.some(item => !combinedPreferences.value.some(preference =>
      preference.type === item.type && preference.weight === item.weight,
    ))
    || combinedAssignmentSignature(planLocks(plan)) !== combinedAssignmentSignature(combinedLockedAssignments.value)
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
      dayTotals: {
        allDay: visibleSlots.filter(slot => slot.date === selectedDate.value)
          .reduce((total, slot) => total + slot.capacity, 0),
      },
      rows: timeSlots.map(timeSlot => ({
        timeSlot,
        cells: visibleDates.value.map(date => ({
          date,
          slots: visibleSlots.filter(slot => slot.date === date && slot.time_slot === timeSlot),
          capacityTotal: visibleSlots.filter(slot => slot.date === date && slot.time_slot === timeSlot)
            .reduce((total, slot) => total + slot.capacity, 0),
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
const historyOpen = ref(false)
const historyLoading = ref(false)
const previewLoading = ref(false)
const historyError = ref('')
const revisions = ref<ScheduleRevision[]>([])
const selectedRevision = ref<number>()
const selectedRevisionMeta = computed(() => revisions.value.find(item => item.revision === selectedRevision.value))
const revisionPreview = ref<Schedule | null>(null)
const revisionDiff = ref<ScheduleDiff | null>(null)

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
  ruleText.value = scopeRuleToDepartment(schedule?.rule_text ?? '', department.value)
}

function scopeRuleToDepartment(text: string, departmentName: string) {
  if (!text || !departmentName) return text
  return text.replace(/每个科室|各个科室|所有科室|科室/g, departmentName)
}

function resetEditor(schedule?: Schedule) {
  draftSlots.value = schedule?.slots.map(slot => ({ ...slot })) ?? []
  lockedAssignments.value = []
  resetRules(schedule)
}

function ensureDoctorSelection() {
  if (visibleDoctors.value.some(doctor => doctor.doctor_id === selectedDoctor.value)) return
  selectedDoctor.value = visibleDoctors.value[0]?.doctor_id ?? ''
}

async function confirmDiscard(includeRules = true) {
  const changed = combinedMode.value ? combinedChanged.value : dirty.value || (includeRules && rulesChanged.value)
  if (!changed) return true
  const message = includeRules
    ? '当前排班有未保存的调整，是否放弃？'
    : '重新生成会覆盖未保存的班次调整。'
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
  agentSummary.value = ''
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
    if (combinedMode.value) {
      const result = await getCombinedSchedule(weekStart.value)
      issues.value = result.issues
      agentSummary.value = result.agent_summary || ''
      applyCombinedPlan(result.plan)
    } else if (department.value) {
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
  if (combinedMode.value) sessionStorage.setItem(combinedWeekKey, monday)
  historyOpen.value = false
  revisions.value = []
  revisionPreview.value = null
  revisionDiff.value = null
  selectedDate.value = monday
  schedules.value = []
  applyCombinedPlan(null)
  resetEditor()
  await loadSchedule()
}

async function selectDepartment(value: string) {
  if (combinedMode.value || busy.value || department.value === value || !await confirmDiscard()) return
  department.value = value
  historyOpen.value = false
  revisions.value = []
  revisionPreview.value = null
  revisionDiff.value = null
  schedules.value = []
  resetEditor()
  await loadSchedule()
}

async function selectScheduleMode(value: boolean, includeRules = true) {
  if (busy.value || combinedMode.value === value || !await confirmDiscard(includeRules)) return
  const splitPlan = combinedPlan.value?.status === 'SPLIT'
  combinedMode.value = value
  if (value) sessionStorage.setItem(combinedWeekKey, weekStart.value)
  else sessionStorage.removeItem(combinedWeekKey)
  historyOpen.value = false
  slotDialog.value = false
  department.value = ''
  view.value = 'week'
  if (value) selectAllDepartments()
  if (!splitPlan || value) applyCombinedPlan(null)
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
      rule_text: scopeRuleToDepartment(ruleText.value.trim(), department.value),
      ...revision,
    })
    issues.value = result.issues
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    resetEditor(result.schedule)
    ensureDoctorSelection()
    ElMessage.success('草稿已生成，请核对班次和号数')
  })
}

async function generateCombinedDraft() {
  if (busy.value || !combinedCanGenerate.value) return
  await perform('正在生成跨科室联合排班草稿…', async () => {
    const result = await generateCombinedScheduleDraft({
      week_start: weekStart.value,
      departments: combinedDepartments.value.map(name => ({
        department: name,
        candidate_doctor_ids: combinedCandidates[name] || [],
      })),
      rule_text: combinedRuleText.value.trim(),
      plan_revision: combinedPlan.value?.plan_revision,
      rest_constraints: {
        max_consecutive_work_days: maxConsecutiveWorkDays.value,
        min_rest_days_per_week: minRestDaysPerWeek.value,
      },
      preferences: combinedPreferences.value,
      locked_assignments: combinedLockedAssignments.value.map(slot => ({ ...slot })),
    })
    issues.value = result.issues
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.plan) return
    applyCombinedPlan(result.plan)
    view.value = 'week'
    ElMessage.success('联合排班草稿已生成，请核对跨科室班次后发布')
  })
}

async function splitCombinedDraft() {
  const selected = combinedPlan.value
  if (!selected || selected.status !== 'DRAFT' || busy.value || combinedChanged.value) return
  let splitSucceeded = false
  await perform('正在拆分全院排班草稿…', async () => {
    const result = await splitCombinedScheduleDraft({
      week_start: selected.week_start,
      plan_revision: selected.plan_revision,
    })
    issues.value = result.issues
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.plan) return
    applyCombinedPlan(result.plan)
    splitSucceeded = true
    ElMessage.success('已拆分为各科室草稿，可分别调整和发布')
  })
  if (splitSucceeded) await selectScheduleMode(false)
}

async function openDepartmentFromOverview(name: string) {
  if (busy.value) return

  if (combinedMode.value) {
    if (combinedPlan.value?.status === 'DRAFT') {
      await splitCombinedDraft()
    } else {
      await selectScheduleMode(false)
    }
  }

  if (!combinedMode.value) {
    await selectDepartment(name)
  }
}

async function editCombinedSlot(departmentName: string, slot: ScheduleSlot) {
  const selected = combinedPlan.value
  if (!selected || selected.status !== 'DRAFT' || busy.value || !combinedCanManage.value) return
  let splitSucceeded = false
  await perform('正在准备科室草稿…', async () => {
    const result = await splitCombinedScheduleDraft({
      week_start: selected.week_start,
      plan_revision: selected.plan_revision,
    })
    issues.value = result.issues
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.plan) return
    applyCombinedPlan(result.plan)
    splitSucceeded = true
  })
  if (!splitSucceeded) return
  await selectScheduleMode(false)
  await selectDepartment(departmentName)
  openSlot(slot, slot.date, slot.time_slot)
}

async function publishCombinedDraft() {
  const selected = combinedPlan.value
  const splitPlan = selected?.status === 'SPLIT'
  if (!selected || busy.value || (!splitPlan && !combinedCanManage.value) || (!splitPlan && combinedChanged.value)) return
  const confirmed = await ElMessageBox.confirm(
    `发布 ${selected.week_start} 起一周的全部科室排班？确认后患者可以查询并预约这批号源。`,
    '统一发布全院排班',
    { type: 'warning', confirmButtonText: '确认统一发布', cancelButtonText: '继续检查' },
  ).then(() => true, () => false)
  if (!confirmed || busy.value || combinedPlan.value !== selected
    || (!splitPlan && !combinedCanManage.value) || (!splitPlan && combinedChanged.value)) return
  await perform('正在发布联合排班…', async () => {
    const result = await publishCombinedSchedulePlan({ week_start: selected.week_start, plan_revision: selected.plan_revision })
    issues.value = result.issues
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.plan) return
    applyCombinedPlan(result.plan)
    ElMessage.success('联合排班已发布')
  })
}

function combinedSlotKey(departmentName: string, slot: ScheduleSlot) {
  return JSON.stringify([departmentName, slot.doctor_id, slot.date, slot.time_slot])
}

function combinedAssignmentSignature(slots: CombinedScheduleSlot[]) {
  return slots.map(slot => `${combinedSlotKey(slot.department, slot)}:${slot.capacity}`).sort().join('|')
}

function planLocks(plan: CombinedSchedulePlan) {
  return plan.schedules.flatMap(schedule => (schedule.locked_assignments ?? []).map(slot => ({
    ...slot, department: schedule.department,
  })))
}

function isCombinedSlotLocked(departmentName: string, slot: ScheduleSlot) {
  return combinedLockedAssignments.value.some(item => combinedSlotKey(item.department, item) === combinedSlotKey(departmentName, slot))
}

function toggleCombinedSlotLock(departmentName: string, slot: ScheduleSlot) {
  if (isCombinedSlotLocked(departmentName, slot)) {
    const key = combinedSlotKey(departmentName, slot)
    combinedLockedAssignments.value = combinedLockedAssignments.value.filter(item => combinedSlotKey(item.department, item) !== key)
    return
  }
  combinedLockedAssignments.value = [...combinedLockedAssignments.value, { ...slot, department: departmentName }]
}

function applyCombinedPlan(plan: CombinedSchedulePlan | null) {
  combinedPlan.value = plan
  schedules.value = plan?.schedules ?? []
  for (const name of Object.keys(combinedCandidates)) delete combinedCandidates[name]
  if (plan) {
    combinedDepartments.value = plan.schedules.map(schedule => schedule.department)
    for (const schedule of plan.schedules) {
      combinedCandidates[schedule.department] = schedule.doctors.map(doctor => doctor.doctor_id)
    }
  } else if (combinedMode.value) {
    selectAllDepartments()
  } else {
    combinedDepartments.value = []
  }
  combinedRuleText.value = plan?.rule_text ?? ''
  maxConsecutiveWorkDays.value = plan?.rest_constraints.max_consecutive_work_days ?? undefined
  minRestDaysPerWeek.value = plan?.rest_constraints.min_rest_days_per_week ?? undefined
  balanceWeight.value = plan?.preferences.find(item => item.type === 'BALANCE_WORKLOAD')?.weight ?? 0
  consecutiveWeight.value = plan?.preferences.find(item => item.type === 'AVOID_CONSECUTIVE_DAYS')?.weight ?? 0
  combinedLockedAssignments.value = plan ? planLocks(plan) : []
  ensureDoctorSelection()
}

function selectAllDepartments() {
  combinedDepartments.value = departments.value.slice()
  for (const name of departments.value) {
    combinedCandidates[name] = departmentDoctorsFor(name).map(doctor => doctor.doctor_id)
  }
}

function departmentDoctorsFor(name: string) {
  return directory.value.filter(doctor => doctor.department === name)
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
    agentSummary.value = result.agent_summary || ''
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    draftSlots.value = result.schedule.slots.map(slot => ({ ...slot }))
    ElMessage.success('草稿已保存')
  })
}

async function returnToHospitalOverview() {
  if (busy.value) return
  if (dirty.value) {
    await saveDraft()
    if (dirty.value) return
  }
  await selectScheduleMode(true, false)
}

function slotKey(slot: Pick<ScheduleSlot, 'doctor_id' | 'date' | 'time_slot'>) {
  return JSON.stringify([slot.doctor_id, slot.date, slot.time_slot])
}

function assignmentSignature(slots: ScheduleSlot[]) {
  return slots.map(slot => `${slotKey(slot)}:${slot.capacity}`).sort().join('|')
}

function isLocked(slot: ScheduleSlot) {
  return lockedAssignments.value.some(item => slotKey(item) === slotKey(slot))
}

function toggleSlotLock(slot: ScheduleSlot) {
  if (isLocked(slot)) {
    lockedAssignments.value = lockedAssignments.value.filter(item => slotKey(item) !== slotKey(slot))
    return
  }
  lockedAssignments.value = [...lockedAssignments.value, { ...slot }]
}

function slotSummary(slot: ScheduleSlot) {
  const period = slot.time_slot === 'AM' ? '上午' : '下午'
  return `${slot.date} ${period} · ${doctorName(slot.doctor_id)} · ${slot.capacity} 个号`
}

function revisionLabel(item: ScheduleRevision) {
  const createdAt = item.created_at_ms ? new Date(item.created_at_ms).toLocaleString('zh-CN') : '时间未知'
  const status = item.status === 'PUBLISHED' ? '已发布' : '草稿'
  return `第 ${item.revision} 版 · ${status} · ${createdAt} · ${item.created_by || '管理员未知'}`
}

function revisionMetaLabel(item: ScheduleRevision) {
  const createdAt = item.created_at_ms ? new Date(item.created_at_ms).toLocaleString('zh-CN') : '时间未知'
  return `${createdAt} · ${item.created_by || '管理员未知'}`
}

function toggleHistory() {
  historyOpen.value = !historyOpen.value
  if (historyOpen.value) void refreshHistory()
}

async function refreshHistory() {
  const selected = current.value
  if (!selected || !department.value || historyLoading.value) return
  historyLoading.value = true
  historyError.value = ''
  revisionDiff.value = null
  try {
    const result = await getScheduleRevisions({ week_start: weekStart.value, department: department.value })
    revisions.value = result.revisions.slice().sort((first, second) => second.revision - first.revision)
    const previous = revisions.value.find(item => item.revision < selected.revision)
    selectedRevision.value = previous?.revision ?? selected.revision
    if (selectedRevision.value !== undefined) await loadRevisionPreview(selectedRevision.value)
  } catch (problem) {
    historyError.value = problem instanceof Error ? problem.message : '无法加载排班版本历史，请重试'
  } finally {
    historyLoading.value = false
  }
}

async function loadRevisionPreview(revision: number) {
  if (!department.value || !Number.isInteger(revision) || previewLoading.value) return
  previewLoading.value = true
  revisionDiff.value = null
  historyError.value = ''
  try {
    revisionPreview.value = await getScheduleRevision({
      week_start: weekStart.value,
      department: department.value,
      revision,
    })
  } catch (problem) {
    revisionPreview.value = null
    historyError.value = problem instanceof Error ? problem.message : '无法加载所选排班版本，请重试'
  } finally {
    previewLoading.value = false
  }
}

async function compareWithCurrent() {
  const selected = current.value
  const fromRevision = selectedRevision.value
  if (!selected || fromRevision === undefined || fromRevision === selected.revision || historyLoading.value || previewLoading.value) return
  historyLoading.value = true
  historyError.value = ''
  revisionDiff.value = null
  try {
    revisionDiff.value = await compareScheduleRevisions({
      week_start: selected.week_start,
      department: selected.department,
      from_revision: fromRevision,
      to_revision: selected.revision,
    })
  } catch (problem) {
    historyError.value = problem instanceof Error ? problem.message : '无法比较排班版本，请重试'
  } finally {
    historyLoading.value = false
  }
}

async function confirmRestoreRevision() {
  const selected = current.value
  const sourceRevision = selectedRevision.value
  if (!selected || sourceRevision === undefined || sourceRevision === selected.revision
    || selected.status === 'PUBLISHED' || busy.value) return
  if (!await confirmDiscard()) return
  const confirmed = await ElMessageBox.confirm(
    `将第 ${sourceRevision} 版恢复为新的草稿版本。当前版本仍保留在历史记录中。`,
    '恢复排班版本',
    { type: 'warning', confirmButtonText: '恢复为新草稿', cancelButtonText: '取消' },
  ).then(() => true, () => false)
  if (!confirmed) return
  await perform('正在恢复排班版本…', async () => {
    const result = await restoreScheduleRevision({
      week_start: selected.week_start,
      department: selected.department,
      source_revision: sourceRevision,
      revision: selected.revision,
    })
    issues.value = result.issues
    if (result.issues.length || !result.schedule) return
    schedules.value = [result.schedule]
    resetEditor(result.schedule)
    ensureDoctorSelection()
    await refreshHistory()
    ElMessage.success(`已恢复为第 ${result.schedule.revision} 版草稿`)
  })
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
  const changed = combinedMode.value ? combinedChanged.value : dirty.value || rulesChanged.value
  if (!changed) return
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
  --schedule-green: #005b32;
  --schedule-active: #167346;
  --schedule-border: #b9d1be;
  --schedule-text: #242724;
  --schedule-muted: #68716b;
  --el-color-primary: var(--schedule-active);
  display: grid;
  width: 100%;
  max-width: 1440px;
  gap: 16px;
  margin: 0 auto;
  color: var(--schedule-text);
  font-size: 14px;
}

.schedule-panel {
  min-width: 0;
  padding: 20px;
  border: 1px solid #dfe3df;
  border-radius: 2px;
  background: #fff;
  box-shadow: none;
}

.schedule-heading,
.control-row,
.view-controls,
.week-controls,
.draft-actions,
.slot-actions,
.schedule-version-actions,
.history-controls,
.history-buttons,
.revision-summary {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.schedule-heading,
.control-row,
.slot-actions {
  justify-content: space-between;
}

.schedule-heading-main {
  position: relative;
  min-height: 54px;
  justify-content: center;
  border-bottom: 1px solid var(--schedule-border);
  padding-bottom: 14px;
}

.schedule-heading-main h1 {
  color: var(--schedule-text);
  font-size: 25px;
  font-weight: 500;
  text-align: center;
}

.schedule-heading-main > .el-button {
  position: absolute;
  right: 0;
  top: 2px;
}

.schedule-heading h2 {
  border-left: 3px solid var(--schedule-active);
  padding-left: 10px;
  color: var(--schedule-text);
  font-size: 18px;
  font-weight: 500;
}

.control-row {
  margin-top: 18px;
}

.schedule-filter-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(240px, 300px) auto;
  align-items: center;
  gap: 16px 24px;
  margin-bottom: 16px;
  justify-content: initial;
}

.schedule-filter-row .week-controls {
  min-width: 0;
}

.schedule-filter-row > .field {
  min-width: 0;
  justify-self: stretch;
}

.schedule-filter-row > .field .el-select {
  min-width: 0;
  flex: 1 1 auto;
}

.schedule-filter-row > .el-checkbox {
  justify-self: end;
  white-space: nowrap;
}

.field {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--schedule-text);
}

.field .el-select,
.view-controls .el-select {
  width: 180px;
}

.field .el-date-editor {
  width: 145px;
}

.week-controls .el-button,
.draft-actions .el-button,
.rule-actions .el-button,
.history-buttons .el-button,
.slot-actions .el-button {
  margin: 0;
}

.week-controls strong {
  color: var(--schedule-muted);
  font-size: 13px;
  font-weight: 500;
  white-space: nowrap;
}

.schedule-actions {
  border-top: 1px solid var(--schedule-border);
  padding-top: 16px;
}

.view-controls {
  gap: 14px;
}

.schedule-version-actions {
  justify-content: flex-end;
}

.status,
.row-status {
  display: inline-flex;
  align-items: center;
  min-height: 28px;
  padding: 3px 8px;
  border: 1px solid #d8c99e;
  border-radius: 2px;
  background: #fffaf0;
  color: #745817;
  font-size: 12px;
}

.published {
  border-color: #b9d1be;
  background: #f3f6f4;
  color: #005b32;
}

.row-status {
  display: block;
  width: fit-content;
  min-height: 0;
  margin-top: 6px;
  padding: 2px 6px;
  cursor: pointer;
  font: inherit;
  font-weight: 400;
  text-align: left;
}

.row-status:disabled {
  cursor: default;
}

.table-scroll {
  margin-top: 18px;
  overflow: auto;
  border: 1px solid #cbd2ce;
}

.schedule-page table {
  width: 100%;
  min-width: 790px;
  border-collapse: collapse;
  font-size: 14px;
}

.schedule-page table.day-view-table {
  width: min(100%, 760px);
  min-width: 526px;
  table-layout: fixed;
}

.day-view-table thead th:first-child,
.day-view-table .department-label {
  width: 150px;
}

.day-view-table thead th:nth-child(2) {
  width: 76px;
}

.day-view-table tbody th[scope='row'] {
  width: 76px;
}

.day-view-table thead th:nth-last-child(2),
.day-view-table .day-period-total {
  width: 100px;
}

.day-view-table thead th:last-child,
.day-view-table .day-total-cell {
  width: 110px;
}

.schedule-page th,
.schedule-page td {
  border: 1px solid #cbd2ce;
  padding: 12px;
  text-align: left;
}

.day-view-table th,
.day-view-table td {
  padding: 9px 10px;
}

.schedule-page thead th {
  background: #005b32;
  color: #fff;
  font-weight: 500;
  white-space: nowrap;
}

.schedule-page tbody th {
  background: #f3f6f4;
  color: var(--schedule-text);
  font-weight: 500;
  white-space: nowrap;
}

.schedule-page tbody.department-group th,
.schedule-page tbody.department-group td {
  border-color: var(--department-border);
}

.schedule-page tbody.department-group th.department-label {
  border-left: 5px solid var(--department-accent);
  background: var(--department-fill);
  color: var(--schedule-text);
  font-weight: 650;
  white-space: normal;
  min-width: 150px;
}

.schedule-page tbody.department-group tr td {
  background: var(--department-fill);
}

.schedule-page tbody.department-group tr:nth-child(2) td {
  background: var(--department-fill-alternate);
}

.schedule-page td {
  min-width: 90px;
  vertical-align: top;
}

.day-view-table .day-period-total,
.day-view-table .day-total-cell {
  vertical-align: middle;
  white-space: nowrap;
}

.day-view-table .day-total-cell {
  color: var(--schedule-text);
  font-size: 15px;
  font-weight: 650;
}

.day-view-table .day-period-total {
  color: var(--schedule-text);
  font-weight: 600;
}

.slot {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: baseline;
  gap: 4px 8px;
}

.slot + .slot {
  margin-top: 8px;
  border-top: 1px solid var(--department-border, #dfe3df);
  padding-top: 8px;
}

.slot span {
  color: var(--schedule-muted);
  font-size: 12px;
  white-space: nowrap;
}

.slot .locked-label {
  color: #745817;
  font-weight: 600;
}

.slot .el-button {
  grid-column: 1 / -1;
  justify-self: start;
  min-height: 22px;
}

.doctor-link,
.date-link {
  border: 0;
  background: transparent;
  padding: 0;
  color: inherit;
  cursor: pointer;
  text-align: left;
  font-weight: 600;
}

.doctor-link:hover,
.date-link:hover {
  color: #005b32;
  text-decoration: underline;
}

.schedule-page thead .date-link {
  color: #fff;
}

.no-shifts {
  color: var(--schedule-muted);
}

.schedule-empty {
  padding: 44px 16px;
  color: var(--schedule-muted);
  text-align: center;
}

.draft-actions {
  justify-content: flex-end;
  margin-top: 16px;
  border-top: 1px solid var(--schedule-border);
  padding-top: 16px;
}

.unsaved {
  margin-right: auto;
  color: #745817;
}

.rule-form {
  display: grid;
  gap: 16px;
  margin-top: 18px;
}

.global-schedule-rules {
  margin-top: 18px;
  border: 1px solid var(--schedule-border);
  background: #fbfcfb;
  padding: 18px;
}

.rule-form label {
  display: grid;
  gap: 8px;
  color: var(--schedule-text);
}

.rule-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.global-scope {
  margin: 0;
  color: var(--schedule-muted);
}

.global-rule-note {
  margin: -8px 0 0;
  color: var(--schedule-muted);
  font-size: 13px;
}

.department-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.department-summary li {
  border: 1px solid var(--schedule-border);
  background: #f7faf8;
  padding: 5px 9px;
  color: var(--schedule-text);
  font-size: 13px;
}

.global-scope-options {
  display: grid;
  gap: 14px;
  border-top: 1px solid #e2e8e4;
  padding-top: 14px;
}

.global-scope-options summary {
  width: fit-content;
  color: var(--schedule-active);
  cursor: pointer;
  font-weight: 600;
}

.combined-department {
  display: grid;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--schedule-border);
  background: #fff;
}

.split-notice {
  margin: 0;
  border-left: 3px solid var(--schedule-active);
  background: #f3f8f5;
  padding: 10px 12px;
  color: var(--schedule-text);
}

.combined-constraints {
  display: flex;
  flex-wrap: wrap;
  gap: 12px 18px;
}

.combined-result {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  border-left: 3px solid var(--schedule-active);
  background: #f3f6f4;
  padding: 12px 14px;
}

.notice {
  margin-top: 14px;
  border: 1px solid #dfe3df;
  border-left: 3px solid var(--schedule-active);
  background: #fff;
  padding: 12px 14px;
}

.notice ul {
  margin-bottom: 0;
  padding-left: 24px;
}

.error {
  border-color: #e4c9c5;
  border-left-color: #a33a32;
  background: #fff;
  color: #8e3030;
}

.issues {
  border-color: #e4d6b4;
  border-left-color: #917027;
  background: #fff;
  color: #6d541e;
}

.slot-error {
  color: #8e3030;
}

.slot-actions {
  justify-content: flex-end;
}

.slot-actions > .el-button {
  margin-right: auto;
}

.history-panel {
  min-width: 0;
}

.history-controls {
  justify-content: space-between;
  margin-top: 16px;
}

.history-buttons {
  justify-content: flex-end;
}

.history-note {
  color: var(--schedule-muted);
  line-height: 1.6;
}

.revision-preview,
.revision-diff {
  margin-top: 18px;
  border-top: 1px solid var(--schedule-border);
  padding-top: 16px;
}

.revision-summary {
  color: var(--schedule-muted);
}

.revision-summary strong {
  color: var(--schedule-text);
}

.revision-rule {
  line-height: 1.6;
  overflow-wrap: anywhere;
}

.revision-slot-list,
.revision-diff ul {
  display: grid;
  gap: 8px;
  padding-left: 20px;
}

.revision-slot-list {
  max-height: 260px;
  overflow: auto;
}

.revision-diff h3 {
  font-size: 16px;
}

.diff-added {
  color: #167346;
}

.diff-removed {
  color: #963939;
}

.diff-changed {
  color: #77591b;
}

@media (max-width: 900px) {
  .schedule-panel {
    padding: 16px;
  }

  .schedule-filter-row {
    grid-template-columns: 1fr;
  }

  .schedule-filter-row > .field,
  .schedule-filter-row > .el-checkbox {
    justify-self: start;
  }

  .schedule-version-actions {
    width: 100%;
    justify-content: flex-start;
  }

  .history-controls {
    align-items: stretch;
  }

  .history-controls .field,
  .history-controls .el-select,
  .history-buttons {
    width: 100%;
  }

  .history-buttons {
    justify-content: flex-start;
  }
}

@media (max-width: 640px) {
  .schedule-heading-main {
    justify-content: flex-start;
    padding-top: 42px;
  }

  .schedule-heading-main > .el-button {
    top: 0;
  }

  .week-controls,
  .week-controls .field,
  .week-controls .el-date-editor,
  .week-controls .el-select {
    width: 100%;
  }

  .week-controls > .el-button {
    flex: 1;
  }

  .schedule-actions,
  .draft-actions {
    align-items: flex-start;
    flex-direction: column;
  }

  .schedule-version-actions,
  .draft-actions > .el-button {
    width: 100%;
    justify-content: flex-start;
  }
}
</style>
