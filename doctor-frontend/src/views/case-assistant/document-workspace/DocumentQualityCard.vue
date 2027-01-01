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
            <span class="ca-meta">必须先改 {{ summaryBlockerCount }} · 问题 {{ summaryDefectCount }}</span>
          </template>
          <span v-else-if="qualityRunsLoading" class="ca-meta quality-current-empty">正在同步检查结果…</span>
          <span v-else class="ca-meta quality-current-empty">当前版本还没有检查记录</span>
        </div>
      </div>
      <div class="ca-inline-actions">
        <el-button :loading="defectsLoading" @click="emit('refresh-defects')">刷新问题列表</el-button>
        <el-button
          v-if="primaryAction === 'start'"
          type="primary"
          plain
          :loading="qualityCreating"
          :disabled="archived"
          @click="startQuality"
        >检查当前版本</el-button>
        <el-button
          v-else-if="primaryAction === 'refresh'"
          type="primary"
          plain
          :loading="qualityPolling || qualityCreating"
          @click="emit('refresh-quality')"
        >刷新状态</el-button>
        <el-button
          v-else-if="primaryAction === 'retry'"
          type="primary"
          plain
          :loading="qualityCreating"
          :disabled="archived"
          @click="startQuality"
        >重新检查</el-button>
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
      <div v-if="qualityRunsError" class="ca-hint quality-runs-error" role="status">
        {{ qualityRunsError }}
      </div>

      <div v-if="currentRun" class="run-card quality-current-run">
        <div class="run-head">
          <span class="ca-meta quality-run-version">
            当前版本 · 第 {{ currentRun.document_version ?? document?.current_version ?? '—' }} 版
            <template v-if="currentRun.created_at_ms"> · 检查于 {{ formatDateTime(currentRun.created_at_ms) }}</template>
          </span>
          <span v-if="isCurrentRunActive" class="ca-meta quality-run-progress" role="status">
            AI 检查进行中，完成后会自动显示结果…
          </span>
        </div>
        <div v-if="currentRun.ai_status === 'READY'" class="ca-meta quality-run-done" style="margin-top: 6px">
          AI 检查已完成，下方是发现的问题。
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
        <details v-if="currentRun.run_id || currentRun.ai_error_code || currentRun.ai_error_message" class="ca-tech-details">
          <summary>技术信息（仅供核对）</summary>
          <div v-if="currentRun.run_id" class="ca-meta" style="margin-top: 6px">检查编号：<span class="ca-mono">{{ currentRun.run_id }}</span></div>
          <div v-if="currentRun.ai_error_code" class="ca-meta">错误码：<span class="ca-mono">{{ currentRun.ai_error_code }}</span></div>
          <div v-if="currentRun.ai_error_message" class="ca-meta">错误信息：<span class="ca-mono">{{ currentRun.ai_error_message }}</span></div>
        </details>
      </div>
      <div v-else class="ca-meta quality-no-run" style="margin-bottom: 10px">
        <template v-if="qualityRunsLoading">正在同步检查结果…</template>
        <template v-else>当前版本还没有检查记录。保存新版本或 AI 生成完成后会自动检查；也可以点击“检查当前版本”。</template>
      </div>

      <details v-if="historyRunList.length" class="quality-history-run">
        <summary>{{ historySummaryText }}</summary>
        <div class="quality-history-list" style="margin-top: 8px">
          <div
            v-for="(run, index) in historyRunList"
            :key="run.run_id || `history-run-${index}`"
            class="run-card quality-history-item"
          >
            <div class="run-head">
              <div class="run-tags">
                <el-tag size="small" effect="plain" :type="run.deterministic_status === 'PASS' ? 'success' : 'danger'">
                  {{ labelOf(QUALITY_DETERMINISTIC_LABELS, run.deterministic_status) }}
                </el-tag>
                <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[run.ai_status] || 'info'">
                  {{ labelOf(AI_STATUS_LABELS, run.ai_status) }}
                </el-tag>
                <span class="ca-meta">必须先改 {{ run.blocker_count ?? 0 }} · 问题 {{ run.defect_count ?? 0 }}</span>
              </div>
              <span class="ca-meta">
                第 {{ run.document_version ?? '—' }} 版<template v-if="!runBelongsToCurrentVersion(run)">（旧版本，已失效）</template>
                <template v-if="run.created_at_ms"> · {{ formatDateTime(run.created_at_ms) }}</template>
              </span>
            </div>
            <div v-if="!runBelongsToCurrentVersion(run)" class="ca-warn" style="margin: 8px 0 0">
              这份检查结果属于旧版本，对当前版本{{ document?.current_version !== undefined ? `（第 ${document.current_version} 版）` : '' }}不生效；请重新检查当前版本。
            </div>
            <div v-if="run.ai_status === 'FAILED'" class="ca-warn ai-quality-failure" style="margin: 8px 0 0">
              <div>{{ failureTitleFor(run) }}</div>
            </div>
            <details v-if="run.run_id || run.ai_error_code || run.ai_error_message" class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div v-if="run.run_id" class="ca-meta" style="margin-top: 6px">检查编号：<span class="ca-mono">{{ run.run_id }}</span></div>
              <div v-if="run.ai_error_code" class="ca-meta">错误码：<span class="ca-mono">{{ run.ai_error_code }}</span></div>
              <div v-if="run.ai_error_message" class="ca-meta">错误信息：<span class="ca-mono">{{ run.ai_error_message }}</span></div>
            </details>
          </div>
        </div>
      </details>

      <div v-if="defectsLoading" class="ca-empty">正在加载问题…</div>
      <template v-else>
        <div class="quality-current-defects">
          <QualityDefectList
            :defects="effectiveActiveDefects"
            :current-version-id="effectiveCurrentVersionId"
            :archived="archived"
            @updated="emit('defects-updated')"
          />
        </div>
        <details v-if="effectiveClosedDefects.length" class="quality-closed-defects">
          <summary>已处理的问题（{{ effectiveClosedDefects.length }}）</summary>
          <div class="ca-meta" style="margin: 8px 0 6px">以下问题由你确认忽略或解决后自动收进这里，仅供查看，不影响提交和计数。</div>
          <div style="margin-top: 8px">
            <QualityDefectList
              :defects="effectiveClosedDefects"
              :current-version-id="effectiveCurrentVersionId"
              :archived="archived"
              @updated="emit('defects-updated')"
            />
          </div>
        </details>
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
  DEFECT_TERMINAL_STATUSES,
  QUALITY_DETERMINISTIC_LABELS,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import {
  isAiModelDisabled,
  qualityAiErrorText,
  qualityAiReadinessNotice
} from '@/utils/documentLabels'
import QualityDefectList from '../components/QualityDefectList.vue'
import CaHelpTip from '../components/CaHelpTip.vue'

