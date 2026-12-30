<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="title">智能随访</text>
      <text class="sub">就诊后按计划填写恢复情况，提交后可查看随访反馈。</text>
    </view>

    <view class="overview">
      <view>
        <b>{{ pending.length }}</b>
        <text>待填写</text>
      </view>
      <view>
        <b>{{ plans.length }}</b>
        <text>随访计划</text>
      </view>
      <view>
        <b>{{ completedTotal }}</b>
        <text>已完成</text>
      </view>
    </view>

    <view v-if="lastResult" :class="['result-card', lastResult.abnormalFlag === 1 ? 'danger' : 'safe']">
      <view class="result-head">
        <view>
          <text class="section-title">最近一次随访反馈</text>
        </view>
        <text class="result-badge">{{ lastResult.abnormalFlag === 1 ? '请留意反馈' : '已提交' }}</text>
      </view>
      <text class="result-text">{{ lastResult.aiAnalysis || '已收到您的随访记录。' }}</text>
    </view>

    <view class="section">
      <view class="section-head">
        <view>
          <text class="section-title">待填写随访</text>
          <text class="section-desc">请按计划填写。提交后可查看根据问卷规则生成的提示。</text>
        </view>
        <button class="refresh-btn" size="mini" :loading="loading" @tap="loadData">刷新</button>
      </view>

      <view v-for="group in groupedPending" :key="group.planId" class="task-group">
        <view class="group-head" @tap="toggleGroup(group.planId)">
          <view class="group-icon"><image class="care-icon" src="/static/icons/care/calendar-check.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view class="group-main">
            <text class="group-title">{{ group.name }}</text>
            <text class="group-desc">{{ group.items.length }} 次待填写</text>
          </view>
          <view class="group-count">
            <b>{{ group.items.length }}</b>
            <text>{{ isExpanded(group.planId) ? '收起' : '进入' }}</text>
          </view>
        </view>

        <view v-if="isExpanded(group.planId)" class="group-tasks">
          <view v-for="item in group.items" :key="item.id" class="task-card">
            <view class="task-date">
              <b>{{ day(item.followUpTime) }}</b>
              <text>{{ month(item.followUpTime) }}</text>
            </view>
            <view class="task-main">
              <text class="task-title">第 {{ groupTaskOrder(group, item) }} 次随访</text>
              <text class="task-sub">{{ timeText(item.followUpTime) }}</text>
              <text class="task-purpose">反馈体温、症状变化、服药情况、伤口恢复</text>
            </view>
            <button size="mini" @tap="openSubmit(item)">填写</button>
          </view>
        </view>
      </view>

      <view v-if="!loading && !pending.length" class="empty">
        <text class="empty-title">当前没有待填写任务</text>
        <text>如果医生创建了新的随访计划，任务会自动出现在这里。</text>
      </view>
    </view>

    <view class="section">
      <text class="section-title">我的随访计划</text>
      <text class="section-desc">这里显示医生安排的随访节奏，以及你已经完成了多少次。</text>

      <view v-for="item in plans" :key="item.id" class="plan-card">
        <view class="plan-icon"><image class="care-icon" src="/static/icons/care/calendar-check.svg" mode="aspectFit" aria-hidden="true" /></view>
        <view class="plan-main">
          <text class="plan-name">{{ displayPlanName(item.disease) }}</text>
          <text class="plan-meta">{{ displayPlanType(item.planType) }}　共 {{ item.totalTimes || 0 }} 次{{ item.demo ? '（演示）' : '' }}</text>
          <navigator v-if="item.encounterId" class="source-visit" :url="recordDetailUrl(item.encounterId, 'outpatient')">
            <view class="navigator-inline"><text>查看对应门诊病历</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </navigator>
          <view class="progress">
            <i :style="{ width: progress(item) + '%' }"></i>
          </view>
          <text class="plan-tip">完成进度 {{ progress(item) }}%</text>
        </view>
        <view class="plan-count">
          <b>{{ item.completedTimes || 0 }}</b>
          <text>/{{ item.totalTimes || 0 }}</text>
        </view>
      </view>

      <view v-if="!loading && !plans.length" class="empty">
        <text class="empty-title">暂无随访计划</text>
        <text>完成就诊后，医生可以为你创建术后、用药或慢病随访计划。</text>
      </view>
    </view>

    <view class="flow-card">
      <text class="section-title">随访流程</text>
      <view class="flow-row"><b>1</b><text>医生创建随访计划</text></view>
      <view class="flow-row"><b>2</b><text>患者按计划填写恢复情况</text></view>
      <view class="flow-row"><b>3</b><text>查看随访反馈</text></view>
    </view>

    <view class="bottom-space"></view>

    <view v-if="showForm" class="mask">
      <view class="form-sheet">
        <view class="form-head">
          <view>
            <b>恢复情况反馈</b>
            <em>{{ current ? planName(current.planId) : '随访任务' }}</em>
          </view>
          <button @tap="showForm = false">×</button>
        </view>

        <scroll-view class="form-body" scroll-y :show-scrollbar="true" :enhanced="true">
          <view class="form-guide">
            <b>填写后会发生什么？</b>
            <text>系统会保存你填写的体温、症状、服药和伤口情况，并提示需要注意的内容。</text>
          </view>

          <label>整体恢复情况</label>
          <view class="options">
            <text v-for="x in recoveryOptions" :key="x" :class="{ active: form.recovery === x }" @tap="form.recovery = x">{{ x }}</text>
          </view>

          <label>当前体温（℃）</label>
          <input v-model="form.temperature" type="digit" placeholder="例如 36.7" />

          <label>目前仍有的不适或新症状</label>
          <textarea v-model="form.symptoms" placeholder="请如实填写，例如：咳嗽、疼痛、胸闷、伤口红肿、没有明显不适等" />

          <label>服药情况</label>
          <view class="options">
            <text v-for="x in medicineOptions" :key="x" :class="{ active: form.medicine === x }" @tap="form.medicine = x">{{ x }}</text>
          </view>

          <label>伤口情况</label>
          <input v-model="form.wound" placeholder="如无伤口请填写“无”" />

          <view class="safety-tip">
            <b>需要及时联系医生的情况</b>
            <text>报告体温达到 39℃、症状加重或自行停药时会标记为需要关注。若出现呼吸困难、剧烈胸痛或大量出血等紧急症状，请立即拨打 120 或前往急诊。</text>
          </view>

          <view class="scroll-space"></view>
        </scroll-view>

        <button class="submit" :loading="submitting" @tap="submitForm">提交随访</button>
      </view>
    </view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { recordDetailUrl, getGatewayFollowUpPlans, getGatewayPendingFollowUps, submitGatewayFollowUp } from '@/api/gateway-visit-records'
