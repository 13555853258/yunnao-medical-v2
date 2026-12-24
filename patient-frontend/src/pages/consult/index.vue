<template>
  <view v-if="!session" class="page intake">
    <view class="banner">
      <image src="/static/teammate/core-online.jpg" mode="aspectFill" class="banner-photo" />
      <view class="banner-copy">
        <text class="tag">ONLINE CONSULTATION</text>
        <text class="title">在线问诊</text>
        <text class="sub">{{ loadingDoctors ? '正在查询在线医生' : doctors.length ? '当前有 ' + doctors.length + ' 位医生在线' : '真人医生在线接诊' }}</text>
      </view>
    </view>

    <view class="panel">
      <view class="section-head">
        <text class="section-title">接诊医生</text>
        <button class="link" :disabled="busy" @tap="loadDoctors">刷新名单</button>
      </view>
      <template v-if="doctors.length">
        <button class="choice" :disabled="busy" @tap="chooseDoctor()">
          <view class="radio" :class="{ checked: !doctor }" />
          <view class="copy">
            <text class="name">自动匹配</text>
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
          <text class="arrow" :class="{ expanded: showDoctors }">›</text>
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
    </view>
    <text v-if="error" role="alert" class="error">{{ error }}</text>
    <view class="footer">
      <button class="primary" :loading="busy && !loadingDoctors" :disabled="busy || showDoctors || !doctors.length || !complaint.trim()" @tap="start">发起问诊</button>
      <text class="tip">问诊期间请保留此页面，以便接收医生回复。</text>
    </view>
  </view>

  <view v-else class="page conversation">
    <view class="doctor-bar">
      <view class="avatar">{{ session.doctor_name?.slice(0, 1) || '医' }}</view>
      <view class="copy">
        <text class="name">{{ session.doctor_name || '接诊医生' }}</text>
        <text class="status">{{ gatewayRecordStateLabel(session.fsm_state) }}</text>
      </view>
      <navigator :url="recordDetailUrl(session.session_id, 'consult')" class="record-link">问诊记录 <text class="arrow">›</text></navigator>
    </view>
    <scroll-view class="messages" scroll-y :scroll-into-view="'turn-' + (history.length - 1)">
      <view v-for="(line, index) in history" :id="'turn-' + index" :key="index" class="turn" :class="{ mine: line.from !== '接诊' }">
        <text class="speaker">{{ line.from === '接诊' ? session.doctor_name || '医生' : line.from }}</text>
        <text selectable class="bubble">{{ line.text }}</text>
      </view>
    </scroll-view>
    <view class="bottom">
      <text v-if="error" class="error" role="alert">{{ error }}</text>
      <view v-if="canReply" class="composer">
        <textarea v-model="message" class="input answer" :maxlength="2000" :disabled="busy"
          placeholder="回复医生" placeholder-class="placeholder" />
        <button class="primary send" :loading="busy" :disabled="busy || !message.trim()" @tap="reply">发送</button>
      </view>
      <view v-else-if="session.fsm_state === 'S_WAIT_EXAM'" class="exam">
        <text class="section-title">提交检查结果</text>
        <label class="exam-row"><text>检查名称</text>
          <input v-model="examName" :disabled="busy" placeholder="填写检查项目" placeholder-class="placeholder" />
        </label>
        <picker mode="date" :value="examDate" :end="hospitalDate()" :disabled="busy" @change="examDate = $event.detail.value">
          <view class="exam-row"><text>报告日期</text><text>{{ examDate }}</text><text class="arrow">›</text></view>
        </picker>
        <textarea v-model="summary" class="input report" :disabled="busy" :maxlength="2000" placeholder="填写报告结果" placeholder-class="placeholder" />
        <button class="primary" :loading="busy" :disabled="busy || !examName.trim() || !summary.trim()" @tap="submitExam">提交给医生</button>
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
import { gatewayRecordStateLabel } from '@/api/gateway-records'
import type { GatewayRecordSummary } from '@/api/gateway-records'
import { hospitalDate, newBookingRequestId } from '@/api/gateway-triage'
import { orderDetailUrl } from '@/api/gateway-billing'
import type { OnlinePrescription } from '@/api/gateway-prescriptions'
import { recordDetailUrl } from '@/api/gateway-visit-records'
import { requestGateway } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'

interface ConsultStep {
  session_id: string
  fsm_state: GatewayRecordSummary['final_state']
  doctor_name: string
  reply_text: string
  prescription?: OnlinePrescription
}

