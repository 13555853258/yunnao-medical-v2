<template>
  <view class="page">
    <view v-if="!USE_UNIFIED_GATEWAY" class="notice">医院知识库通过联合网关提供。</view>
    <view v-else-if="!signedIn" class="notice">
      <text>{{ status || '登录后查看医院审核发布的就医说明。' }}</text>
      <navigator class="notice-link" url="/pages/auth/index">
        <view class="navigator-inline"><text>前往登录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </view>
    <template v-else>
      <view class="search-row">
        <input v-model="searchInput" class="search-input" type="text" confirm-type="search" maxlength="80"
          placeholder="搜索初诊材料、门诊时间、检查项目" @confirm="submitSearch" />
        <button class="search-button" @tap="submitSearch">搜索</button>
      </view>
      <view class="category-list">
        <button v-for="option in categories" :key="option.label" class="category"
          :class="{ selected: category === option.value }" @tap="selectCategory(option.value)">{{ option.label }}</button>
      </view>

      <view v-if="loading" class="notice">正在查询就医说明…</view>
      <view v-else-if="status" class="notice">
        <text>{{ status }}</text>
        <button class="text-button" @tap="loadKnowledge">重试</button>
      </view>
      <template v-else>
        <view v-if="needsExam || matchingOrders.length" class="exam-panel">
          <text class="section-title">{{ needsExam ? '请选择具体检查项目' : '我的检查单' }}</text>
          <text v-if="needsExam" class="exam-hint">请按检查单上的项目名称查询准备说明。</text>
          <navigator v-for="order in matchingOrders" :key="order.id" class="order-link"
            :url="`/pages/reports/detail?id=${encodeURIComponent(order.id)}`">
            <text>{{ cleanExamName(order.itemName) }}</text>
            <view class="navigator-inline"><text class="link-tail">查看检查单</text>
            <image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </navigator>
          <view v-if="needsExam && examOptions.length" class="category-list exam-options">
            <button v-for="option in examOptions" :key="option" class="category"
              @tap="selectExam(option)">{{ option }}</button>
          </view>
          <navigator v-if="needsExam" class="notice-link" url="/pages/reports/list">
            <view class="navigator-inline"><text>查看我的检查单</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
          </navigator>
        </view>
        <view v-if="!articles.length && !needsExam" class="notice">
          {{ query ? '没有找到相关的已发布说明，试试输入检查名称或其他关键词。' : '该分类暂无已发布说明。' }}
        </view>
        <view v-for="article in articles" :key="articleKey(article)" class="article">
          <view class="article-head">
            <text class="title">{{ article.question }}</text>
            <text v-if="article.demo" class="demo">演示资料</text>
          </view>
          <text v-if="article.campus" class="metadata">{{ article.campus }}</text>
          <text class="answer" selectable>{{ article.answer }}</text>
          <view class="source">
            <view class="source-info">
              <view class="source-name"><text>来源</text><text>{{ article.source_title }}</text></view>
              <text class="metadata">更新时间 {{ formatPatientDate(article.updated_at_ms) }}</text>
            </view>
            <button class="text-button" @tap="toggleSource(article)">
              {{ openSource === articleKey(article) ? '收起' : '查看来源' }}
            </button>
          </view>
          <view v-if="openSource === articleKey(article)" class="source-detail">
            <text v-if="article.source_note" selectable>{{ article.source_note }}</text>
            <text v-if="!article.source_note && !article.source_url">{{ article.source_title }}</text>
            <button v-if="article.source_url" class="text-button" @tap="copySource(article.source_url)">复制来源链接</button>
          </view>
          <view v-if="article.category === 'REPORT_PICKUP'" class="article-links">
            <navigator class="notice-link" url="/pages/reports/list">
              <view class="navigator-inline"><text>查看检查报告</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
            </navigator>
          </view>
          <view class="feedback">
            <text>{{ feedbackSent[articleKey(article)] ? '已收到你的反馈' : '这条说明有帮助吗？' }}</text>
            <template v-if="!feedbackSent[articleKey(article)]">
              <button class="text-button" :disabled="feedbackBusy === articleKey(article)" @tap="sendFeedback(article, true)">有帮助</button>
              <button class="text-button" :disabled="feedbackBusy === articleKey(article)" @tap="requestCorrection(article)">需完善</button>
            </template>
          </view>
        </view>
      </template>
    </template>

    <view class="assistance-panel">
      <view class="assistance-heading">
        <view>
          <text class="section-title">人工协助</text>
          <text class="assistance-hint">自动查询没有解决问题？可以把问题提交给工作人员。</text>
        </view>
        <button class="assistance-toggle" @tap="assistanceOpen = !assistanceOpen">{{ assistanceOpen ? '收起' : '提交问题' }}</button>
      </view>
      <template v-if="assistanceOpen">
        <textarea v-model="assistanceQuestion" class="assistance-input" maxlength="2000" auto-height placeholder="请描述你需要帮助的问题" />
        <label class="assistance-check"><checkbox :checked="attachConversation" color="#477f6b" @tap="attachConversation = !attachConversation" /><text>附上本次就医帮助的搜索内容</text></label>
        <button class="assistance-submit" :loading="assistanceBusy" :disabled="assistanceBusy || !assistanceQuestion.trim()" @tap="submitAssistance">提交人工协助</button>
        <text v-if="assistanceError" class="assistance-error">{{ assistanceError }}</text>
        <view v-if="assistanceSubmitted" class="assistance-success">问题已提交，编号 {{ assistanceSubmitted.id }}。当前状态：{{ assistanceStatus(assistanceSubmitted.status) }}</view>
      </template>
      <view v-if="assistanceRequests.length" class="assistance-history">
        <text class="history-label">最近提交</text>
        <view v-for="request in assistanceRequests.slice(0, 3)" :key="request.id" class="history-row">
          <text class="history-question">{{ request.question }}</text>
          <view class="history-status"><text>{{ assistanceStatus(request.status) }}</text><text>{{ formatPatientDate(request.updated_at_ms) }}</text></view>
        </view>
      </view>
    </view>

    <view class="quick-links">
      <text class="section-title">常用入口</text>
      <view class="links">
        <navigator url="/pages/doctors/list">
          <view class="navigator-inline"><text>预约挂号</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator url="/pages/registrations/list">
          <view class="navigator-inline"><text>挂号记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator url="/pages/reports/list">
          <view class="navigator-inline"><text>检查报告</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator url="/pages/prescriptions/list">
          <view class="navigator-inline"><text>我的处方</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator url="/pages/ai/followup">
          <view class="navigator-inline"><text>智能随访</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator v-if="USE_UNIFIED_GATEWAY" url="/pages/billing/orders">
          <view class="navigator-inline"><text>缴费取药</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
        <navigator v-if="USE_UNIFIED_GATEWAY" url="/pages/billing/wallet">
          <view class="navigator-inline"><text>预存钱包</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </navigator>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import { searchKnowledge, sendKnowledgeFeedback, type KnowledgeArticle, type KnowledgeCategory } from '@/api/gateway-knowledge'
