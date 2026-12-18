<template>
  <div class="history-page">
    <section class="page-intro">
      <div>
        <h1>预约与诊疗记录</h1>
        <p>按就诊日期查看未来预约和历史记录。当天预约在<RouterLink class="today-link" to="/workbench">今日工作台</RouterLink>。</p>
      </div>
      <div class="archive-icon"><el-icon><FolderOpened /></el-icon></div>
    </section>

    <section class="history-card">
      <el-tabs v-model="dateGroup" class="history-tabs">
        <el-tab-pane label="未来预约" name="FUTURE" />
        <el-tab-pane label="历史记录" name="HISTORY" />
      </el-tabs>
      <div class="filter-header">
        <div class="filters">
          <el-input v-model="keyword" :prefix-icon="Search" placeholder="搜索患者姓名" clearable />
          <el-select v-model="statusFilter" placeholder="全部状态" clearable>
            <el-option v-for="status in statuses" :key="status" :label="status" :value="status" />
          </el-select>
          <el-button :icon="Refresh" :loading="loading" @click="loadData">刷新</el-button>
        </div>
      </div>

      <el-alert v-if="loadFailed" class="history-error" type="error" :closable="false">
        无法加载记录。<el-button link type="primary" @click="loadData">重试</el-button>
      </el-alert>
      <el-table :data="records" v-loading="loading" :header-cell-style="tableHeaderStyle">
        <el-table-column label="患者" min-width="180">
          <template #default="{ row }">
            <div class="patient">
              <span>{{ row.patientName?.slice(0, 1) }}</span>
              <div><strong>{{ row.patientName }}</strong><small>YN{{ String(row.id).padStart(6, '0') }}</small></div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="就诊日期" min-width="145">
          <template #default="{ row }">
            <div class="date-cell"><strong>{{ row.registrationDate }}</strong><span>{{ row.timeSlot }}门诊</span></div>
          </template>
        </el-table-column>
        <el-table-column prop="departmentName" label="就诊科室" min-width="140" />
        <el-table-column label="状态" width="120">
          <template #default="{ row }">
            <span class="status-pill" :class="statusClass[row.status]"><i></i>{{ row.status }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="140" fixed="right">
          <template #default="{ row }">
            <el-button class="detail-btn" size="small" @click="viewDetail(row)">
              {{ dateGroup === 'FUTURE' ? '查看预约' : '查看诊疗详情' }} <el-icon><ArrowRight /></el-icon>
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty v-if="!loading && !loadFailed" :description="dateGroup === 'FUTURE' ? '暂无符合条件的未来预约' : '暂无符合条件的历史记录'" />
        </template>
      </el-table>
      <div class="pagination-wrap">
        <el-pagination
          :current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          @update:current-page="changePage"
        />
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, FolderOpened, Refresh, Search } from '@element-plus/icons-vue'
import { getHistoryRegistrations } from '../../api/doctor'
import { useRegistrationStore } from '../../stores'

const route = useRoute()
const router = useRouter()
const { STATUSES: statuses } = useRegistrationStore()
const dateGroup = computed({
  get: () => route.query.dateGroup === 'HISTORY' ? 'HISTORY' : 'FUTURE',
  set: group => { void router.replace({ query: { ...route.query, dateGroup: group } }) }
})
const records = ref([])
const page = ref(1)
const pageSize = 10
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const loading = ref(false)
const loadFailed = ref(false)
const statusClass = { '待就诊': 'waiting', '就诊中': 'active', '已就诊': 'done', '已取消': 'cancelled' }
const tableHeaderStyle = { background: 'var(--yn-hover)', color: 'var(--yn-muted)', fontSize: '12px', fontWeight: '650', height: '48px' }

let request
let searchTimer

