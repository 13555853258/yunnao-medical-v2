<template>
  <scroll-view class="page" scroll-y :enhanced="true" :show-scrollbar="false">
    <view class="hero">
      <text class="tag">REPORT DETAIL</text>
      <text class="title">{{ cleanName(report?.itemName) }}</text>
      <text class="sub">{{ report?.type || '检查检验' }} · {{ formatTime(report?.completeTime || report?.createTime) }}</text>
    </view>

    <view class="base-card">
      <view>
        <text>报告编号</text>
        <b>{{ report ? formatCareId(report.id, 'EX') : '—' }}</b>
      </view>
      <view>
        <text>开单医生</text>
        <b>{{ report?.doctorName || '医生' }}</b>
      </view>
      <view>
        <text>报告状态</text>
        <b>{{ report?.status || '待检查' }}</b>
      </view>
    </view>

    <view class="section">
      <view class="section-head">
        <view>
          <text class="section-title">检查结果明细</text>
          <text class="section-desc">逐项查看指标名称、结果、参考范围和判断状态。</text>
        </view>
        <text class="count-pill">{{ rows.length }} 项</text>
      </view>

      <view v-if="rows.length" class="result-table">
        <view v-for="(row, index) in rows" :key="index" class="result-row">
          <view class="name-side">
            <text class="item-index">{{ String(index + 1).padStart(2, '0') }}</text>
            <view>
              <text>{{ row.name }}</text>
              <b v-if="row.code">{{ row.code }}</b>
            </view>
          </view>
          <view class="value-side">
            <view class="value-line">
              <text :class="['value', row.statusClass]">{{ row.value }}</text>
              <em :class="row.statusClass">{{ row.status || '正常' }}</em>
            </view>
            <b>{{ referenceText(row) }}</b>
          </view>
        </view>
      </view>

      <view v-else class="empty-result">
        <text>暂无检查结果</text>
        <b>检验科录入结果后，这里会显示详细指标。</b>
      </view>
    </view>

    <button v-if="report?.status === '已完成' && report?.result" class="interpret-button" @tap="openInterpretation">{{ USE_UNIFIED_GATEWAY ? '报告解读' : 'AI 报告解读' }}</button>
    <view class="bottom-space"></view>
  </scroll-view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { formatCareId, getExaminationDetail, parseCareId, type CareExamination } from '@/api/gateway-care'
import { showError } from '@/utils/request'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

interface ResultRow {
  name: string
  code: string
  value: string
  reference: string
  status: string
  statusClass: string
}

function openInterpretation() {
  const current = report.value
  if (current) {
    uni.navigateTo({ url: `/pages/ai/report-detail?examinationId=${encodeURIComponent(current.id)}&reportName=${encodeURIComponent(cleanName(current.itemName))}` })
  }
}

const report = ref<CareExamination | null>(null)

const rows = computed(() => parseResult(report.value?.result || ''))

function cleanName(value?: string) {
  return (value || '检查报告').replace(/^AI演示·/, '')
}

function formatTime(value?: string) {
  if (!value) return '暂无时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value.slice(0, 10)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function parseResult(result: string): ResultRow[] {
  if (!result) return []
  return result
    .split(/[；;\n]/)
    .map(x => x.trim())
    .map(x => x.replace(/[。.]$/, '').trim())
    .filter(Boolean)
    .map(parseLine)
}

function parseLine(line: string): ResultRow {
  const [leftRaw, rightRaw = ''] = line.split(/[:：]/)
  const codeMatch = leftRaw.match(/(.+?)\((.+?)\)/)
  const name = (codeMatch ? codeMatch[1] : leftRaw).trim()
  const code = (codeMatch ? codeMatch[2] : '').trim()
  const segments = rightRaw.split(/[，,]/).map(x => x.trim()).filter(Boolean)
  const value = cleanSegment(segments[0] || rightRaw.trim() || '未填写')
  const referenceSeg = segments.find(x => /参考范围|参考值/.test(x))
  const reference = referenceSeg?.replace(/参考范围|参考值/, '').trim() || ''
  const explicitStatus = segments.find(x => /危急|偏高|偏低|升高|降低|正常|阳性|阴性/.test(x))?.replace(/^状态[:：]?/, '').trim()
  const status = explicitStatus || inferStatus(value)
  return { name, code, value, reference, status: normalizeStatus(status), statusClass: statusClass(status) }
}

function cleanSegment(value: string) {
  return value.replace(/[。.]$/, '').trim()
}

function inferStatus(value: string) {
  if (/\+\+|\+\+\+|阳性/.test(value)) return '阳性'
  if (/阴性/.test(value)) return '正常'
  return '正常'
}

function normalizeStatus(status: string) {
  return status.replace('升高', '偏高').replace('降低', '偏低')
}

function statusClass(status: string) {
  if (status.includes('危急') || status.includes('偏高') || status.includes('升高') || status.includes('阳性')) return 'high'
  if (status.includes('偏低') || status.includes('降低')) return 'low'
  return 'normal'
}

function referenceText(row: ResultRow) {
  if (row.reference) {
    const prefix = /阴性|阳性/.test(row.reference) ? '参考值' : '参考范围'
    return `${prefix} ${row.reference}`
  }
  if (/\+|阳性|阴性/.test(row.value)) return '参考值 阴性'
  return '参考范围 见报告'
}

onLoad(async (query) => {
  const id = parseCareId(query?.id)
  if (!id) return uni.showToast({ title: '报告不存在', icon: 'none' })
  try {
    report.value = await getExaminationDetail(id)
  } catch (e) {
    showError(e)
  }
})
</script>

