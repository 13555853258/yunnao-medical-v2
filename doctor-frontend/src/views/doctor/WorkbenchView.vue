<template><div class="workbench-page"><section class="welcome-banner"><div><span class="eyebrow">TODAY'S CLINIC</span><h1>{{greeting}}，{{doctorStore.doctorName}}</h1><p>{{fullDate}} · 今日诊疗工作已为您准备就绪</p></div><div class="banner-time"><span>当前时间</span><strong>{{currentTime}}</strong><small>门诊服务进行中</small></div></section><section class="stats-grid"><article class="stat-card teal"><div class="stat-icon"><el-icon><UserFilled /></el-icon></div><div><span>今日患者</span><strong>{{regStore.totalCount}}</strong><small>今日挂号总人数</small></div><i></i></article><article class="stat-card amber"><div class="stat-icon"><el-icon><Clock /></el-icon></div><div><span>待就诊</span><strong>{{regStore.waitingCount}}</strong><small>等待叫号与接诊</small></div><i></i></article><article class="stat-card blue"><div class="stat-icon"><el-icon><FirstAidKit /></el-icon></div><div><span>就诊中</span><strong>{{regStore.activeCount}}</strong><small>正在进行诊疗</small></div><i></i></article><article class="stat-card green"><div class="stat-icon"><el-icon><CircleCheckFilled /></el-icon></div><div><span>已完成</span><strong>{{regStore.doneCount}}</strong><small>今日完成诊疗</small></div><i></i></article></section><section class="queue-card"><div class="queue-header"><div><span class="section-kicker">PATIENT QUEUE</span><h2>今日患者队列</h2><p>按挂号时间查看并处理今日诊疗任务</p></div><div class="queue-actions"><el-input v-model="keyword" placeholder="搜索患者姓名" clearable :prefix-icon="Search" @input="regStore.setKeyword(keyword)"/><el-select v-model="statusFilter" placeholder="全部状态" clearable @change="regStore.setStatusFilter(statusFilter)"><el-option v-for="s in regStore.STATUSES" :key="s" :label="s" :value="s"/></el-select><el-button class="refresh-btn" :icon="Refresh" @click="loadData()" :loading="regStore.isLoading">刷新</el-button></div></div><div class="queue-summary"><div><span v-if="!refreshFailed" class="live-dot"></span>{{ refreshFailed ? '更新失败，可点击刷新重试' : '队列每 30 秒更新' }}</div><span>共 {{regStore.filteredList.length}} 位患者</span></div><el-table :data="regStore.filteredList" v-loading="regStore.isLoading" class="patient-table" :header-cell-style="tableHeaderStyle"><el-table-column label="患者信息" min-width="190"><template #default="{row}"><div class="patient-cell"><div class="patient-avatar">{{row.patientName?.slice(0,1)}}</div><div><strong>{{row.patientName}}</strong><span>预约号 YN{{String(row.id).padStart(6,'0')}}</span></div></div></template></el-table-column><el-table-column label="就诊安排" min-width="170"><template #default="{row}"><div class="schedule-cell"><strong>{{row.registrationDate}}</strong><span><el-icon><Clock /></el-icon>{{row.timeSlot}}门诊</span></div></template></el-table-column><el-table-column prop="departmentName" label="科室" min-width="130"/><el-table-column label="当前状态" width="120"><template #default="{row}"><span class="status-pill" :class="statusClass(row.status)"><i></i>{{row.status}}</span></template></el-table-column><el-table-column label="挂号时间" min-width="165"><template #default="{row}"><span class="muted-time">{{formatTime(row.createTime)}}</span></template></el-table-column><el-table-column label="诊疗操作" width="160" fixed="right"><template #default="{row}"><el-button v-if="row.status==='待就诊'" class="action-primary" size="small" :loading="startingId === row.id" :disabled="startingId !== null" @click="handleStart(row)">开始看诊 <el-icon><ArrowRight /></el-icon></el-button><el-button v-else-if="row.status==='就诊中'" class="action-success" size="small" @click="goConsultation(row)">继续看诊 <el-icon><ArrowRight /></el-icon></el-button><el-button v-else-if="row.status==='已就诊'" class="action-ghost" size="small" @click="goConsultation(row)">查看详情</el-button><span v-else class="cancel-text">已取消</span></template></el-table-column><template #empty><div class="custom-empty"><div><el-icon><User /></el-icon></div><strong>暂无匹配患者</strong><span>当前筛选条件下没有诊疗任务</span></div></template></el-table></section></div></template>
<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import { useDoctorStore, useRegistrationStore } from '../../stores'

