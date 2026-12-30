<template>
  <div class="ca-card" style="margin-top: 0">
    <div class="task-head">
      <div class="task-tags">
        <strong>AI 文书生成任务</strong>
        <el-tag size="small" effect="plain" :type="GENERATION_STATUS_TONES[generationTask.status] || 'info'">
          {{ labelOf(GENERATION_STATUS_LABELS, generationTask.status) }}
        </el-tag>
        <span class="ca-meta">{{ labelOf(DOC_TYPE_LABELS, generationTask.doc_type) }} · 任务 <span class="ca-mono">{{ generationTask.task_id }}</span></span>
      </div>
      <div class="ca-inline-actions">
        <el-button
          v-if="['PENDING', 'PROCESSING'].includes(generationTask.status)"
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
        >载入 AI 生成结果</el-button>
        <el-button size="small" text @click="emit('clear')">收起</el-button>
      </div>
    </div>
    <div v-if="generationAwaitingRefresh" class="ca-warn" style="margin: 8px 0 0" role="alert">
      自动轮询已暂停（任务可能仍未结束）。请点击“刷新状态”确认最新结果，或点击“收起”后重新发起新的生成任务。
    </div>
    <div v-if="generationTask.status === 'READY'" class="ca-hint" style="margin: 8px 0 0">
      AI 已生成候选内容并创建新版本，仍须医生审核、修改、质控、提交与签署。READY 不代表已通过质控或签署。
      结果版本：<span class="ca-mono">{{ generationTask.result_version_id || '—' }}</span>
    </div>
    <div v-else-if="generationTask.status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
      AI 生成失败，未创建文书版本。错误码：<span class="ca-mono">{{ generationTask.error_code || '—' }}</span>
      <template v-if="generationTask.error_message">，原因：{{ generationTask.error_message }}</template>。
      FAILED 不会自动恢复，请确认模型配置后由医生重新发起。
    </div>
    <div v-else class="ca-meta" style="margin-top: 6px">
      {{ generationTask.status === 'PENDING' ? '任务已受理，等待处理…' : 'AI 正在生成候选草稿，请稍候…' }}
      （{{ generationTask.model_provider || '模型未配置' }}<template v-if="generationTask.model_name"> / {{ generationTask.model_name }}</template>）
    </div>
  </div>
</template>

<script setup>
import {
  DOC_TYPE_LABELS,
  GENERATION_STATUS_LABELS,
  GENERATION_STATUS_TONES,
  labelOf
} from '@/utils/caseAssistant'

defineProps({
  generationTask: { type: Object, required: true },
  generationRefreshing: { type: Boolean, default: false },
  generationAwaitingRefresh: { type: Boolean, default: false }
})

const emit = defineEmits(['refresh', 'reload', 'clear'])
</script>

<style scoped>
.task-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.task-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
</style>