import { createAssistanceRequest, listAssistanceRequests, type AssistanceRequest } from '@/api/gateway-assistance'
import { getPatientExaminations, type CareExamination } from '@/api/gateway-care'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'
import { formatPatientDate } from '@/utils/patient-date'

const categories: { value: KnowledgeCategory | ''; label: string }[] = [
  { value: '', label: '全部' },
  { value: 'FIRST_VISIT', label: '初诊材料' },
  { value: 'SERVICE_HOURS', label: '门诊时间' },
  { value: 'EXAM_PREPARATION', label: '检查准备' },
  { value: 'REPORT_PICKUP', label: '报告领取' },
  { value: 'LOCATION', label: '院内位置' },
]

const searchInput = ref('')
const query = ref('')
const category = ref<KnowledgeCategory | ''>('')
const articles = ref<KnowledgeArticle[]>([])
const examOptions = ref<string[]>([])
const matchingOrders = ref<CareExamination[]>([])
const needsExam = ref(false)
const signedIn = ref(false)
const loading = ref(false)
const status = ref('')
const openSource = ref('')
const feedbackSent = ref<Record<string, boolean>>({})
const feedbackBusy = ref('')
const assistanceOpen = ref(false)
const assistanceQuestion = ref('')
const attachConversation = ref(true)
const assistanceBusy = ref(false)
const assistanceError = ref('')
const assistanceRequests = ref<AssistanceRequest[]>([])
const assistanceSubmitted = ref<AssistanceRequest | null>(null)
let requestVersion = 0
let currentToken = ''

