<script setup lang="ts">
import type { ScheduleHistoryAnalysis, ScheduleHistoryDepartment, ScheduleHistoryRecommendation } from '@/api/scheduling'
defineProps<{
  scheduleAnalysis?: ScheduleHistoryAnalysis
  analyticsError: string
  analyticsLoading: boolean
  topDepartments: ScheduleHistoryDepartment[]
  topRecommendations: ScheduleHistoryRecommendation[]
}>()
</script>

<template>
  <div class="analysis-results">
          <p v-if="analyticsError" class="insight-error" role="alert">{{ analyticsError }}</p>
          <div v-if="scheduleAnalysis" class="insight-metrics">
            <article><span>历史预约</span><strong>{{ scheduleAnalysis.booked }}</strong><small>已发布号源 {{ scheduleAnalysis.scheduled_capacity }}</small></article>
            <article><span>实际到诊</span><strong>{{ scheduleAnalysis.attended }}</strong><small>到诊率 {{ Math.round(scheduleAnalysis.attendance_rate * 1000) / 10 }}%</small></article>
            <article><span>预约利用率</span><strong>{{ Math.round(scheduleAnalysis.utilization * 1000) / 10 }}%</strong><small>取消 {{ scheduleAnalysis.cancelled }} 人次</small></article>
            <article class="metric-accent"><span>待优化时段</span><strong>{{ scheduleAnalysis.recommendations.length }}</strong><small>硬约束仍以管理员要求为准</small></article>
          </div>
          <div v-if="topDepartments.length" class="department-demand-grid">
            <article v-for="item in topDepartments" :key="item.department" class="demand-card">
              <div><strong>{{ item.department }}</strong><span>{{ Math.round(item.utilization * 100) }}%</span></div>
              <div class="demand-track"><i :style="{ width: `${Math.min(100, Math.round(item.utilization * 100))}%` }" /></div>
              <p>{{ item.recommendation }}</p>
            </article>
          </div>
          <div v-if="topRecommendations.length" class="optimization-list">
            <div class="optimization-title"><span class="ai-orbit">✦</span><strong>智能体将采用的优化依据</strong></div>
            <article v-for="item in topRecommendations" :key="`${item.department}-${item.weekday}-${item.time_slot}`">
              <span class="recommendation-level" :class="item.level.toLowerCase()">{{ item.level === 'HIGH' ? '增配' : '调减' }}</span>
              <div><strong>{{ item.department }} · {{ item.weekday_label }}{{ item.time_slot === 'AM' ? '上午' : '下午' }}</strong><p>{{ item.reason }}</p></div>
              <b>{{ item.current_doctors }} → {{ item.recommended_doctors }} 人</b>
            </article>
          </div>
          <p v-else-if="scheduleAnalysis && !analyticsLoading" class="insight-empty">当前历史样本未发现明显供需失衡，智能体仍会结合医生实际接诊量进行工作量均衡。</p>
  </div>
</template>

<style scoped src="./ScheduleView.styles.css"></style>
<style scoped src="./ScheduleView.styles.controls.css"></style>
