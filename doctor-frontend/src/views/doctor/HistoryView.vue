<template>
  <div class="history-page">
    <header class="page-intro">
      <h1>预约与诊疗记录</h1>
    </header>

    <section aria-label="查询预约与诊疗记录">
      <el-tabs v-model="dateGroup" class="history-tabs">
        <el-tab-pane label="未来预约" name="FUTURE" />
        <el-tab-pane label="历史记录" name="HISTORY" />
      </el-tabs>
      <div class="filter-header">
        <div class="filters" role="search" aria-label="预约与诊疗记录查询">
          <el-input v-model="keyword" :prefix-icon="Search" aria-label="搜索患者姓名" placeholder="搜索患者姓名" clearable />
          <el-select v-model="statusFilter" aria-label="就诊状态" placeholder="全部状态" clearable popper-class="pumch-workbench-overlay">
            <el-option v-for="status in statuses" :key="status" :label="status" :value="status" />
          </el-select>
          <el-button class="refresh-btn" type="primary" :icon="Refresh" :loading="loading" @click="loadData">刷新</el-button>
        </div>
      </div>

      <el-alert v-if="loadFailed" class="history-error" type="error" :closable="false">
        无法加载记录。<el-button link type="primary" @click="loadData">重试</el-button>
      </el-alert>
      <el-table :data="records" v-loading="loading" class="history-table" :scrollbar-tabindex="0" stripe>
        <el-table-column label="患者" width="168">
          <template #default="{ row }">
            <router-link class="patient-name" :to="{ name: 'PatientSummary', params: { regId: row.id } }">{{ row.patientName }}</router-link>
          </template>
        </el-table-column>
        <el-table-column label="就诊日期" width="148" align="center">
          <template #default="{ row }">
            <time class="record-date" :datetime="row.registrationDate">{{ row.registrationDate }}</time>
          </template>
        </el-table-column>
        <el-table-column prop="departmentName" label="就诊科室" min-width="148" />
        <el-table-column label="状态" width="104" align="center">
          <template #default="{ row }">
            <span class="record-status" :class="statusClass[row.status]">{{ row.status }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="150" align="center" fixed="right">
          <template #default="{ row }">
            <el-button class="detail-btn" link @click="viewDetail(row)">
              {{ dateGroup === 'FUTURE' ? '查看预约' : '查看诊疗详情' }} <el-icon><ArrowRight /></el-icon>
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <p v-if="!loading && !loadFailed" class="history-empty" role="status">
            {{ dateGroup === 'FUTURE' ? '暂无符合条件的未来预约' : '暂无符合条件的历史记录' }}
          </p>
        </template>
      </el-table>
      <div class="pagination-wrap">
        <el-pagination
          :current-page="page"
          :page-size="pageSize"
          :total="total"
          :layout="total > pageSize || page > 1 ? 'total, prev, pager, next' : 'total'"
          @update:current-page="changePage"
        />
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowRight, Refresh, Search } from '@element-plus/icons-vue'
import { getHistoryRegistrations } from '../../api/doctor'
import { useRegistrationStore } from '../../stores'
import {
  getSampleHistoryRegistrations,
  isLocalSampleDataEnabled,
  normalizeRegistrations
} from '../../data/doctorSampleData'

