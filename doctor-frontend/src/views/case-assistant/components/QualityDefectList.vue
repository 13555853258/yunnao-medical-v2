<template>
  <div>
    <div class="ca-hint">
      基础规则发现的问题需要修改文书后重新检查；AI 检查发现的问题需要你确认并填写理由。AI 检查没有完成时，不能当作检查通过。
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
          <el-tag size="small" effect="plain" :type="DEFECT_STATUS_TONES[defect.status] || 'info'">
            {{ labelOf(DEFECT_STATUS_LABELS, defect.status) }}
          </el-tag>
          <el-tag v-if="defect.blocking" size="small" type="danger" effect="dark">必须先改</el-tag>
          <span v-if="isOldVersion(defect)" class="ca-chip">属于旧版本，需要重新检查</span>
        </div>
        <div class="ca-inline-actions">
          <template v-if="!isTerminal(defect.status)">
            <span v-if="archived" class="ca-meta">病案已归档，问题只读</span>
            <template v-else>
              <el-button size="small" plain @click="openRemediation(defect)">提交修改说明</el-button>
              <el-button
                v-if="defect.source === 'AI'"
                size="small"
                type="primary"
                plain
                @click="openAdjudication(defect)"
              >医生确认</el-button>
              <span v-else class="ca-meta">基础规则问题：修改文书后重新检查</span>
            </template>
          </template>
          <span v-else class="ca-meta">已关闭</span>
        </div>
      </div>

      <div class="defect-message">{{ defect.message || '（无描述）' }}</div>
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

    <el-dialog v-model="remediationVisible" title="提交修改说明" width="520px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-tip">填写你做了什么修改、依据是什么，提交后由医生确认。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="问题">{{ remediationTarget?.message || '—' }}</el-form-item>
        <el-form-item label="修改说明 / 依据（必填，最多 2000 字）" required>
          <el-input v-model="remediationForm.evidence" type="textarea" :rows="3" maxlength="2000" show-word-limit :disabled="remediationSubmitting" />
        </el-form-item>
        <el-form-item label="原因（必填）" required>
          <el-input v-model="remediationForm.reason" maxlength="500" :disabled="remediationSubmitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="remediationSubmitting" @click="remediationVisible = false">取消</el-button>
        <el-button type="primary" :loading="remediationSubmitting" @click="submitRemediation">提交说明</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="adjudicationVisible" title="医生确认" width="540px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-warn">确认会记录医生身份、理由和时间；AI 检查无法确定的问题需要你作出判断。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="问题">{{ adjudicationTarget?.message || '—' }}</el-form-item>
        <el-form-item label="确认结果（必填）" required>
          <el-select v-model="adjudicationForm.decision" style="width: 100%" :disabled="adjudicationSubmitting">
            <el-option v-for="item in adjudicationDecisions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="adjudicationForm.decision === 'WAIVE'" label="暂不修改到期时间（必填，必须是未来时间）" required>
          <el-date-picker
            v-model="adjudicationForm.waiverExpiresAt"
            type="datetime"
            placeholder="选择未来的到期时间"
            style="width: 100%"
            :disabled="adjudicationSubmitting"
          />
        </el-form-item>
        <el-form-item label="确认理由（必填，最多 1000 字）" required>
          <el-input v-model="adjudicationForm.reason" type="textarea" :rows="3" maxlength="1000" show-word-limit :disabled="adjudicationSubmitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="adjudicationSubmitting" @click="adjudicationVisible = false">取消</el-button>
        <el-button type="primary" :loading="adjudicationSubmitting" @click="submitAdjudication">提交确认</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { adjudicateDefect, submitDefectRemediation } from '@/api/caseAssistant'
import {
  ADJUDICATION_DECISIONS,
  ADJUDICATION_DECISION_LABELS,
  DEFECT_SEVERITY_LABELS,
  DEFECT_SEVERITY_TONES,
  DEFECT_SOURCE_LABELS,
  DEFECT_STATUS_LABELS,
  DEFECT_STATUS_TONES,
  DEFECT_TERMINAL_STATUSES,
  formatDateTime,
  labelOf,
  prettyJsonText,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  defects: { type: Array, default: () => [] },
  currentVersionId: { type: String, default: '' },
  archived: { type: Boolean, default: false }
})
const emit = defineEmits(['updated'])

