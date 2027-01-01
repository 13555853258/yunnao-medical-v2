<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），用药重整只读。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="openCreate">创建用药重整</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <span class="ca-meta">仅展示本次住院的用药重整记录。</span>
      <CaHelpTip class="ca-help-toolbar-end" label="用药重整说明" :text="MED_RECON_GUIDE_TEXT" />
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>
    <el-table v-loading="loading" :data="records" empty-text="暂无用药重整记录">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">
              创建人工号 {{ dataOf(row).created_by || '—' }} · 更新 {{ formatDateTime(row.updated_at_ms) }}
            </div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                业务编号 <span class="ca-mono">{{ row.business_no }}</span>
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="重整原因 / 版本" min-width="200">
        <template #default="{ row }">
          <div class="ca-pre">{{ dataOf(row).reason || '—' }}</div>
          <div class="ca-meta">创建人工号 {{ dataOf(row).created_by || '—' }} · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="状态" min-width="120">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="核对药品" min-width="320">
        <template #default="{ row }">
          <div v-if="itemsOf(row).length === 0" class="ca-meta">—</div>
          <div v-for="(item, index) in itemsOf(row)" :key="index" class="ca-meta">
            {{ item.drug_name }}（{{ item.source }}）→ {{ decisionLabel(item.decision) }}
            · {{ item.continue ? '继续使用' : '不继续' }}<template v-if="item.notes"> · {{ item.notes }}</template>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="row.status === 'DRAFT'"
            size="small"
            type="primary"
            link
            :disabled="isClosed"
            @click="openConfirm(row)"
          >确认用药重整</el-button>
          <span v-else class="ca-meta">已确认，只读</span>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="createVisible" title="创建用药重整" width="820px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="创建用药重整说明" text="每条药品需填写药品名称、来源与处置决定，并明确是否继续使用；创建后为草稿状态，确认后生效。" />
      </div>
      <div v-if="createError" class="ca-dialog-error" role="alert">{{ createError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="重整原因（必填）" required>
          <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 入院用药重整" :disabled="creating" />
        </el-form-item>
        <div v-for="(item, index) in createForm.items" :key="index" class="mr-item">
          <div class="mr-item-head">
            <strong>第 {{ index + 1 }} 项药品</strong>
            <el-button v-if="createForm.items.length > 1" size="small" type="danger" link :disabled="creating" @click="removeItem(index)">删除该药品</el-button>
          </div>
          <div class="sp-grid">
            <el-form-item label="药品名称（必填）" required>
              <el-input v-model="item.drug_name" maxlength="256" placeholder="例如 阿司匹林肠溶片" :disabled="creating" />
            </el-form-item>
            <el-form-item label="来源（必填，如院外/门诊/既往住院）" required>
              <el-input v-model="item.source" maxlength="128" placeholder="例如 院外长期服用" :disabled="creating" />
            </el-form-item>
            <el-form-item label="处置决定（必填）" required>
              <el-select v-model="item.decision" filterable allow-create default-first-option style="width: 100%" :disabled="creating">
                <el-option v-for="(label, value) in DECISION_LABELS" :key="value" :label="label" :value="value" />
              </el-select>
            </el-form-item>
            <el-form-item label="备注（可选）">
              <el-input v-model="item.notes" maxlength="200" :disabled="creating" />
            </el-form-item>
            <el-form-item label="继续使用">
              <el-checkbox v-model="item.continue" :disabled="creating">继续使用该药</el-checkbox>
            </el-form-item>
          </div>
        </div>
        <el-button plain size="small" :disabled="creating" @click="addItem">添加药品</el-button>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">保存用药重整草稿</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="confirmVisible" title="确认用药重整" width="560px" :close-on-click-modal="false">
      <div v-if="confirmTarget" class="ca-dialog-tip">
        记录编号 <span class="ca-mono">{{ confirmTarget.record_id }}</span> ·
        共 {{ itemsOf(confirmTarget).length }} 项 · v{{ confirmTarget.version }}
      </div>
      <div v-if="confirmError" class="ca-dialog-error" role="alert">{{ confirmError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitConfirm">
        <el-form-item label="确认原因（必填）" required>
          <el-input v-model="confirmReason" type="textarea" :rows="2" maxlength="500" placeholder="例如 已与患者核对全部长期用药" :disabled="confirming" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="confirming" @click="confirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="confirming" @click="submitConfirm">确认重整</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  confirmDoctorMedicationReconciliation,
  createDoctorMedicationReconciliation
} from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf
} from '@/utils/caseAssistant'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'

const MED_RECON_GUIDE_TEXT = '用药重整先保存为草稿，逐项记录药品名称、来源、处置决定与是否继续使用；确认后保留完整核对明细。草稿与已确认记录均不可修改，如需调整请重新发起新的用药重整。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const DECISION_LABELS = {
  CONTINUE: '继续使用',
  STOP: '停用',
  ADJUST: '调整剂量',
  START: '新增使用'
}

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records, loading, error, load: loadRecords
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'MEDICATION_RECONCILIATION'
})

