<template>
  <div>
    <div class="ca-hint">
      规则类阻断缺陷不能通过“提交整改证据”直接关闭，请修正文书并重新质控。AI 语义缺陷需由医生裁决并记录理由，AI 质控失败不得视为通过。
    </div>
    <div v-if="defects.length === 0" class="ca-empty">暂无质控缺陷</div>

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
          <el-tag v-if="defect.blocking" size="small" type="danger" effect="dark">阻断</el-tag>
          <span v-if="isOldVersion(defect)" class="ca-chip">属于旧版本，需重新质控</span>
        </div>
        <div class="ca-inline-actions">
          <template v-if="!isTerminal(defect.status)">
            <span v-if="archived" class="ca-meta">病案已归档，缺陷只读</span>
            <template v-else>
              <el-button size="small" plain @click="openRemediation(defect)">提交整改证据</el-button>
              <el-button
                v-if="defect.source === 'AI'"
                size="small"
                type="primary"
                plain
                @click="openAdjudication(defect)"
              >医生裁决</el-button>
              <span v-else class="ca-meta">确定性规则缺陷：修正文书后重新质控</span>
            </template>
          </template>
          <span v-else class="ca-meta">已关闭</span>
        </div>
      </div>

      <div class="defect-message">{{ defect.message || '（无描述）' }}</div>
      <div v-if="defect.suggestion" class="ca-meta">建议：{{ defect.suggestion }}</div>

      <div class="defect-meta">
        <span>规则编号 <span class="ca-mono">{{ defect.rule_code || '—' }}</span><template v-if="defect.rule_version"> 第 {{ defect.rule_version }} 版</template></span>
        <span v-if="defect.location">位置：{{ defect.location }}</span>
        <span>缺陷编号 <span class="ca-mono">{{ defect.defect_id }}</span></span>
        <span v-if="defect.document_id">文书编号 <span class="ca-mono">{{ defect.document_id }}</span></span>
        <span v-if="defect.due_at_ms">期限：{{ formatDateTime(defect.due_at_ms) }}</span>
        <span>创建：{{ formatDateTime(defect.created_at_ms) }}</span>
        <span v-if="defect.closed_at_ms">关闭：{{ formatDateTime(defect.closed_at_ms) }}</span>
      </div>

      <div v-if="defect.doctor_decision || defect.doctor_reason" class="ca-meta">
        医生裁决：{{ defect.doctor_decision ? labelOf(ADJUDICATION_DECISION_LABELS, defect.doctor_decision) : '—' }}
        <template v-if="defect.doctor_reason">（{{ defect.doctor_reason }}）</template>
        <template v-if="defect.waiver_expires_at_ms">，豁免至 {{ formatDateTime(defect.waiver_expires_at_ms) }}</template>
      </div>
      <div v-if="defect.closure_evidence" class="ca-meta">关闭证据 / 整改证据：{{ defect.closure_evidence }}</div>

      <details v-if="defect.evidence_json" class="defect-evidence ca-tech-details">
        <summary>查看证据详情</summary>
        <pre class="ca-mono">{{ prettyJsonText(defect.evidence_json) }}</pre>
      </details>
    </div>

    <el-dialog v-model="remediationVisible" title="提交缺陷整改证据" width="520px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-tip">提交整改说明或证据后，由医生裁决确认。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="缺陷">{{ remediationTarget?.message || '—' }}</el-form-item>
        <el-form-item label="整改证据（必填，最多 2000 字）" required>
          <el-input v-model="remediationForm.evidence" type="textarea" :rows="3" maxlength="2000" show-word-limit :disabled="remediationSubmitting" />
        </el-form-item>
        <el-form-item label="原因（必填）" required>
          <el-input v-model="remediationForm.reason" maxlength="500" :disabled="remediationSubmitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="remediationSubmitting" @click="remediationVisible = false">取消</el-button>
        <el-button type="primary" :loading="remediationSubmitting" @click="submitRemediation">提交证据</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="adjudicationVisible" title="医生裁决" width="540px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-warn">裁决将记录医生身份、理由与当前时间；AI 无法确定的缺陷需由医生作出决定。</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="缺陷">{{ adjudicationTarget?.message || '—' }}</el-form-item>
        <el-form-item label="裁决决定（必填）" required>
          <el-select v-model="adjudicationForm.decision" style="width: 100%" :disabled="adjudicationSubmitting">
            <el-option v-for="item in adjudicationDecisions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item v-if="adjudicationForm.decision === 'WAIVE'" label="豁免到期时间（必填，必须是未来时间）" required>
          <el-date-picker
            v-model="adjudicationForm.waiverExpiresAt"
            type="datetime"
            placeholder="选择未来的到期时间"
            style="width: 100%"
            :disabled="adjudicationSubmitting"
          />
        </el-form-item>
        <el-form-item label="裁决理由（必填，最多 1000 字）" required>
          <el-input v-model="adjudicationForm.reason" type="textarea" :rows="3" maxlength="1000" show-word-limit :disabled="adjudicationSubmitting" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="adjudicationSubmitting" @click="adjudicationVisible = false">取消</el-button>
        <el-button type="primary" :loading="adjudicationSubmitting" @click="submitAdjudication">提交裁决</el-button>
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

// 只有已提交整改证据的 AI 缺陷才能选择“标记已解决”，其余选项用于裁决缺陷是否成立或豁免。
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
    ElMessage.warning('住院病案已归档，质控缺陷只读，不能提交整改证据')
    return
  }
  remediationTarget.value = defect
  remediationForm.evidence = ''
  remediationForm.reason = ''
  remediationVisible.value = true
}

async function submitRemediation() {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，质控缺陷只读，不能提交整改证据')
    return
  }
  if (remediationSubmitting.value || !remediationTarget.value) return
  if (!remediationForm.evidence.trim()) {
    ElMessage.warning('请填写整改证据')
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
    ElMessage.success('整改证据已提交')
    remediationVisible.value = false
    emit('updated')
  } catch (failure) {
    ElMessage.error(failure?.message || '提交整改证据失败')
  } finally {
    remediationSubmitting.value = false
  }
}

function openAdjudication(defect) {
  if (props.archived) {
    ElMessage.warning('住院病案已归档，质控缺陷只读，不能提交医生裁决')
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
    ElMessage.warning('住院病案已归档，质控缺陷只读，不能提交医生裁决')
    return
  }
  if (adjudicationSubmitting.value || !adjudicationTarget.value) return
  if (!adjudicationForm.reason.trim()) {
    ElMessage.warning('请填写裁决理由')
    return
  }
  let waiverMs
  if (adjudicationForm.decision === 'WAIVE') {
    waiverMs = toEpochMs(adjudicationForm.waiverExpiresAt)
    if (!waiverMs) {
      ElMessage.warning('请选择豁免到期时间')
      return
    }
    if (waiverMs <= Date.now()) {
      ElMessage.warning('豁免到期时间必须是未来时间')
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
    ElMessage.success('医生裁决已提交')
    adjudicationVisible.value = false
    emit('updated')
  } catch (failure) {
    ElMessage.error(failure?.message || '提交医生裁决失败')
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