const router = useRouter()
const doctorStore = useDoctorStore()
const regStore = useRegistrationStore()

// 本地绑定 v-model，同步到 store
const keyword = ref(regStore.keyword)
const statusFilter = ref(regStore.statusFilter)

const now = ref(new Date())
const greeting = computed(() => {
  const hour = now.value.getHours()
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  return hour < 18 ? '下午好' : '晚上好'
})
const fullDate = computed(() => now.value.toLocaleDateString('zh-CN', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
}))
const currentTime = computed(() => now.value.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }))

const refreshFailed = ref(false)
const startingId = ref(null)
let timer

onMounted(() => {
  loadData()
  timer = setInterval(refreshVisibleQueue, 30000)
  document.addEventListener('visibilitychange', refreshVisibleQueue)
})
onUnmounted(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', refreshVisibleQueue)
})

const statusClass = s => ({ '待就诊': 'waiting', '就诊中': 'active', '已就诊': 'done', '已取消': 'cancelled' }[s] || '')
const formatTime = t => t ? new Date(t).toLocaleString('zh-CN') : '--'
const tableHeaderStyle = { background: 'var(--yn-hover)', color: 'var(--yn-muted)', fontSize: '12px', fontWeight: '650', height: '48px' }

const loadData = async (background = false) => {
  try {
    await regStore.loadTodayRegistrations({ background })
    refreshFailed.value = false
  } catch {
    refreshFailed.value = true
  }
}

const refreshVisibleQueue = () => {
  if (document.hidden) return
  now.value = new Date()
  if (startingId.value === null) void loadData(true)
}

const handleStart = async (row) => {
  if (startingId.value !== null) return
  startingId.value = row.id
  try {
    await regStore.startRegistration(row.id)
    ElMessage.success('已开始看诊')
    await router.push(`/consultation/${row.id}`)
  } catch {
    // 请求层已提示接诊失败。
  } finally {
    startingId.value = null
  }
}

