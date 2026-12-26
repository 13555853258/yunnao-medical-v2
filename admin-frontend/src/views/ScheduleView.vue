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
        <section class="demand-insight" aria-labelledby="demand-insight-title">
          <header class="insight-heading">
            <div>
              <span class="ai-kicker">AI DEMAND FORECAST</span>
              <h3 id="demand-insight-title">历史就诊分析与自适应优化</h3>
              <p v-if="scheduleAnalysis">数据范围 {{ scheduleAnalysis.from }} 至 {{ scheduleAnalysis.to }}，来源为真实号源、预约与到诊记录。</p>
              <p v-else>自动识别高峰时段和医生历史负载，为下一周排班提供可解释依据。</p>
            </div>
            <div class="insight-settings">
              <label><span>回看</span><select v-model.number="historyWeeks" aria-label="历史分析周数" :disabled="analyticsLoading || busy !== ''"><option v-for="weeks in [2, 4, 6, 8, 12]" :key="weeks" :value="weeks">{{ weeks }} 周</option></select></label>
              <el-checkbox v-model="historyAware" :disabled="busy !== ''">生成草稿时自动优化</el-checkbox>
              <el-button text :loading="analyticsLoading" :disabled="busy !== ''" @click="loadAnalytics">刷新分析</el-button>
            </div>
          </header>
          <p v-if="analyticsError" class="insight-error" role="alert">{{ analyticsError }}</p>
          <div v-if="scheduleAnalysis" class="insight-metrics">
            <article><span>历史预约</span><strong>{{ scheduleAnalysis.booked }}</strong><small>已发布号源 {{ scheduleAnalysis.scheduled_capacity }}</small></article>
            <article><span>实际到诊</span><strong>{{ scheduleAnalysis.attended }}</strong><small>到诊率 {{ Math.round(scheduleAnalysis.attendance_rate * 1000) / 10 }}%</small></article>
            <article><span>预约利用率</span><strong>{{ Math.round(scheduleAnalysis.utilization * 1000) / 10 }}%</strong><small>取消 {{ scheduleAnalysis.cancelled }} 人次</small></article>
            <article class="metric-accent"><span>待优化时段</span><strong>{{ scheduleAnalysis.recommendations.length }}</strong><small>硬约束仍以管理员要求为准</small></article>
          </div>
          <div v-if="topDepartments.length" class="department-demand-grid">
            <article v-for="item in topDepartments" :key="item.department" class="demand-card">
              <div><strong>{{ item.department }}</strong><span>{{ Math.round(item.utilization * 100) }}%</span></div>
              <div class="demand-track"><i :style="{ width: `${Math.min(100, Math.round(item.utilization * 100))}%` }" /></div>
              <p>{{ item.recommendation }}</p>
            </article>
          </div>
          <div v-if="topRecommendations.length" class="optimization-list">
            <div class="optimization-title"><span class="ai-orbit">✦</span><strong>智能体将采用的优化依据</strong></div>
            <article v-for="item in topRecommendations" :key="`${item.department}-${item.weekday}-${item.time_slot}`">
              <span class="recommendation-level" :class="item.level.toLowerCase()">{{ item.level === 'HIGH' ? '增配' : '调减' }}</span>
              <div><strong>{{ item.department }} · {{ item.weekday_label }}{{ item.time_slot === 'AM' ? '上午' : '下午' }}</strong><p>{{ item.reason }}</p></div>
              <b>{{ item.current_doctors }} → {{ item.recommended_doctors }} 人</b>
            </article>
          </div>
          <p v-else-if="scheduleAnalysis && !analyticsLoading" class="insight-empty">当前历史样本未发现明显供需失衡，智能体仍会结合医生实际接诊量进行工作量均衡。</p>
        </section>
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
                <el-option v-for="doctor in directory" :key="doctor.doctor_id" :label="`${doctor.name} ${doctor.department}`" :value="doctor.doctor_id" />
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
            <strong>{{ combinedPlan.status === 'PUBLISHED' ? '全院排班已发布' : combinedPlan.status === 'SPLIT' ? '已拆分为科室草稿' : '全院排班草稿' }}，第 {{ combinedPlan.plan_revision }} 版</strong>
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
                :label="`${doctor.name}${doctor.title ? ` ${doctor.title}` : ''}`"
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
            {{ current.status === 'PUBLISHED' ? '已发布' : '草稿' }}，第 {{ current.revision }} 版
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
              调整：由 {{ slotSummary(item.before) }} 调整为 {{ slotSummary(item.after) }}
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
import { onMounted, onUnmounted } from 'vue'
import { addDays, mondayOf, shanghaiDate } from '@/utils/scheduleDates'
import {
  assignmentSignature, combinedAssignmentSignature, combinedSlotKey, combinedWeekKey,
  departmentColorIndexes, departmentPalette, planLocks, revisionLabel, revisionMetaLabel,
  scopeRuleToDepartment, slotKey, slotLabels, timeSlots, weekdayLabels,
} from './schedule/scheduleModel'
import { useScheduleBase } from './schedule/useScheduleBase'
import { useScheduleDraft } from './schedule/useScheduleDraft'
import { useScheduleView } from './schedule/useScheduleView'
import { useCombinedSchedule } from './schedule/useCombinedSchedule'
import { useScheduleGuard } from './schedule/useScheduleGuard'
import { useScheduleDraftActions } from './schedule/useScheduleDraftActions'
import { useCombinedScheduleActions } from './schedule/useCombinedScheduleActions'
import { useScheduleRevisions } from './schedule/useScheduleRevisions'
import { useScheduleNavigation } from './schedule/useScheduleNavigation'
import { useScheduleAnalytics } from './schedule/useScheduleAnalytics'

