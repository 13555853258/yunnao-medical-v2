<template>
  <view v-if="resumeId && !session" class="page intake">
    <text v-if="!error" class="notice">正在恢复在线问诊…</text>
    <template v-else>
      <text role="alert" class="error">{{ error }}</text>
      <button :disabled="busy" class="primary" @tap="resume">重新加载</button>
      <navigator :url="recordDetailUrl(resumeId, 'consult')" class="tip tip-link">
        <view class="navigator-inline"><text>查看已有问诊记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </template>
  </view>
  <view v-else-if="!session && !pendingAI" class="page intake">
    <view class="banner">
      <image src="/static/teammate/core-online.jpg" mode="aspectFill" class="banner-photo" />
      <view class="banner-copy">
        <text class="title">在线问诊</text>
        <text class="sub">{{ loadingDoctors ? '正在查询在线医生' : doctors.length ? '当前有 ' + doctors.length + ' 位医生在线' : '真人医生在线接诊' }}</text>
      </view>
    </view>

    <ConsultModePicker :doctors="doctors" :doctor="doctor" :busy="busy" :ai="ai" :loading-doctors="loadingDoctors"
      :needs-choice="needsChoice" :show-doctors="showDoctors" :error="error" @choose="chooseDoctor" @ai="chooseAI"
      @toggle="showDoctors = !showDoctors" @refresh="loadDoctors" />

    <view class="panel">
      <view class="section-head">
        <text class="section-title">主要症状</text>
        <text class="count">{{ complaint.length }} / 2000</text>
      </view>
      <textarea v-model="complaint" class="input complaint" :disabled="busy" :maxlength="2000"
        placeholder="请描述哪里不舒服、持续了多久，以及是否做过检查或用过药。"
        placeholder-class="placeholder" />
      <ConsultImages :ids="media" editable :disabled="busy" @choose="upload" @remove="media.splice($event, 1)" />
    </view>
    <text v-if="ai" class="notice">提交后，AI 将使用本次症状、图片及相关健康档案进行问答。回复仅供参考，急症请立即线下就医。</text>
    <text v-if="error || needsChoice" role="alert" class="error">{{ error || '请重新选择问诊方式或在线医生。' }}</text>
    <view class="footer">
      <button class="primary" :loading="busy && !loadingDoctors" :disabled="busy || !canStart" @tap="start">发起问诊</button>
      <text class="tip">可在门诊/问诊病历的「在线问诊」中继续未结束的问诊。</text>
    </view>
  </view>

  <ConsultHandoff v-else-if="handoff" v-model="handoffDraft" :suggestions="examSuggestions" :statements="patientStatements" :busy="busy" :error="error"
    @transfer="transfer" @cancel="closeHandoff" />
  <view v-else class="page conversation">
    <view class="doctor-bar">
      <view class="avatar">
        <image v-if="ai" class="avatar-symbol" src="/static/icons/claude.svg" mode="aspectFit" aria-hidden="true" />
        <image v-else class="avatar-symbol" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" />
      </view>
      <view class="copy">
        <text class="name">{{ doctorLabel }}</text>
        <text class="status">{{ session ? gatewayRecordStateLabel(session.fsm_state) : '接诊中' }}</text>
      </view>
      <navigator v-if="session" :url="recordDetailUrl(session.session_id, 'consult')" class="record-link">
        <view class="navigator-inline"><text>问诊记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
      </navigator>
    </view>
    <view v-if="ai && session && session.fsm_state !== 'S_EMERGENCY'" class="handoff-bar">
      <text class="sub">需要医生进一步判断？</text>
      <button class="link transfer" :disabled="busy" @tap="openHandoff">转真人问诊</button>
    </view>
    <navigator v-if="origin" class="origin" :url="recordDetailUrl(origin, 'consult')">
      <view class="navigator-inline"><text>查看转诊前的 AI 问诊记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
    </navigator>
    <scroll-view ref="messageList" class="messages" scroll-y :scroll-into-view="scrollTarget" :lower-threshold="40"
      @scroll="onMessageScroll" @scrolltolower="followLatest">
      <view v-for="(line, index) in visibleTurns" :key="index" class="turn" :id="'turn-' + index" :class="{ mine: line.from !== '接诊', received: line.from === '接诊' }">
        <text class="speaker">{{ line.from === '接诊' ? doctorLabel : line.from }}</text>
        <ConsultStructuredCard v-if="line.card" :ai="ai" :summary="line.card.summary"
          :prescription="line.card.prescription" :exam-advice="line.card.examAdvice">
          <ConsultExamOrders v-if="line.card.examAdvice && session?.fsm_state === 'S_WAIT_EXAM' && index === visibleTurns.length - 1"
            :key="session.session_id" :session-id="session.session_id" :ai="ai" :disabled="busy"
            @review="openHandoff" @resize="scrollIfFollowing" @report="fillReport" @ordering="ordering = $event" />
        </ConsultStructuredCard>
        <text v-else-if="line.text" selectable class="bubble">{{ line.text }}</text>
        <ConsultImages v-if="line.images?.length" :ids="line.images" />
      </view>
      <view v-if="pendingAI" class="turn">
        <text class="speaker">{{ doctorLabel }}</text>
        <view class="bubble thinking" role="status" aria-live="polite">
          <image src="/static/icons/reasoning.svg" class="reasoning-icon" mode="aspectFit" aria-hidden="true" />
          <text>正在思考...</text>
        </view>
      </view>
      <view id="messages-end" class="messages-end" aria-hidden="true" />
    </scroll-view>
    <view v-if="hasNewMessages" class="new-messages">
      <button @tap="jumpToLatest">{{ readingLong ? '跳至末尾' : '查看新消息' }} ↓</button>
    </view>
    <view v-if="session" class="bottom" :class="{ replying: canReply }">
      <text v-if="error" class="error" role="alert">{{ error }}</text>
      <button v-if="session.fsm_state === 'S_WAIT_EXAM'" class="report-toggle" :aria-expanded="reportOpen"
        :disabled="busy" @tap="reportOpen = !reportOpen">
        <text>{{ reportOpen ? '收起报告表单' : '上传或填写检查结果' }}</text>
        <image class="arrow" :src="reportOpen ? '/static/icons/care/chevron-down.svg' : '/static/icons/care/chevron-up.svg'" mode="aspectFit" aria-hidden="true" />
      </button>
      <ConsultImages v-if="canReply || (session.fsm_state === 'S_WAIT_EXAM' && reportOpen)" :ids="media" editable :compact="canReply"
        :disabled="busy" @choose="upload" @remove="media.splice($event, 1)" />
      <view v-if="canReply" class="composer">
        <view class="answer-field">
          <textarea v-model="message" class="input answer" auto-height @linechange="scrollIfFollowing" :maxlength="2000" :disabled="busy"
            :placeholder="ai ? '补充症状或回答问题' : '回复医生'" placeholder-class="placeholder" />
        </view>
        <button class="primary send" :loading="busy" :aria-label="busy ? '发送中' : '发送'"
          :disabled="busy || (!message.trim() && !media.length)" @tap="reply">{{ busy ? '' : '发送' }}</button>
      </view>
      <ConsultReportForm v-else-if="session.fsm_state === 'S_WAIT_EXAM' && reportOpen" v-model="reports"
        v-model:active="activeReport" :suggestions="examSuggestions" :busy="busy || ordering" :ai="ai"
        :valid="validExam" :count="results.length" @submit="submitExam" />
      <view v-else-if="session.fsm_state === 'S_WAIT_DOCTOR' || session.fsm_state === 'S_BUSY'" class="waiting">
        <text>{{ session.fsm_state === 'S_WAIT_DOCTOR' ? '等待医生回复，消息将自动更新。' : '正在处理本次问诊。' }}</text>
        <button class="link" :disabled="busy" @tap="refresh">刷新</button>
      </view>
      <navigator v-else-if="session.prescription?.pay_order_no" class="primary"
        :url="orderDetailUrl(session.prescription.pay_order_no)">查看药费订单</navigator>
      <navigator v-else-if="session.fsm_state !== 'S_WAIT_EXAM'" :url="recordDetailUrl(session.session_id, 'consult')" class="primary">查看问诊记录</navigator>
    </view>
  </view>
