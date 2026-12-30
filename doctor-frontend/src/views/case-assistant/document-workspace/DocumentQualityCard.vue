<template>
  <div class="ca-card">
    <div class="ca-card-head quality-card-head">
      <div class="quality-head-main">
        <div class="quality-title-row">
          <h3>文书检查（当前版本）</h3>
          <CaHelpTip label="文书检查说明" :text="QUALITY_CHECK_HELP_TEXT" />
        </div>
        <div class="quality-summary" aria-live="polite">
          <template v-if="currentRun">
            <el-tag size="small" effect="plain" :type="currentRun.deterministic_status === 'PASS' ? 'success' : 'danger'">
              {{ labelOf(QUALITY_DETERMINISTIC_LABELS, currentRun.deterministic_status) }}
            </el-tag>
            <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[currentRun.ai_status] || 'info'">
              {{ labelOf(AI_STATUS_LABELS, currentRun.ai_status) }}
            </el-tag>
            <span class="ca-meta">必须先改 {{ currentRun.blocker_count ?? 0 }} · 问题 {{ currentRun.defect_count ?? 0 }}</span>
          </template>
          <span v-else class="ca-meta quality-current-empty">当前版本尚未检查</span>
        </div>
      </div>
      <div class="ca-inline-actions">
        <el-button :loading="defectsLoading" @click="emit('refresh-defects')">刷新问题列表</el-button>
        <el-button type="primary" plain :loading="qualityCreating" :disabled="archived" @click="startQuality">检查当前版本</el-button>
        <el-button
          size="small"
          text
          type="primary"
          class="quality-collapse-toggle"
          :aria-expanded="collapsed ? 'false' : 'true'"
          @click="collapsed = !collapsed"
        >{{ collapsed ? '展开' : '收起' }}</el-button>
      </div>
    </div>

    <template v-if="!collapsed">
      <div v-if="qualityAiNotice" class="ca-warn ai-quality-notice" role="status">
        {{ qualityAiNotice }}
      </div>
      <div v-if="archived" class="ca-hint">
        住院病案已归档，检查结果和问题列表只读。
      </div>
      <div v-if="currentRun" class="run-card">
        <div class="run-head">
          <div class="run-tags">
            <el-tag size="small" effect="plain" :type="currentRun.deterministic_status === 'PASS' ? 'success' : 'danger'">
              {{ labelOf(QUALITY_DETERMINISTIC_LABELS, currentRun.deterministic_status) }}
            </el-tag>
            <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[currentRun.ai_status] || 'info'">
              {{ labelOf(AI_STATUS_LABELS, currentRun.ai_status) }}
            </el-tag>
            <span class="ca-meta">必须先改 {{ currentRun.blocker_count ?? 0 }} · 问题 {{ currentRun.defect_count ?? 0 }}</span>
          </div>
          <span class="ca-meta">
            第 {{ currentRun.document_version ?? '—' }} 版
            <el-button
              v-if="['PENDING', 'PROCESSING'].includes(currentRun.ai_status)"
              size="small"
              text
              type="primary"
              :loading="qualityPolling"
              @click="emit('refresh-quality')"
            >刷新状态</el-button>
          </span>
        </div>
        <div v-if="currentRun.ai_status === 'FAILED'" class="ca-warn ai-quality-failure" style="margin: 8px 0 0">
          <div>{{ qualityFailureTitle }}</div>
          <div v-if="qualityModelDisabled" class="ca-meta" style="margin-top: 4px">
            基础规则检查结果仍然有效；人工文书可以继续编辑和提交；AI 生成的文书要等 AI 检查就绪并完成后才能提交；请联系管理员配置模型后再试。
          </div>
          <div v-else class="ca-meta" style="margin-top: 4px">
            基础规则检查结果仍然有效，但 AI 检查还没完成，不能视为检查通过；人工文书可继续编辑，AI 生成的文书要等 AI 检查就绪并完成后才能提交。请核对模型配置或联系管理员后再重新检查，或由医生人工核对。
          </div>
        </div>
        <details v-if="currentRun.run_id" class="ca-tech-details">
          <summary>技术信息（仅供核对）</summary>
          <div class="ca-meta" style="margin-top: 6px">检查编号：<span class="ca-mono">{{ currentRun.run_id }}</span></div>
          <div v-if="currentRun.ai_error_code" class="ca-meta">错误码：<span class="ca-mono">{{ currentRun.ai_error_code }}</span></div>
          <div v-if="currentRun.ai_error_message" class="ca-meta">错误信息：<span class="ca-mono">{{ currentRun.ai_error_message }}</span></div>
        </details>
      </div>
      <div v-else class="ca-meta quality-no-run" style="margin-bottom: 10px">
        当前版本尚未检查，请点击“检查当前版本”。
      </div>

      <details v-if="historicalRun" class="quality-history-run">
        <summary>历史版本检查（第 {{ historicalRun.document_version ?? '—' }} 版）</summary>
        <div class="run-card" style="margin-top: 8px">
          <div class="run-head">
            <div class="run-tags">
              <el-tag size="small" effect="plain" :type="historicalRun.deterministic_status === 'PASS' ? 'success' : 'danger'">
                {{ labelOf(QUALITY_DETERMINISTIC_LABELS, historicalRun.deterministic_status) }}
              </el-tag>
              <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[historicalRun.ai_status] || 'info'">
                {{ labelOf(AI_STATUS_LABELS, historicalRun.ai_status) }}
              </el-tag>
              <span class="ca-meta">必须先改 {{ historicalRun.blocker_count ?? 0 }} · 问题 {{ historicalRun.defect_count ?? 0 }}</span>
            </div>
            <span class="ca-meta">第 {{ historicalRun.document_version ?? '—' }} 版（旧版本，已失效）</span>
          </div>
          <div v-if="historicalRun.ai_status === 'FAILED'" class="ca-warn ai-quality-failure" style="margin: 8px 0 0">
            <div>{{ historicalFailureTitle }}</div>
          </div>
          <div class="ca-warn" style="margin: 8px 0 0">
            这份检查结果属于旧版本，对当前版本{{ document?.current_version !== undefined ? `（第 ${document.current_version} 版）` : '' }}不生效；请重新检查当前版本。
          </div>
          <div v-if="historicalRun.run_id" class="ca-meta" style="margin-top: 6px">
            检查编号：<span class="ca-mono">{{ historicalRun.run_id }}</span>
            <template v-if="historicalRun.ai_error_code"> · 错误码：<span class="ca-mono">{{ historicalRun.ai_error_code }}</span></template>
            <template v-if="historicalRun.ai_error_message"> · 错误信息：<span class="ca-mono">{{ historicalRun.ai_error_message }}</span></template>
          </div>
        </div>
      </details>

      <div v-if="defectsLoading" class="ca-empty">正在加载问题…</div>
      <template v-else>
        <div class="quality-current-defects">
          <QualityDefectList
            :defects="effectiveCurrentDefects"
            :current-version-id="effectiveCurrentVersionId"
            :archived="archived"
            @updated="emit('defects-updated')"
          />
        </div>
        <details v-if="effectiveHistoricalDefects.length" class="quality-history-defects">
          <summary>历史版本问题（{{ effectiveHistoricalDefects.length }}）</summary>
          <div style="margin-top: 8px">
            <QualityDefectList
              :defects="effectiveHistoricalDefects"
              :current-version-id="effectiveCurrentVersionId"
              :archived="archived"
              historical
              @updated="emit('defects-updated')"
            />
          </div>
        </details>
      </template>
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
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
  document: { type: Object, default: () => ({}) },
  qualityRun: { type: Object, default: null },
  qualityCreating: { type: Boolean, default: false },
  qualityPolling: { type: Boolean, default: false },
  defects: { type: Array, default: () => [] },
  defectsLoading: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  qualityAiStatus: { type: Object, default: null },
  currentVersionId: { type: String, default: '' },
  isRunCurrent: { type: Boolean, default: null },
  currentVersionDefects: { type: Array, default: null },
  historicalDefects: { type: Array, default: null }
})