const base = useScheduleBase()
const draft = useScheduleDraft(base)
const viewState = useScheduleView(base, draft)
const combined = useCombinedSchedule(base, viewState)
const analytics = useScheduleAnalytics(base, combined)
const guard = useScheduleGuard(base, draft, combined)
const draftActions = useScheduleDraftActions(base, draft, viewState, guard)
const combinedActions = useCombinedScheduleActions(base, combined, viewState)
const revisionState = useScheduleRevisions(base, draft, viewState, guard)
const navigation = useScheduleNavigation({
  base, draft, view: viewState, combined, guard, draftActions, combinedActions, revisions: revisionState,
})

const {
  savedCombinedWeek, weekStart, weekEnd, dates, department, combinedMode, directory, schedules, current,
  departments, departmentDoctors, homeDepartments, busy, error, issues, agentSummary, loadFailed,
  departmentStyle, perform,
} = base
const {
  candidateIds, ruleText, draftSlots, lockedAssignments, canEdit, dirty, locksChanged, rulesChanged,
  slotDialog, editingSlot, slotError, slotForm, resetRules, resetEditor, isLocked, toggleSlotLock,
  openSlot, applySlot, removeSlot,
} = draft
const {
  view, selectedDate, selectedDoctor, visibleDates, visibleDoctors, groups,
  dayLabel, doctorName, viewDate, viewDoctor, ensureDoctorSelection,
} = viewState
const {
  combinedDepartments, combinedCandidates, combinedRuleText, maxConsecutiveWorkDays, minRestDaysPerWeek,
  balanceWeight, consecutiveWeight, combinedPlan, combinedLockedAssignments, combinedCanManage,
  historyAware, historyWeeks,
  combinedDoctorCount, combinedPreferences, combinedLockConflict, combinedCanGenerate, combinedChanged,
  isCombinedSlotLocked, toggleCombinedSlotLock, departmentDoctorsFor, selectAllDepartments, applyCombinedPlan,
} = combined
const {
  analysis: scheduleAnalysis, loading: analyticsLoading, error: analyticsError,
  topDepartments, topRecommendations, load: loadAnalytics,
} = analytics
const { confirmDiscard, beforeUnload } = guard
const { generateDraft, saveDraft } = draftActions
const { generateCombinedDraft, publishCombinedDraft } = combinedActions
const {
  historyOpen, historyLoading, previewLoading, historyError, revisions, selectedRevision,
  selectedRevisionMeta, revisionPreview, revisionDiff, slotSummary, toggleHistory, refreshHistory,
  loadRevisionPreview, compareWithCurrent, confirmRestoreRevision,
} = revisionState
const {
  loadSchedule, selectWeek, selectDepartment, selectScheduleMode, splitCombinedDraft,
  openDepartmentFromOverview, editCombinedSlot, returnToHospitalOverview,
} = navigation

onMounted(() => {
  window.addEventListener('beforeunload', beforeUnload)
  void loadSchedule().then(() => { if (combinedMode.value) void loadAnalytics() })
})
onUnmounted(() => window.removeEventListener('beforeunload', beforeUnload))
</script>

<style scoped src="./schedule/ScheduleView.styles.css"></style>
<style scoped src="./schedule/ScheduleView.styles.controls.css"></style>