const auth = useAuthStore()
const doctors = ref<DirectoryDoctor[]>([])
const selectedId = ref<DirectoryDoctor['id']>()
const complaint = ref('')
const message = ref('')
const session = ref<ConsultStep>()
const busy = ref(false)
const error = ref('')
const history = ref<{ from: string; text: string }[]>([])
let pendingRequest: { key: string; id: string } | undefined
const loadingDoctors = ref(false)
const doctor = computed(() => doctors.value.find(item => item.id === selectedId.value))
const showDoctors = ref(false)
const canReply = computed(() => session.value?.fsm_state === 'S1_CONSULTING')
const examName = ref('')
const examDate = ref(hospitalDate())
const summary = ref('')
let timer: ReturnType<typeof setInterval> | undefined
function stopPolling() {
  clearInterval(timer)
}
onShow(() => {
  stopPolling()
  timer = setInterval(() => {
    if (session.value?.fsm_state === 'S_WAIT_DOCTOR' && !busy.value) void refresh()
  }, 3000)
})
onHide(stopPolling)
onUnload(stopPolling)
const sessionPath = '/v1/consult/sessions'

function chooseDoctor(id?: DirectoryDoctor['id']) {
  selectedId.value = id
  error.value = ''
  showDoctors.value = false
}

function applyStep(step: ConsultStep) {
  const changed = session.value?.fsm_state !== step.fsm_state || session.value?.reply_text !== step.reply_text
  session.value = step
  if (changed && step.reply_text && step.fsm_state !== 'S_WAIT_DOCTOR') {
    history.value.push({ from: '接诊', text: step.reply_text })
  }
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '问诊请求失败，请稍后重试'
  } finally {
    busy.value = false
  }
}

function requestId(key: string) {
  if (pendingRequest?.key !== key) pendingRequest = { key, id: newBookingRequestId() }
  return pendingRequest.id
}

async function start() {
  if (!auth.isLoggedIn()) { uni.navigateTo({ url: '/pages/auth/index' }); return }
  const chief = complaint.value.trim()
  if (!chief || showDoctors.value || !doctors.value.length) return
  await run(async () => {
    const step = await requestGateway<ConsultStep>({ url: sessionPath, method: 'POST',
      data: { chief_complaint: chief, consult_mode: 'HUMAN', doctor_id: doctor.value?.id }, requestId: requestId(`${doctor.value?.id}:${chief}`),
    })
    pendingRequest = undefined
    history.value.push({ from: '我', text: chief })
    applyStep(step)
  })
}

async function refresh() {
  if (!session.value) return
  const id = encodeURIComponent(session.value.session_id)
  await run(async () => applyStep(await requestGateway<ConsultStep>({ url: `${sessionPath}/${id}/live` })))
}

async function submitExam() {
  if (session.value?.fsm_state !== 'S_WAIT_EXAM') return
  const id = encodeURIComponent(session.value.session_id)
  const result = { exam_name: examName.value.trim(), reported_at: examDate.value, summary: summary.value.trim() }
  if (!result.exam_name || !result.summary) return
  await run(async () => {
    const step = await requestGateway<ConsultStep>({
      url: sessionPath + '/' + id + '/exam-results', method: 'POST',
      data: { exam_results: [result] }, requestId: requestId(id + ':exam:' + JSON.stringify(result)),
    })
    pendingRequest = undefined
    history.value.push({ from: '检查结果', text: result.exam_name + '　' + result.reported_at + '\n' + result.summary })
    examName.value = summary.value = ''
    applyStep(step)
  })
}

async function reply() {
  const content = message.value.trim()
  if (!canReply.value || !session.value || !content) return
  const id = encodeURIComponent(session.value.session_id)
  await run(async () => {
    const response = await requestGateway<ConsultStep>({ url: `${sessionPath}/${id}/chat`, method: 'POST',
      data: { message: content }, requestId: requestId(`${id}:${content}`),
    })
    pendingRequest = undefined
    message.value = ''
    history.value.push({ from: '我', text: content })
    applyStep(response)
  })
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

onLoad(async () => {
  if (!auth.isLoggedIn()) { uni.redirectTo({ url: '/pages/auth/index' }); return }
  await loadDoctors()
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
.choice.manual { border-top: 1rpx solid var(--yn-rail); }
.arrow { font-size: 36rpx; line-height: 1; }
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
.error { color: #a33123; margin: 16rpx 0; font-size: 26rpx; }
.conversation { display: flex; flex-direction: column; height: calc(100vh - var(--window-top, 0px)); }
.doctor-bar, .bottom { flex: none; background: var(--yn-paper); padding: 20rpx 24rpx; }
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
