<template>
  <div v-if="task" class="task-card" :class="'task-' + task.status">
    <div class="task-head">
      <div class="task-tags">
        <strong>AI 文书生成任务</strong>
        <el-tag size="small" effect="plain" :type="GENERATION_STATUS_TONES[task.status] || 'info'">
          {{ labelOf(GENERATION_STATUS_LABELS, task.status) }}
        </el-tag>
        <span class="ca-meta">{{ labelOf(DOC_TYPE_LABELS, task.doc_type) }} · 任务 <span class="ca-mono">{{ task.task_id }}</span></span>
      </div>
      <div class="ca-inline-actions">
        <el-button
          v-if="['PENDING', 'PROCESSING'].includes(task.status)"
          size="small"
          plain
          :loading="refreshing"
          @click="$emit('refresh')"
        >刷新状态</el-button>
        <el-button
          v-if="task.status === 'READY' && task.result_document_id"
          size="small"
          type="primary"
          @click="$emit('open', task.result_document_id)"
        >打开生成结果文书</el-button>
        <el-button size="small" text @click="$emit('clear')">收起</el-button>
      </div>
    </div>
    <div v-if="awaitingRefresh" class="ca-warn" style="margin: 8px 0 0" role="alert">
      自动轮询已暂停（任务可能仍未结束）。请点击“刷新状态”确认最新结果，或点击“收起”后重新发起新的生成任务。
    </div>
    <div v-if="task.status === 'READY'" class="ca-hint" style="margin: 8px 0 0">
      AI 已生成候选内容并创建文书版本，仍须医生审核、质控、提交和签署，不代表已通过质控或归档。
      <template v-if="task.document_id"> 文书 ID：<span class="ca-mono">{{ task.document_id }}</span></template>
    </div>
    <div v-else-if="task.status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
      AI 文书生成失败，未创建文书版本。错误码：<span class="ca-mono">{{ task.error_code || '—' }}</span>
      <template v-if="task.error_message">，原因：{{ task.error_message }}</template>。
      失败不会自动恢复，请确认模型配置后由医生重新发起生成任务。
    </div>
    <div v-else class="ca-meta" style="margin-top: 6px">
      {{ task.status === 'PENDING' ? '任务已受理，等待处理…' : 'AI 正在生成候选草稿，请稍候…' }}
      （{{ modelText }}，模板 v{{ task.template_version ?? '—' }}）
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  DOC_TYPE_LABELS,
  GENERATION_STATUS_LABELS,
  GENERATION_STATUS_TONES,
  labelOf
} from '@/utils/caseAssistant'

const props = defineProps({
  task: { type: Object, default: null },
  polling: { type: Boolean, default: false },
  refreshing: { type: Boolean, default: false }
})

defineEmits(['refresh', 'clear', 'open'])

const awaitingRefresh = computed(() =>
  Boolean(props.task && ['PENDING', 'PROCESSING'].includes(props.task.status) && !props.polling)
)

const modelText = computed(() => {
  if (!props.task) return ''
  const provider = props.task.model_provider || '未配置模型'
  const name = props.task.model_name ? ` / ${props.task.model_name}` : ''
  return `${provider}${name}`
})
</script>

<style scoped>
.task-card { margin-bottom: 14px; padding: 12px 14px; border: 1px solid #d7e5da; border-radius: 3px; background: #f7fbf8; }
.task-card.task-FAILED { border-color: #efc4c4; background: #fff7f7; }
.task-card.task-READY { border-color: #b9d1be; background: #f3faf5; }
.task-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.task-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
</style>