<style scoped>
.interpret-button { margin-top: 20rpx; border-radius: 4rpx; background: var(--yn-accent); color: var(--yn-accent-ink); font-size: 25rpx; font-weight: 700; }
.page { height: 100vh; box-sizing: border-box; padding: 22rpx 24rpx; background: var(--yn-canvas); color: var(--yn-ink); }
.hero { padding: 0 0 20rpx; border-bottom: 2rpx solid var(--yn-line); background: transparent; color: var(--yn-ink); }
.tag, .title, .sub { display: block; }
.tag { color: var(--yn-muted); font-size: 18rpx; letter-spacing: 2rpx; }
.title { margin: 8rpx 0; padding-left: 12rpx; border-left: 6rpx solid var(--yn-teal-mark); color: var(--yn-ink); font-size: 34rpx; font-weight: 750; }
.sub { color: var(--yn-muted); font-size: 22rpx; line-height: 1.6; }
.base-card, .section { margin-top: 16rpx; padding: 22rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); }
.base-card { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0; }
.base-card view { position: relative; text-align: center; }
.base-card view + view::before { position: absolute; top: 8rpx; bottom: 8rpx; left: 0; width: 1rpx; background: var(--yn-line); content: ''; }
.base-card text, .base-card b { display: block; }
.base-card text { color: var(--yn-muted); font-size: 19rpx; }
.base-card b { margin-top: 7rpx; color: var(--yn-ink); font-size: 21rpx; font-weight: 650; }
.section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 18rpx; }
.section-title { display: block; padding-left: 11rpx; border-left: 6rpx solid var(--yn-teal-mark); color: var(--yn-ink); font-size: 28rpx; font-weight: 750; }
.section-desc { display: block; margin-top: 7rpx; color: var(--yn-muted); font-size: 21rpx; line-height: 1.5; }
.count-pill { flex-shrink: 0; padding: 7rpx 14rpx; border: 1rpx solid #B9D5C4; background: #EAF3ED; color: var(--yn-teal-mark); font-size: 20rpx; font-weight: 700; }
.result-table { display: flex; flex-direction: column; margin-top: 18rpx; border-top: 2rpx solid #CBD3CE; }
.result-row { display: flex; align-items: center; gap: 16rpx; padding: 18rpx 0; border-bottom: 2rpx solid #D9DFDB; background: var(--yn-paper); }
.name-side { display: flex; align-items: center; gap: 12rpx; width: 43%; box-sizing: border-box; }
.item-index { display: flex !important; align-items: center; justify-content: center; width: 44rpx; height: 44rpx; background: #EAF3ED; color: var(--yn-teal-mark); font-size: 19rpx; font-weight: 700; }
.name-side text, .name-side b { display: block; }
.name-side view text { color: var(--yn-ink); font-size: 23rpx; font-weight: 700; }
.name-side b { margin-top: 5rpx; color: var(--yn-muted); font-size: 19rpx; }
.value-side { flex: 1; box-sizing: border-box; text-align: right; }
.value-line { display: flex; align-items: center; justify-content: flex-end; gap: 10rpx; }
.value-side text, .value-side b, .value-side em { display: block; }
.value { color: var(--yn-ink); font-size: 26rpx; font-weight: 750; }
.value-side b { margin-top: 7rpx; color: var(--yn-muted); font-size: 19rpx; font-weight: 400; }
.value-side em { padding: 4rpx 10rpx; background: #F1F4F2; color: var(--yn-muted); font-size: 19rpx; font-style: normal; font-weight: 650; }
.value-side em.high { background: #FFF0EE; color: #B53E37; }
.value-side em.low { background: #EDF4FA; color: #39749D; }
.high { color: #C8473E; }
.low { color: #39749D; }
.normal { color: var(--yn-ink); }
.empty-result { margin-top: 18rpx; padding: 30rpx 20rpx; border: 1rpx solid var(--yn-line); background: var(--yn-paper); text-align: center; }
.empty-result text, .empty-result b { display: block; }
.empty-result text { color: var(--yn-ink); font-size: 26rpx; font-weight: 700; }
.empty-result b { margin-top: 8rpx; color: var(--yn-muted); font-size: 21rpx; font-weight: 400; }
.bottom-space { height: 36rpx; }
/* PUMCH visual treatment */
.page { background: #F7F8F7; color: #202621; }
.hero { border-bottom-color: #D5DAD6; }
.tag, .sub, .base-card text, .name-side b, .value-side b { color: #4D5751; }
.title, .section-title { border-left-color: #477F6B; color: #202621; }
.title { font-size: 38rpx; }
.base-card, .section, .empty-result { border-color: #D5DAD6; border-radius: 10rpx; background: #fff; box-shadow: none; }
.base-card view + view::before { background: #D5DAD6; }
.base-card b, .name-side view text, .value { color: #202621; }
.section-desc { color: #4D5751; }
.count-pill, .item-index { border-color: #A9CDB8; background: #E6F0EA; color: #477F6B; }
.result-table { border-top-color: #C9D0CB; }
.result-row { border-bottom-color: #D5DAD6; background: #fff; }
.value-side em { background: #ECEFEC; color: #4D5751; }
.value-side em.high { background: #FFF0EE; color: #B53E37; }
.value-side em.low { background: #EDF4FA; color: #39749D; }
.high { color: #C8473E; }
.low { color: #39749D; }
.normal { color: #202621; }
.empty-result text { color: #202621; }
.empty-result b { color: #4D5751; }
.interpret-button { border-radius: 8rpx; background: #477F6B; }
</style>
