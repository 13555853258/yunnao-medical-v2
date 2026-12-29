<template>
  <view class="handoff">
    <view class="header">
      <view class="row">
        <text class="heading">转真人问诊</text>
        <button class="secondary" :disabled="busy" @tap="emit('cancel')">返回 AI 问诊</button>
      </view>
      <text class="muted">请核对要发给医生的主诉和图片。新建真人问诊后，原 AI 问诊会保留。</text>
    </view>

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
      <template v-else>
        <button v-if="doctor" class="row chosen" :disabled="busy" :aria-expanded="changing" @tap="toggleChange">
          <view>
            <text>{{ doctor.name }}　{{ doctor.title }}</text>
            <text class="muted">{{ doctor.departmentName }}　{{ doctor.specialty }}</text>
          </view>
          <text class="change">{{ changing ? '收起' : '更换' }}</text>
        </button>
        <view v-if="!doctor || changing" class="directory">
          <view class="row search">
            <input v-model="query" :disabled="busy" placeholder="搜索医生、科室或专长" aria-label="搜索医生、科室或专长" />
            <button v-if="query" class="link" :disabled="busy" @tap="query = ''">清空</button>
          </view>
          <view v-if="!keyword && departments.length > 1" class="departments">
            <button v-for="group in departments" :key="group.name" class="department"
              :class="{ active: expanded === group.name }" :aria-expanded="expanded === group.name"
              :disabled="busy" @tap="expanded = expanded === group.name ? '' : group.name">
              <text>{{ group.name }}</text>
              <text class="muted">{{ group.count }}人</text>
              <image class="arrow" :src="expanded === group.name ? '/static/icons/care/chevron-up.svg' : '/static/icons/care/chevron-down.svg'" mode="aspectFit" aria-hidden="true" />
            </button>
          </view>
          <scroll-view v-if="visibleDoctors.length" :key="keyword || expanded" class="results" scroll-y>
            <button v-for="item in visibleDoctors" :key="item.id" class="doctor" :disabled="busy"
              :class="{ active: item.id === doctorId }" :aria-pressed="item.id === doctorId" @tap="choose(item.id)">
              <text>{{ item.name }}　{{ item.title }}</text>
              <text class="muted">{{ item.departmentName }}　{{ item.specialty }}</text>
            </button>
          </scroll-view>
          <text v-else class="muted hint">{{ keyword ? '没有匹配的在线医生，请换个关键词。' : '选择科室展开医生名单' }}</text>
        </view>
      </template>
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
const query = ref('')
const keyword = computed(() => query.value.trim().toLowerCase())
const expanded = ref('')
const changing = ref(false)
const departmentOf = (item: DirectoryDoctor) => item.departmentName || '其他科室'
const departments = computed(() => {
  const counts = new Map<string, number>()
  for (const item of doctors.value) {
    const name = departmentOf(item)
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  return Array.from(counts, ([name, count]) => ({ name, count }))
})
const visibleDoctors = computed(() => doctors.value.filter(item => {
  if (keyword.value) return [item.name, departmentOf(item), item.specialty].join(' ').toLowerCase().includes(keyword.value)
  return departments.value.length === 1 || departmentOf(item) === expanded.value
}))

function choose(id: DirectoryDoctor['id']) {
  doctorId.value = id
  changing.value = false
  query.value = ''
  expanded.value = ''
}

function toggleChange() {
  changing.value = !changing.value
  query.value = ''
  expanded.value = doctor.value ? departmentOf(doctor.value) : ''
}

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
.handoff {
  box-sizing: border-box;
  min-height: 100vh;
  min-height: calc(100vh - var(--window-top, 0px));
  max-width: 720px;
  margin: 0 auto;
  padding: 28rpx 28rpx calc(32rpx + env(safe-area-inset-bottom));
  background: var(--yn-canvas);
  color: var(--yn-ink);
  font-size: 27rpx;
  line-height: 1.55;
}
.header, .panel {
  padding: 24rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 12rpx;
  background: var(--yn-paper);
}
.panel { margin-top: 24rpx; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.heading { line-height: 1.3; font-size: 30rpx; font-weight: 750; }
.header .heading { font-size: 40rpx; font-weight: 800; }
.header .muted, .doctor .muted, .chosen .muted { margin-top: 8rpx; }
.intro, .muted, .error { display: block; font-size: 24rpx; color: var(--yn-muted); }
.intro, .error { margin: 20rpx 0; }
.error { padding: 16rpx; border-radius: 10rpx; background: #fff2f0; color: #a33123; }
.summary, .search {
  box-sizing: border-box;
  width: 100%;
  margin: 16rpx 0;
  border: 1rpx solid var(--yn-line);
  border-radius: 10rpx;
  background: var(--yn-paper);
}
.summary { height: 180rpx; padding: 14rpx 18rpx; font-size: 28rpx; }
button { margin: 0; border-radius: 10rpx; background: transparent; color: inherit; font-size: 26rpx; line-height: 1.55; }
button::after { border: none; }
.secondary { padding: 10rpx 18rpx; border: 1rpx solid var(--yn-teal-mark); color: var(--yn-teal-text); }
.link { padding: 6rpx 0; color: var(--yn-teal-mark); }
.doctor, .select-image { padding: 18rpx; text-align: left; border: 1rpx solid var(--yn-line); }
.doctor { margin-top: 12rpx; }
.chosen { width: 100%; margin-top: 16rpx; padding: 18rpx; text-align: left; border: 1rpx solid var(--yn-teal-border); background: var(--yn-teal-light); }
.change { flex: none; color: var(--yn-teal-text); }
.search { padding: 0 18rpx; }
.search input { flex: 1; min-width: 0; height: 76rpx; font-size: 26rpx; }
.departments { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx; margin-top: 16rpx; }
.department { display: flex; align-items: center; gap: 6rpx; padding: 14rpx 12rpx; min-height: 76rpx; border: 1rpx solid var(--yn-line); text-align: left; }
.department .muted { flex: none; margin-left: auto; font-size: 22rpx; }
.arrow { flex: none; width: 24rpx; height: 24rpx; }
.results { max-height: 36vh; }
.hint { margin-top: 16rpx; text-align: center; }
.active { border-color: var(--yn-teal-mark); background: var(--yn-teal-mark); color: var(--yn-accent-ink); }
.active .muted { color: inherit; }
.active .arrow { filter: brightness(0) invert(1); }
.photo { border-top: 1rpx solid var(--yn-rail); }
.confirm { line-height: 84rpx; color: var(--yn-accent-ink); font-weight: 650; font-size: 30rpx; background: var(--yn-accent); }
.confirm[disabled] { background: var(--yn-neutral); color: var(--yn-muted); }
</style>