const emit = defineEmits(['refresh-defects', 'start-quality', 'refresh-quality', 'defects-updated'])

const collapsed = ref(false)

const effectiveCurrentVersionId = computed(() =>
  props.currentVersionId || props.document?.current?.version_id || ''
)
const hasDocumentVersionInfo = computed(() => {
  const currentVersion = props.document?.current_version
  return (currentVersion !== undefined && currentVersion !== null) || Boolean(effectiveCurrentVersionId.value)
})

function startQuality() {
  if (props.archived) return
  emit('start-quality')
}

function computeRunCurrent(run) {
  if (!run) return false
  if (typeof props.isRunCurrent === 'boolean') return props.isRunCurrent
  if (run.document_version_id !== undefined && run.document_version_id !== null && run.document_version_id !== '') {
    if (!effectiveCurrentVersionId.value) return true
    return run.document_version_id === effectiveCurrentVersionId.value
  }
  if (run.document_version !== undefined && run.document_version !== null) {
    const currentVersion = props.document?.current_version
    if (currentVersion === undefined || currentVersion === null) return true
    return Number(run.document_version) === Number(currentVersion)
  }
  return true
}

const effectiveIsRunCurrent = computed(() => computeRunCurrent(props.qualityRun))
const currentRun = computed(() => (effectiveIsRunCurrent.value ? props.qualityRun : null))
const historicalRun = computed(() => (!effectiveIsRunCurrent.value ? props.qualityRun : null))