</template>

<script setup lang="ts">
import { useConsultDrafts, type HandoffDraft } from '@/utils/consult-drafts'
import { useMessageScroll } from './useMessageScroll'
import { computed, onUnmounted, ref, watch } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { listGatewayDoctors, type DirectoryDoctor } from '@/api/gateway-doctors'
import { type ConsultStep, gatewayRecordStateLabel, getGatewayRecordDetail, canResumeConsult } from '@/api/gateway-records'
import { uploadGatewayImage } from '@/api/gateway-images'
import ConsultModePicker from './ConsultModePicker.vue'
import ConsultImages from '@/components/ConsultImages.vue'
import ConsultHandoff from '@/components/ConsultHandoff.vue'
import ConsultExamOrders from '@/components/ConsultExamOrders.vue'
import ConsultReportForm from './ConsultReportForm.vue'
import { useReports } from './useReports'
import ConsultStructuredCard from '@/components/ConsultStructuredCard.vue'
import { consultOrigin, rememberOrigin } from '@/utils/consult-links'
import { buildConsultHistory, syncStepCard, type ConsultTurn } from '@/utils/consult-message-cards'
import { trackResponse } from '@/utils/consult-inbox'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { newBookingRequestId } from '@/api/gateway-triage'
import { orderDetailUrl } from '@/api/gateway-billing'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import { requestGateway } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const doctors = ref<DirectoryDoctor[]>([])
const selectedId = ref<DirectoryDoctor['id']>()
const complaint = ref('')
const message = ref('')
const session = ref<ConsultStep>()
const busy = ref(false)
const error = ref('')
const history = ref<ConsultTurn[]>([])
// Keep the outgoing turn visible while the model runs, without archiving it twice.
const pendingAI = ref<ConsultTurn>()
const visibleTurns = computed(() => pendingAI.value ? [...history.value, pendingAI.value] : history.value)
const ai = ref(false)
const handoff = ref(false)
const handoffDraft = ref<HandoffDraft>()
const previousAI = ref('')
const origin = computed(() => !ai.value && session.value
  ? previousAI.value || consultOrigin(auth.gatewayProfile?.patient_id, session.value.session_id)
  : '')
