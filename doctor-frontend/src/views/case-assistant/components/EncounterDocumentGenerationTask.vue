<template>
  <div v-if="task" class="task-card" :class="'task-' + task.status">
    <div class="task-head">
      <div class="task-tags">
        <strong>AI 文书生成任务</strong>
        <el-tag size="small" effect="plain" :type="GENERATION_STATUS_TONES[task.status] || 'info'">
          {{ generationTaskStatusLabel(task.status) }}
        </el-tag>
        <span class="ca-meta">{{ labelOf(DOC_TYPE_LABELS, task.doc_type) }}</span>
      </div>
      <div class="ca-inline-actions">
        <el-button
          v-if="isActive"
          size="small"
          plain
          :loading="refreshing"
          @click="$emit('refresh')"
        >刷新状态</el-button>
        <el-button
          v-if="task.status === 'READY' && resultDocumentId"
          size="small"
          type="primary"
          @click="$emit('open', resultDocumentId)"
        >打开生成结果文书</el-button>
        <el-button size="small" text @click="$emit('clear')">收起</el-button>
      </div>
    </div>
    <div v-if="awaitingRefresh" class="ca-warn" style="margin: 8px 0 0" role="alert">
      自动刷新已暂停（任务可能仍未结束）。请点击“刷新状态”确认最新结果，或点击“收起”后重新发起新的生成任务。
    </div>
    <div v-if="task.status === 'READY'" class="ca-hint" style="margin: 8px 0 0">
      AI 已生成候选内容并创建文书版本，生成完成后仍需医生核对内容再提交、签署。
      <template v-if="resultVersionId">结果版本：<span class="ca-mono">{{ resultVersionId }}</span>。</template>
    </div>
    <div v-else-if="task.status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
      <div>生成失败：{{ failureText }}</div>
      <div v-if="modelFailure" class="ca-meta" style="margin-top: 4px">
        本次未生成内容、未创建新版本；仍可人工新建/编辑文书；请联系管理员配置模型后重试。
      </div>
      <div v-else class="ca-meta" style="margin-top: 4px">
        本次未生成内容、未创建新版本；可稍后重新发起生成任务，或先人工新建/编辑文书。如持续失败请联系管理员核对模型配置。
      </div>
    </div>
    <div v-else-if="task.status === 'CANCELLED'" class="ca-meta" style="margin-top: 6px">
      生成任务已取消，可重新发起生成。
    </div>
    <div v-else-if="isWaiting" class="ca-meta" style="margin-top: 6px">
      任务已受理，等待处理…
    </div>
    <div v-else-if="isActive" class="ca-meta" style="margin-top: 6px">
      AI 正在生成候选草稿，请稍候…
    </div>
    <div v-else class="ca-meta" style="margin-top: 6px">
      任务处理中，请稍后刷新查看。
    </div>

    <details class="ca-tech-details">
      <summary>技术信息（仅供核对）</summary>
      <div class="tech-grid">
        <div><span>任务编号</span><b class="ca-mono">{{ task.task_id || '—' }}</b></div>
        <div v-if="resultDocumentId"><span>结果文书编号</span><b class="ca-mono">{{ resultDocumentId }}</b></div>
        <div v-if="resultVersionId"><span>结果版本编号</span><b class="ca-mono">{{ resultVersionId }}</b></div>
        <div v-if="task.model_provider"><span>模型提供方</span><b>{{ task.model_provider }}</b></div>
        <div v-if="task.model_name"><span>模型名称</span><b>{{ task.model_name }}</b></div>
        <div v-if="task.template_version"><span>模板版本</span><b>v{{ task.template_version }}</b></div>
        <div v-if="task.error_code"><span>错误码</span><b class="ca-mono">{{ task.error_code }}</b></div>
        <div v-if="task.error_message"><span>原始错误信息</span><b>{{ task.error_message }}</b></div>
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
  task: { type: Object, default: null },
  polling: { type: Boolean, default: false },
  refreshing: { type: Boolean, default: false }
})

defineEmits(['refresh', 'clear', 'open'])

const ACTIVE_STATUSES = ['PENDING', 'PROCESSING', 'QUEUED', 'RUNNING']
const isActive = computed(() => Boolean(props.task && ACTIVE_STATUSES.includes(props.task.status)))
const isWaiting = computed(() => Boolean(props.task && ['PENDING', 'QUEUED'].includes(props.task.status)))

const awaitingRefresh = computed(() =>
  Boolean(isActive.value && !props.polling)
)

const resultDocumentId = computed(() => generationTaskResultDocumentId(props.task))
const resultVersionId = computed(() => generationTaskResultVersionId(props.task))
const failureText = computed(() =>
  documentAiErrorText(props.task?.error_code, props.task?.error_message || '请稍后重试')
)
const modelFailure = computed(() =>
  isAiModelDisabled(props.task?.error_code, props.task?.error_message)
)
</script>

<style scoped>
.task-card { margin-bottom: 14px; padding: 12px 14px; border: 1px solid #d7e5da; border-radius: 3px; background: #f7fbf8; }
.task-card.task-FAILED { border-color: #efc4c4; background: #fff7f7; }
.task-card.task-READY { border-color: #b9d1be; background: #f3faf5; }
.task-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.task-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.ca-tech-details { margin-top: 10px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
.tech-grid { display: grid; gap: 4px; margin-top: 8px; }
.tech-grid > div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; line-height: 1.55; }
.tech-grid span { color: #68716b; }
.tech-grid b { color: #242724; font-weight: 400; word-break: break-word; }
</style>
