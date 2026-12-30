<template>
  <div class="defect-list">
    <div v-if="!historical" class="defect-help-row">
      <CaHelpTip label="文书检查问题说明" :text="DEFECT_HELP_TEXT" />
    </div>
    <div v-else class="defect-help-row defect-help-note">
      <span class="ca-meta">历史版本问题仅供查看，不能操作。</span>
    </div>
    <div v-if="defects.length === 0" class="ca-empty">暂无检查问题</div>

    <div v-for="defect in defects" :key="defect.defect_id" class="defect-item">
      <div class="defect-head">
        <div class="defect-tags">
          <el-tag size="small" effect="dark" :type="DEFECT_SEVERITY_TONES[defect.severity] || 'info'">
            {{ labelOf(DEFECT_SEVERITY_LABELS, defect.severity) }}
          </el-tag>
          <el-tag size="small" effect="plain" :type="defect.source === 'AI' ? 'warning' : 'info'">
            {{ labelOf(DEFECT_SOURCE_LABELS, defect.source) }}
          </el-tag>
          <el-tag size="small" effect="plain" :type="defectStatusTone(defect)">
            {{ defectStatusText(defect) }}
          </el-tag>
          <template v-if="historical">
            <el-tag size="small" effect="plain" type="info">历史版本，仅供查看</el-tag>
          </template>
          <template v-else>
            <el-tag v-if="isAiBlocking(defect)" size="small" type="danger" effect="dark">必须先改（阻断提交）</el-tag>
            <el-tag
              v-else-if="defect.source === 'DETERMINISTIC' && defect.blocking && !isTerminal(defect.status)"
              size="small"
              type="danger"
              effect="dark"
            >必须先改</el-tag>
            <span v-if="isOldVersion(defect)" class="ca-chip">属于旧版本，需要重新检查</span>
          </template>
        </div>
        <div v-if="!historical" class="ca-inline-actions">
          <template v-if="isTerminal(defect.status)">
            <span class="ca-meta">已关闭</span>
          </template>
          <template v-else-if="archived">
            <span class="ca-meta">病案已归档，问题只读</span>
          </template>
          <template v-else-if="isAiAdjudicable(defect)">
            <el-button size="small" plain @click="openIgnore(defect)">AI 误报，忽略此条</el-button>
            <el-button size="small" type="primary" plain @click="openResolve(defect)">已修改，确认解决</el-button>
          </template>
        </div>
      </div>

      <div class="defect-message">{{ defect.message || '（无描述）' }}</div>
      <div v-if="!historical && defect.source === 'DETERMINISTIC' && !isTerminal(defect.status)" class="ca-meta defect-fix-hint">
        {{ deterministicHint(defect) }}
      </div>
      <div v-if="defect.suggestion" class="ca-meta">建议：{{ defect.suggestion }}</div>

      <div class="defect-meta">
        <span v-if="defect.location">问题位置：{{ defect.location }}</span>
        <span>发现时间：{{ formatDateTime(defect.created_at_ms) }}</span>
        <span v-if="defect.due_at_ms">要求完成时间：{{ formatDateTime(defect.due_at_ms) }}</span>
        <span v-if="defect.closed_at_ms">关闭时间：{{ formatDateTime(defect.closed_at_ms) }}</span>
      </div>

      <div v-if="defect.doctor_decision || defect.doctor_reason" class="ca-meta">
        医生确认：{{ defect.doctor_decision ? labelOf(ADJUDICATION_DECISION_LABELS, defect.doctor_decision) : '—' }}
        <template v-if="defect.doctor_reason">（{{ defect.doctor_reason }}）</template>
        <template v-if="defect.waiver_expires_at_ms">，暂不修改至 {{ formatDateTime(defect.waiver_expires_at_ms) }}</template>
      </div>
      <div v-if="defect.closure_evidence" class="ca-meta">修改说明 / 依据：{{ defect.closure_evidence }}</div>

      <details class="defect-evidence ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta" style="margin-top: 6px">
          规则编号：<span class="ca-mono">{{ defect.rule_code || '—' }}</span>
          <template v-if="defect.rule_version">（第 {{ defect.rule_version }} 版）</template>
        </div>
        <div class="ca-meta">问题编号：<span class="ca-mono">{{ defect.defect_id || '—' }}</span></div>
        <div v-if="defect.document_id" class="ca-meta">文书编号：<span class="ca-mono">{{ defect.document_id }}</span></div>
        <template v-if="defect.evidence_json">
          <div class="ca-meta" style="margin-top: 6px">修改说明 / 依据原文：</div>
          <pre class="ca-mono">{{ prettyJsonText(defect.evidence_json) }}</pre>
        </template>
      </details>
    </div>

    <el-dialog v-if="ignoreVisible" v-model="ignoreVisible" title="忽略 AI 检查问题" width="520px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="忽略 AI 检查问题说明" text="确认是 AI 误报后，该问题不再阻断提交，并保留审计记录。" />
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="问题">{{ ignoreTarget?.message || '—' }}</el-form-item>
        <el-form-item label="忽略理由（选填，最多 1000 字）">
          <el-input
            v-model="ignoreForm.reason"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            placeholder="可不填；填写后会保留在审计记录中"
            :disabled="ignoreSubmitting"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="ignoreSubmitting" @click="ignoreVisible = false">取消</el-button>
        <el-button type="primary" :loading="ignoreSubmitting" @click="submitIgnore">确认忽略</el-button>
      </template>
    </el-dialog>

    <el-dialog v-if="resolveVisible" v-model="resolveVisible" title="确认已修改并解决" width="540px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="确认已修改并解决说明" text="可填写你在文书正文中完成的修改说明或依据（选填）；提交后会记录说明并关闭这条 AI 问题，不会自动修改文书正文。" />
      </div>
      <div v-if="resolveError" class="ca-dialog-error" role="alert">{{ resolveError }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="问题">{{ resolveTarget?.message || '—' }}</el-form-item>
        <el-form-item label="修改说明 / 依据（选填，最多 2000 字）">
          <el-input
            v-model="resolveForm.evidence"
            type="textarea"
            :rows="3"
            maxlength="2000"
            show-word-limit
            placeholder="可不填；例如简要说明已在文书正文中修改的内容"
            :disabled="resolveSubmitting"
          />
        </el-form-item>
        <el-form-item label="处理理由（选填，最多 1000 字）">
          <el-input
            v-model="resolveForm.reason"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            placeholder="可不填；可说明确认解决的依据"
            :disabled="resolveSubmitting"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="resolveSubmitting" @click="resolveVisible = false">取消</el-button>
        <el-button type="primary" :loading="resolveSubmitting" @click="submitResolve">确认解决</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { adjudicateDefect, submitDefectRemediation } from '@/api/caseAssistant'
import {
  ADJUDICATION_DECISION_LABELS,
  DEFECT_SEVERITY_LABELS,
  DEFECT_SEVERITY_TONES,
  DEFECT_SOURCE_LABELS,
  DEFECT_STATUS_LABELS,
  DEFECT_STATUS_TONES,
  DEFECT_TERMINAL_STATUSES,
  formatDateTime,
  labelOf,
  prettyJsonText
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const DEFECT_HELP_TEXT = '基础规则问题：请修改文书正文并保存新版本，系统会自动重新检查并关闭；AI 建议和 AI 阻断问题都由你决定：可点击“AI 误报，忽略此条”或“已修改，确认解决”，确认后该问题会从当前列表移入“已处理的问题”，不会由 AI 自动关闭。AI 检查没有完成时，不能当作检查通过。'

const props = defineProps({
  defects: { type: Array, default: () => [] },
  currentVersionId: { type: String, default: '' },
  archived: { type: Boolean, default: false },
  historical: { type: Boolean, default: false }
})
const emit = defineEmits(['updated'])

const ignoreVisible = ref(false)
const ignoreTarget = ref(null)
const ignoreForm = reactive({ reason: '' })
const ignoreSubmitting = ref(false)

const resolveVisible = ref(false)
const resolveTarget = ref(null)
const resolveForm = reactive({ evidence: '', reason: '' })
const resolveError = ref('')
const resolveSubmitting = ref(false)

function isTerminal(status) {
  return DEFECT_TERMINAL_STATUSES.includes(status)
}

function isAiBlocking(defect) {
  return defect?.source === 'AI' && Boolean(defect?.blocking) && !isTerminal(defect?.status)
}

// 后端允许对任意未关闭的 AI 缺陷做裁决（不限阻断与非阻断），前端按钮条件与之一致。
function isAiAdjudicable(defect) {
  return defect?.source === 'AI' && !isTerminal(defect?.status)
}

function defectStatusText(defect) {
  if (props.historical) {
    return labelOf(DEFECT_STATUS_LABELS, defect?.status)
  }
  if (isTerminal(defect?.status)) {
    return labelOf(DEFECT_STATUS_LABELS, defect.status)
  }
  if (defect?.source === 'DETERMINISTIC') {
    return defect.blocking ? '需修改文书（阻断提交）' : '建议修改（不影响提交）'
  }
  if (defect?.source === 'AI') {
    if (!defect.blocking) {
      return defect.status === 'REMEDIATION_SUBMITTED'
        ? '已提交说明，待确认解决'
        : 'AI 建议（不影响提交）'
    }
    if (defect.status === 'REMEDIATION_SUBMITTED') return '已提交说明，待确认解决（阻断提交）'
    return '需你判断（阻断提交）'
  }
  return labelOf(DEFECT_STATUS_LABELS, defect?.status)
}

function defectStatusTone(defect) {
  if (props.historical) return DEFECT_STATUS_TONES[defect?.status] || 'info'
  if (isTerminal(defect?.status)) return DEFECT_STATUS_TONES[defect.status] || 'info'
  if (defect?.source === 'DETERMINISTIC') return defect.blocking ? 'danger' : 'warning'
  if (defect?.source === 'AI') {
    if (defect.status === 'REMEDIATION_SUBMITTED') return 'warning'
    return defect.blocking ? 'danger' : 'info'
  }
  return DEFECT_STATUS_TONES[defect?.status] || 'info'
}

function deterministicHint(defect) {
  if (defect?.blocking) {
    return '基础规则问题：请修改上方文书正文并保存新版本，系统会重新检查并自动关闭；提交说明或确认不能跳过此步骤。'
  }
  return '基础规则提示（可选修改）：建议修改文书正文并保存新版本，系统会重新检查；不影响提交，也无需在此提交说明或确认。'
}

function isOldVersion(defect) {
  return Boolean(props.currentVersionId && defect.document_version_id && defect.document_version_id !== props.currentVersionId)
}

function isHistoricalBlocked() {
  if (!props.historical) return false
  ElMessage.warning('历史版本问题仅供查看，不能操作')
  return true
}

function openIgnore(defect) {
  if (isHistoricalBlocked()) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能忽略')
    return
  }
  ignoreTarget.value = defect
  ignoreForm.reason = ''
  ignoreVisible.value = true
}

async function submitIgnore() {
  if (isHistoricalBlocked()) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能忽略')
    return
  }
  if (ignoreSubmitting.value || !ignoreTarget.value) return
  const reason = ignoreForm.reason.trim()
  ignoreSubmitting.value = true
  try {
    await adjudicateDefect(ignoreTarget.value.defect_id, {
      decision: 'DISMISS',
      reason
    })
    ElMessage.success('已忽略该问题')
    ignoreVisible.value = false
    emit('updated')
  } catch (failure) {
    ElMessage.error(failure?.message || '忽略该问题失败')
  } finally {
    ignoreSubmitting.value = false
  }
}