import { getFollowUpDetail, getFollowUpPlans, getPendingFollowUps, submitFollowUp } from '@/api/patient'
import type { FollowUpPlan, FollowUpRecord } from '@/types/api'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

type TaskId = number | string
type Plan = Omit<FollowUpPlan, 'id'> & { id: TaskId; encounterId?: string | null; demo?: boolean }
type Task = Omit<FollowUpRecord, 'id' | 'planId'> & { id: TaskId; planId?: TaskId }
type FollowUpDetail = Pick<FollowUpRecord, 'aiAnalysis' | 'abnormalFlag'>

const loading = ref(false)
const submitting = ref(false)
const showForm = ref(false)
const plans = ref<Plan[]>([])
const pending = ref<Task[]>([])
const current = ref<Task>()
const lastResult = ref<FollowUpDetail | null>(null)
const expandedPlanIds = ref<TaskId[]>([])

const recoveryOptions = ['明显好转', '略有好转', '无明显变化', '症状加重']
const medicineOptions = ['按时服药', '偶尔漏服', '已自行停药', '未开药']
const form = reactive({
  recovery: '略有好转',
  temperature: '36.7',
  symptoms: '',
  medicine: '按时服药',
  wound: '无'
})

const completedTotal = computed(() => plans.value.reduce((n, x) => n + (x.completedTimes || 0), 0))
const groupedPending = computed(() => {
  const map = new Map<TaskId, { planId: TaskId; name: string; items: Task[] }>()
  pending.value.forEach(item => {
    const planId = item.planId || 0
    if (!map.has(planId)) {
      map.set(planId, { planId, name: planName(planId), items: [] })
    }
    map.get(planId)!.items.push(item)
  })
  return Array.from(map.values()).map(group => ({
    ...group,
    items: group.items.slice().sort((a, b) => toDate(a.followUpTime).getTime() - toDate(b.followUpTime).getTime())
  }))
})

