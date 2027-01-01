<template>
  <div>
    <div class="ca-toolbar">
      <el-checkbox v-model="includeSuperseded" @change="search">包含已被新版本取代的历史版本</el-checkbox>
      <el-button :loading="loading" @click="loadResults">刷新</el-button>
      <span class="ca-meta">临床结果仅供查看，不能在此修改。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="检查检验结果说明" :text="RESULTS_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="results" empty-text="暂无临床结果">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="res-detail">
            <div class="ca-meta">
              结果类型：{{ clinicalResultKindLabel(row.result_kind) }} ·
              报告版本 v{{ row.report_version || '—' }} ·
              状态：{{ clinicalResultStatusLabel(row.status) }}
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta">
                结果编号 <span class="ca-mono">{{ row.result_id || '—' }}</span> ·
                申请记录编号 <span class="ca-mono">{{ row.request_record_id || '—' }}</span> ·
                来源 <span class="ca-mono">{{ row.source_system || '—' }}</span> /
                <span class="ca-mono">{{ row.source_result_id || '—' }}</span> ·
                来源版本 {{ row.source_version || '—' }}
                <template v-if="row.critical_record_id">
                  · 危急值记录编号 <span class="ca-mono">{{ row.critical_record_id }}</span>
                </template>
              </div>
              <pre class="res-json">{{ prettyJson(row.content_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="报告 / 版本" min-width="180">
        <template #default="{ row }">
          <div>{{ row.result_no || row.request_business_no || '临床结果' }}</div>
          <div class="ca-meta">
            {{ clinicalResultKindLabel(row.result_kind) }} · v{{ row.report_version || '—' }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="CLINICAL_RESULT_STATUS_TONES[row.status] || 'info'">
            {{ clinicalResultStatusLabel(row.status) }}
          </el-tag>
          <el-tag v-if="row.critical" size="small" type="danger" effect="dark" style="margin-left: 4px">危急值</el-tag>
          <div v-if="row.critical" class="ca-meta" style="margin-top: 4px">已生成危急值处置记录</div>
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
import { formatDateTime, prettyJsonText } from '@/utils/caseAssistant'
import {
  CLINICAL_RESULT_STATUS_TONES,
  clinicalErrorMessage,
  clinicalResultKindLabel,
  clinicalResultStatusLabel
} from '@/utils/clinicalLabels'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'

const RESULTS_GUIDE_TEXT = '临床结果由检验、影像、病理等科室发布，医生可只读查看；被修正的报告保留旧版本并标记为“已被新版本取代”。出现危急值时会自动生成对应的危急值处置记录。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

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
    error.value = clinicalErrorMessage(failure, '加载临床结果失败')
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
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