const patientStatements = computed(() => history.value.filter(line => line.from === '我' || line.from === '检查结果'))
const resumeId = ref('')
const media = ref<string[]>([])
const { reports, activeReport, reportOpen, results, resetReports, fillReport } = useReports(
  () => !busy.value && sameAccount() && session.value?.fsm_state === 'S_WAIT_EXAM',
)
const { messageList, scrollTarget, hasNewMessages, readingLong, onMessageScroll, followLatest, jumpToLatest, scrollIfFollowing } =
  useMessageScroll(() => session.value?.session_id, () => history.value.length, handoff, () => !!pendingAI.value)

watch([() => session.value?.fsm_state, () => media.value.length, pendingAI, reportOpen], scrollIfFollowing)

const doctorLabel = computed(() => ai.value ? 'AI 问诊' : session.value?.doctor_name || '接诊医生')
const owner = uni.getStorageSync(PATIENT_TOKEN_KEY)
const sameAccount = () => uni.getStorageSync(PATIENT_TOKEN_KEY) === owner
function ensureAccount() {
  if (!sameAccount()) throw Error('账号已变化，请重新登录')
}
function clearPrivate() {
  handoff.value = false
  handoffDraft.value = undefined
  previousAI.value = ''
  history.value = []
  pendingAI.value = undefined
  session.value = undefined
  media.value = []
  complaint.value = message.value = ''
  resetReports()
  pendingRequest.value = undefined
  error.value = '账号已变化，请重新打开问诊。'
}
const pendingRequest = ref<{ key: string; id: string }>()
const loadingDoctors = ref(false)
const doctor = computed(() => doctors.value.find(item => item.id === selectedId.value))
const showDoctors = ref(false)
const needsChoice = computed(() => !ai.value && selectedId.value !== undefined && !doctor.value)
const canStart = computed(() => !showDoctors.value && !needsChoice.value && (ai.value || doctors.value.length > 0) && !!complaint.value.trim())
const canReply = computed(() => session.value?.fsm_state === 'S1_CONSULTING')
const ordering = ref(false)
const examSuggestions = computed(() => session.value?.exam_advice?.suggested_exams || [])
const validExam = computed(() => results.value.length
  ? results.value.every(r => !!r.exam_name && !!r.summary && !!r.reported_at) : !!media.value.length)