function openResolve(defect) {
  if (isHistoricalBlocked()) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能确认解决')
    return
  }
  resolveTarget.value = defect
  resolveForm.evidence = ''
  resolveForm.reason = ''
  resolveError.value = ''
  resolveVisible.value = true
}

async function submitResolve() {
  if (isHistoricalBlocked()) return
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能确认解决')
    return
  }
  if (resolveSubmitting.value || !resolveTarget.value) return
  const evidence = resolveForm.evidence.trim()
  const reason = resolveForm.reason.trim()
  resolveSubmitting.value = true
  resolveError.value = ''
  const defectId = resolveTarget.value.defect_id
  let remediationDone = false
  try {
    await submitDefectRemediation(defectId, { evidence, reason })
    remediationDone = true
    await adjudicateDefect(defectId, { decision: 'RESOLVE', reason })
    ElMessage.success('已确认解决')
    resolveVisible.value = false
    emit('updated')
  } catch (failure) {
    const message = failure?.message || (remediationDone ? '确认已修改失败，请重试' : '提交修改说明失败')
    resolveError.value = message
    ElMessage.error(message)
    if (remediationDone) emit('updated')
  } finally {
    resolveSubmitting.value = false
  }
}
</script>

<style scoped>
.defect-list { position: relative; }
.defect-help-row { margin: 0; }
.defect-help-row:not(.defect-help-note) { position: absolute; top: 12px; right: 14px; z-index: 2; line-height: 0; }
.defect-help-note { margin-bottom: 4px; }
.defect-item { margin-bottom: 12px; padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.defect-help-row:not(.defect-help-note) + .defect-item .defect-head { padding-right: 26px; }
.defect-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.defect-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.defect-message { margin-bottom: 4px; color: #242724; font-size: 14px; font-weight: 600; line-height: 1.6; }
.defect-fix-hint { margin: 4px 0; color: #83530f; }
.defect-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 6px; color: #68716b; font-size: 12px; line-height: 1.6; }
.defect-evidence { margin-top: 6px; color: #68716b; font-size: 12px; }
.defect-evidence pre { margin: 6px 0 0; padding: 8px; max-height: 180px; overflow: auto; border: 1px solid #e1e7e2; background: #f8f9f8; white-space: pre-wrap; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
