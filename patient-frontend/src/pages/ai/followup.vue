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
          <navigator v-if="item.encounterId" class="source-visit" :url="recordDetailUrl(item.encounterId, 'outpatient')"><text>查看对应门诊病历</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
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

<style scoped>
.source-visit { display: flex; align-items: center; gap: 6rpx; color: var(--yn-teal-mark); margin-top: 12rpx; font-size: 25rpx; }
.care-icon { width: 30rpx; height: 30rpx; display: block; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.page{height:100vh;background:var(--yn-canvas);color:var(--yn-teal-ink);box-sizing:border-box;padding:28rpx}
.hero{padding:34rpx;border-radius:34rpx;background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}
.tag,.title,.sub{display:block}.tag,.section-tag{font-size:19rpx;letter-spacing:3rpx;opacity:.75}.title{font-size:42rpx;font-weight:850;margin:12rpx 0}.sub{font-size:24rpx;line-height:1.7}
.result-card,.section,.flow-card{margin-top:20rpx;padding:27rpx;border-radius:29rpx;background:var(--yn-paper);box-shadow:var(--yn-edge)}
.overview{display:grid;grid-template-columns:repeat(3,1fr);gap:0;margin:20rpx 0 22rpx;padding:22rpx 0;border-radius:28rpx;background:var(--yn-paper);box-shadow:none}.overview view{position:relative;text-align:center}.overview view+view::before{content:'';position:absolute;left:0;top:10rpx;bottom:10rpx;width:1rpx;background:var(--yn-neutral)}.overview b,.overview text{display:block}.overview b{font-size:38rpx;line-height:1;color:var(--yn-teal-ink);font-weight:900}.overview text{margin-top:10rpx;font-size:20rpx;color:var(--yn-muted);font-weight:700}
.section-head,.result-head{display:flex;justify-content:space-between;gap:18rpx;align-items:flex-start}.section-tag{display:block;color:var(--yn-teal-text)}.section-title{display:block;margin:5rpx 0 8rpx;font-size:30rpx;font-weight:850}.section-desc{display:block;margin-bottom:18rpx;font-size:22rpx;color:var(--yn-muted);line-height:1.5}.section-head button,.task-card button{margin:0;background:var(--yn-neutral);color:var(--yn-teal-ink);border-radius:16rpx}.refresh-btn{width:74rpx!important;height:54rpx!important;line-height:54rpx!important;padding:0!important;font-size:21rpx!important;border-radius:18rpx!important;flex:none}
.task-group{border:1rpx solid var(--yn-line);border-radius:25rpx;background:var(--yn-paper);overflow:hidden}.task-group+.task-group{margin-top:16rpx}.group-head{display:flex;align-items:center;gap:16rpx;padding:22rpx}.group-icon{width:58rpx;height:58rpx;border-radius:18rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-weight:900}.group-main{flex:1;min-width:0}.group-title,.group-desc{display:block}.group-title{font-size:27rpx;font-weight:900;color:var(--yn-teal-ink)}.group-desc{margin-top:7rpx;font-size:20rpx;color:var(--yn-muted)}.group-count{text-align:center;min-width:62rpx}.group-count b,.group-count text{display:block}.group-count b{font-size:31rpx;color:var(--yn-teal-ink)}.group-count text{margin-top:2rpx;font-size:18rpx;color:var(--yn-muted)}.group-tasks{padding:0 16rpx 16rpx}
.task-card,.plan-card{display:flex;align-items:center;gap:16rpx;padding:19rpx;border:1rpx solid var(--yn-line);border-radius:21rpx;background:var(--yn-paper)}.task-card+.task-card,.plan-card+.plan-card{margin-top:13rpx}.task-date{width:65rpx;flex:none;text-align:center}.task-date b,.task-date text{display:block}.task-date b{font-size:30rpx;color:var(--yn-teal-text)}.task-date text{font-size:18rpx;color:var(--yn-muted)}.task-main,.plan-main{flex:1;min-width:0}.task-title,.task-sub,.task-purpose,.plan-name,.plan-meta,.plan-tip{display:block}.task-title,.plan-name{font-size:25rpx;font-weight:850}.task-sub,.plan-meta{margin-top:6rpx;font-size:19rpx;color:var(--yn-muted)}.task-purpose,.plan-tip{margin-top:7rpx;font-size:19rpx;color:var(--yn-muted);line-height:1.4}.plan-icon{width:55rpx;height:55rpx;border-radius:17rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center;font-weight:850}.plan-count b{font-size:28rpx;color:var(--yn-teal-ink)}.plan-count text{font-size:19rpx;color:var(--yn-muted)}.progress{height:8rpx;margin-top:12rpx;border-radius:8rpx;background:var(--yn-neutral)}.progress i{display:block;height:100%;border-radius:8rpx;background:var(--yn-teal-light)}
.empty{text-align:center;color:var(--yn-muted);font-size:22rpx;padding:28rpx;line-height:1.6}.empty-title{display:block;font-size:25rpx;color:var(--yn-teal-ink);font-weight:800;margin-bottom:6rpx}
.result-card.safe{background:var(--yn-hover)}.result-card.danger{background:#fff1ef}.result-badge{padding:10rpx 16rpx;border-radius:999rpx;background:var(--yn-teal-light);color:var(--yn-teal-ink);font-size:21rpx;font-weight:800}.result-card.danger .result-badge{background:#ffe0dc;color:#d65144}.result-text{display:block;margin-top:14rpx;font-size:24rpx;line-height:1.7;color:var(--yn-teal-ink)}.result-actions{margin-top:16rpx;padding:16rpx;border-radius:18rpx;background:var(--yn-paper);font-size:21rpx;color:var(--yn-muted);line-height:1.6}
.flow-row{display:flex;align-items:center;gap:14rpx;margin-top:18rpx}.flow-row b{width:44rpx;height:44rpx;border-radius:14rpx;background:var(--yn-neutral);color:var(--yn-teal-ink);display:flex;align-items:center;justify-content:center}.flow-row text{font-size:24rpx;color:var(--yn-teal-text)}.bottom-space{height:42rpx}
.mask{position:fixed;z-index:99;inset:0;background:var(--yn-overlay);display:flex;align-items:flex-end}.form-sheet{box-sizing:border-box;width:100%;height:88vh;padding:28rpx 30rpx 24rpx;border-radius:35rpx 35rpx 0 0;background:var(--yn-paper);display:flex;flex-direction:column;overflow:hidden;box-shadow:var(--yn-edge)}.form-head{flex:none;display:flex;justify-content:space-between;align-items:center;padding-bottom:10rpx}.form-head text,.form-head b,.form-head em{display:block;font-style:normal}.form-head text{font-size:18rpx;color:var(--yn-teal-text);letter-spacing:2rpx}.form-head b{font-size:32rpx;margin-top:4rpx}.form-head em{margin-top:4rpx;font-size:22rpx;color:var(--yn-muted)}.form-head button{margin:0;background:var(--yn-neutral);border-radius:16rpx}.form-body{height:calc(88vh - 230rpx);min-height:0}.form-guide{padding:18rpx;border-radius:20rpx;background:var(--yn-hover);margin:8rpx 0 18rpx}.form-guide b,.form-guide text{display:block}.form-guide b{font-size:24rpx}.form-guide text{margin-top:6rpx;font-size:21rpx;color:var(--yn-teal-text);line-height:1.6}.form-body label{display:block;margin:24rpx 0 11rpx;font-size:24rpx;font-weight:800}.options{display:flex;flex-wrap:wrap;gap:10rpx}.options text{padding:13rpx 17rpx;border-radius:16rpx;background:var(--yn-neutral);color:var(--yn-muted);font-size:21rpx}.options text.active{background:var(--yn-teal-light);color:var(--yn-teal-ink);font-weight:800}.form-body input{box-sizing:border-box;width:100%;height:82rpx;line-height:82rpx;padding:0 20rpx;border-radius:18rpx;background:var(--yn-hover);font-size:25rpx;color:var(--yn-ink)}.form-body textarea{box-sizing:border-box;width:100%;height:165rpx;padding:20rpx;border-radius:18rpx;background:var(--yn-hover);font-size:24rpx;line-height:1.6;color:var(--yn-ink)}.safety-tip{margin-top:22rpx;padding:18rpx;border-radius:17rpx;background:var(--yn-teal-light);color:var(--yn-teal-text);font-size:20rpx;line-height:1.6}.safety-tip b,.safety-tip text{display:block}.scroll-space{height:35rpx}.submit{flex:none;margin-top:16rpx;background:var(--yn-accent);color:var(--yn-accent-ink);border-radius:20rpx;font-weight:850}

/* PUMCH mini-program visual alignment */
.page { color: var(--yn-ink); background: var(--yn-canvas); }
.hero, .top-card, .intro {
  color: var(--yn-ink);
  background: #fff !important;
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
.title, .heading, .section-title, .sheet-title, .picker-title, .block-title,
.summary-title, .group-title, .task-title, .plan-name, .medicine-name,
.patient-name, .empty-title, .slot-name, .warning-title {
  color: var(--yn-ink);
}
.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: var(--yn-teal-mark);
}
.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.warning-item, .empty, .state, .tips, .loading-card, .empty-card,
.medicine-card, .prescription-picker, .hint-card, .receipt, .options,
.composer, .ai-note, .summary-card, .block, .task-group, .task-card,
.plan-card, .doctor-note, .quick, .recommend {
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  box-shadow: none;
}
button { border-radius: 6rpx; }
input, textarea {
  border: 1rpx solid #CFD8D2;
  border-radius: 6rpx;
  background: #fff;
  color: var(--yn-ink);
}
.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border: 1rpx solid var(--yn-accent);
  border-radius: 6rpx;
  background: var(--yn-accent) !important;
  color: var(--yn-accent-ink) !important;
}
.secondary, .manual, .back-button, .action, .quick {
  border: 1rpx solid var(--yn-teal-mark);
  border-radius: 6rpx;
  background: #fff !important;
  color: var(--yn-teal-mark) !important;
}
.ai .bubble, .bubble, .related text, .doctor-note, .summary-card, .block,
.hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  background: #fff;
  color: var(--yn-ink);
}
.user .bubble, .bubble.patient {
  border-color: #A9CDB8;
  background: #EAF3ED;
  color: var(--yn-ink);
}
.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border: 1rpx solid var(--yn-line);
  border-radius: 8rpx;
  background: #fff;
}
.slot.selected, .options text.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.slot.selected .slot-name, .slot.selected .remaining {
  color: #fff;
}
.status.confirmed, .status.processed, .rx-status.ready, .report-status.done,
.result-badge, .period-filter.active {
  border-color: var(--yn-teal-mark);
  background: var(--yn-teal-mark);
  color: #fff;
}
.progress i { background: var(--yn-teal-mark); }
.composer {
  border-top: 1rpx solid var(--yn-line);
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}
.empty-icon, .loading-icon, .report-icon, .rx-icon, .medicine-no,
.group-icon, .plan-icon, .summary-icon, .hint-icon, .advice-icon,
.alarm, .patient-avatar {
  border-radius: 50%;
}
.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: var(--yn-line);
}

