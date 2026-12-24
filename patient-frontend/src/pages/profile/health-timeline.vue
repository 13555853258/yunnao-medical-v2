<template>
  <view class="page">
    <view v-if="!signedIn" class="state">
      <text>请先登录患者账号查看健康档案。</text>
      <navigator class="link" url="/pages/auth/index"><text>前往登录</text><image class="icon-svg link-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    </view>
    <template v-else>
      <view class="summary">
        <view class="heading">
          <text class="section-title">健康概况</text>
          <navigator class="link" url="/pages/profile/edit"><text>编辑资料</text><image class="icon-svg link-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
        </view>
        <view v-if="profileError" class="state profile-state">
          <text>基本资料暂时无法加载</text>
          <button class="text-button" @tap="refreshProfile">重试</button>
        </view>
        <view v-else-if="profileLoading" class="profile-state">正在读取基本资料…</view>
        <template v-else>
          <view class="summary-row">
            <text class="label">{{ USE_UNIFIED_GATEWAY ? '既往病史（慢性病）' : '既往病史' }}</text>
            <text>{{ profile.pastHistory || '未填写' }}</text>
          </view>
          <view class="summary-row">
            <text class="label">过敏史</text>
            <text>{{ profile.allergyHistory || '未填写' }}</text>
          </view>
        </template>
        <view class="summary-row">
          <text class="label">近期处方用药</text>
          <navigator v-if="latestMedication" class="medication-link" :url="latestMedication.url">
            <text>{{ latestMedication.medicines?.join('、') }}</text><image class="icon-svg link-arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
          </navigator>
          <text v-else>{{ records.prescriptions.failed ? '处方暂时无法加载' : loading ? '正在读取处方…' : '暂无用药记录' }}</text>
          <view v-if="latestMedication" class="metadata">
            <text>记录来源 {{ formatPatientDate(latestMedication.date) }}处方</text><text v-if="latestMedication.demo" class="demo-tag">演示数据</text>
          </view>
        </view>
      </view>

      <view class="timeline-heading">
        <text class="section-title">健康记录时间线</text>
      </view>
      <view v-if="failedLabels.length" class="state error-state">
        <text>{{ failedLabels.join('、') }}暂时无法加载</text>
        <button class="text-button" :disabled="loading" @tap="retryFailed">重试</button>
      </view>
      <view v-if="loading && !events.length" class="state">正在读取健康记录…</view>
      <view v-else-if="!events.length && !failedLabels.length" class="state">暂无就诊、检查报告和处方记录。</view>
      <view v-for="group in groups" :key="group.date" class="date-group">
        <text class="date">{{ group.date }}</text>
        <view class="date-records">
          <navigator v-for="event in group.items" :key="event.key" :url="event.url" class="event">
            <view class="event-info">
              <view class="kind-row"><text class="kind">{{ event.sourceLabel }}</text><text v-if="event.demo" class="demo-tag">演示数据</text></view>
              <text class="event-title">{{ event.title }}</text>
              <text v-if="event.detail" class="metadata">{{ event.detail }}</text>
            </view>
            <image class="icon-svg arrow" src="/static/icons/portal/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
          </navigator>
        </view>
      </view>
      <button v-if="hasMore" class="load-more" :loading="loading" :disabled="loading" @tap="loadMore">加载更多</button>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { timelineLoaders, timelineSourceLabels, type TimelineEvent, type TimelineSource } from '@/api/health-timeline'
import { useAuthStore } from '@/stores/auth'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { formatPatientDate } from '@/utils/patient-date'
import { getPatientHealthInfo } from '@/utils/patient-health-profile'

interface SourceState {
  items: TimelineEvent[]
  nextPage: number
  hasMore: boolean
  failed: boolean
}

type LabeledEvent = TimelineEvent & { sourceLabel: string }

const auth = useAuthStore()
const sources: TimelineSource[] = USE_UNIFIED_GATEWAY
  ? ['outpatient', 'consult', 'reports', 'prescriptions']
  : ['outpatient', 'reports', 'prescriptions']
const emptySource = (): SourceState => ({ items: [], nextPage: 1, hasMore: true, failed: false })
const records = reactive<Record<TimelineSource, SourceState>>({
  outpatient: emptySource(), consult: emptySource(), reports: emptySource(), prescriptions: emptySource(),
})
const signedIn = ref(false)
const loading = ref(false)
const profileLoading = ref(false)
const profileError = ref(false)
let activeToken = ''

const profile = computed(() => USE_UNIFIED_GATEWAY
  ? {
      pastHistory: auth.gatewayProfile?.chronic_diseases?.join('、'),
      allergyHistory: auth.gatewayProfile?.allergies?.join('、'),
    }
  : getPatientHealthInfo(auth.patient?.id, auth.patient))

const byNewest = (left: TimelineEvent, right: TimelineEvent) => (right.date ?? -Infinity) - (left.date ?? -Infinity) || left.key.localeCompare(right.key)
const latestMedication = computed(() => records.prescriptions.items
  .filter(item => item.medicines?.length)
  .sort(byNewest)[0])
const events = computed<LabeledEvent[]>(() => sources.flatMap(source =>
  records[source].items.map(item => ({ ...item, sourceLabel: timelineSourceLabels[source] }))).sort(byNewest))