let timer: ReturnType<typeof setInterval> | undefined
function stopPolling() { clearInterval(timer) }
onShow(() => {
  stopPolling()
  if (!sameAccount()) {
    clearPrivate()
    return
  }
  if (!handoff.value && session.value && canResumeConsult(session.value.fsm_state)) void refresh()
  const rx = session.value?.prescription
  const id = session.value?.session_id
  if (id && rx?.pay_order_no) {
    void getGatewayRecordDetail(id).then(detail => {
      if (!sameAccount() || session.value?.session_id !== id || detail.session_id !== id || !detail.order_status) return
      history.value = syncStepCard(history.value, {
        prescription: { ...rx, pay_status: detail.order_status }, reply_text: '',
      })
    }).catch(() => { /* Keep the last known status while offline. */ })
  }
  timer = setInterval(() => {
    if (!sameAccount()) { stopPolling(); clearPrivate(); return }
    if (session.value?.fsm_state === 'S_WAIT_DOCTOR' && !busy.value) void refresh()
  }, 3000)
})
onHide(stopPolling)
onUnload(stopPolling)
onUnmounted(stopPolling)
const sessionPath = '/v1/consult/sessions'

const { savedSession, rememberSession, discardDraft } = useConsultDrafts(
  () => sameAccount() ? auth.gatewayProfile?.patient_id : undefined,
  () => session.value?.session_id ?? (resumeId.value ? undefined : ''),
  complaint, message, {
    ai, selectedId, handoff: handoffDraft, reports, activeReport, reportOpen, media, pendingRequest,
    sending: () => !!pendingAI.value,
    state: () => session.value?.fsm_state,
  },
)

function openHandoff() {
  if (busy.value || !ai.value || !session.value || session.value.fsm_state === 'S_EMERGENCY') return
  error.value = ''
  handoff.value = true
}
function closeHandoff() {
  handoff.value = false
  error.value = ''
}

async function transfer(doctorId: DirectoryDoctor['id'], text: string, images: string[]) {
  const source = session.value?.session_id
  if (!source || !handoff.value || !ai.value || !text || !doctorId) return
  const owned = new Set(patientStatements.value.flatMap(line => line.images || []))
  if (images.length > 3 || !images.every(id => owned.has(id))) return
  await run(async () => {
    const data = { chief_complaint: text, consult_mode: 'HUMAN', doctor_id: doctorId, media_ids: images }
    const step = await requestGateway<ConsultStep>({
      url: sessionPath, method: 'POST', data, requestId: requestId(JSON.stringify([source, data])),
    })
    ensureAccount()
    if (!step.session_id || step.session_id === source || step.consult_mode !== 'HUMAN') {
      throw Error('未能确认新建的真人问诊，请在门诊/问诊病历中核对。')
    }
    rememberOrigin(auth.gatewayProfile?.patient_id, step.session_id, source)
    handoffDraft.value = undefined
    previousAI.value = source
    closeHandoff()
    session.value = undefined
    pendingRequest.value = undefined
    history.value = [{ from: '我', text, images }]
    media.value = []
    message.value = complaint.value = ''
    resetReports()
    discardDraft()
    resumeId.value = ''
    applyStep(step)
    rememberSession(step.session_id)
  })
}

