<template>
  <div class="ca-card">
    <div class="ca-card-head">
      <div>
        <h3>当前版本质控与缺陷</h3>
        <p>质控结果绑定文书版本。保存或 AI 生成产生新版本后，旧版本的通过状态不能继续沿用。</p>
      </div>
      <div class="ca-inline-actions">
        <el-button :loading="defectsLoading" @click="emit('refresh-defects')">刷新缺陷</el-button>
        <el-button type="primary" plain :loading="qualityCreating" @click="emit('start-quality')">对当前版本发起质控</el-button>
      </div>
    </div>
    <div class="ca-hint">
      提交前必须通过当前版本的文书质控；AI 生成的内容还必须等待 AI 质控完成。存在阻断缺陷时不能提交。
    </div>
    <div v-if="qualityAiNotice" class="ca-warn ai-quality-notice" role="status">
      {{ qualityAiNotice }}
    </div>
    <div v-if="archived" class="ca-hint">
      住院病案已归档，质控缺陷只读。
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
          <span class="ca-meta">阻断 {{ qualityRun.blocker_count ?? 0 }} · 缺陷 {{ qualityRun.defect_count ?? 0 }}</span>
        </div>
        <span class="ca-meta">
          文书版本 v{{ qualityRun.document_version ?? '—' }}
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
          确定性规则仍有效；人工文书可继续编辑与提交；AI 来源文书需 AI 质控 READY 并完成质控后才能提交；请联系管理员配置模型后再试。
        </div>
        <div v-else class="ca-meta" style="margin-top: 4px">
          确定性规则仍有效，但 AI 质控未完成不能视为质控通过；人工文书可继续编辑，AI 来源文书需 AI 质控 READY 并完成质控后才能提交。请核对模型配置或联系管理员后再重新发起质控，或由医生人工核查。
        </div>
      </div>
      <div v-if="qualityRun.document_version !== document.current_version" class="ca-warn" style="margin: 8px 0 0">
        该质控结论属于旧版本，不对当前版本 v{{ document.current_version }} 生效；请重新发起质控。
      </div>
      <details v-if="qualityRun.run_id" class="ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta" style="margin-top: 6px">运行编号：<span class="ca-mono">{{ qualityRun.run_id }}</span></div>
        <div v-if="qualityRun.ai_error_code" class="ca-meta">错误码：<span class="ca-mono">{{ qualityRun.ai_error_code }}</span></div>
        <div v-if="qualityRun.ai_error_message" class="ca-meta">错误信息：<span class="ca-mono">{{ qualityRun.ai_error_message }}</span></div>
      </details>
    </div>
    <div v-else class="ca-meta" style="margin-bottom: 10px">
      保存新版本后系统会自动对当前版本发起质控，请以文书状态与下方缺陷列表为准（可点击“刷新缺陷”查看最新结果）。
      如需重新质控，可点击“对当前版本发起质控”。
    </div>

    <div v-if="defectsLoading" class="ca-empty">正在加载缺陷…</div>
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

const qualityModelDisabled = computed(() =>
  isAiModelDisabled(props.qualityRun?.ai_error_code, props.qualityRun?.ai_error_message)
)
const hasQualityErrorDetail = computed(() => {
  const run = props.qualityRun
  return Boolean(String(run?.ai_error_code || '').trim() || String(run?.ai_error_message || '').trim())
})
const qualityFailureTitle = computed(() => {
  if (!hasQualityErrorDetail.value) return 'AI 质控失败：AI 质控未完成，不得视为质控通过'
  const reason = qualityAiErrorText(props.qualityRun?.ai_error_code, props.qualityRun?.ai_error_message)
  return `AI 质控失败：${reason}（不得视为质控通过）`
})
const qualityAiNotice = computed(() => qualityAiReadinessNotice(props.qualityAiStatus))
</script>

<style scoped>
.run-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
</style>
