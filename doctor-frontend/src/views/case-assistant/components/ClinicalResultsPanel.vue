<template>
  <div>
    <div class="ca-hint">
      临床结果由检验、影像、病理等执行端通过工作人员端发布版本，医生端只读查看；被修正的报告保留旧版本并标记为已被取代（SUPERSEDED）。
      危急值会由服务端自动生成对应的危急值处置记录。
    </div>
    <div class="ca-toolbar">
      <el-checkbox v-model="includeSuperseded" @change="search">包含已被取代的历史版本</el-checkbox>
      <el-button :loading="loading" @click="loadResults">刷新</el-button>
      <span class="ca-meta">医生端不能伪造或修改临床结果。</span>
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="results" empty-text="暂无临床结果">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="res-detail">
            <div class="ca-meta">
              结果编号 <span class="ca-mono">{{ row.result_id }}</span> ·
              来源 <span class="ca-mono">{{ row.source_system || '—' }}</span> /
              <span class="ca-mono">{{ row.source_result_id || '—' }}</span> ·
              来源版本 {{ row.source_version || '—' }}
            </div>
            <pre class="res-json">{{ prettyJson(row.content_json) }}</pre>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="报告 / 版本" min-width="180">
        <template #default="{ row }">
          <div>{{ row.result_no || row.request_business_no || '临床结果' }}</div>
          <div class="ca-meta">
            {{ labelOf(RESULT_KIND_LABELS, row.result_kind) }} · v{{ row.report_version }} ·
            <span class="ca-mono">{{ row.request_record_id || '—' }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="RESULT_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(RESULT_STATUS_LABELS, row.status) }}
          </el-tag>
          <el-tag v-if="row.critical" size="small" type="danger" effect="dark" style="margin-left: 4px">危急值</el-tag>
          <div v-if="row.critical_record_id" class="ca-meta" style="margin-top: 4px">
            危急值记录 <span class="ca-mono">{{ row.critical_record_id }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="结果摘要" min-width="260">
        <template #default="{ row }">
          <div class="ca-pre">{{ row.summary || '—' }}</div>
        </template>
      </el-table-column>
      <el-table-column label="发布时间" min-width="150">
        <template #default="{ row }">{{ formatDateTime(row.published_at_ms || row.created_at_ms) }}</template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="results.length" :loading="loading" may-have-more />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { listDoctorClinicalResults } from '@/api/inpatient'
import { formatDateTime, labelOf, prettyJsonText } from '@/utils/caseAssistant'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const RESULT_KIND_LABELS = {
  LAB: '检验',
  IMAGING: '影像',
  PATHOLOGY: '病理',
  FUNCTION: '功能检查',
  OTHER: '其他'
}
const RESULT_STATUS_LABELS = {
  PUBLISHED: '已发布（当前版本）',
  SUPERSEDED: '已被新版本取代',
  CORRECTED: '已更正',
  WITHDRAWN: '已撤回'
}
const RESULT_STATUS_TONES = {
  PUBLISHED: 'success',
  SUPERSEDED: 'info',
  CORRECTED: 'warning',
  WITHDRAWN: 'danger'
}

const results = ref([])
const loading = ref(false)
const error = ref('')
const includeSuperseded = ref(true)
const page = ref(1)
const limit = ref(20)

let seqCounter = 0
async function loadResults() {
  const seq = ++seqCounter
  loading.value = true
  error.value = ''
  try {
    const data = await listDoctorClinicalResults({
      encounter_no: props.encounter.encounter_no,
      include_superseded: includeSuperseded.value,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== seqCounter) return
    results.value = Array.isArray(data?.results) ? data.results : []
  } catch (failure) {
    if (seq !== seqCounter) return
    results.value = []
    error.value = failure?.message || '加载临床结果失败'
  } finally {
    if (seq === seqCounter) loading.value = false
  }
}

function search() {
  if (page.value === 1) loadResults()
  else page.value = 1
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

watch(page, loadResults)
watch(limit, () => (page.value === 1 ? loadResults() : (page.value = 1)))
onMounted(loadResults)
</script>

<style scoped>
.res-detail { padding: 8px 16px 10px; }
.res-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
</style>