const goConsultation = row => router.push(`/consultation/${row.id}`)
</script>
<style scoped>.workbench-page{padding:2px}.welcome-banner{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;min-height:145px;padding:28px 34px;border-radius:var(--yn-radius-card);background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}.welcome-banner:after{content:'';position:absolute;right:-70px;top:-145px;width:310px;height:310px;border:1px solid var(--yn-line);border-radius:50%;box-shadow:none;visibility:hidden}.welcome-banner>div{position:relative;z-index:1}.eyebrow,.section-kicker{font-size:10px;font-weight:750;letter-spacing:2.2px;opacity:.65}.welcome-banner h1{margin:8px 0 7px;font-size:27px}.welcome-banner p{color:var(--yn-muted);font-size:12px}.banner-time{min-width:155px;padding:15px 19px;border:1px solid var(--yn-line);border-radius:16px;background:var(--yn-teal-light);backdrop-filter:blur(8px)}.banner-time span,.banner-time strong,.banner-time small{display:block}.banner-time span{color:var(--yn-teal-ink);font-size:9px}.banner-time strong{margin:4px 0;font-size:25px}.banner-time small{color:var(--yn-muted);font-size:9px}.stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:16px;margin:20px 0}.stat-card{position:relative;overflow:hidden;display:flex;align-items:center;gap:14px;min-height:112px;padding:20px;border:1px solid var(--yn-line);border-radius:var(--yn-radius-card);background:var(--yn-paper);box-shadow:none}.stat-card>i{position:absolute;right:-28px;bottom:-34px;width:85px;height:85px;border-radius:50%;background:var(--soft)}.stat-icon{width:46px;height:46px;display:flex;align-items:center;justify-content:center;border-radius:14px;background:var(--soft);color:var(--accent);font-size:21px}.stat-card span,.stat-card strong,.stat-card small{display:block}.stat-card span{color:var(--yn-muted);font-size:11px}.stat-card strong{margin:4px 0 1px;color:var(--yn-ink);font-size:26px}.stat-card small{color:var(--yn-muted);font-size:9px}.teal{--soft:var(--yn-teal-light);--accent:var(--yn-teal-ink)}.amber{--soft:var(--yn-teal-light);--accent:var(--yn-teal-text)}.blue{--soft:var(--yn-teal-light);--accent:var(--yn-teal-text)}.green{--soft:var(--yn-neutral);--accent:var(--yn-teal-text)}.queue-card{overflow:hidden;border:1px solid var(--yn-teal-border);border-radius:var(--yn-radius-card);background:var(--yn-paper);box-shadow:none}.queue-header{display:flex;align-items:flex-end;justify-content:space-between;gap:20px;padding:24px 26px 20px}.section-kicker{color:var(--yn-muted)}.queue-header h2{margin:5px 0 4px;font-size:19px}.queue-header p{color:var(--yn-muted);font-size:10px}.queue-actions{display:flex;gap:9px}.queue-actions .el-input{width:185px}.queue-actions .el-select{width:125px}.queue-actions :deep(.el-input__wrapper),.queue-actions :deep(.el-select__wrapper){border-radius:10px;box-shadow:0 0 0 1px var(--yn-teal-border) inset}.refresh-btn{border-radius:10px;color:var(--yn-teal-ink)}.queue-summary{display:flex;justify-content:space-between;padding:11px 26px;border-top:1px solid var(--yn-line);border-bottom:1px solid var(--yn-line);background:var(--yn-hover);color:var(--yn-muted);font-size:10px}.live-dot{display:inline-block;width:7px;height:7px;margin-right:5px;border-radius:50%;background:var(--yn-teal-mark);box-shadow:none}.patient-table:deep(.el-table__inner-wrapper:before){display:none}.patient-cell{display:flex;align-items:center;gap:11px}.patient-avatar{width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:12px;background:var(--yn-teal);color:var(--yn-teal-ink);font-weight:750}.patient-cell strong,.patient-cell span,.schedule-cell strong,.schedule-cell span{display:block}.patient-cell strong{font-size:13px}.patient-cell span{margin-top:3px;color:var(--yn-muted);font-size:9px}.schedule-cell strong{font-size:12px}.schedule-cell span{display:flex;align-items:center;gap:4px;margin-top:4px;color:var(--yn-muted);font-size:10px}.status-pill{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:15px;font-size:10px;font-weight:650}.status-pill i{width:6px;height:6px;border-radius:50%;background:currentColor}.waiting{background:#fff3df;color:#c97819}.active{background:var(--yn-teal-light);color:var(--yn-teal-text)}.done{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.cancelled{background:#fff0f0;color:#cb5b5b}.muted-time{color:var(--yn-muted);font-size:10px}.action-primary,.action-success,.action-ghost{border-radius:9px}.action-primary{border:0;background:var(--yn-accent);color:var(--yn-accent-ink)}.action-success{border-color:var(--yn-teal-mark);background:var(--yn-neutral);color:var(--yn-teal-ink)}.action-ghost{border-color:var(--yn-teal-border);color:var(--yn-teal-text)}.cancel-text{color:var(--yn-muted);font-size:10px}.custom-empty{display:flex;flex-direction:column;align-items:center;padding:50px}.custom-empty>div{width:52px;height:52px;display:flex;align-items:center;justify-content:center;border-radius:17px;background:var(--yn-neutral);color:var(--yn-muted);font-size:22px}.custom-empty strong{margin-top:12px;color:var(--yn-teal-text)}.custom-empty span{margin-top:5px;color:var(--yn-muted);font-size:10px}@media(max-width:1100px){.stats-grid{grid-template-columns:repeat(2,1fr)}.queue-header{align-items:flex-start;flex-direction:column}.queue-actions{width:100%}}@media(max-width:700px){.welcome-banner{padding:24px}.banner-time{display:none}.stats-grid{grid-template-columns:1fr}.queue-actions{flex-wrap:wrap}.queue-actions .el-input{width:100%}}

.stat-card.teal {
  background: var(--yn-teal-strong);
  border-color: var(--yn-teal-border);
}

.stat-card.blue {
  background: var(--yn-teal-light);
  border-color: var(--yn-teal-border);
  --soft: var(--yn-teal);
}

.action-primary:hover,
.action-primary:active {
  background: var(--yn-accent-hover);
  color: var(--yn-accent-ink);
}

.action-primary.is-disabled {
  background: var(--yn-neutral);
  color: var(--yn-muted);
}
</style>
