<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>住院统计</h1>
        <p>仅统计当前医生授权范围内的住院数据。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" plain :loading="exporting" @click="exportCsv">导出表格</el-button>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar" style="margin-bottom: 0">
        <span class="ca-toolbar-label">统计日期</span>
        <span class="ca-toolbar-label">起始日期</span>
        <el-date-picker
          v-model="filters.from"
          type="date"
          placeholder="起始日期（可选）"
          aria-label="起始日期"
          style="width: 170px"
        />
        <span class="ca-toolbar-label">结束日期</span>
        <el-date-picker
          v-model="filters.to"
          type="date"
          placeholder="结束日期（可选）"
          aria-label="结束日期"
          style="width: 170px"
        />
        <el-button type="primary" :loading="loading" @click="load">查询统计</el-button>
        <span v-if="generatedAt" class="ca-meta">统计生成时间：{{ formatDateTime(generatedAt) }}</span>
      </div>
    </div>

    <div v-if="error" class="ca-error">{{ error }}</div>
    <div v-if="loading && rows.length === 0" class="ca-card"><div class="ca-empty">正在加载统计数据…</div></div>

    <template v-else>
      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>统计明细</h3>
            <p>当前医生授权范围内的住院统计，共 {{ realRows.length }} 条。</p>
          </div>
        </div>
        <el-table :data="realRows" empty-text="暂无统计数据">
          <el-table-column label="分组" min-width="150">
            <template #default="{ row }">{{ statisticsGroupingLabel(row.grouping) }}</template>
          </el-table-column>
          <el-table-column label="维度" min-width="150">
            <template #default="{ row }">{{ statisticsDimensionLabel(row.grouping, row.dimension) }}</template>
          </el-table-column>
          <el-table-column label="指标" min-width="170">
            <template #default="{ row }">{{ statisticsMetricLabel(row.metric) }}</template>
          </el-table-column>
          <el-table-column label="数值" min-width="100" align="right">
            <template #default="{ row }">{{ row.value }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div v-if="demoRows.length > 0" class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>演示数据</h3>
            <p>以下为演示环境数据，共 {{ demoRows.length }} 条，不计入上方统计。</p>
          </div>
          <el-tag size="small" effect="plain" type="warning">演示</el-tag>
        </div>
        <el-table :data="demoRows" empty-text="暂无演示数据">
          <el-table-column label="分组" min-width="150">
            <template #default="{ row }">{{ statisticsGroupingLabel(row.grouping) }}</template>
          </el-table-column>
          <el-table-column label="维度" min-width="150">
            <template #default="{ row }">{{ statisticsDimensionLabel(row.grouping, row.dimension) }}</template>
          </el-table-column>
          <el-table-column label="指标" min-width="170">
            <template #default="{ row }">{{ statisticsMetricLabel(row.metric) }}</template>
          </el-table-column>
          <el-table-column label="数值" min-width="100" align="right">
            <template #default="{ row }">{{ row.value }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div v-if="otherRows.length > 0" class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>其他统计数据</h3>
            <p>以下为未归类的统计数据，单独保留展示。</p>
          </div>
        </div>
        <el-table :data="otherRows" empty-text="无">
          <el-table-column label="数据集" min-width="120">
            <template #default="{ row }">
              <span :title="row.dataset">{{ statisticsDatasetLabel(row.dataset) }}</span>
            </template>
          </el-table-column>
          <el-table-column label="分组" min-width="150">
            <template #default="{ row }">{{ statisticsGroupingLabel(row.grouping) }}</template>
          </el-table-column>
          <el-table-column label="维度" min-width="150">
            <template #default="{ row }">{{ statisticsDimensionLabel(row.grouping, row.dimension) }}</template>
          </el-table-column>
          <el-table-column label="指标" min-width="170">
            <template #default="{ row }">{{ statisticsMetricLabel(row.metric) }}</template>
          </el-table-column>
          <el-table-column label="数值" min-width="100" align="right">
            <template #default="{ row }">{{ row.value }}</template>
          </el-table-column>
        </el-table>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getStatistics, getStatisticsCsv } from '@/api/caseAssistant'
import {
  downloadBase64File,
  formatDateTime
} from '@/utils/caseAssistant'
import {
  endOfDayEpochMs,
  startOfDayEpochMs,
  statisticsDatasetLabel,
  statisticsDimensionLabel,
  statisticsGroupingLabel,
  statisticsMetricLabel
} from '@/utils/recordDisplay'

const filters = reactive({ from: null, to: null })
const rows = ref([])
const generatedAt = ref(0)
const loading = ref(false)
const exporting = ref(false)
const error = ref('')

const realRows = computed(() => rows.value.filter((row) => row.dataset === 'REAL'))
const demoRows = computed(() => rows.value.filter((row) => row.dataset === 'DEMO'))
const otherRows = computed(() => rows.value.filter((row) => !['REAL', 'DEMO'].includes(row.dataset)))

function rangeParams() {
  const fromMs = startOfDayEpochMs(filters.from)
  const toMs = endOfDayEpochMs(filters.to)
  if (fromMs && toMs && fromMs > toMs) {
    error.value = '起始日期不能晚于结束日期'
    return null
  }
  return { from_ms: fromMs, to_ms: toMs }
}

let statsSeq = 0
async function load() {
  const params = rangeParams()
  if (!params) return
  const seq = ++statsSeq
  loading.value = true
  error.value = ''
  try {
    const data = await getStatistics(params)
    if (seq !== statsSeq) return
    rows.value = Array.isArray(data?.rows) ? data.rows : []
    generatedAt.value = data?.generated_at_ms || 0
  } catch (failure) {
    if (seq !== statsSeq) return
    error.value = failure?.message || '加载统计数据失败'
  } finally {
    if (seq === statsSeq) loading.value = false
  }
}

async function exportCsv() {
  const params = rangeParams()
  if (!params) return
  if (exporting.value) return
  exporting.value = true
  error.value = ''
  try {
    const data = await getStatisticsCsv(params)
    if (!data?.content) throw new Error('未获取到可下载的统计文件')
    const fileName = data.file_name || 'statistics.csv'
    await downloadBase64File({
      fileName,
      contentType: data.content_type || 'text/csv; charset=utf-8',
      content: data.content
    })
    ElMessage.success(`已开始下载 ${fileName}`)
  } catch (failure) {
    error.value = failure?.message || '导出统计表格失败'
  } finally {
    exporting.value = false
  }
}

onMounted(load)
</script>