function chooseAI() {
  chooseDoctor()
  ai.value = true
}
function chooseDoctor(id?: DirectoryDoctor['id']) {
  ai.value = false
  selectedId.value = id
  error.value = ''
  showDoctors.value = false
}

function applyStep(step: ConsultStep, archived = false) {
  ensureAccount()
  if (session.value && session.value.session_id !== step.session_id) throw Error('问诊编号不匹配')
  if (step.consult_mode) ai.value = step.consult_mode === 'AI'
  trackResponse(auth.gatewayProfile?.patient_id, step.session_id, step.fsm_state === 'S_WAIT_DOCTOR')
  const waiting = session.value?.fsm_state === 'S_WAIT_DOCTOR'
  const changed = session.value?.fsm_state !== step.fsm_state || session.value?.reply_text !== step.reply_text
  if (step.fsm_state !== 'S_WAIT_EXAM') reportOpen.value = false
  session.value = step
  if (changed && waiting) uni.showToast({ title: '医生已回复', icon: 'none' })
  if (archived) return
  const structured = !!(step.prescription || step.exam_advice ||
    (step.action_kind === 'ADVICE_ONLY' && step.reply_text.indexOf('\n') > 0))
  if (changed && step.reply_text && step.fsm_state !== 'S_WAIT_DOCTOR' && !structured) {
    const last = history.value[history.value.length - 1]
    if (last?.from !== '接诊' || last.text !== step.reply_text) history.value.push({ from: '接诊', text: step.reply_text })
  }
  history.value = syncStepCard(history.value, step)
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    ensureAccount()
    await task()
  } catch (failure) {
    const code = (failure as { code?: number })?.code
    if (code === 40401) {
      if (!session.value || handoff.value) error.value = '未找到问诊或医生已下线，请刷新后重试。'
      else {
        stopPolling()
        error.value = '当前会话已失效，请从门诊/问诊病历查看已有记录。'
      }
    } else if (code === 50401) error.value = '接诊超时，请稍后重试。'
    else if (code === 50301) error.value = '问诊服务暂不可用，请稍后重试。'
    else error.value = failure instanceof Error ? failure.message : '问诊请求失败，请稍后重试'
  } finally {
    if (!sameAccount()) clearPrivate()
    busy.value = false
  }
}

function requestId(key: string) {
  if (pendingRequest.value?.key !== key) pendingRequest.value = { key, id: newBookingRequestId() }
  return pendingRequest.value.id
}

async function upload(paths: string[]) {
  if (media.value.length + paths.length > 3) return
  await run(async () => {
    for (const path of paths) {
      ensureAccount()
      const id = await uploadGatewayImage(path)
      ensureAccount()
      media.value.push(id)
    }
  })
}

async function submit(url: string, data: Record<string, unknown>, text: string, from = '我') {
  await run(async () => {
    const images = [...media.value]
    if (images.length) data.media_ids = images
    const turn = { from, text, images }
    const retryId = requestId(JSON.stringify([url, data]))
    const draft = message.value
    if (ai.value) {
      followLatest()
      pendingAI.value = turn
      message.value = ''
    }
    let step: ConsultStep
    try {
      step = await requestGateway<ConsultStep>({
        url, method: 'POST', data, requestId: retryId,
      })
      ensureAccount()
    } catch (e) {
      if (sameAccount()) message.value = draft
      throw e
    } finally {
      pendingAI.value = undefined
    }
    pendingRequest.value = undefined
    if (!ai.value) followLatest()
    handoffDraft.value = undefined
    history.value.push(turn)
    media.value = []
    message.value = ''
    resetReports()
    discardDraft()
    applyStep(step)
    if (url === sessionPath) rememberSession(step.session_id)
  })
}