const groups = computed(() => {
  const dates = new Map<string, LabeledEvent[]>()
  for (const event of events.value) {
    const date = formatPatientDate(event.date)
    const existing = dates.get(date)
    if (existing) existing.push(event)
    else dates.set(date, [event])
  }
  return Array.from(dates, ([date, items]) => ({ date, items }))
})

const failedLabels = computed(() => sources.filter(source => records[source].failed).map(source => timelineSourceLabels[source]))
const hasMore = computed(() => sources.some(source => records[source].hasMore && !records[source].failed))

function sessionToken() {
  return String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
}

function syncSession() {
  const token = sessionToken()
  signedIn.value = Boolean(token)
  if (activeToken === token) return
  activeToken = token
  for (const source of sources) records[source] = emptySource()
  loading.value = false
  profileLoading.value = false
  profileError.value = false
}

async function refreshProfile() {
  const token = activeToken
  if (!token || profileLoading.value) return
  profileLoading.value = true
  profileError.value = false
  try {
    await auth.loadProfile()
  } catch {
    if (token === sessionToken()) profileError.value = true
  } finally {
    if (token === activeToken) syncSession()
    if (token === activeToken) profileLoading.value = false
  }
}

async function loadSources(selected: TimelineSource[]) {
  if (!selected.length || loading.value || !activeToken) return
  const token = activeToken
  loading.value = true
  const results = await Promise.allSettled(selected.map(source => timelineLoaders[source](records[source].nextPage)))
  if (token !== activeToken) return
  if (token !== sessionToken()) {
    syncSession()
    return
  }
  results.forEach((result, index) => {
    const state = records[selected[index]]
    state.failed = result.status === 'rejected'
    if (result.status === 'fulfilled') {
      const known = new Set(state.items.map(item => item.key))
      state.items.push(...result.value.items.filter(item => !known.has(item.key)))
      state.nextPage += 1
      state.hasMore = result.value.hasMore
    }
  })
  loading.value = false
}

const retryFailed = () => loadSources(sources.filter(source => records[source].failed))
const loadMore = () => loadSources(sources.filter(source => records[source].hasMore && !records[source].failed))

onShow(() => {
  syncSession()
  void refreshProfile()
  void loadSources(sources.filter(source => records[source].nextPage === 1 && !records[source].failed))
})
</script>

<style scoped>
.page { min-height: 100vh; box-sizing: border-box; padding: 24rpx 24rpx calc(36rpx + env(safe-area-inset-bottom)); background: var(--yn-canvas); color: var(--yn-ink); }
.summary { padding: 18rpx 22rpx; border: 1rpx solid var(--yn-line); border-left: 6rpx solid var(--yn-accent); border-radius: 10rpx; background: var(--yn-paper); }
.heading { display: flex; align-items: center; justify-content: space-between; gap: 10rpx; padding-bottom: 8rpx; }
.section-title { display: block; font-size: 32rpx; font-weight: 750; }
.link { display: inline-flex; flex: none; align-items: center; gap: 4rpx; color: var(--yn-accent-hover); font-size: 25rpx; line-height: 1.55; }
.link-arrow { width: 24rpx; height: 24rpx; }
.summary-row { padding: 15rpx 0; border-top: 1rpx solid var(--yn-line); font-size: 27rpx; line-height: 1.55; overflow-wrap: anywhere; }
.summary-row:last-child { padding-bottom: 4rpx; }
.label, .metadata { display: block; color: var(--yn-muted); }
.metadata { display: flex; align-items: baseline; gap: 8rpx; }
.label { margin-bottom: 5rpx; font-size: 24rpx; }
.medication-link { display: inline-flex; align-items: center; gap: 4rpx; color: var(--yn-accent-hover); }
.demo-tag { color: #8a968f; font-size: 20rpx; font-weight: 500; }
.metadata { margin-top: 5rpx; font-size: 23rpx; line-height: 1.45; }
.timeline-heading { margin: 28rpx 0 14rpx; }
.date-group { margin-top: 16rpx; }
.date { display: block; padding: 7rpx 12rpx; background: var(--yn-teal-light); color: var(--yn-accent-hover); font-size: 24rpx; font-weight: 700; }
.date-records { padding-left: 13rpx; border-left: 2rpx solid var(--yn-rail); }
.event { display: flex; align-items: center; justify-content: space-between; gap: 12rpx; padding: 14rpx 12rpx; border-bottom: 1rpx solid var(--yn-line); }
.event-info { flex: 1; min-width: 0; }
.kind, .event-title { display: block; overflow-wrap: anywhere; }
.kind-row { display: flex; align-items: baseline; gap: 8rpx; }
.kind { color: var(--yn-accent-hover); font-size: 23rpx; font-weight: 650; }
.event-title { margin-top: 4rpx; font-size: 28rpx; font-weight: 700; line-height: 1.45; }
.arrow { flex: none; width: 28rpx; height: 28rpx; }
.state { padding: 16rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; color: var(--yn-muted); font-size: 25rpx; line-height: 1.55; }
.state .link { margin-top: 8rpx; }
.profile-state { margin: 8rpx 0; color: var(--yn-muted); font-size: 24rpx; }
.error-state { background: var(--yn-hover); }
.text-button { display: inline-block; margin: 0 0 0 8rpx; padding: 0 8rpx; background: transparent; color: var(--yn-accent-hover); font-size: 24rpx; line-height: 42rpx; }
.load-more { margin-top: 20rpx; border: 1rpx solid var(--yn-accent); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-accent-hover); font-size: 26rpx; }
</style>
