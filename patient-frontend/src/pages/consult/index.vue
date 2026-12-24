<template>
  <view v-if="resumeId && !session" class="page intake">
    <text v-if="!error" class="notice">正在恢复在线问诊…</text>
    <template v-else>
      <text role="alert" class="error">{{ error }}</text>
      <button :disabled="busy" class="primary" @tap="resume">重新加载</button>
      <navigator :url="recordDetailUrl(resumeId, 'consult')" class="tip tip-link"><text>查看已有问诊记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    </template>
  </view>
  <view v-else-if="!session" class="page intake">
    <view class="banner">
      <image src="/static/teammate/core-online.jpg" mode="aspectFill" class="banner-photo" />
      <view class="banner-copy">
        <text class="title">在线问诊</text>
        <text class="sub">{{ loadingDoctors ? '正在查询在线医生' : doctors.length ? '当前有 ' + doctors.length + ' 位医生在线' : '真人医生在线接诊' }}</text>
      </view>
    </view>

    <view class="panel">
      <view class="section-head">
        <text class="section-title">问诊方式</text>
        <button class="link" :disabled="busy" @tap="loadDoctors">刷新名单</button>
      </view>
      <button class="choice ai" :disabled="busy" @tap="chooseAI">
        <view class="radio" :class="{ checked: ai }" />
        <view class="copy"><text class="name">AI 问诊</text><text class="sub">直接与 AI 对话，无需等待医生上线</text></view>
      </button>
      <template v-if="doctors.length">
        <button class="choice manual-auto" :disabled="busy" @tap="chooseDoctor()">
          <view class="radio" :class="{ checked: !ai && !doctor }" />
          <view class="copy">
            <text class="name">自动匹配真人医生</text>
            <text class="sub">根据症状和医生专长为您匹配</text>
          </view>
        </button>
        <button class="choice manual" :disabled="busy" :aria-expanded="showDoctors" @tap="showDoctors = !showDoctors">
          <view class="radio" :class="{ checked: !!doctor }" />
          <view class="copy">
            <text class="name">{{ doctor ? doctor.name : '指定医生' }}</text>
            <text class="sub">{{ doctor ? doctor.departmentName + '　' + doctor.title : '从在线医生中选择' }}</text>
          </view>
          <text class="change">{{ showDoctors ? '收起' : doctor ? '更换' : '选择' }}</text>
          <image class="arrow" :src="showDoctors ? '/static/icons/care/chevron-up.svg' : '/static/icons/care/chevron-down.svg'" mode="aspectFit" aria-hidden="true" />
        </button>
        <scroll-view v-if="showDoctors" class="directory" scroll-y>
          <button v-for="item in doctors" :key="item.id" class="choice option"
            :class="{ selected: item.id === doctor?.id }" :disabled="busy" @tap="chooseDoctor(item.id)">
            <view class="avatar">{{ item.name.slice(0, 1) }}</view>
            <view class="copy">
              <text class="name">{{ item.name }}</text><text class="rank">{{ item.title }}</text>
              <text class="sub">{{ item.departmentName }}</text>
              <text v-if="item.specialty" class="sub">擅长　{{ item.specialty }}</text>
            </view>
          </button>
        </scroll-view>
        <text v-else-if="doctor?.specialty" class="specialty">擅长　{{ doctor.specialty }}</text>
      </template>
      <text v-else class="notice">{{ loadingDoctors ? '正在加载医生名单…' : error ? '医生名单加载失败，请刷新重试。' : '暂无医生在线，请稍后刷新名单。' }}</text>
    </view>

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
    <text v-if="error" role="alert" class="error">{{ error }}</text>
    <view class="footer">
      <button class="primary" :loading="busy && !loadingDoctors" :disabled="busy || showDoctors || (!ai && !doctors.length) || !complaint.trim()" @tap="start">发起问诊</button>
      <text class="tip">可在电子病历的「在线问诊」中继续未结束的问诊。</text>
    </view>
  </view>

  <ConsultHandoff v-else-if="handoff" :statements="patientStatements" :busy="busy" :error="error"
    @transfer="transfer" @cancel="closeHandoff" />
  <view v-else class="page conversation">
    <view class="doctor-bar">
      <view class="avatar">{{ ai ? 'AI' : doctorLabel.slice(0, 1) }}</view>
      <view class="copy">
        <text class="name">{{ doctorLabel }}</text>
        <text class="status">{{ gatewayRecordStateLabel(session.fsm_state) }}</text>
      </view>
      <navigator :url="recordDetailUrl(session.session_id, 'consult')" class="record-link"><text>问诊记录</text><image class="arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    </view>
    <view v-if="ai && session.fsm_state !== 'S_EMERGENCY'" class="handoff-bar">
      <text class="sub">需要医生进一步判断？</text>
      <button class="link transfer" :disabled="busy" @tap="openHandoff">转真人问诊</button>
    </view>
    <navigator v-if="origin" class="origin" :url="recordDetailUrl(origin, 'consult')"><text>查看转诊前的 AI 问诊记录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    <scroll-view class="messages" scroll-y :scroll-into-view="'turn-' + (history.length - 1)">
      <view v-for="(line, index) in history" :id="'turn-' + index" :key="index" class="turn" :class="{ mine: line.from !== '接诊' }">
        <text class="speaker">{{ line.from === '接诊' ? doctorLabel : line.from }}</text>
        <text v-if="line.text" selectable class="bubble">{{ line.text }}</text>
        <ConsultImages v-if="line.images?.length" :ids="line.images" />
      </view>
    </scroll-view>
    <view class="bottom">
      <text v-if="error" class="error" role="alert">{{ error }}</text>
      <ConsultImages v-if="canReply || session.fsm_state === 'S_WAIT_EXAM'" :ids="media" editable
        :disabled="busy" @choose="upload" @remove="media.splice($event, 1)" />
      <view v-if="canReply" class="composer">
        <textarea v-model="message" class="input answer" :maxlength="2000" :disabled="busy"
          :placeholder="ai ? '补充症状或回答问题' : '回复医生'" placeholder-class="placeholder" />
        <button class="primary send" :loading="busy" :disabled="busy || (!message.trim() && !media.length)" @tap="reply">发送</button>
      </view>
      <view v-else-if="session.fsm_state === 'S_WAIT_EXAM'" class="exam">
        <text class="section-title">提交检查结果</text>
        <text class="sub">可只上传报告图片，或填写检查名称和报告结果。</text>
        <label class="exam-row"><text>检查名称</text>
          <input v-model="examName" :disabled="busy" placeholder="填写检查项目" placeholder-class="placeholder" />
        </label>
        <picker mode="date" :value="examDate" :end="hospitalDate()" :disabled="busy" @change="examDate = $event.detail.value">
          <view class="exam-row"><text>报告日期</text><text>{{ examDate }}</text><image class="arrow" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></view>
        </picker>
        <textarea v-model="summary" class="input report" :disabled="busy" :maxlength="2000" placeholder="填写报告结果" placeholder-class="placeholder" />
        <button class="primary" :loading="busy" :disabled="busy || !validExam" @tap="submitExam">{{ ai ? '提交结果' : '提交给医生' }}</button>
      </view>
      <view v-else-if="session.fsm_state === 'S_WAIT_DOCTOR' || session.fsm_state === 'S_BUSY'" class="waiting">
        <text>{{ session.fsm_state === 'S_WAIT_DOCTOR' ? '等待医生回复，消息将自动更新。' : '正在处理本次问诊。' }}</text>
        <button class="link" :disabled="busy" @tap="refresh">刷新</button>
      </view>
      <navigator v-else-if="session.prescription?.pay_order_no" class="primary"
        :url="orderDetailUrl(session.prescription.pay_order_no)">查看药费订单</navigator>
      <navigator v-else :url="recordDetailUrl(session.session_id, 'consult')" class="primary">查看问诊记录</navigator>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad, onShow, onHide, onUnload } from '@dcloudio/uni-app'