const remediationVisible = ref(false)
const remediationTarget = ref(null)
const remediationForm = reactive({ evidence: '', reason: '' })

const adjudicationVisible = ref(false)
const adjudicationTarget = ref(null)
const adjudicationForm = reactive({ decision: 'CONFIRM', reason: '', waiverExpiresAt: null })

const remediationSubmitting = ref(false)
const adjudicationSubmitting = ref(false)

// 只有已提交修改说明的 AI 问题才能选择“标记已解决”，其余选项用于确认问题是否成立或暂不修改。
const adjudicationDecisions = computed(() =>
  ADJUDICATION_DECISIONS.filter(
    (item) => item.value !== 'RESOLVE' || adjudicationTarget.value?.status === 'REMEDIATION_SUBMITTED'
  )
)

function isTerminal(status) {
  return DEFECT_TERMINAL_STATUSES.includes(status)
}

function isOldVersion(defect) {
  return Boolean(props.currentVersionId && defect.document_version_id && defect.document_version_id !== props.currentVersionId)
}

function openRemediation(defect) {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能提交修改说明')
    return
  }
  remediationTarget.value = defect
  remediationForm.evidence = ''
  remediationForm.reason = ''
  remediationVisible.value = true
}

async function submitRemediation() {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能提交修改说明')
    return
  }
  if (remediationSubmitting.value || !remediationTarget.value) return
  if (!remediationForm.evidence.trim()) {
    ElMessage.warning('请填写修改说明 / 依据')
    return
  }
  if (!remediationForm.reason.trim()) {
    ElMessage.warning('请填写原因')
    return
  }
  remediationSubmitting.value = true
  try {
    await submitDefectRemediation(remediationTarget.value.defect_id, {
      evidence: remediationForm.evidence.trim(),
      reason: remediationForm.reason.trim()
    })
    ElMessage.success('修改说明已提交')
    remediationVisible.value = false
    emit('updated')
  } catch (failure) {
    ElMessage.error(failure?.message || '提交修改说明失败')
  } finally {
    remediationSubmitting.value = false
  }
}

function openAdjudication(defect) {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能提交医生确认')
    return
  }
  adjudicationTarget.value = defect
  adjudicationForm.decision = 'CONFIRM'
  adjudicationForm.reason = ''
  adjudicationForm.waiverExpiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000)
  adjudicationVisible.value = true
}

async function submitAdjudication() {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，问题只读，不能提交医生确认')
    return
  }
  if (adjudicationSubmitting.value || !adjudicationTarget.value) return
  if (!adjudicationForm.reason.trim()) {
    ElMessage.warning('请填写确认理由')
    return
  }
  let waiverMs
  if (adjudicationForm.decision === 'WAIVE') {
    waiverMs = toEpochMs(adjudicationForm.waiverExpiresAt)
    if (!waiverMs) {
      ElMessage.warning('请选择暂不修改到期时间')
      return
    }
    if (waiverMs <= Date.now()) {
      ElMessage.warning('暂不修改到期时间必须是未来时间')
      return
    }
  }
  adjudicationSubmitting.value = true
  try {
    await adjudicateDefect(adjudicationTarget.value.defect_id, {
      decision: adjudicationForm.decision,
      reason: adjudicationForm.reason.trim(),
      waiver_expires_at_ms: waiverMs
    })
    ElMessage.success('医生确认已提交')
    adjudicationVisible.value = false
    emit('updated')
  } catch (failure) {
    ElMessage.error(failure?.message || '提交医生确认失败')
  } finally {
    adjudicationSubmitting.value = false
  }
}
</script>

<style scoped>
.defect-item { margin-bottom: 12px; padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.defect-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.defect-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.defect-message { margin-bottom: 4px; color: #242724; font-size: 14px; font-weight: 600; line-height: 1.6; }
.defect-meta { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-top: 6px; color: #68716b; font-size: 12px; line-height: 1.6; }
.defect-evidence { margin-top: 6px; color: #68716b; font-size: 12px; }
.defect-evidence pre { margin: 6px 0 0; padding: 8px; max-height: 180px; overflow: auto; border: 1px solid #e1e7e2; background: #f8f9f8; white-space: pre-wrap; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