async function loadData() {
  clearTimeout(searchTimer)
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  loadFailed.value = false
  try {
    const response = await getHistoryRegistrations({
      page: page.value,
      size: pageSize,
      dateGroup: dateGroup.value,
      keyword: keyword.value.trim() || undefined,
      status: statusFilter.value || undefined
    }, { signal: controller.signal, quiet: true })
    if (controller.signal.aborted) return
    records.value = response.data?.content || []
    total.value = response.data?.totalElements || 0
  } catch {
    if (controller.signal.aborted) return
    records.value = []
    loadFailed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function changePage(nextPage) {
  if (nextPage === page.value || nextPage < 1) return
  page.value = nextPage
  void loadData()
}

watch([dateGroup, statusFilter, keyword], ([group, status], [oldGroup, oldStatus]) => {
  request?.abort()
  clearTimeout(searchTimer)
  page.value = 1
  records.value = []
  total.value = 0
  loadFailed.value = false
  loading.value = true
  if (group !== oldGroup || status !== oldStatus) void loadData()
  else searchTimer = setTimeout(loadData, 300)
})

function viewDetail(row) {
  router.push({ name: 'Consultation', params: { regId: row.id } })
}

onMounted(loadData)
onUnmounted(() => {
  clearTimeout(searchTimer)
  request?.abort()
})
</script>
<style scoped>.history-page{padding:2px}.page-intro{position:relative;overflow:hidden;display:flex;align-items:center;justify-content:space-between;min-height:130px;padding:27px 32px;border-radius:var(--yn-radius-card);background:var(--yn-teal);color:var(--yn-teal-ink);box-shadow:none}.page-intro:after{content:'';position:absolute;width:250px;height:250px;right:-80px;top:-155px;border:1px solid var(--yn-line);border-radius:50%;box-shadow:none}.page-intro>div{position:relative;z-index:1}.page-intro span,.section-kicker{font-size:10px;font-weight:750;letter-spacing:2px;opacity:.65}.page-intro h1{margin:7px 0 6px;font-size:25px}.page-intro p{color:var(--yn-muted);font-size:11px}.archive-icon{width:58px;height:58px;display:flex;align-items:center;justify-content:center;margin-right:25px;border:1px solid var(--yn-line);border-radius:18px;background:var(--yn-teal-light);font-size:27px}.overview-row{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;margin:18px 0}.overview-row>div{position:relative;padding:18px 20px;border:1px solid var(--yn-teal-border);border-radius:16px;background:var(--yn-paper);box-shadow:none}.overview-row>div:before{content:'';position:absolute;left:0;top:18px;bottom:18px;width:3px;border-radius:4px;background:var(--yn-teal-strong)}.overview-row span,.overview-row strong,.overview-row small{display:block}.overview-row span{color:var(--yn-muted);font-size:10px}.overview-row strong{margin:3px 0;color:var(--yn-ink);font-size:24px}.overview-row small{color:var(--yn-muted);font-size:9px}.history-card{overflow:hidden;border:1px solid var(--yn-teal-border);border-radius:var(--yn-radius-card);background:var(--yn-paper);box-shadow:none}.filter-header{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:22px 25px}.section-kicker{color:var(--yn-muted)}.filter-header h2{margin-top:4px;font-size:18px}.filters{display:flex;gap:9px}.filters .el-input{width:190px}.filters .el-select{width:125px}.filters :deep(.el-input__wrapper),.filters :deep(.el-select__wrapper){border-radius:10px;box-shadow:0 0 0 1px var(--yn-teal-border) inset}.history-card :deep(.el-table__inner-wrapper:before){display:none}.patient{display:flex;align-items:center;gap:10px}.patient>span{width:36px;height:36px;display:flex;align-items:center;justify-content:center;border-radius:11px;background:var(--yn-neutral);color:var(--yn-teal-ink);font-weight:750}.patient strong,.patient small,.date-cell strong,.date-cell span{display:block}.patient strong{font-size:12px}.patient small{margin-top:3px;color:var(--yn-muted);font-size:9px}.date-cell strong{font-size:11px}.date-cell span{margin-top:4px;color:var(--yn-muted);font-size:10px}.status-pill{display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border-radius:15px;font-size:10px;font-weight:650}.status-pill i{width:6px;height:6px;border-radius:50%;background:currentColor}.waiting{background:#fff3df;color:#c97819}.active{background:var(--yn-teal-light);color:var(--yn-teal-text)}.done{background:var(--yn-teal-light);color:var(--yn-teal-ink)}.cancelled{background:#fff0f0;color:#cb5b5b}.detail-btn{border-color:var(--yn-teal-border);border-radius:9px;color:var(--yn-teal-ink)}.pagination-wrap{display:flex;align-items:center;justify-content:space-between;padding:17px 24px;border-top:1px solid var(--yn-line);background:var(--yn-paper)}.pagination-wrap>span{color:var(--yn-muted);font-size:10px}@media(max-width:800px){.overview-row{grid-template-columns:1fr}.filter-header{align-items:flex-start;flex-direction:column}.filters{width:100%;flex-wrap:wrap}.filters .el-input{flex:1}.archive-icon{display:none}}
.today-link { color: inherit; text-underline-offset: 2px; }
.history-tabs { margin: 0 26px; }
.history-tabs :deep(.el-tabs__header) { margin-bottom: 0; }
.history-error { margin: 0 26px 14px; }
.history-error .el-button { margin-left: 8px; }
.status-pill.waiting { background: #fff3df; color: #c97819; }
.status-pill.active { background: var(--yn-teal-light); color: var(--yn-teal-text); }
</style>