const progress = (x: Plan) => Math.min(100, Math.round(((x.completedTimes || 0) / Math.max(1, x.totalTimes || 1)) * 100))
const displayPlanName = (name?: string) => (name || '康复随访计划').replace(/[（(]演示[）)]/g, '')
const displayPlanType = (type?: string) => (type || '智能随访')
  .replace(/^AI\s*/i, '')
  .replace(/[（(]演示[）)]/g, '')
  .trim() || '智能随访'
const planName = (id?: TaskId) => displayPlanName(plans.value.find(x => x.id === id)?.disease || '康复情况随访')
const groupTaskOrder = (group: { items: Task[] }, x: Task) => group.items.findIndex(y => y.id === x.id) + 1 || 1
const toDate = (v?: string) => (v ? new Date(v) : new Date())
const day = (v?: string) => String(toDate(v).getDate()).padStart(2, '0')
const month = (v?: string) => `${toDate(v).getMonth() + 1}月`
const timeText = (v?: string) => {
  if (!v) return '待提醒'
  const d = toDate(v)
  const diff = d.getTime() - Date.now()
  return diff > 86400000 ? `${Math.ceil(diff / 86400000)}天后随访` : diff > 0 ? '今日待填写' : '已到随访时间'
}

async function loadData() {
  loading.value = true
  try {
    if (USE_UNIFIED_GATEWAY) {
      const [resultPlans, resultTasks] = await Promise.all([getGatewayFollowUpPlans(), getGatewayPendingFollowUps()])
      plans.value = resultPlans.items.map(item => ({ id: item.id, disease: item.disease, planType: item.plan_type,
        encounterId: item.encounter_id, demo: item.demo,
        totalTimes: item.total_times, completedTimes: item.completed_times }))
      pending.value = resultTasks.items.map(item => ({ id: item.id, planId: item.plan_id,
        followUpTime: new Date(item.due_at_ms).toISOString() }))
      return
    }
    const [p, r] = await Promise.all([
      getFollowUpPlans({ page: 1, size: 20 }),
      getPendingFollowUps({ page: 1, size: 30 })
    ])
    plans.value = p.content || []
    pending.value = r.content || []
  } catch (e) {
    showError(e)
  } finally {
    loading.value = false
  }
}

function isExpanded(planId: TaskId) {
  return expandedPlanIds.value.includes(planId)
}

function toggleGroup(planId: TaskId) {
  if (isExpanded(planId)) {
    expandedPlanIds.value = expandedPlanIds.value.filter(id => id !== planId)
  } else {
    expandedPlanIds.value = [...expandedPlanIds.value, planId]
  }
}

function openSubmit(item: Task) {
  current.value = item
  form.recovery = ''
  form.temperature = ''
  form.symptoms = ''
  form.medicine = ''
  form.wound = ''
  showForm.value = true
}

async function submitForm() {
  if (!current.value || submitting.value) return
  if (!form.symptoms.trim()) {
    return uni.showToast({ title: '请填写当前症状', icon: 'none' })
  }
  submitting.value = true
  try {
    const id = current.value.id
    let detail: FollowUpDetail
    if (USE_UNIFIED_GATEWAY) {
      const result = await submitGatewayFollowUp(String(id), { ...form })
      detail = { aiAnalysis: result.ai_analysis ?? undefined, abnormalFlag: result.abnormal_flag ?? undefined }
    } else {
      await submitFollowUp(Number(id), { ...form })
      detail = await getFollowUpDetail(Number(id)) as FollowUpDetail
    }
    lastResult.value = detail
    showForm.value = false

    if (detail.abnormalFlag === 1) {
      uni.showModal({
        confirmColor: '#8D452F',
        title: '请留意随访反馈',
        content: detail.aiAnalysis || '建议尽快联系医生并安排复诊。',
        showCancel: false,
        confirmText: '查看反馈'
      })
    } else {
      uni.showModal({
        confirmColor: '#8D452F',
        title: '随访已提交',
        content: detail.aiAnalysis || '已收到您的随访记录。',
        showCancel: false,
        confirmText: '知道了'
      })
    }
    await loadData()
  } catch (e) {
    showError(e)
  } finally {
    submitting.value = false
  }
}

onMounted(loadData)
</script>

<style scoped src="./followup-style.css"></style>