import { listGatewayDoctors } from '@/api/gateway-doctors'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { type ConsultStep, gatewayRecordStateLabel, getGatewayRecordDetail, patientTranscript, canResumeConsult } from '@/api/gateway-records'
import { uploadGatewayImage } from '@/api/gateway-images'
import ConsultImages from '@/components/ConsultImages.vue'
import ConsultHandoff from '@/components/ConsultHandoff.vue'
import { consultOrigin, rememberOrigin } from '@/utils/consult-links'
import { trackResponse } from '@/utils/consult-inbox'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { hospitalDate, newBookingRequestId } from '@/api/gateway-triage'
import { orderDetailUrl } from '@/api/gateway-billing'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import { requestGateway } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'

interface Turn {
  from: string
  text: string
  images?: string[] | null
}

const auth = useAuthStore()
const doctors = ref<DirectoryDoctor[]>([])
const selectedId = ref<DirectoryDoctor['id']>()
const complaint = ref('')
const message = ref('')
const session = ref<ConsultStep>()
const busy = ref(false)
const error = ref('')
const history = ref<Turn[]>([])
const ai = ref(false)
const handoff = ref(false)
const previousAI = ref('')
const origin = computed(() => !ai.value && session.value
  ? previousAI.value || consultOrigin(auth.gatewayProfile?.patient_id, session.value.session_id)
  : '')
