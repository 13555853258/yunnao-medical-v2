<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>住院统计</h1>
        <p>仅统计当前医生授权范围。真实数据与演示数据必须分开查看，不能合并计算。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" plain :loading="exporting" @click="exportCsv">导出 CSV</el-button>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar" style="margin-bottom: 0">
        <span class="ca-toolbar-label">统计时间</span>
        <el-date-picker v-model="filters.from" type="datetime" placeholder="起始时间（可选）" style="width: 200px" />
        <span class="ca-toolbar-label">至</span>
        <el-date-picker v-model="filters.to" type="datetime" placeholder="结束时间（可选）" style="width: 200px" />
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
            <h3>真实数据（REAL）</h3>
            <p>真实业务产生的统计，共 {{ realRows.length }} 条。</p>
          </div>
          <el-tag size="small" effect="plain" type="success">REAL</el-tag>
        </div>
        <el-table :data="realRows" empty-text="暂无真实数据">
          <el-table-column label="分组" prop="grouping" min-width="150" />
          <el-table-column label="维度" prop="dimension" min-width="140" />
          <el-table-column label="指标" prop="metric" min-width="170" />
          <el-table-column label="数值" min-width="100" align="right">
            <template #default="{ row }">{{ row.value }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>演示数据（DEMO）</h3>
            <p>演示环境数据单独展示，共 {{ demoRows.length }} 条，不计入真实统计。</p>
          </div>
          <el-tag size="small" effect="plain" type="warning">DEMO</el-tag>
        </div>
        <el-table :data="demoRows" empty-text="暂无演示数据">
          <el-table-column label="分组" prop="grouping" min-width="150" />
          <el-table-column label="维度" prop="dimension" min-width="140" />
          <el-table-column label="指标" prop="metric" min-width="170" />
          <el-table-column label="数值" min-width="100" align="right">
            <template #default="{ row }">{{ row.value }}</template>
          </el-table-column>
        </el-table>
      </div>

      <div v-if="otherRows.length > 0" class="ca-card">
        <div class="ca-card-head">
          <div>
            <h3>未识别数据集</h3>
            <p>以下记录的数据集标识不在 REAL / DEMO 约定内，单独保留展示。</p>
          </div>
        </div>
        <el-table :data="otherRows" empty-text="无">
          <el-table-column label="数据集" min-width="120">
            <template #default="{ row }"><span class="ca-mono">{{ row.dataset || '—' }}</span></template>
          </el-table-column>
          <el-table-column label="分组" prop="grouping" min-width="150" />
          <el-table-column label="维度" prop="dimension" min-width="140" />
          <el-table-column label="指标" prop="metric" min-width="170" />
          <el-table-column label="数值" prop="value" min-width="100" align="right" />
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
  formatDateTime,
  toEpochMs
} from '@/utils/caseAssistant'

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
  const fromMs = toEpochMs(filters.from)
  const toMs = toEpochMs(filters.to)
  if (fromMs && toMs && fromMs > toMs) {
    error.value = '起始时间不能晚于结束时间'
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
    if (!data?.content) throw new Error('服务端未返回 CSV 内容')
    const fileName = data.file_name || 'statistics.csv'
    await downloadBase64File({
      fileName,
      contentType: data.content_type || 'text/csv; charset=utf-8',
      content: data.content
    })
    ElMessage.success(`已开始下载 ${fileName}`)
  } catch (failure) {
    error.value = failure?.message || '导出 CSV 失败'
  } finally {
    exporting.value = false
  }
}

onMounted(load)
</script>