const effectiveCurrentDefects = computed(() => {
  if (Array.isArray(props.currentVersionDefects)) return props.currentVersionDefects
  const list = Array.isArray(props.defects) ? props.defects : []
  // 直接挂载且没有任何版本/运行信息时，沿用旧行为把全部缺陷视为当前版本。
  if (!hasDocumentVersionInfo.value && !props.qualityRun?.run_id) return list
  const versionId = effectiveCurrentVersionId.value
  const run = props.qualityRun
  const runId = run?.run_id
  const runHasVersionId = run?.document_version_id !== undefined &&
    run?.document_version_id !== null &&
    run?.document_version_id !== ''
  return list.filter((defect) => {
    const defectVersionId = defect?.document_version_id
    if (defectVersionId !== undefined && defectVersionId !== null && defectVersionId !== '') {
      return Boolean(versionId) && defectVersionId === versionId
    }
    if (!defect?.run_id) return false
    if (runId && defect.run_id === runId) return true
    return runHasVersionId
  })
})

const effectiveHistoricalDefects = computed(() => {
  if (Array.isArray(props.historicalDefects)) return props.historicalDefects
  const current = new Set(effectiveCurrentDefects.value)
  const list = Array.isArray(props.defects) ? props.defects : []
  return list.filter((defect) => !current.has(defect))
})

watch(
  () => [props.document?.document_id, props.document?.current_version, effectiveCurrentVersionId.value],
  () => {
    collapsed.value = false
  }
)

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
const historicalFailureTitle = computed(() => {
  if (!hasQualityErrorDetail.value) return 'AI 检查未完成（不能视为检查通过）'
  const reason = qualityAiErrorText(props.qualityRun?.ai_error_code, props.qualityRun?.ai_error_message)
  return `AI 检查未完成：${reason}`
})
const qualityAiNotice = computed(() => qualityAiReadinessNotice(props.qualityAiStatus))
</script>

<style scoped>
.quality-card-head { align-items: flex-start; }
.quality-head-main { min-width: 0; }
.quality-title-row { display: flex; align-items: center; gap: 6px; }
.quality-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
.quality-no-run { margin-bottom: 10px; }
.quality-history-run, .quality-history-defects { margin: 10px 0; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.quality-history-run summary, .quality-history-defects summary { color: #4f5a52; font-size: 13px; cursor: pointer; user-select: none; }
.run-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
</style>