function dataOf(row) {
  return recordDataOf(row)
}

function itemsOf(row) {
  const items = dataOf(row).items
  return Array.isArray(items) ? items.filter((item) => item && typeof item === 'object') : []
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

function decisionLabel(value) {
  const raw = String(value ?? '').trim()
  if (DECISION_LABELS[raw]) return DECISION_LABELS[raw]
  return /[\u3400-\u9fff]/.test(raw) ? raw : '其他处置'
}

function blankItem() {
  return { drug_name: '', source: '', decision: 'CONTINUE', continue: true, notes: '' }
}

// ---------------------------------------------------------------------------
// 创建用药重整
// ---------------------------------------------------------------------------
const createVisible = ref(false)
const creating = ref(false)
const createError = ref('')
const createForm = reactive({ reason: '', items: [blankItem()] })

function openCreate() {
  createForm.reason = ''
  createForm.items = [blankItem()]
  createError.value = ''
  createVisible.value = true
}

function addItem() {
  createForm.items.push(blankItem())
}

function removeItem(index) {
  if (createForm.items.length <= 1) return
  createForm.items.splice(index, 1)
}

async function submitCreate() {
  if (creating.value) return null
  createError.value = ''
  if (!createForm.reason.trim()) {
    createError.value = '请填写重整原因'
    return null
  }
  if (createForm.items.length === 0) {
    createError.value = '至少需要一条核对药品'
    return null
  }
  const normalized = []
  for (let index = 0; index < createForm.items.length; index += 1) {
    const item = createForm.items[index]
    if (!item.drug_name.trim() || !item.source.trim() || !String(item.decision || '').trim()) {
      createError.value = `第 ${index + 1} 项药品必须填写药品名称、来源和处置决定`
      return null
    }
    const entry = {
      drug_name: item.drug_name.trim(),
      source: item.source.trim(),
      decision: String(item.decision).trim(),
      continue: Boolean(item.continue)
    }
    if (item.notes.trim()) entry.notes = item.notes.trim()
    normalized.push(entry)
  }
  creating.value = true
  try {
    await createDoctorMedicationReconciliation({
      encounter_no: props.encounter.encounter_no,
      items_json: JSON.stringify(normalized),
      reason: createForm.reason.trim()
    })
    createVisible.value = false
    ElMessage.success('已创建用药重整草稿')
    await loadRecords()
    return true
  } catch (failure) {
    createError.value = failure?.message || '创建用药重整失败'
    return null
  } finally {
    creating.value = false
  }
}

// ---------------------------------------------------------------------------
// 确认用药重整
// ---------------------------------------------------------------------------
const confirmVisible = ref(false)
const confirming = ref(false)
const confirmError = ref('')
const confirmTarget = ref(null)
const confirmReason = ref('')

function openConfirm(row) {
  confirmTarget.value = row
  confirmReason.value = ''
  confirmError.value = ''
  confirmVisible.value = true
}

async function submitConfirm() {
  if (confirming.value || !confirmTarget.value) return null
  confirmError.value = ''
  if (!confirmReason.value.trim()) {
    confirmError.value = '请填写确认原因'
    return null
  }
  confirming.value = true
  try {
    await confirmDoctorMedicationReconciliation(confirmTarget.value.record_id, {
      expected_version: confirmTarget.value.version,
      reason: confirmReason.value.trim()
    })
    confirmVisible.value = false
    ElMessage.success('已确认用药重整')
    await loadRecords()
    return true
  } catch (failure) {
    if (failure?.code === 40901) {
      confirmError.value = '用药重整版本已变化，已刷新列表；请关闭后重新核对。'
      await loadRecords()
    } else {
      confirmError.value = failure?.message || '确认用药重整失败'
    }
    return null
  } finally {
    confirming.value = false
  }
}

onMounted(loadRecords)
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
.sp-detail { padding: 8px 16px 10px; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
.mr-item { margin-bottom: 14px; padding: 10px 12px 2px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.mr-item-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; color: #34443a; font-size: 13px; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