const articleKey = (article: KnowledgeArticle) => `${article.id}:${article.version}`
const cleanExamName = (value?: string) => value?.replace(/^AI演示·/, '').trim() || ''
const normalizeExam = (value: string) => value.toLowerCase().replace(/[\s()（）·-]/g, '').replace(/检查$/, '')

function submitSearch() {
  query.value = searchInput.value.trim()
  void loadKnowledge()
}

function selectCategory(value: KnowledgeCategory | '') {
  category.value = value
  searchInput.value = ''
  submitSearch()
}

function selectExam(name: string) {
  category.value = 'EXAM_PREPARATION'
  searchInput.value = name
  submitSearch()
}

async function loadPendingOrders() {
  const orders = await getPatientExaminations({ page: 1, size: 30 }).catch(() => null)
  return (orders?.content || []).filter(order => order.status !== '已完成' && cleanExamName(order.itemName))
}

async function loadExamPreparation(terms: string) {
  const [publication, pending] = await Promise.all([
    searchKnowledge('', 'EXAM_PREPARATION'), loadPendingOrders(),
  ])
  const options = [...new Set([
    ...pending.map(order => cleanExamName(order.itemName)),
    ...publication.items.map(article => article.exam_name?.trim() || '').filter(Boolean),
  ])]
  const examTerm = terms.replace(/^(?:请问|做|做一下)+/, '')
    .replace(/(?:检查前|前)?(?:要不要|需要|要|能不能|是否)?(?:空腹|禁食|禁水)(?:吗|么)?[？?。]*$/, '')
    .replace(/(?:检查前的?注意事项|检查准备|检查注意事项|怎么准备|如何准备|前要注意什么)[？?。]*$/, '')
  const normalizedTerms = normalizeExam(examTerm)
  const chosen = options.find(name => normalizeExam(name) === normalizedTerms)
  if (!chosen) return { items: [], options, orders: pending, needsExam: true }

  const exactName = normalizeExam(chosen)
  const items = publication.items.filter(article => article.exam_name && normalizeExam(article.exam_name) === exactName)
  const matching = pending.filter(order => normalizeExam(cleanExamName(order.itemName)) === exactName)
  return { items, options, orders: matching, needsExam: false }
}

