<template>
  <section class="qa-page">
    <header class="page-heading">
      <div>
        <h1>问答质量</h1>
        <p>按周查看就医帮助、人工协助和 AI 导诊推荐的实际使用情况。</p>
      </div>
      <el-button :loading="loading" @click="load">刷新数据</el-button>
    </header>

    <section class="filter-panel" aria-label="统计周期">
      <span class="filter-label">统计周</span>
      <el-date-picker
        v-model="weekDate"
        type="week"
        format="YYYY 年 第 ww 周"
        value-format="YYYY-MM-DD"
        :clearable="false"
        @change="onWeekChange"
      />
      <span class="period-text">{{ overview.period.from }} 至 {{ overview.period.to }}</span>
    </section>

    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" class="error-alert" />

    <section class="summary-grid" aria-label="问答质量汇总">
      <article class="summary-card">
        <span>问答总数</span>
        <strong>{{ overview.summary.total_questions }}</strong>
        <small>就医帮助和导诊问答</small>
      </article>
      <article class="summary-card warning">
        <span>未解决问题</span>
        <strong>{{ overview.summary.unresolved_questions }}</strong>
        <small>占问答 {{ rateText(overview.summary.unresolved_rate) }}</small>
      </article>
      <article class="summary-card">
        <span>转人工次数</span>
        <strong>{{ overview.summary.assistance_requests }}</strong>
        <small>成功创建求助单</small>
      </article>
      <article class="summary-card">
        <span>导诊推荐次数</span>
        <strong>{{ overview.summary.triage_recommendations }}</strong>
        <small>已持久化的推荐记录</small>
      </article>
    </section>

    <section class="content-grid">
      <article class="panel">
        <header class="panel-heading">
          <div><h2>常见问题</h2><p>按提问次数排序</p></div>
        </header>
        <el-table :data="overview.common_questions" size="small" empty-text="本周暂无问答记录">
          <el-table-column type="index" label="序号" width="64" />
          <el-table-column prop="question" label="问题" min-width="230" show-overflow-tooltip />
          <el-table-column prop="source" label="来源" width="104" />
          <el-table-column prop="count" label="次数" width="78" align="right" />
          <el-table-column label="最近出现" width="118" align="right">
            <template #default="{ row }">{{ timestampText(row.last_seen_at_ms) }}</template>
          </el-table-column>
        </el-table>
      </article>

      <article class="panel">
        <header class="panel-heading">
          <div><h2>未解决问题</h2><p>没有查到可引用答案的问题</p></div>
        </header>
        <el-table :data="overview.unresolved_questions" size="small" empty-text="本周没有未解决问题">
          <el-table-column type="index" label="序号" width="64" />
          <el-table-column prop="question" label="问题" min-width="220" show-overflow-tooltip />
          <el-table-column prop="source" label="来源" width="104" />
          <el-table-column prop="count" label="次数" width="78" align="right" />
          <el-table-column label="最近出现" width="118" align="right">
            <template #default="{ row }">{{ timestampText(row.last_seen_at_ms) }}</template>
          </el-table-column>
        </el-table>
      </article>
    </section>

    <section class="content-grid lower-grid">
      <article class="panel trend-panel">
        <header class="panel-heading">
          <div><h2>转人工趋势</h2><p>每天成功创建的人工协助单</p></div>
        </header>
        <div v-if="overview.assistance_trend.length" class="trend-chart" aria-label="每日转人工次数">
          <div v-for="item in overview.assistance_trend" :key="item.date" class="trend-column">
            <span class="trend-value">{{ item.count }}</span>
            <div class="trend-bar-wrap"><div class="trend-bar" :style="{ height: `${barHeight(item.count)}%` }"></div></div>
            <span class="trend-date">{{ shortDate(item.date) }}</span>
          </div>
        </div>
        <el-empty v-else description="本周暂无转人工记录" :image-size="70" />
      </article>

      <article class="panel department-panel">
        <header class="panel-heading">
          <div><h2>科室推荐情况</h2><p>推荐、预约和反馈按科室汇总</p></div>
        </header>
        <el-table :data="overview.department_recommendations" size="small" empty-text="本周暂无导诊推荐">
          <el-table-column prop="department" label="科室" min-width="100" />
          <el-table-column prop="recommendation_count" label="推荐" width="72" align="right" />
          <el-table-column prop="booking_count" label="预约" width="72" align="right" />
          <el-table-column prop="completed_visit_count" label="完成就诊" width="92" align="right" />
          <el-table-column label="患者反馈" width="94" align="right">
            <template #default="{ row }">{{ feedbackText(row.patient_feedback_count, row.patient_suitable_rate) }}</template>
          </el-table-column>
          <el-table-column label="医生反馈" width="94" align="right">
            <template #default="{ row }">{{ feedbackText(row.doctor_feedback_count, row.doctor_suitable_rate) }}</template>
          </el-table-column>
        </el-table>
      </article>
    </section>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { getQaQualityOverview } from '@/api/qa-quality'
import type { QaQualityOverview } from '@/api/qa-quality'