const patientStatements = computed(() => history.value.filter(line => line.from === '我' || line.from === '检查结果'))
const resumeId = ref('')
const media = ref<string[]>([])
const doctorLabel = computed(() => ai.value ? 'AI 问诊' : session.value?.doctor_name || '接诊医生')
const owner = uni.getStorageSync(PATIENT_TOKEN_KEY)
const sameAccount = () => uni.getStorageSync(PATIENT_TOKEN_KEY) === owner
function ensureAccount() {
  if (!sameAccount()) throw Error('账号已变化，请重新登录')
}
function clearPrivate() {
  handoff.value = false
  previousAI.value = ''
  history.value = []
  session.value = undefined
  media.value = []
  complaint.value = message.value = examName.value = summary.value = ''
  pendingRequest = undefined
  error.value = '账号已变化，请重新打开问诊。'
}
let pendingRequest: { key: string; id: string } | undefined
const loadingDoctors = ref(false)
const doctor = computed(() => doctors.value.find(item => item.id === selectedId.value))
const showDoctors = ref(false)
const canReply = computed(() => session.value?.fsm_state === 'S1_CONSULTING')
const examName = ref('')
const examDate = ref(hospitalDate())
const summary = ref('')
const validExam = computed(() => !!(examName.value.trim() && summary.value.trim()) ||
  (!examName.value.trim() && !summary.value.trim() && !!media.value.length))
let timer: ReturnType<typeof setInterval> | undefined
function stopPolling() {
  clearInterval(timer)
}
onShow(() => {
  stopPolling()
  if (!sameAccount()) {
    clearPrivate()
    return
  }
  if (!handoff.value && session.value && canResumeConsult(session.value.fsm_state)) void refresh()
  timer = setInterval(() => {
    if (!sameAccount()) { stopPolling(); clearPrivate(); return }
    if (session.value?.fsm_state === 'S_WAIT_DOCTOR' && !busy.value) void refresh()
  }, 3000)
})
onHide(stopPolling)
onUnload(stopPolling)
const sessionPath = '/v1/consult/sessions'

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
      throw Error('未能确认新建的真人问诊，请在电子病历中核对。')
    }
    rememberOrigin(auth.gatewayProfile?.patient_id, step.session_id, source)
    previousAI.value = source
    closeHandoff()
    session.value = undefined
    pendingRequest = undefined
    history.value = [{ from: '我', text, images }]
    media.value = []
    message.value = complaint.value = examName.value = summary.value = ''
    resumeId.value = ''
    applyStep(step)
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

function applyStep(step: ConsultStep) {
  ensureAccount()
  if (session.value && session.value.session_id !== step.session_id) throw Error('问诊编号不匹配')
  if (step.consult_mode) ai.value = step.consult_mode === 'AI'
  trackResponse(auth.gatewayProfile?.patient_id, step.session_id, step.fsm_state === 'S_WAIT_DOCTOR')
  const waiting = session.value?.fsm_state === 'S_WAIT_DOCTOR'
  const changed = session.value?.fsm_state !== step.fsm_state || session.value?.reply_text !== step.reply_text
  session.value = step
  if (changed && waiting) uni.showToast({ title: '医生已回复', icon: 'none' })
  if (changed && step.reply_text && step.fsm_state !== 'S_WAIT_DOCTOR') {
    const last = history.value[history.value.length - 1]
    if (last?.from !== '接诊' || last.text !== step.reply_text) history.value.push({ from: '接诊', text: step.reply_text })
  }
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
        error.value = '当前会话已失效，请从电子病历查看已有记录。'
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
  if (pendingRequest?.key !== key) pendingRequest = { key, id: newBookingRequestId() }
  return pendingRequest.id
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
    const step = await requestGateway<ConsultStep>({
      url, method: 'POST', data, requestId: requestId(JSON.stringify([url, data])),
    })
    ensureAccount()
    pendingRequest = undefined
    history.value.push({ from, text, images })
    media.value = []
    message.value = examName.value = summary.value = ''
    applyStep(step)
  })
}

