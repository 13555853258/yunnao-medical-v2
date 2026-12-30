<template>
  <div class="ca-card" style="margin-top: 0">
    <div class="task-head">
      <div class="task-tags">
        <strong>{{ cardTitle }}</strong>
        <el-tag size="small" effect="plain" :type="GENERATION_STATUS_TONES[generationTask.status] || 'info'">
          {{ generationTaskStatusLabel(generationTask.status) }}
        </el-tag>
        <span class="ca-meta">{{ labelOf(DOC_TYPE_LABELS, generationTask.doc_type) }}</span>
      </div>
      <div class="ca-inline-actions">
        <el-button
          v-if="isActive"
          size="small"
          plain
          :loading="generationRefreshing"
          @click="emit('refresh')"
        >刷新状态</el-button>
        <el-button
          v-if="generationTask.status === 'READY'"
          size="small"
          type="primary"
          @click="emit('reload')"
        >{{ isRevision ? '载入 AI 修订稿' : '载入 AI 初稿' }}</el-button>
        <el-button size="small" text @click="emit('clear')">收起</el-button>
      </div>
    </div>
    <div v-if="generationAwaitingRefresh" class="ca-warn" style="margin: 8px 0 0" role="alert">
      自动刷新已暂停（可能还没处理完）。请点击“刷新状态”确认最新结果，或点击“收起”后重新生成。
    </div>
    <div v-if="generationTask.status === 'READY'" class="ca-hint" style="margin: 8px 0 0">
      <template v-if="isRevision">
        AI 已生成修订稿{{ revisionVersion ? `（第 ${revisionVersion} 版）` : '' }}并保存为新版本，请核对后重新检查、提交和签署。
      </template>
      <template v-else>
        AI 已写好初稿并保存为新版本，请核对内容后再检查、提交和签署。
      </template>
    </div>
    <div v-else-if="generationTask.status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
      <div>生成失败：{{ failureText }}</div>
      <div v-if="modelFailure" class="ca-meta" style="margin-top: 4px">
        本次未生成内容、未创建新版本；仍可人工新建/编辑文书；请联系管理员配置模型后重试。
      </div>
      <div v-else class="ca-meta" style="margin-top: 4px">
        本次未生成内容、未创建新版本；可稍后重新生成，或先人工新建/编辑文书。如持续失败请联系管理员核对模型配置。
      </div>
    </div>
    <div v-else-if="generationTask.status === 'CANCELLED'" class="ca-meta" style="margin-top: 6px">
      已取消，可重新生成{{ isRevision ? '修订稿' : '初稿' }}。
    </div>
    <div v-else-if="isWaiting" class="ca-meta" style="margin-top: 6px">
      已提交，等待处理…
    </div>
    <div v-else-if="isActive" class="ca-meta" style="margin-top: 6px">
      {{ isRevision ? 'AI 正在生成修订稿，请稍候…' : 'AI 正在写初稿，请稍候…' }}
    </div>
    <div v-else class="ca-meta" style="margin-top: 6px">
      还在处理中，请稍后刷新查看。
    </div>

    <details class="ca-tech-details">
      <summary>技术信息（仅供核对）</summary>
      <div class="tech-grid">
        <div><span>任务编号</span><b class="ca-mono">{{ generationTask.task_id || '—' }}</b></div>
        <div v-if="resultDocumentId"><span>结果文书编号</span><b class="ca-mono">{{ resultDocumentId }}</b></div>
        <div v-if="resultVersionId"><span>结果版本编号</span><b class="ca-mono">{{ resultVersionId }}</b></div>
        <div v-if="generationTask.model_provider"><span>模型提供方</span><b>{{ generationTask.model_provider }}</b></div>
        <div v-if="generationTask.model_name"><span>模型名称</span><b>{{ generationTask.model_name }}</b></div>
        <div v-if="generationTask.error_code"><span>错误码</span><b class="ca-mono">{{ generationTask.error_code }}</b></div>
        <div v-if="generationTask.error_message"><span>原始错误信息</span><b>{{ generationTask.error_message }}</b></div>
      </div>
    </details>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { DOC_TYPE_LABELS, GENERATION_STATUS_TONES, labelOf } from '@/utils/caseAssistant'
import {
  documentAiErrorText,
  generationTaskResultDocumentId,
  generationTaskResultVersionId,
  generationTaskStatusLabel,
  isAiModelDisabled
} from '@/utils/documentLabels'

const props = defineProps({
  generationTask: { type: Object, required: true },
  generationRefreshing: { type: Boolean, default: false },
  generationAwaitingRefresh: { type: Boolean, default: false },
  mode: { type: String, default: 'DRAFT' },
  documentVersion: { type: [Number, String], default: '' }
})

const emit = defineEmits(['refresh', 'reload', 'clear'])

const ACTIVE_STATUSES = ['PENDING', 'PROCESSING', 'QUEUED', 'RUNNING']
const isActive = computed(() => ACTIVE_STATUSES.includes(props.generationTask?.status))
const isWaiting = computed(() => ['PENDING', 'QUEUED'].includes(props.generationTask?.status))
const isRevision = computed(() => props.mode === 'REVISION')
const cardTitle = computed(() => {
  if (!isRevision.value) return 'AI 文书初稿'
  return isActive.value ? 'AI 正在生成修订稿' : 'AI 生成修订稿'
})
const revisionVersion = computed(() =>
  props.generationTask?.result_version_no || props.documentVersion || ''
)
const resultDocumentId = computed(() => generationTaskResultDocumentId(props.generationTask))
const resultVersionId = computed(() => generationTaskResultVersionId(props.generationTask))
const failureText = computed(() =>
  documentAiErrorText(props.generationTask?.error_code, props.generationTask?.error_message || '请稍后重试')
)
const modelFailure = computed(() =>
  isAiModelDisabled(props.generationTask?.error_code, props.generationTask?.error_message)
)
</script>

<style scoped>
.task-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.task-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ca-tech-details { margin-top: 10px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
.tech-grid { display: grid; gap: 4px; margin-top: 8px; }
.tech-grid > div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; line-height: 1.55; }
.tech-grid span { color: #68716b; }
.tech-grid b { color: #242724; font-weight: 400; word-break: break-word; }
</style>
