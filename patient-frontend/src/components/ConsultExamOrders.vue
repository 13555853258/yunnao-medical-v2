<template>
  <view class="online-exams">
    <view class="actions">
      <button :disabled="disabled || loading" @tap="load()">{{ loading ? '正在查询…' : quote ? '刷新检查单' : '查看院内项目与费用' }}</button>
      <button v-if="ai" class="primary" :disabled="disabled || loading" @tap="emit('review')">请真人医生复核</button>
    </view>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <template v-if="quote">
      <text v-if="!rows.length" class="hint">没有同名院内项目，可在下方上传已有报告。</text>
      <view v-for="row in rows" :key="row.code" class="exam-item">
        <view class="item-head">
          <text>{{ row.name }}　{{ money(row.price_cents) }}</text>
          <navigator v-if="row.order" :url="examUrl(row.order.exam_id)" class="detail">
            <view class="navigator-inline">
              <text>{{ examStatus[row.order.status] }}</text>
              <image src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" />
            </view>
          </navigator>
          <button v-else-if="!ai" class="primary" :disabled="disabled || loading" @tap="confirm(row)">确认开单</button>
        </view>
        <button v-if="row.order?.summary && (row.order.status === 'PUBLISHED' || row.order.status === 'REVIEWED')"
          :disabled="disabled || loading" @tap="emit('report', row.order)">填入报告摘要</button>
      </view>
      <text v-if="rows.length" class="hint">{{ ai ? '以上为院内参考价，AI 建议不会直接开单。' : '确认后生成待缴费单，不自动扣款。点击状态可缴费、查看排队或报告。' }}</text>
    </template>
  </view>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { examStatus, examUrl, type ExamOrder } from '@/api/gateway-exams'
import { money } from '@/api/gateway-billing'
import { requestGateway } from '@/utils/request'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'

interface Item { code: string; name: string; price_cents: number }
interface Options { turn_no: number; items: Item[]; orders: ExamOrder[] }

const props = defineProps<{ sessionId: string; ai: boolean; disabled: boolean }>()
const emit = defineEmits<{
  (e: 'review'): void
  (e: 'resize'): void
  (e: 'ordering', busy: boolean): void
  (e: 'report', order: ExamOrder): void
}>()
const quote = ref<Options>()
const loading = ref(false)
const error = ref('')
const owner = uni.getStorageSync(PATIENT_TOKEN_KEY)
let disposed = false
const current = () => !disposed && !!owner && owner === uni.getStorageSync(PATIENT_TOKEN_KEY)
const rows = computed(() => (quote.value?.items || []).map(item => ({
  ...item, order: quote.value?.orders.find(order => order.code === item.code),
})))

onMounted(() => {
  void load()
})

onUnmounted(() => {
  disposed = true
  if (loading.value) emit('ordering', false)
})

async function load(item?: Item) {
  if (!current() || props.disabled || loading.value || (item && (props.ai || !quote.value))) return
  loading.value = true
  if (item) emit('ordering', true)
  error.value = ''
  try {
    const result = await requestGateway<Options>({
      url: '/v1/consult/sessions/' + encodeURIComponent(props.sessionId) + '/exams',
      method: item ? 'POST' : 'GET',
      data: item ? { code: item.code, price_cents: item.price_cents, turn_no: quote.value!.turn_no } : undefined,
    })
    if (current()) quote.value = result
  } catch (e) {
    quote.value = undefined
    error.value = e instanceof Error ? e.message : '检查单暂时无法加载，请重试。'
  } finally {
    loading.value = false
    if (!disposed) emit('resize')
    if (item) emit('ordering', false)
  }
}

function confirm(item: Item) {
  const selected = quote.value
  if (!selected || props.ai || loading.value || props.disabled) return
  uni.showModal({
    title: '确认院内检查',
    content: item.name + '，费用 ' + money(item.price_cents) + '。确认后生成待缴费单，不会自动扣款。',
    confirmText: '确认开单',
    confirmColor: '#477F6B',
    success: result => {
      if (result.confirm && selected === quote.value) void load(item)
    },
  })
}
</script>

<style scoped>
.online-exams { margin: 8rpx 22rpx 18rpx; border-top: 1rpx solid var(--yn-rail); }
.actions, .item-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12rpx; }
.actions, .exam-item { padding-top: 14rpx; }
.exam-item { font-size: 26rpx; }
button { margin: 0; padding: 10rpx 14rpx; border: 1rpx solid var(--yn-teal-border); border-radius: 10rpx; background: var(--yn-paper); color: var(--yn-teal-text); font-size: 24rpx; line-height: 1.5; }
button::after { border: none; }
.actions button { flex: auto; }
.primary { background: var(--yn-accent); color: var(--yn-accent-ink); }
.detail { color: var(--yn-teal-text); }
.detail image { width: 22rpx; height: 22rpx; }
.error, .hint { display: block; margin-top: 12rpx; font-size: 23rpx; color: var(--yn-muted); }
.error { color: #a33123; }
</style>