function start() {
  if (!auth.isLoggedIn()) { uni.navigateTo({ url: '/pages/auth/index' }); return }
  const chief = complaint.value.trim()
  if (!chief || showDoctors.value || (!ai.value && !doctors.value.length)) return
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
    }
    if (canResumeConsult(detail.final_state)) {
      try {
        Object.assign(step, await live(id))
      } catch (e) {
        if ((e as { code?: number }).code !== 40401) throw e
        // Only exam uploads have a durable recovery snapshot on the server.
        if (detail.final_state !== 'S_WAIT_EXAM') throw Error('本次问诊已失效，请查看已有记录或重新发起问诊。')
      }
    }
    ensureAccount()
    history.value = patientTranscript(detail).map(m => ({
      from: m.role === 'assistant' ? '接诊' : m.role === 'exam_upload' ? '检查结果' : '我',
      text: m.content, images: m.media_ids,
    }))
    applyStep(step)
  })
}

async function refresh() {
  const id = session.value?.session_id
  if (id) await run(async () => applyStep(await live(id)))
}

function submitExam() {
  if (session.value?.fsm_state !== 'S_WAIT_EXAM' || !validExam.value) return
  const result = { exam_name: examName.value.trim(), reported_at: examDate.value, summary: summary.value.trim() }
  const text = result.exam_name ? result.exam_name + '　' + result.reported_at + '\n' + result.summary : ''
  return submit(sessionPath + '/' + encodeURIComponent(session.value.session_id) + '/exam-results',
    { exam_results: result.exam_name ? [result] : [] }, text, '检查结果')
}

function reply() {
  const content = message.value.trim()
  if (!canReply.value || !session.value || (!content && !media.value.length)) return
  return submit(sessionPath + '/' + encodeURIComponent(session.value.session_id) + '/chat', { message: content }, content)
}