function utcDate(value: string) {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function dateString(value: Date) {
  return value.toISOString().slice(0, 10)
}

function addDays(value: string, amount: number) {
  const date = utcDate(value)
  date.setUTCDate(date.getUTCDate() + amount)
  return dateString(date)
}

function monday(value: string) {
  const date = utcDate(value)
  const offset = (date.getUTCDay() + 6) % 7
  date.setUTCDate(date.getUTCDate() - offset)
  return dateString(date)
}

function currentMonday() {
  const now = new Date()
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now)
  const value = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return monday(`${value.year}-${value.month}-${value.day}`)
}

const emptyOverview = (from: string): QaQualityOverview => ({
  period: { from, to: addDays(from, 7) },
  summary: { total_questions: 0, unresolved_questions: 0, unresolved_rate: 0, assistance_requests: 0, triage_recommendations: 0 },
  common_questions: [],
  unresolved_questions: [],
  assistance_trend: [],
  department_recommendations: [],
})

const weekDate = ref(currentMonday())
const overview = ref<QaQualityOverview>(emptyOverview(weekDate.value))
const loading = ref(false)
const error = ref('')
const maxTrend = computed(() => Math.max(1, ...overview.value.assistance_trend.map(item => item.count)))

const message = (cause: unknown) => cause instanceof Error ? cause.message : '问答质量数据加载失败，请重试'

async function load() {
  loading.value = true
  error.value = ''
  const from = monday(weekDate.value)
  weekDate.value = from
  try {
    overview.value = await getQaQualityOverview(from, addDays(from, 7))
  } catch (cause) {
    overview.value = emptyOverview(from)
    error.value = message(cause)
  } finally {
    loading.value = false
  }
}

function onWeekChange(value: string | null) {
  if (value) {
    weekDate.value = monday(value)
    void load()
  }
}

function shortDate(value: string) {
  return value.slice(5).replace('-', '/')
}

function timestampText(value: number) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(value)
}

function barHeight(value: number) {
  return Math.max(8, Math.round((value / maxTrend.value) * 100))
}

function rateText(value: number | null | undefined) {
  if (value === null || value === undefined) return '暂无'
  const percent = value <= 1 ? value * 100 : value
  return `${percent.toFixed(1)}%`
}

function feedbackText(count: number, rate: number | null) {
  return count ? `${count} 条，适宜率 ${rateText(rate)}` : '暂无'
}

onMounted(load)
</script>

<style scoped>
.qa-page { max-width: 1240px; margin: 0 auto; }
.page-heading { display: flex; align-items: center; justify-content: space-between; gap: 18px; margin-bottom: 18px; border-bottom: 2px solid #388647; }
.page-heading h1 { margin: 0; color: #275e38; font-size: 26px; }
.page-heading p { margin: 8px 0 18px; color: #58675d; }
.filter-panel { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; padding: 14px 16px; border: 1px solid #dfe9e1; background: #f8fbf8; }
.filter-label { color: #31503b; font-weight: 600; }
.period-text { color: #6b776f; font-size: 13px; }
.error-alert { margin-bottom: 16px; }
.summary-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-bottom: 16px; }
.summary-card { min-height: 112px; padding: 16px 18px; border: 1px solid #dfe9e1; border-top: 3px solid #388647; background: #fff; box-shadow: 0 3px 12px rgb(31 77 46 / 5%); }
.summary-card.warning { border-top-color: #c88b35; }
.summary-card span, .summary-card small { display: block; color: #68756c; font-size: 13px; }
.summary-card strong { display: block; margin: 8px 0 5px; color: #1e5533; font-size: 28px; font-weight: 600; }
.content-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; margin-bottom: 16px; }
.lower-grid { grid-template-columns: minmax(260px, .72fr) minmax(0, 1.28fr); }
.panel { min-width: 0; border: 1px solid #dfe9e1; background: #fff; box-shadow: 0 3px 12px rgb(31 77 46 / 4%); }
.panel-heading { display: flex; align-items: center; justify-content: space-between; padding: 15px 16px 10px; }
.panel-heading h2 { margin: 0; color: #275e38; font-size: 17px; font-weight: 600; }
.panel-heading p { margin: 5px 0 0; color: #7a867d; font-size: 12px; }
.trend-panel { padding-bottom: 14px; }
.trend-chart { display: flex; height: 220px; align-items: stretch; gap: 8px; padding: 12px 16px 0; border-top: 1px solid #eff3ef; }
.trend-column { display: flex; min-width: 0; flex: 1; flex-direction: column; align-items: center; justify-content: flex-end; }
.trend-value { height: 18px; color: #4c6855; font-size: 12px; }
.trend-bar-wrap { display: flex; width: 100%; height: 156px; align-items: flex-end; justify-content: center; }
.trend-bar { width: min(30px, 65%); min-height: 8px; border-radius: 3px 3px 0 0; background: #5a9a6a; }
.trend-date { margin-top: 8px; color: #7a867d; font-size: 11px; white-space: nowrap; }
.department-panel :deep(.el-table) { width: 100%; }
@media (max-width: 960px) {
  .summary-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lower-grid { grid-template-columns: 1fr; }
}
@media (max-width: 680px) {
  .page-heading { align-items: flex-start; }
  .summary-grid, .content-grid { grid-template-columns: 1fr; }
  .filter-panel { flex-wrap: wrap; }
}
</style>