async function loadKnowledge() {
  if (!USE_UNIFIED_GATEWAY) return
  const token = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
  if (token !== currentToken) {
    currentToken = token
    feedbackSent.value = {}
  }
  signedIn.value = Boolean(token)
  const version = ++requestVersion
  openSource.value = ''
  status.value = ''
  articles.value = []
  needsExam.value = false
  examOptions.value = []
  matchingOrders.value = []
  if (!token) return

  void loadAssistanceRequests()

  const terms = query.value
  const selected = category.value
  const examQuery = selected === 'EXAM_PREPARATION'
    || (!selected && /空腹|禁食|禁水|检查前|检查准备|检查注意事项|怎么准备|如何准备|前要注意什么/.test(terms))
  loading.value = true
  try {
    if (examQuery) {
      const result = await loadExamPreparation(terms)
      if (version !== requestVersion) return
      articles.value = result.items
      examOptions.value = result.options
      matchingOrders.value = result.orders
      needsExam.value = result.needsExam
    } else {
      const result = await searchKnowledge(terms, selected)
      const matchedExamNames = result.items.flatMap(article => {
        const name = article.exam_name && normalizeExam(article.exam_name)
        return article.category === 'EXAM_PREPARATION' && name && name === normalizeExam(terms) ? [name] : []
      })
      const orders = matchedExamNames.length ? await loadPendingOrders() : []
      if (version !== requestVersion) return
      articles.value = result.items
      matchingOrders.value = orders.filter(order => matchedExamNames.includes(normalizeExam(cleanExamName(order.itemName))))
    }
  } catch (error) {
    if (version !== requestVersion) return
    signedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
    status.value = error instanceof Error ? error.message : '暂时无法读取就医说明，请重试'
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

async function loadAssistanceRequests() {
  try { assistanceRequests.value = (await listAssistanceRequests()).items || [] } catch { assistanceRequests.value = [] }
}

function assistanceStatus(status: AssistanceRequest['status']) {
  return { SUBMITTED: '已提交', IN_PROGRESS: '处理中', ANSWERED: '已回复' }[status]
}

async function submitAssistance() {
  const question = assistanceQuestion.value.trim()
  if (!question || assistanceBusy.value) return
  assistanceBusy.value = true
  assistanceError.value = ''
  try {
    const summary = attachConversation.value && query.value ? `就医帮助搜索：${query.value}` : ''
    const result = await createAssistanceRequest(question, summary)
    assistanceSubmitted.value = result
    assistanceRequests.value = [result, ...assistanceRequests.value.filter(item => item.id !== result.id)]
    assistanceQuestion.value = ''
  } catch (error) {
    assistanceError.value = error instanceof Error ? error.message : '提交失败，请稍后重试'
  } finally { assistanceBusy.value = false }
}

function toggleSource(article: KnowledgeArticle) {
  const key = articleKey(article)
  openSource.value = openSource.value === key ? '' : key
}

function copySource(url: string) {
  uni.setClipboardData({ data: url, fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' }) })
}

function requestCorrection(article: KnowledgeArticle) {
  uni.showModal({
    title: '这条说明哪里需要完善？',
    editable: true,
    placeholderText: '可选填，请勿填写个人信息',
    confirmText: '提交反馈',
    success: result => {
      if (result.confirm) void sendFeedback(article, false, (result.content || '').trim().slice(0, 500))
    },
  })
}

async function sendFeedback(article: KnowledgeArticle, helpful: boolean, reason = '') {
  const key = articleKey(article)
  if (feedbackBusy.value || feedbackSent.value[key]) return
  feedbackBusy.value = key
  const token = currentToken
  try {
    const result = await sendKnowledgeFeedback(article, helpful, reason)
    if (result.recorded && token === currentToken) feedbackSent.value[key] = true
  } catch (error) {
    showError(error)
  } finally {
    feedbackBusy.value = ''
  }
}

onShow(loadKnowledge)
</script>

<style scoped>
.page { min-height: 100vh; box-sizing: border-box; padding: 24rpx 24rpx calc(32rpx + env(safe-area-inset-bottom)); background: var(--yn-canvas); color: var(--yn-ink); }
.search-row { display: flex; align-items: stretch; gap: 12rpx; }
.search-input { flex: 1; min-width: 0; height: 70rpx; box-sizing: border-box; padding: 0 18rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; font-size: 27rpx; }
.search-button { flex: none; height: 70rpx; margin: 0; padding: 0 22rpx; border-radius: 10rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 26rpx; line-height: 70rpx; }
.category-list { display: flex; flex-wrap: wrap; gap: 10rpx; margin: 16rpx 0 20rpx; }
.category { margin: 0; padding: 0 16rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-ink); font-size: 23rpx; line-height: 54rpx; }
.category.selected { border-color: var(--yn-accent); background: var(--yn-teal-light); color: var(--yn-accent-hover); font-weight: 700; }
.notice, .article, .exam-panel { padding: 22rpx; margin-bottom: 16rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.notice, .exam-hint { color: var(--yn-muted); font-size: 26rpx; line-height: 1.55; }
.exam-panel { border-left: 6rpx solid var(--yn-accent); }
.section-title { display: block; color: var(--yn-ink); font-size: 29rpx; font-weight: 700; }
.exam-hint { display: block; margin-top: 8rpx; }
.order-link, .notice-link { display: flex; align-items: center; gap: 6rpx; margin-top: 12rpx; color: var(--yn-accent-hover); font-size: 25rpx; line-height: 1.5; }
.order-link { flex-wrap: wrap; }
.link-tail { color: var(--yn-accent-hover); }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.exam-options { margin-bottom: 0; }
.article-head, .source { display: flex; align-items: flex-start; justify-content: space-between; gap: 14rpx; }
.title { min-width: 0; font-size: 31rpx; font-weight: 750; line-height: 1.4; }
.demo { flex: none; padding: 2rpx 9rpx; border-radius: 6rpx; background: var(--yn-teal-light); color: var(--yn-accent-hover); font-size: 21rpx; line-height: 1.5; }
.metadata { display: block; margin-top: 6rpx; color: var(--yn-muted); font-size: 22rpx; }
.answer { display: block; margin: 12rpx 0 18rpx; color: var(--yn-ink); font-size: 28rpx; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.source, .feedback { padding-top: 14rpx; border-top: 1rpx solid var(--yn-line); }
.source-info { flex: 1; min-width: 0; }
.source-name { display: flex; flex-wrap: wrap; gap: 6rpx; color: var(--yn-muted); font-size: 23rpx; line-height: 1.45; }
.source-detail { margin-top: 12rpx; padding: 13rpx 16rpx; background: var(--yn-hover); color: var(--yn-muted); font-size: 24rpx; line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
.text-button { flex: none; display: inline-block; box-sizing: border-box; margin: 0; padding: 0 8rpx; background: transparent; color: var(--yn-accent-hover); font-size: 24rpx; line-height: 46rpx; }
.notice .text-button, .source-detail .text-button { display: block; }
.feedback { display: flex; flex-wrap: wrap; align-items: center; gap: 8rpx; margin-top: 16rpx; color: var(--yn-muted); font-size: 23rpx; }
.feedback text { margin-right: auto; }
.quick-links { margin-top: 30rpx; }
.links { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10rpx; margin-top: 12rpx; }
.links navigator { display: flex; align-items: center; gap: 6rpx; padding: 13rpx 14rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; color: var(--yn-accent-hover); font-size: 25rpx; }
.assistance-panel { margin-top: 28rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); border-left: 6rpx solid var(--yn-accent); border-radius: 10rpx; background: var(--yn-paper); }
.assistance-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 14rpx; }
.assistance-hint { display: block; margin-top: 7rpx; color: var(--yn-muted); font-size: 23rpx; line-height: 1.5; }
.assistance-toggle, .assistance-submit { margin: 0; border-radius: 8rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 23rpx; }
.assistance-toggle { flex: none; padding: 0 14rpx; line-height: 54rpx; }
.assistance-input { width: 100%; min-height: 150rpx; box-sizing: border-box; margin-top: 16rpx; padding: 16rpx; border: 1rpx solid var(--yn-line); border-radius: 8rpx; background: #fff; color: var(--yn-ink); font-size: 26rpx; line-height: 1.5; }
.assistance-check { display: flex; align-items: center; gap: 8rpx; margin: 12rpx 0; color: var(--yn-muted); font-size: 23rpx; }
.assistance-check checkbox { transform: scale(.75); }
.assistance-submit { width: 100%; line-height: 68rpx; }
.assistance-error { display: block; margin-top: 10rpx; color: #b6423a; font-size: 23rpx; }
.assistance-success { margin-top: 14rpx; padding: 14rpx; border-radius: 8rpx; background: var(--yn-teal-light); color: var(--yn-accent-hover); font-size: 24rpx; line-height: 1.5; }
.assistance-history { margin-top: 18rpx; padding-top: 14rpx; border-top: 1rpx solid var(--yn-line); }
.history-label { color: var(--yn-muted); font-size: 22rpx; }
.history-row { display: flex; flex-direction: column; gap: 5rpx; padding: 12rpx 0 0; }
.history-question { color: var(--yn-ink); font-size: 24rpx; line-height: 1.45; }
.history-status { display: flex; flex-wrap: wrap; gap: 4rpx 12rpx; color: var(--yn-muted); font-size: 21rpx; }
</style>