async function loadDoctors() {
  showDoctors.value = false
  await run(async () => {
    loadingDoctors.value = true
    try {
      doctors.value = await listGatewayDoctors(true)
      if (selectedId.value && !doctor.value) {
        selectedId.value = undefined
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
  if (!auth.gatewayProfile && auth.loadProfile) void auth.loadProfile().catch(() => undefined)
  if (query?.sessionId) {
    resumeId.value = String(query.sessionId)
    await resume()
  } else await loadDoctors()
})
</script>

<style scoped>
.page {
  box-sizing: border-box;
  color: var(--yn-ink);
  background: var(--yn-hover);
  font-size: 28rpx;
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.intake {
  min-height: calc(100vh - var(--window-top, 0px));
  padding: 22rpx 24rpx calc(32rpx + env(safe-area-inset-bottom));
}
.banner, .panel {
  background: var(--yn-paper);
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  overflow: hidden;
}
.banner { position: relative; background: var(--yn-teal-light); }
.banner-photo { position: absolute; right: 0; top: 0; width: 53%; height: 100%; }
.banner-copy {
  position: relative;
  padding: 30rpx 26rpx;
  background: linear-gradient(90deg, var(--yn-teal-light) 47%, transparent 73%);
}
.tag, .title, .sub, .status, .notice, .error, .tip, .specialty { display: block; }
.tag { font-size: 18rpx; letter-spacing: 2rpx; color: var(--patient-primary-dark); }
.title { font-size: 40rpx; font-weight: 750; margin: 6rpx 0; }
.sub, .notice, .specialty, .waiting, .tip { color: var(--yn-muted); font-size: 24rpx; }
.panel { margin-top: 20rpx; padding: 0 24rpx; }
.section-head, .choice, .doctor-bar, .record-link, .composer, .waiting, .exam-row {
  display: flex;
  align-items: center;
  gap: 16rpx;
}
.section-head, .waiting { justify-content: space-between; }
.section-head { min-height: 88rpx; border-bottom: 1rpx solid var(--yn-rail); }
.section-title { display: block; border-left: 6rpx solid var(--yn-teal-mark); padding-left: 12rpx; font-weight: 700; font-size: 30rpx; line-height: 1.15; }
.link, .change, .record-link, .arrow, .status { color: var(--yn-teal-mark); font-size: 25rpx; }
.link { background: transparent; margin: 0; padding: 10rpx 0; line-height: 1.6; flex: none; }
.page button::after { border: none; }
.directory { max-height: 510rpx; border-top: 1rpx solid var(--yn-line); }
.option { border-bottom: 1rpx solid var(--yn-rail); }
.option:last-child { border: none; }
.choice.option.selected { background: var(--yn-teal-light); }
.option .avatar { flex: none; width: 68rpx; height: 68rpx; line-height: 68rpx; font-size: 29rpx; }
.rank { margin-left: 14rpx; font-size: 24rpx; color: var(--yn-muted); }
.expanded { transform: rotate(90deg); }
.choice { width: 100%; padding: 22rpx 0; text-align: left; margin: 0; line-height: 1.5; font-size: inherit; border-radius: 0; }
.choice, .choice[disabled], .link[disabled] { color: var(--yn-ink); background: transparent; }
.radio { width: 32rpx; height: 32rpx; flex: none; border: 2rpx solid #a9b7ae; border-radius: 50%; box-sizing: border-box; }
.checked { border: 9rpx solid var(--yn-teal-mark); }
.copy { flex: 1; min-width: 0; }
.name { font-size: 30rpx; font-weight: 650; }
.sub { margin-top: 4rpx; }
.choice.manual, .choice.manual-auto { border-top: 1rpx solid var(--yn-rail); }
.arrow { width: 28rpx; height: 28rpx; flex: none; display: block; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.specialty { padding: 0 0 22rpx 48rpx; }
.notice { padding: 28rpx 0; }
.count, .speaker { font-size: 23rpx; color: var(--yn-subtle); }
.input { box-sizing: border-box; width: 100%; font-size: 28rpx; line-height: 1.65; color: var(--yn-ink); }
.complaint { padding: 20rpx 0; height: 240rpx; }
.placeholder { color: var(--yn-subtle); }
.footer { margin-top: 32rpx; }
.primary {
  margin: 0;
  border-radius: 8rpx;
  background: var(--yn-accent);
  color: var(--yn-accent-ink);
  font-size: 30rpx;
  font-weight: 650;
  text-align: center;
  line-height: 88rpx;
}
.primary[disabled] { background: #e5eae7; color: var(--yn-muted); }
.primary[loading] { background: var(--yn-accent); color: white; }
.tip { margin-top: 18rpx; text-align: center; }
.tip-link { display: flex; align-items: center; justify-content: center; gap: 6rpx; }
.error { color: #a33123; margin: 16rpx 0; font-size: 26rpx; }
.conversation { display: flex; flex-direction: column; height: calc(100vh - var(--window-top, 0px)); }
.doctor-bar, .bottom { flex: none; background: var(--yn-paper); padding: 20rpx 24rpx; }
.handoff-bar, .origin { flex: none; padding: 8rpx 24rpx; background: var(--yn-teal-light); color: var(--yn-teal-text); font-size: 25rpx; }
.handoff-bar { display: flex; align-items: center; justify-content: space-between; }
.origin { display: flex; align-items: center; gap: 6rpx; padding-block: 16rpx; }
.doctor-bar { border-bottom: 1rpx solid var(--yn-line); }
.avatar { width: 82rpx; height: 82rpx; line-height: 82rpx; text-align: center; font-weight: 700; font-size: 34rpx; color: var(--yn-teal-mark); background: var(--yn-teal-light); border-radius: 50%; }
.record-link { gap: 6rpx; }
.messages { flex: 1; height: 0; min-height: 0; }
.turn { display: flex; flex-direction: column; align-items: flex-start; padding: 20rpx 24rpx; }
.mine { align-items: flex-end; }
.bubble { max-width: 78%; margin-top: 8rpx; padding: 18rpx 22rpx; background: white; border: 1rpx solid var(--yn-line); border-radius: 10rpx; white-space: pre-wrap; word-break: break-word; }
.mine .bubble { background: var(--yn-teal-light); border-color: var(--yn-teal-border); }
.bottom { border-top: 1rpx solid var(--yn-line); padding-bottom: calc(20rpx + env(safe-area-inset-bottom)); max-height: 55%; overflow-y: auto; }
.answer, .report { background: var(--yn-hover); padding: 14rpx 18rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; }
.answer { flex: 1; min-width: 0; height: 96rpx; }
.send { width: 142rpx; line-height: 76rpx; }
.exam-row { min-height: 84rpx; border-bottom: 1rpx solid var(--yn-rail); }
.exam-row > text:first-child { width: 136rpx; color: var(--yn-muted); }
.exam-row input { flex: 1; font-size: inherit; }
.exam-row .arrow { margin-left: auto; }
.report { margin: 18rpx 0; height: 144rpx; }
/* #ifdef H5 */
.page { max-width: 720px; margin-inline: auto; }
/* #endif */
</style>