/* PUMCH visual treatment. Keeps page structure and content intact. */
.page {
  --yn-canvas: #FFFFFF;
  --yn-paper: #FFFFFF;
  --yn-ink: #202621;
  --yn-muted: #4D5751;
  --yn-subtle: #4D5751;
  --yn-line: #D5DAD6;
  --yn-rail: #EEF0EE;
  --yn-neutral: #F2F4F2;
  --yn-hover: #F7F8F7;
  --yn-teal-light: #E8F2EC;
  --yn-teal: #477F6B;
  --yn-teal-strong: #E8F2EC;
  --yn-teal-border: #D5DAD6;
  --yn-teal-mark: #477F6B;
  --yn-teal-ink: #202621;
  --yn-teal-text: #477F6B;
  --yn-focus: #477F6B;
  --yn-accent: #477F6B;
  --yn-accent-hover: #3B6F5D;
  --yn-accent-ink: #FFFFFF;
  --yn-radius-card: 8rpx;
  --yn-radius-dialog: 10rpx;
  --yn-edge: inset 0 0 0 1rpx #D5DAD6;
  --yn-floating-shadow: none;
  color: #202621;
  background: #FFFFFF;
}

.form-sheet .options {
  display: flex;
  flex-wrap: wrap;
  gap: 12rpx;
  padding: 0;
  border: 0 !important;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
}