function start() {
  if (!auth.isLoggedIn()) { uni.navigateTo({ url: '/pages/auth/index' }); return }
  const chief = complaint.value.trim()
  if (!canStart.value) return
  return submit(sessionPath, {
    chief_complaint: chief, consult_mode: ai.value ? 'AI' : 'HUMAN', doctor_id: ai.value ? undefined : doctor.value?.id,
  }, chief)
}

async function live(id: string) {
  const step = await requestGateway<ConsultStep>({ url: sessionPath + '/' + encodeURIComponent(id) + '/live' })
  if (step.session_id !== id) throw Error('问诊编号不匹配')
  return step
}

async function resume() {
  await run(async () => {
    const id = resumeId.value
    const detail = await getGatewayRecordDetail(id)
    if (detail.session_id !== id) throw Error('问诊编号不匹配')
    const step: ConsultStep = {
      session_id: id, doctor_name: detail.doctor_name, consult_mode: detail.consult_mode,
      fsm_state: detail.final_state, reply_text: '', prescription: detail.prescription || undefined,
      exam_advice: detail.final_state === 'S_WAIT_EXAM' ? detail.exam_advice : undefined,
    }
    let archived = true
    if (canResumeConsult(detail.final_state)) {
      try {
        const current = await live(id)
        Object.assign(step, current)
        if (current.fsm_state !== 'S_WAIT_EXAM') step.exam_advice = undefined
        archived = false
      } catch (e) {
        if ((e as { code?: number }).code !== 40401) throw e
        // Only exam uploads have a durable recovery snapshot on the server.
        if (detail.final_state !== 'S_WAIT_EXAM') throw Error('本次问诊已失效，请查看已有记录或重新发起问诊。')
      }
    }
    ensureAccount()
    history.value = buildConsultHistory(detail)
    applyStep(step, archived)
  })
}

async function refresh() {
  const id = session.value?.session_id
  if (id) await run(async () => applyStep(await live(id)))
}

function submitExam() {
  if (ordering.value || session.value?.fsm_state !== 'S_WAIT_EXAM' || !validExam.value) return
  const text = results.value.map(r => r.exam_name + '　' + r.reported_at + '\n' + r.summary).join('\n\n')
  return submit(sessionPath + '/' + encodeURIComponent(session.value.session_id) + '/exam-results',
    { exam_results: results.value }, text, '检查结果')
}

function reply() {
  const content = message.value.trim()
  if (!canReply.value || !session.value || (!content && !media.value.length)) return
  return submit(sessionPath + '/' + encodeURIComponent(session.value.session_id) + '/chat', { message: content }, content)
}

async function loadDoctors() {
  await run(async () => {
    loadingDoctors.value = true
    try {
      doctors.value = await listGatewayDoctors(true)
      if (!doctors.value.length) showDoctors.value = false
      if (needsChoice.value) {
        showDoctors.value = doctors.value.length > 0
        error.value = '所选医生已下线，请重新选择。'
      }
    } finally {
      loadingDoctors.value = false
    }
  })
}

onLoad(async (query) => {
  if (!auth.isLoggedIn()) { uni.redirectTo({ url: '/pages/auth/index' }); return }
  const id = savedSession || query?.sessionId
  if (id) resumeId.value = String(id)
  if (!auth.gatewayProfile && auth.loadProfile) {
    busy.value = true
    try { await auth.loadProfile() } catch { /* Optional draft storage requires a verified patient. */ }
    finally { busy.value = false }
    if (!sameAccount()) return clearPrivate()
  }
  if (id) await resume()
  else await loadDoctors()
})
</script>

<style scoped src="./consult-index-style.css"></style>
<style scoped>
/* #ifdef H5 */
.page { max-width: 720px; margin-inline: auto; }
/* #endif */
</style>
