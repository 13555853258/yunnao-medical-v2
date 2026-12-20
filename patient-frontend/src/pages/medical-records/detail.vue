<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view v-if="loading" class="state">正在加载病历…</view>
    <view v-else-if="errorMessage" class="state">
      <text>{{ errorMessage }}</text>
      <button v-if="recordId" class="retry-button" @tap="load">重新加载</button>
    </view>

    <template v-else-if="record">
      <view class="heading">
        <text class="title">{{ record.diagnosis || '门诊病历' }}</text>
        <text class="status">已归档</text>
      </view>

      <view class="record-info">
        <view class="info-row">
          <text class="info-label">病历编号</text>
          <text>MR{{ String(record.id).padStart(6, '0') }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">接诊医生</text>
          <text>{{ record.doctorName || '未记录' }}</text>
        </view>
        <view class="info-row">
          <text class="info-label">记录日期</text>
          <text>{{ record.createTime?.slice(0, 10) || '未记录' }}</text>
        </view>
      </view>

      <view class="sections">
        <view v-for="section in sections" :key="section.title" class="section">
          <text class="section-title">{{ section.title }}</text>
          <text class="section-body">{{ section.content }}</text>
        </view>
        <view v-if="!sections.length" class="section section-empty">暂无病历正文</view>
      </view>
      <view class="bottom-space"></view>
    </template>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getMedicalRecordDetail } from '@/api/patient'
import type { MedicalRecord } from '@/types/api'

const recordId = ref(0)
const record = ref<MedicalRecord>()
const loading = ref(false)
const errorMessage = ref('')

const sections = computed(() => [
  { title: '主诉', content: record.value?.chiefComplaint },
  { title: '现病史', content: record.value?.presentIllness },
  { title: '既往史', content: record.value?.pastHistory },
  { title: '体格检查', content: record.value?.physicalExamination },
  { title: '治疗建议', content: record.value?.treatment },
].filter(section => section.content?.trim()))

async function load() {
  if (loading.value || !recordId.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    record.value = await getMedicalRecordDetail(recordId.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '加载病历失败，请稍后重试'
  } finally {
    loading.value = false
  }
}

onLoad(query => {
  const id = Number(query?.id)
  if (!Number.isSafeInteger(id) || id <= 0) {
    errorMessage.value = '病历编号无效，请返回列表重新选择。'
    return
  }
  recordId.value = id
  void load()
})
</script>

<style scoped>
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx 0; background: var(--yn-hover); color: var(--yn-ink); }
.heading { display: flex; align-items: flex-start; gap: 16rpx; padding: 4rpx 0 22rpx; border-bottom: 2rpx solid var(--yn-line); }
.title { display: block; flex: 1; min-width: 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); font-size: 36rpx; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
.status { flex: none; padding: 6rpx 11rpx; border-radius: 4rpx; background: var(--yn-teal-light); color: var(--yn-teal-mark); font-size: 22rpx; font-weight: 650; }
.record-info, .sections, .state { margin-top: 18rpx; padding: 0 22rpx; border: 1rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); }
.info-row { display: flex; align-items: baseline; justify-content: space-between; gap: 16rpx; padding: 17rpx 0; border-bottom: 1rpx solid var(--yn-line); font-size: 25rpx; text-align: right; }
.info-label { flex: none; color: var(--yn-muted); }
.section { padding: 22rpx 0; border-bottom: 1rpx solid var(--yn-line); }
.info-row:last-child, .section:last-child { border-bottom: 0; }
.section-title { display: block; margin-bottom: 8rpx; color: var(--yn-teal-mark); font-size: 26rpx; font-weight: 750; }
.section-body { display: block; font-size: 28rpx; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.section-empty, .state { padding-block: 32rpx; color: var(--yn-muted); font-size: 26rpx; text-align: center; }
.retry-button { margin-top: 20rpx; border: 1rpx solid var(--yn-teal-mark); border-radius: 8rpx; background: var(--yn-paper); color: var(--yn-teal-mark); font-size: 26rpx; }
.retry-button::after { border: 0; }
.bottom-space { height: calc(38rpx + env(safe-area-inset-bottom)); }
</style>
