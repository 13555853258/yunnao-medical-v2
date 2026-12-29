<template>
  <div class="ca-card">
    <div class="ca-card-head">
      <div>
        <div class="quality-title-row">
          <h3>文书检查（当前版本）</h3>
          <CaHelpTip label="文书检查说明" :text="QUALITY_CHECK_HELP_TEXT" />
        </div>
        <p>检查结果只对当前这一版有效。保存或 AI 生成产生新版本后，旧版本“已通过”的结果需要重新检查。</p>
      </div>
      <div class="ca-inline-actions">
        <el-button :loading="defectsLoading" @click="emit('refresh-defects')">刷新问题列表</el-button>
        <el-button type="primary" plain :loading="qualityCreating" :disabled="archived" @click="startQuality">检查当前版本</el-button>
      </div>
    </div>
    <div v-if="qualityAiNotice" class="ca-warn ai-quality-notice" role="status">
      {{ qualityAiNotice }}
    </div>
    <div v-if="archived" class="ca-hint">
      住院病案已归档，检查结果和问题列表只读。
    </div>

    <div v-if="qualityRun" class="run-card">
      <div class="run-head">
        <div class="run-tags">
          <el-tag size="small" effect="plain" :type="qualityRun.deterministic_status === 'PASS' ? 'success' : 'danger'">
            {{ labelOf(QUALITY_DETERMINISTIC_LABELS, qualityRun.deterministic_status) }}
          </el-tag>
          <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[qualityRun.ai_status] || 'info'">
            {{ labelOf(AI_STATUS_LABELS, qualityRun.ai_status) }}
          </el-tag>
          <span class="ca-meta">必须先改 {{ qualityRun.blocker_count ?? 0 }} · 问题 {{ qualityRun.defect_count ?? 0 }}</span>
        </div>
        <span class="ca-meta">
          第 {{ qualityRun.document_version ?? '—' }} 版
          <template v-if="qualityRun.document_version !== document.current_version">（旧版本，已失效）</template>
          <el-button
            v-if="['PENDING', 'PROCESSING'].includes(qualityRun.ai_status) && qualityRun.document_version === document.current_version"
            size="small"
            text
            type="primary"
            :loading="qualityPolling"
            @click="emit('refresh-quality')"
          >刷新状态</el-button>
        </span>
      </div>
      <div v-if="qualityRun.ai_status === 'FAILED'" class="ca-warn ai-quality-failure" style="margin: 8px 0 0">
        <div>{{ qualityFailureTitle }}</div>
        <div v-if="qualityModelDisabled" class="ca-meta" style="margin-top: 4px">
          基础规则检查结果仍然有效；人工文书可以继续编辑和提交；AI 生成的文书要等 AI 检查就绪并完成后才能提交；请联系管理员配置模型后再试。
        </div>
        <div v-else class="ca-meta" style="margin-top: 4px">
          基础规则检查结果仍然有效，但 AI 检查还没完成，不能视为检查通过；人工文书可继续编辑，AI 生成的文书要等 AI 检查就绪并完成后才能提交。请核对模型配置或联系管理员后再重新检查，或由医生人工核对。
        </div>
      </div>
      <div v-if="qualityRun.document_version !== document.current_version" class="ca-warn" style="margin: 8px 0 0">
        这份检查结果属于旧版本，对当前版本（第 {{ document.current_version }} 版）不生效；请重新检查当前版本。
      </div>
      <details v-if="qualityRun.run_id" class="ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta" style="margin-top: 6px">检查编号：<span class="ca-mono">{{ qualityRun.run_id }}</span></div>
        <div v-if="qualityRun.ai_error_code" class="ca-meta">错误码：<span class="ca-mono">{{ qualityRun.ai_error_code }}</span></div>
        <div v-if="qualityRun.ai_error_message" class="ca-meta">错误信息：<span class="ca-mono">{{ qualityRun.ai_error_message }}</span></div>
      </details>
    </div>
    <div v-else class="ca-meta" style="margin-bottom: 10px">
      还没有检查记录；保存新版本后会自动检查这一版，也可点击“检查当前版本”。
    </div>

    <div v-if="defectsLoading" class="ca-empty">正在加载问题…</div>
    <QualityDefectList
      v-else
      :defects="defects"
      :current-version-id="document.current?.version_id || ''"
      :archived="archived"
      @updated="emit('defects-updated')"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue'
import {
  AI_STATUS_LABELS,
  AI_STATUS_TONES,
  QUALITY_DETERMINISTIC_LABELS,
  labelOf
} from '@/utils/caseAssistant'
import {
  isAiModelDisabled,
  qualityAiErrorText,
  qualityAiReadinessNotice
} from '@/utils/documentLabels'
import QualityDefectList from '../components/QualityDefectList.vue'
import CaHelpTip from '../components/CaHelpTip.vue'

const QUALITY_CHECK_HELP_TEXT = '提交前，当前版本必须先通过文书检查；AI 生成的内容还要等 AI 检查完成。如果有“必须先改”的问题，就不能提交。'

const props = defineProps({
  document: { type: Object, required: true },
  qualityRun: { type: Object, default: null },
  qualityCreating: { type: Boolean, default: false },
  qualityPolling: { type: Boolean, default: false },
  defects: { type: Array, default: () => [] },
  defectsLoading: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  qualityAiStatus: { type: Object, default: null }
})

const emit = defineEmits(['refresh-defects', 'start-quality', 'refresh-quality', 'defects-updated'])

function startQuality() {
  if (props.archived) return
  emit('start-quality')
}

const qualityModelDisabled = computed(() =>
  isAiModelDisabled(props.qualityRun?.ai_error_code, props.qualityRun?.ai_error_message)
)
const hasQualityErrorDetail = computed(() => {
  const run = props.qualityRun
  return Boolean(String(run?.ai_error_code || '').trim() || String(run?.ai_error_message || '').trim())
})
const qualityFailureTitle = computed(() => {
  if (!hasQualityErrorDetail.value) return 'AI 检查未完成（不能视为检查通过）'
  const reason = qualityAiErrorText(props.qualityRun?.ai_error_code, props.qualityRun?.ai_error_message)
  return `AI 检查未完成：${reason}（不能视为检查通过）`
})
const qualityAiNotice = computed(() => qualityAiReadinessNotice(props.qualityAiStatus))
</script>

<style scoped>
.quality-title-row { display: flex; align-items: center; gap: 6px; }
.run-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
</style>