.form-sheet .options text {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 56rpx;
  margin: 0;
  padding: 0 18rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 8rpx;
  box-sizing: border-box;
}

.hero, .top-card, .intro {
  color: #202621;
  background: #FFFFFF;
  border: 1rpx solid #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

.title, .heading, .section-title, .sheet-title, .picker-title,
.block-title, .summary-title, .group-title, .task-title, .plan-name,
.medicine-name, .patient-name, .empty-title, .slot-name, .warning-title {
  color: #202621;
}

.sub, .answer, .desc, .section-desc, .task-sub, .task-purpose,
.plan-meta, .plan-tip, .report-time, .picker-tip, .muted, .subheading {
  color: #4D5751;
}

.eyebrow, .tag, .section-tag, .section-index, .picker-tag, .section-label {
  color: #477F6B;
}

.card, .guide, .result, .result-card, .section, .flow-card, .topic,
.empty, .state, .tips, .loading-card, .empty-card, .medicine-card,
.prescription-picker, .hint-card, .receipt, .options, .composer,
.ai-note, .summary-card, .block, .task-group, .task-card, .plan-card,
.doctor-note, .quick, .recommend, .overview > view, .report-picker {
  border-color: #D5DAD6;
  border-radius: 12rpx;
  box-shadow: none;
}

input, textarea {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

button {
  border-radius: 10rpx;
}

.primary, .send, .submit, .print-button, .confirm, .report-btn {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #477F6B !important;
  color: #FFFFFF !important;
}

.secondary, .manual, .back-button, .action, .quick {
  border-color: #477F6B;
  border-radius: 10rpx;
  background: #FFFFFF !important;
  color: #477F6B !important;
}

.ai .bubble, .bubble, .related text, .doctor-note, .summary-card,
.block, .hint-card, .form-guide, .usage-box, .missed, .result-actions {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
  color: #202621;
}

.user .bubble, .bubble.patient {
  border-color: #B8D8C6;
  background: #E8F2EC;
  color: #202621;
}

.slot, .task-card, .plan-card, .prescription-item, .report-item,
.indicator-item, .medicine-card, .topic {
  border-color: #D5DAD6;
  border-radius: 10rpx;
  background: #FFFFFF;
}

.slot.selected, .options text.active, .status.confirmed, .status.processed,
.rx-status.ready, .report-status.done, .result-badge, .period-filter.active {
  border-color: #477F6B;
  background: #477F6B;
  color: #FFFFFF;
}

.slot.selected .slot-name, .slot.selected .remaining {
  color: #FFFFFF;
}

.progress i {
  background: #477F6B;
}

.composer {
  border-color: #D5DAD6;
  border-radius: 10rpx 10rpx 0 0;
  box-shadow: none;
}

.info-row, .meta-line, .advice-row, .confirm-row, .sheet-head {
  border-color: #D5DAD6;
}

/* Preserve urgent and abnormal state colors. */
.result-card.danger {
  border-color: #E8B2AA;
  background: #FFF2F0;
}

</style>
