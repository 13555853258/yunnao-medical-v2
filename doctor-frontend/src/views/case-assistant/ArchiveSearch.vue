<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>归档检索</h1>
        <p>在主治医生授权范围内全文检索已归档病案；未授权对象不会出现在结果中。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar">
        <el-input
          v-model="filters.q"
          class="ca-grow"
          placeholder="全文关键词（最多 500 字）"
          maxlength="500"
          clearable
          @keyup.enter="search"
          @clear="search"
        />
        <el-input v-model="filters.department" style="width: 180px" placeholder="科室（可选）" maxlength="128" clearable @keyup.enter="search" @clear="search" />
        <el-select v-model="filters.doc_type" clearable placeholder="文书类型" style="width: 170px" @change="search">
          <el-option v-for="type in DOC_TYPES" :key="type" :label="DOC_TYPE_LABELS[type]" :value="type" />
        </el-select>
      </div>
      <div class="ca-toolbar">
        <span class="ca-toolbar-label">归档时间</span>
        <el-date-picker v-model="filters.from" type="datetime" placeholder="起始时间（可选）" style="width: 200px" />
        <span class="ca-toolbar-label">至</span>
        <el-date-picker v-model="filters.to" type="datetime" placeholder="结束时间（可选）" style="width: 200px" />
        <el-button type="primary" :loading="loading" @click="search">检索</el-button>
        <el-button @click="reset">重置</el-button>
      </div>
    </div>

    <div v-if="error" class="ca-error">{{ error }}</div>

    <div v-if="loading && results.length === 0" class="ca-card"><div class="ca-empty">正在检索归档病案…</div></div>
    <template v-else>
      <div v-if="results.length === 0" class="ca-card">
        <div class="ca-empty">{{ searched ? '未检索到授权范围内的归档病案' : '暂无归档结果' }}</div>
      </div>
      <div v-for="(item, index) in results" :key="`${item.archive_id}-${index}`" class="result-card">
        <div class="result-head">
          <div class="result-title">
            <router-link
              class="result-link"
              :to="{ name: 'CaseAssistantEncounter', params: { encounterNo: item.encounter_no }, query: { tab: 'archive' } }"
            >住院周期 {{ item.encounter_no }}</router-link>
            <span class="ca-chip">{{ item.department || '未知科室' }}</span>
            <span class="ca-meta">病案 <span class="ca-mono">{{ item.case_no }}</span></span>
          </div>
          <span class="ca-meta">归档时间 {{ formatDateTime(item.archived_at_ms) }}</span>
        </div>
        <div class="ca-meta">
          患者 ID <span class="ca-mono">{{ item.patient_id || '—' }}</span>
          · 主治医生 <span class="ca-mono">{{ item.attending_doctor_id || '—' }}</span>
          · 匹配位置：{{ item.match_location || '—' }}
          · 归档 <span class="ca-mono">{{ item.archive_id }}</span>
        </div>
        <div class="result-snippet ca-pre">{{ item.snippet || '（无摘要）' }}</div>
        <div class="ca-meta">
          快照哈希：<span class="ca-mono" :title="item.snapshot_hash">{{ item.snapshot_hash || '—' }}</span>
        </div>
      </div>
      <CaPager v-model:page="page" v-model:limit="limit" :count="results.length" :loading="loading" />
    </template>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { searchArchives } from '@/api/caseAssistant'
import {
  DOC_TYPES,
  DOC_TYPE_LABELS,
  formatDateTime,
  toEpochMs
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'

const filters = reactive({ q: '', department: '', doc_type: '', from: null, to: null })
const results = ref([])
const loading = ref(false)
const error = ref('')
const searched = ref(false)
const page = ref(1)
const limit = ref(20)

let searchSeq = 0
async function load() {
  const seq = ++searchSeq
  const fromMs = toEpochMs(filters.from)
  const toMs = toEpochMs(filters.to)
  if (fromMs && toMs && fromMs > toMs) {
    loading.value = false
    error.value = '归档起始时间不能晚于结束时间'
    return
  }
  const limitValue = limit.value
  const offsetValue = (page.value - 1) * limitValue
  loading.value = true
  error.value = ''
  try {
    const data = await searchArchives({
      q: filters.q.trim() || undefined,
      department: filters.department.trim() || undefined,
      doc_type: filters.doc_type || undefined,
      from_ms: fromMs,
      to_ms: toMs,
      limit: limitValue,
      offset: offsetValue
    })
    if (seq !== searchSeq) return
    results.value = Array.isArray(data?.results) ? data.results : []
    searched.value = true
  } catch (failure) {
    if (seq !== searchSeq) return
    error.value = failure?.message || '检索归档失败'
  } finally {
    if (seq === searchSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) load()
  else page.value = 1
}

function reset() {
  filters.q = ''
  filters.department = ''
  filters.doc_type = ''
  filters.from = null
  filters.to = null
  search()
}

watch(page, () => load())
watch(limit, () => {
  if (page.value === 1) load()
  else page.value = 1
})
onMounted(load)
</script>

<style scoped>
.result-card { margin-bottom: 12px; padding: 14px 16px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.result-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.result-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.result-link { color: #167346; font-size: 15px; font-weight: 600; text-decoration: none; }
.result-link:hover { text-decoration: underline; }
.result-snippet { margin: 8px 0; padding: 8px 10px; border-left: 3px solid #cbd3ce; background: #fafcfa; color: #34443a; font-size: 13px; }
</style>