const QUALITY_CHECK_HELP_TEXT = '提交前，当前版本必须先通过文书检查；AI 生成的内容还要等 AI 检查完成。如果有“必须先改”的问题，就不能提交。你点“AI 误报，忽略此条”或“已修改，确认解决”并确认后，系统会自动把该问题从当前列表移到“已处理的问题”，不需要手动移动，也不是 AI 自行关闭的。'
const ACTIVE_AI_STATUSES = ['PENDING', 'PROCESSING']

const props = defineProps({
  document: { type: Object, default: () => ({}) },
  qualityRun: { type: Object, default: null },
  qualityRunHistory: { type: Array, default: () => [] },
  qualityRunsLoading: { type: Boolean, default: false },
  qualityRunsError: { type: String, default: '' },
  qualityCreating: { type: Boolean, default: false },
  qualityPolling: { type: Boolean, default: false },
  defects: { type: Array, default: () => [] },
  defectsLoading: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  qualityAiStatus: { type: Object, default: null },
  currentVersionId: { type: String, default: '' },
  isRunCurrent: { type: Boolean, default: null },
  currentVersionDefects: { type: Array, default: null },
  activeCurrentDefects: { type: Array, default: null },
  closedCurrentDefects: { type: Array, default: null },
  historicalDefects: { type: Array, default: null },
  activeBlockerCount: { type: Number, default: null },
  activeDefectCount: { type: Number, default: null }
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

function runBelongsToCurrentVersion(run) {
  if (!run) return false
  if (run.document_version_id !== undefined && run.document_version_id !== null && run.document_version_id !== '') {
    if (!effectiveCurrentVersionId.value) return true
    return run.document_version_id === effectiveCurrentVersionId.value
  }
  const currentVersion = props.document?.current_version
  if (run.document_version !== undefined && run.document_version !== null) {
    if (currentVersion === undefined || currentVersion === null) return true
    return Number(run.document_version) === Number(currentVersion)
  }
  return true
}

const effectiveIsRunCurrent = computed(() => computeRunCurrent(props.qualityRun))
const currentRun = computed(() => (effectiveIsRunCurrent.value ? props.qualityRun : null))
const legacyHistoricalRun = computed(() => (!effectiveIsRunCurrent.value ? props.qualityRun : null))

const historyRunList = computed(() => {
  const list = Array.isArray(props.qualityRunHistory) ? props.qualityRunHistory.filter(Boolean) : []
  const legacy = legacyHistoricalRun.value
  if (legacy) {
    const legacyId = legacy.run_id
    if (!legacyId || !list.some((run) => run?.run_id === legacyId)) list.unshift(legacy)
  }
  return list
})
const historySummaryText = computed(() => {
  const providedHistoryCount = Array.isArray(props.qualityRunHistory) ? props.qualityRunHistory.length : 0
  if (providedHistoryCount === 0 && legacyHistoricalRun.value) {
    return `历史版本检查（第 ${legacyHistoricalRun.value.document_version ?? '—'} 版）`
  }
  return `更早的检查记录（${historyRunList.value.length}）`
})

const isCurrentRunActive = computed(() =>
  Boolean(currentRun.value && ACTIVE_AI_STATUSES.includes(currentRun.value.ai_status))
)
const primaryAction = computed(() => {
  const run = currentRun.value
  if (!run) return 'start'
  if (ACTIVE_AI_STATUSES.includes(run.ai_status)) return 'refresh'
  if (run.ai_status === 'FAILED') return 'retry'
  return ''
})

const summaryBlockerCount = computed(() => {
  if (typeof props.activeBlockerCount === 'number') return props.activeBlockerCount
  return currentRun.value?.blocker_count ?? 0
})
const summaryDefectCount = computed(() => {
  if (typeof props.activeDefectCount === 'number') return props.activeDefectCount
  return currentRun.value?.defect_count ?? 0
})

function isTerminalDefect(defect) {
  return DEFECT_TERMINAL_STATUSES.includes(defect?.status)
}

const fallbackCurrentVersionDefects = computed(() => {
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

const effectiveActiveDefects = computed(() => {
  if (Array.isArray(props.activeCurrentDefects)) return props.activeCurrentDefects
  return fallbackCurrentVersionDefects.value.filter((defect) => !isTerminalDefect(defect))
})

const effectiveClosedDefects = computed(() => {
  if (Array.isArray(props.closedCurrentDefects)) return props.closedCurrentDefects
  return fallbackCurrentVersionDefects.value.filter((defect) => isTerminalDefect(defect))
})

const effectiveHistoricalDefects = computed(() => {
  if (Array.isArray(props.historicalDefects)) return props.historicalDefects
  const current = new Set(fallbackCurrentVersionDefects.value)
  const list = Array.isArray(props.defects) ? props.defects : []
  return list.filter((defect) => !current.has(defect))
})

watch(
  () => [props.document?.document_id, props.document?.current_version, effectiveCurrentVersionId.value],
  () => {
    collapsed.value = false
  }
)

function hasQualityErrorDetail(run) {
  return Boolean(String(run?.ai_error_code || '').trim() || String(run?.ai_error_message || '').trim())
}
const qualityFailureTitle = computed(() => {
  const run = currentRun.value
  if (!hasQualityErrorDetail(run)) return 'AI 检查未完成（不能视为检查通过）'
  const reason = qualityAiErrorText(run?.ai_error_code, run?.ai_error_message)
  return `AI 检查未完成：${reason}（不能视为检查通过）`
})
function failureTitleFor(run) {
  if (!hasQualityErrorDetail(run)) return 'AI 检查未完成（不能视为检查通过）'
  const reason = qualityAiErrorText(run?.ai_error_code, run?.ai_error_message)
  return `AI 检查未完成：${reason}`
}
const qualityModelDisabled = computed(() =>
  isAiModelDisabled(currentRun.value?.ai_error_code, currentRun.value?.ai_error_message)
)
const qualityAiNotice = computed(() => qualityAiReadinessNotice(props.qualityAiStatus))
</script>

<style scoped>
.quality-card-head { align-items: flex-start; }
.quality-head-main { min-width: 0; }
.quality-title-row { display: flex; align-items: center; gap: 6px; }
.quality-summary { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px; }
.quality-no-run { margin-bottom: 10px; }
.quality-runs-error { margin: 6px 0 8px; }
.quality-history-run, .quality-history-defects, .quality-closed-defects { margin: 10px 0; padding-top: 8px; border-top: 1px dashed #e1e7e2; }
.quality-history-run summary, .quality-history-defects summary, .quality-closed-defects summary { color: #4f5a52; font-size: 13px; cursor: pointer; user-select: none; }
.run-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.quality-run-progress { color: #83530f; }
.quality-run-done { color: #35553d; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; cursor: pointer; }
</style>
