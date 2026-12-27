<template>
  <view class="archive-panel">
    <view class="archive-head">
      <view>
        <text class="section-title">归档病案</text>
        <text class="muted">仅显示当前登录患者本人已归档的只读病案快照；归档后内容不可修改。</text>
      </view>
      <button class="refresh" :disabled="loading" @tap="reload">{{ loading ? '加载中…' : '刷新' }}</button>
    </view>
    <text v-if="error" class="error" role="alert">{{ error }}</text>
    <text v-if="loading && !archives.length" class="empty">正在加载归档病案…</text>
    <text v-else-if="!loading && !archives.length && !error" class="empty">暂无已归档病案。</text>

    <view v-for="item in archives" :key="item.archive_id" class="archive-card">
      <view class="archive-card-head">
        <text class="archive-id">{{ item.archive_id }}</text>
        <text class="status-badge">{{ archiveStatus(item.status) }}</text>
      </view>
      <text class="meta">住院号 {{ item.encounter_no }} · 病案号 {{ item.case_no }}</text>
      <text class="meta">快照版本 v{{ item.snapshot_version ?? 1 }} · 归档时间 {{ inpatientDateTime(item.created_at_ms) }}</text>
      <text v-if="item.created_by" class="meta">归档操作者 {{ item.created_by }}</text>
      <text v-if="item.snapshot_hash" selectable class="hash">SHA-256 {{ item.snapshot_hash }}</text>
      <button v-if="item.manifest_json" class="manifest-toggle" @tap="toggle(item.archive_id)">
        {{ expanded === item.archive_id ? '收起归档清单' : '查看归档清单' }}
      </button>
      <view v-if="expanded === item.archive_id" class="manifest-box">
        <text selectable class="manifest-text">{{ prettyManifest(item.manifest_json) }}</text>
      </view>
    </view>
    <button v-if="hasMore && archives.length" class="load-more" :disabled="loading" @tap="loadMore">
      {{ loading ? '正在加载…' : '加载更多' }}
    </button>
    <text v-if="archives.length && !hasMore && !error" class="muted end-note">已显示全部归档病案。</text>
  </view>
</template>

<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import {
  listPatientMedicalRecordArchives,
  patientInpatientErrorMessage,
  type PatientArchive,
} from '@/api/gateway-inpatient'
import { IN_ARCHIVE_STATUS_LABELS, inpatientDateTime } from '@/utils/inpatient-display'
import { isUnauthorizedError, readPatientToken } from '@/utils/inpatient-session'

const props = defineProps<{ active: boolean; token?: string }>()
const emit = defineEmits<{ (event: 'unauthorized'): void }>()

const archives = ref<PatientArchive[]>([])
const loading = ref(false)
const error = ref('')
const hasMore = ref(false)
const expanded = ref('')
const limit = 20
let offset = 0
let loaded = false
let generation = 0

function archiveStatus(status?: string) {
  return IN_ARCHIVE_STATUS_LABELS[status || ''] || status || '已归档'
}

function prettyManifest(raw?: string) {
  if (!raw) return '{}'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

function toggle(id: string) {
  expanded.value = expanded.value === id ? '' : id
}

function activeToken() {
  return props.token || readPatientToken()
}

async function load(reset: boolean) {
  if (!reset && loading.value) return
  const requestToken = activeToken()
  if (!requestToken) {
    generation++
    loading.value = false
    archives.value = []
    hasMore.value = false
    loaded = false
    emit('unauthorized')
    return
  }
  const current = ++generation
  loading.value = true
  error.value = ''
  const requestOffset = reset ? 0 : offset
  if (reset) {
    offset = 0
    expanded.value = ''
    loaded = false
  }
  try {
    const data = await listPatientMedicalRecordArchives({ limit, offset: requestOffset })
    if (current !== generation || activeToken() !== requestToken) return
    const items = Array.isArray(data?.archives) ? data.archives : []
    archives.value = reset ? items : archives.value.concat(items)
    offset = requestOffset + items.length
    hasMore.value = items.length >= limit
    loaded = true
  } catch (failure) {
    if (current !== generation || activeToken() !== requestToken) return
    if (isUnauthorizedError(failure) || !readPatientToken()) {
      archives.value = []
      hasMore.value = false
      loaded = false
      emit('unauthorized')
      return
    }
    error.value = patientInpatientErrorMessage(failure)
    if (reset) {
      archives.value = []
      hasMore.value = false
    } else {
      hasMore.value = true
    }
  } finally {
    if (current === generation) loading.value = false
  }
}

function reload() {
  return load(true)
}

function loadMore() {
  return load(false)
}

watch(
  () => props.active,
  active => {
    if (active && !loaded && !loading.value) void load(true)
  },
  { immediate: true },
)

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    generation++
    loading.value = false
    archives.value = []
    error.value = ''
    hasMore.value = false
    expanded.value = ''
    offset = 0
    loaded = false
    if (props.active) void load(true)
  },
)

onBeforeUnmount(() => {
  generation++
})

defineExpose({ reload })
</script>

<style scoped>
.archive-panel { display: block; }
.archive-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16rpx; margin-bottom: 12rpx; }
.section-title { display: block; font-size: 30rpx; font-weight: 750; color: var(--yn-ink); }
.muted, .meta { display: block; color: var(--yn-muted); font-size: 24rpx; line-height: 1.6; overflow-wrap: anywhere; }
.refresh, .load-more { margin: 0; padding: 0 22rpx; height: 62rpx; line-height: 62rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; color: var(--yn-ink); font-size: 24rpx; }
.refresh { flex: none; }
.empty { display: block; margin-top: 30rpx; padding: 40rpx 20rpx; border: 1rpx dashed var(--yn-line); border-radius: 8rpx; color: var(--yn-muted); text-align: center; font-size: 25rpx; }
.error { display: block; margin-top: 14rpx; color: #9b3a2c; font-size: 24rpx; line-height: 1.55; }
.archive-card { margin-top: 16rpx; padding: 20rpx; border: 1rpx solid var(--yn-line); border-left: 8rpx solid var(--yn-teal-mark); border-radius: 8rpx; background: var(--yn-paper); }
.archive-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10rpx; margin-bottom: 6rpx; }
.archive-id { font-size: 28rpx; font-weight: 750; color: var(--yn-ink); }
.status-badge { flex: none; padding: 4rpx 10rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; }
.hash { display: block; margin-top: 8rpx; padding: 10rpx 12rpx; border-radius: 4rpx; background: var(--yn-hover); color: var(--yn-ink); font-size: 21rpx; line-height: 1.5; overflow-wrap: anywhere; }
.manifest-toggle { margin-top: 12rpx; height: 58rpx; line-height: 58rpx; padding: 0 18rpx; border: 1rpx solid var(--yn-line); border-radius: 6rpx; background: #fff; color: var(--yn-teal-mark); font-size: 24rpx; }
.manifest-box { margin-top: 10rpx; padding: 14rpx; border-radius: 6rpx; background: var(--yn-hover); overflow-x: auto; }
.manifest-text { font-size: 21rpx; line-height: 1.55; color: var(--yn-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.load-more { margin-top: 20rpx; width: 100%; background: var(--yn-accent); color: #fff; border: 0; }
.end-note { margin-top: 16rpx; text-align: center; }
</style>