const route = useRoute()
const router = useRouter()
const { STATUSES: statuses } = useRegistrationStore()
const dateGroup = computed({
  get: () => route.query.dateGroup === 'HISTORY' ? 'HISTORY' : 'FUTURE',
  set: group => { void router.replace({ query: { ...route.query, dateGroup: group } }) }
})
const records = ref([])
const isSampleData = ref(false)
const page = ref(1)
const pageSize = 10
const total = ref(0)
const keyword = ref('')
const statusFilter = ref('')
const loading = ref(false)
const loadFailed = ref(false)
const statusClass = { '待就诊': 'waiting', '就诊中': 'active', '已就诊': 'done', '已取消': 'cancelled' }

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
    const apiRecords = response.data?.content || []
    if (apiRecords.length) {
      records.value = normalizeRegistrations(apiRecords)
      total.value = response.data?.totalElements || records.value.length
      isSampleData.value = records.value.some(record => record.sampleData)
    } else if (isLocalSampleDataEnabled) {
      showSampleHistory()
    } else {
      records.value = []
      total.value = 0
      isSampleData.value = false
    }
  } catch {
    if (controller.signal.aborted) return
    if (isLocalSampleDataEnabled) showSampleHistory()
    else {
      records.value = []
      loadFailed.value = true
    }
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function showSampleHistory() {
  const matchedRecords = getSampleHistoryRegistrations(dateGroup.value).filter(record =>
    (!statusFilter.value || record.status === statusFilter.value) &&
    (!keyword.value || record.patientName.includes(keyword.value.trim()))
  )
  total.value = matchedRecords.length
  records.value = matchedRecords.slice((page.value - 1) * pageSize, page.value * pageSize)
  isSampleData.value = true
  loadFailed.value = false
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
  isSampleData.value = false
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
<style scoped>
.history-page {
  padding: 2px;
  color: var(--yn-ink);
}

.page-intro {
  padding-block: 24px 34px;
}

.page-intro h1 {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-inline-start: 18px;
  border-inline-start: 8px solid var(--yn-accent);
  font-size: 24px;
  font-weight: 400;
  line-height: 40px;
}

.page-intro h1 :deep(.el-tag) {
  border-color: var(--yn-line);
  color: var(--yn-muted);
  font-size: 12px;
  font-weight: 400;
}

.history-tabs :deep(.el-tabs__header) {
  margin-bottom: 0;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--yn-line);
}

.history-tabs :deep(.el-tabs__nav-wrap::after),
.history-tabs :deep(.el-tabs__active-bar) {
  display: none;
}

.history-tabs :deep(.el-tabs__nav) {
  gap: 12px;
}

.history-tabs :deep(.el-tabs__item.is-top) {
  min-width: 150px;
  height: 40px;
  padding: 0 18px;
  border: 1px solid var(--yn-teal-border);
  border-radius: 3px;
  background: var(--yn-paper);
  color: var(--yn-ink);
  font-size: 16px;
  font-weight: 400;
}

.history-tabs :deep(.el-tabs__item:hover) {
  border-color: var(--yn-accent);
  color: var(--yn-accent);
}

.history-tabs :deep(.el-tabs__item.is-active) {
  border-color: var(--yn-accent);
  background: var(--yn-accent);
  color: #fff;
}

.history-tabs :deep(.el-tabs__item:focus-visible) {
  outline: 2px solid var(--yn-focus);
  outline-offset: -4px;
}

.history-tabs :deep(.el-tabs__item.is-active:focus-visible) {
  outline-color: #fff;
  box-shadow: none;
}

.filter-header {
  padding-block: 28px 32px;
}

.filters {
  --el-text-color-placeholder: #5e6761;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px 14px;
  max-width: 900px;
}

.filters .el-input {
  flex: 1 1 172px;
  min-width: min(100%, 172px);
  width: auto;
}

.filters .el-select {
  flex: 0 1 176px;
  max-width: 100%;
  width: 176px;
}

.filters :deep(.el-input__wrapper),
.filters :deep(.el-select__wrapper) {
  min-height: 42px;
  border-radius: 3px;
  background: var(--yn-paper);
  box-shadow: 0 0 0 1px var(--yn-teal-border) inset;
}

.filters :deep(.el-input__inner),
.filters :deep(.el-input__prefix),
.filters :deep(.el-select__wrapper) {
  font-size: 16px;
}

.filters :deep(.el-input__wrapper.is-focus),
.filters :deep(.el-select__wrapper.is-focused) {
  box-shadow: 0 0 0 2px var(--yn-focus) inset;
}

.refresh-btn {
  min-width: 92px;
  height: 42px;
  border-radius: 3px;
  font-size: 16px;
  font-weight: 400;
}

.history-error {
  margin-bottom: 14px;
  border: 1px solid var(--el-color-danger-light-7);
  border-radius: 3px;
}

.history-error :deep(.el-alert__title),
.history-error .el-button {
  font-size: 15px;
}

.history-error .el-button { margin-left: 8px; }

.history-table {
  --el-fill-color-lighter: #f7f9f8;
  --el-table-header-bg-color: var(--yn-accent);
  --el-table-border-color: #e0e5e2;
  --el-table-row-hover-bg-color: #f7f8f7;
  --el-table-text-color: var(--yn-ink);
  font-size: 16px;
}

.history-table :deep(th.el-table__cell) {
  height: 66px;
  color: #fff;
  font-weight: 500;
}

.history-table :deep(thead th.el-table__cell:not(:last-child)) {
  box-shadow: inset -1px 0 #ffffff30;
}

.history-table :deep(tbody td.el-table__cell) {
  padding-block: 10px;
}

.history-table :deep(tbody tr:focus-within > td) {
  background: var(--el-table-row-hover-bg-color);
}

.history-table :deep(.cell) {
  padding-inline: 14px;
  line-height: 1.5;
  word-break: normal;
  overflow-wrap: anywhere;
}

.history-table :deep(.el-scrollbar__wrap:focus-visible) {
  outline: 2px solid var(--yn-focus);
  outline-offset: -2px;
}

.patient-name,
.record-date {
  font-weight: 500;
}

.patient-name {
  font-size: 17px;
  color: var(--yn-ink);
  text-decoration: none;
}

.patient-name:hover { color: var(--yn-ink); text-decoration: underline; }

.record-date {
  font-variant-numeric: tabular-nums;
}

.record-status {
  font-weight: 500;
  white-space: nowrap;
}

.waiting { color: #80510f; }
.active { color: var(--yn-accent); }
.done { color: #34463d; }
.cancelled { color: #a02f2f; }

.detail-btn {
  --el-button-text-color: var(--yn-accent);
  --el-button-hover-link-text-color: var(--yn-accent-hover);
  --el-button-active-color: var(--yn-accent-hover);
  min-height: 40px;
  font-size: 16px;
  font-weight: 500;
}

.detail-btn:is(:hover, :focus-visible) {
  text-decoration: underline;
  text-underline-offset: 3px;
}

.detail-btn .el-icon { margin-left: 4px; }

.history-empty {
  padding: 34px 12px;
  color: var(--yn-muted);
  font-size: 16px;
  line-height: 1.5;
}

.pagination-wrap {
  display: flex;
  align-items: center;
  justify-content: safe center;
  overflow-x: auto;
  padding-block: 30px 18px;
}

.pagination-wrap :deep(.el-pagination) {
  --el-pagination-button-height: 35px;
  --el-pagination-button-width: 35px;
  --el-pagination-font-size: 16px;
  --el-pagination-button-color: var(--yn-ink);
  --el-pagination-button-disabled-color: var(--yn-muted);
  --el-pagination-button-bg-color: var(--yn-paper);
  --el-pagination-button-disabled-bg-color: var(--yn-hover);
}

.pagination-wrap :deep(:is(.btn-prev, .btn-next, .el-pager li)) {
  margin-inline: 2px;
  border: 1px solid var(--yn-line);
  border-radius: 3px;
  font-weight: 400;
}

.pagination-wrap :deep(.el-pager li.is-active) {
  border-color: var(--yn-accent-hover);
  background: var(--yn-accent-hover);
  color: #fff;
}
</style>
