<template>
  <div>
    <div class="ca-toolbar">
      <span class="ca-toolbar-label">状态</span>
      <el-select v-model="status" clearable placeholder="全部状态" style="width: 180px" @change="search">
        <el-option v-for="(label, value) in DEADLINE_STATUS_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button :loading="loading" @click="load">刷新</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="文书时限说明" text="文书时限在入院时生成并维护，是否逾期及剩余时间以记录生成时间为准计算。点击“刷新”获取最新的剩余时间。" />
    </div>
    <div v-if="error" class="ca-error">{{ error }}</div>

    <el-table v-loading="loading" :data="deadlines" empty-text="暂无文书时限记录">
      <el-table-column label="文书类型" min-width="140">
        <template #default="{ row }">{{ labelOf(DOC_TYPE_LABELS, row.doc_type) }}</template>
      </el-table-column>
      <el-table-column label="模板信息" min-width="150">
        <template #default="{ row }">
          <div class="ca-meta">模板编号 <span class="ca-mono">{{ row.template_id || '—' }}</span></div>
          <div v-if="row.template_version" class="ca-meta">模板版本 {{ row.template_version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="截止时间" min-width="150">
        <template #default="{ row }">{{ formatDateTime(row.due_at_ms) }}</template>
      </el-table-column>
      <el-table-column label="剩余时间" min-width="140">
        <template #default="{ row }">
          <span :style="{ color: row.status === 'OVERDUE' ? '#b42318' : undefined }">
            {{ formatRemaining(row.remaining_seconds, row.status) }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="110">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="DEADLINE_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(DEADLINE_STATUS_LABELS, row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="完成情况" min-width="200">
        <template #default="{ row }">
          <template v-if="row.status === 'COMPLETED'">
            <div>{{ formatDateTime(row.completed_at_ms) }}</div>
            <div class="ca-meta">
              第 {{ row.completed_version ?? '—' }} 版
              <router-link
                v-if="row.completed_document_id"
                class="deadline-link"
                :to="{ name: 'CaseAssistantDocument', params: { encounterNo: encounter.encounter_no, documentId: row.completed_document_id } }"
              >查看完成文书</router-link>
            </div>
          </template>
          <span v-else class="ca-meta">尚未完成</span>
        </template>
      </el-table-column>
    </el-table>

    <CaPager v-model:page="page" v-model:limit="limit" :count="deadlines.length" :loading="loading" />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { listDocumentDeadlines } from '@/api/caseAssistant'
import {
  DEADLINE_STATUS_LABELS,
  DEADLINE_STATUS_TONES,
  DOC_TYPE_LABELS,
  formatDateTime,
  formatRemaining,
  labelOf
} from '@/utils/caseAssistant'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const deadlines = ref([])
const loading = ref(false)
const error = ref('')
const status = ref('')
const page = ref(1)
const limit = ref(20)

let loadSeq = 0
async function load() {
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listDocumentDeadlines({
      encounter_no: props.encounter.encounter_no,
      status: status.value || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== loadSeq) return
    deadlines.value = Array.isArray(data?.deadlines) ? data.deadlines : []
  } catch (failure) {
    if (seq !== loadSeq) return
    error.value = failure?.message || '加载文书时限失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) load()
  else page.value = 1
}

watch(page, () => load())
watch(limit, () => {
  if (page.value === 1) load()
  else page.value = 1
})
onMounted(load)
</script>

<style scoped>
.deadline-link { margin-left: 6px; color: #167346; text-decoration: none; }
.deadline-link:hover { text-decoration: underline; }
</style>
