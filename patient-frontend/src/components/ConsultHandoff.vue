<template>
  <view class="handoff">
    <view class="header">
      <text class="heading">转真人问诊</text>
      <button class="link" :disabled="busy" @tap="emit('cancel')">返回 AI 问诊</button>
    </view>
    <text class="intro">将新建一次真人问诊，原 AI 问诊会保留。请核对要发给医生的主诉和图片。</text>

    <view class="panel">
      <view class="row">
        <text class="heading">主诉摘要</text>
        <text class="muted">{{ complaint.length }} / 2000</text>
      </view>
      <textarea v-model="complaint" class="summary" :maxlength="2000" :disabled="busy"
        placeholder="请填写要告诉医生的症状、持续时间和检查情况" />
      <text class="muted">{{ truncated ? '原文较长，仅预填了前 2000 字，请删减并核对。' : '仅预填您已发送的内容，可编辑。' }}</text>
    </view>

    <view v-if="pictures.length" class="panel">
      <view class="row">
        <text class="heading">选择原问诊图片</text>
        <text class="muted">已选 {{ selected.length }}/3</text>
      </view>
      <text class="muted">未勾选的图片不会附在新主诉中。</text>
      <view v-for="(id, i) in pictures" :key="id" class="row photo">
        <button class="select-image" :class="{ active: selected.includes(id) }"
          :disabled="busy || (selected.length === 3 && !selected.includes(id))"
          :aria-pressed="selected.includes(id)" @tap="toggle(id)">
          图片 {{ i + 1 }}　{{ selected.includes(id) ? '已选' : '选择' }}
        </button>
        <ConsultImages :ids="[id]" />
      </view>
    </view>

    <view class="panel">
      <view class="row">
        <text class="heading">选择在线医生</text>
        <button class="link" :disabled="busy || loading" @tap="refresh">刷新名单</button>
      </view>
      <text v-if="loading" class="muted">正在查询在线医生…</text>
      <text v-else-if="!doctors.length" class="muted">{{ loadError || '暂无医生在线，请稍后重试。' }}</text>
      <button v-for="item in doctors" :key="item.id" class="doctor" :disabled="busy || loading"
        :class="{ active: item.id === doctorId }" :aria-pressed="item.id === doctorId" @tap="doctorId = item.id">
        <text>{{ item.name }}　{{ item.title }}</text>
        <text class="muted">{{ item.departmentName }}　{{ item.specialty }}</text>
      </button>
    </view>
    <text class="intro">接诊医生可按诊疗权限查看健康档案和既往就诊记录。原问诊的处方和订单不会变更。</text>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <button class="confirm" :loading="busy" :disabled="busy || confirming || loading || !doctor || !complaint.trim()" @tap="confirm">
      确认并发起真人问诊
    </button>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, onUnmounted } from 'vue'
import { listGatewayDoctors, type DirectoryDoctor } from '@/api/gateway-doctors'
import ConsultImages from './ConsultImages.vue'

const props = defineProps<{
  statements: { text: string; images?: string[] | null }[]
  busy: boolean
  error: string
}>()
const emit = defineEmits<{
  (e: 'cancel'): void
  (e: 'transfer', id: DirectoryDoctor['id'], complaint: string, media: string[]): void
}>()

const original = Array.from(props.statements.map(line => line.text?.trim()).filter(Boolean).join('\n'))
const truncated = original.length > 2000
const complaint = ref(original.slice(0, 2000).join(''))
const pictures = [...new Set(props.statements.flatMap(line => line.images || []))]
const selected = ref<string[]>([])
const doctors = ref<DirectoryDoctor[]>([])
const doctorId = ref<DirectoryDoctor['id']>()
const doctor = computed(() => doctors.value.find(item => item.id === doctorId.value))
const loading = ref(false)
const confirming = ref(false)
const loadError = ref('')
let disposed = false
onUnmounted(() => { disposed = true })

function toggle(id: string) {
  if (selected.value.includes(id)) selected.value = selected.value.filter(item => item !== id)
  else if (selected.value.length < 3 && pictures.includes(id)) selected.value.push(id)
}

async function refresh() {
  loading.value = true
  loadError.value = ''
  try {
    doctors.value = await listGatewayDoctors(true)
    if (!doctor.value) doctorId.value = undefined
  } catch (e) {
    doctors.value = []
    doctorId.value = undefined
    loadError.value = e instanceof Error ? e.message : '医生名单加载失败，请重试。'
  } finally {
    loading.value = false
  }
}
onMounted(refresh)

function confirm() {
  const clinician = doctor.value
  const text = complaint.value.trim()
  const images = [...selected.value]
  if (!clinician || !text || props.busy || confirming.value || loading.value) return
  confirming.value = true
  uni.showModal({
    title: '确认发送给医生',
    content: '将主诉摘要和 ' + images.length + ' 张图片发送给' + clinician.departmentName + '的' + clinician.name + '，并新建一次问诊。确认继续吗？',
    confirmText: '确认发送',
    cancelText: '返回核对',
    confirmColor: '#477F6B',
    success: result => {
      if (result.confirm && !disposed) emit('transfer', clinician.id, text, images)
    },
    complete: () => { confirming.value = false },
  })
}
</script>

<style scoped>
.handoff { box-sizing: border-box; min-height: calc(100vh - var(--window-top, 0px)); max-width: 720px; margin: 0 auto; padding: 24rpx 24rpx calc(32rpx + env(safe-area-inset-bottom)); background: var(--yn-hover); color: var(--yn-ink); font-size: 27rpx; line-height: 1.55; }
.header, .row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.heading { padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); line-height: 1.2; font-size: 30rpx; font-weight: 700; }
.header .heading { font-size: 36rpx; }
.panel { margin-top: 18rpx; background: var(--yn-paper); border: 1rpx solid var(--yn-line); border-radius: 8rpx; padding: 18rpx 22rpx; }
.intro, .muted, .error { display: block; font-size: 24rpx; color: var(--yn-muted); }
.intro, .error { margin: 14rpx 0; }
.error { color: #a33123; }
.summary { width: 100%; height: 220rpx; padding: 14rpx 0; font-size: 28rpx; }
button { margin: 0; border-radius: 6rpx; background: transparent; color: inherit; font-size: 26rpx; line-height: 1.55; }
button::after { border: none; }
.link { padding: 12rpx 0; color: var(--yn-teal-mark); }
.doctor, .select-image { padding: 14rpx; text-align: left; border: 1rpx solid var(--yn-line); }
.doctor { margin-top: 12rpx; }
.active { border-color: var(--yn-teal-mark); background: var(--yn-teal-light); }
.photo { border-top: 1rpx solid var(--yn-rail); }
.confirm { line-height: 84rpx; color: white; font-weight: 650; font-size: 30rpx; background: var(--yn-accent); }
.confirm[disabled] { background: #e5eae7; color: var(--yn-muted); }
</style>
