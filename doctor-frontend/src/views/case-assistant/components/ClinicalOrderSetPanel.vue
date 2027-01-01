<template>
  <div>
    <div v-if="isClosed" class="ca-warn">住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter.status) }}），不能展开新套餐。</div>
    <div class="ca-toolbar">
      <el-button type="primary" :disabled="isClosed" @click="templateVisible = true">创建医嘱套餐模板</el-button>
      <el-button :disabled="isClosed" @click="openApply('')">展开医嘱套餐</el-button>
      <el-button :loading="appliedLoading" @click="loadApplied">刷新</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="医嘱套餐说明" :text="ORDER_SET_GUIDE_TEXT" />
    </div>

    <div class="ca-section-title">本会话已创建的模板（{{ templates.length }}）</div>
    <el-table :data="templates" empty-text="本会话尚未创建模板；可点击「展开医嘱套餐」直接输入已有模板编号">
      <el-table-column label="套餐名称" min-width="220">
        <template #default="{ row }">{{ dataOf(row).name || '医嘱套餐' }}</template>
      </el-table-column>
      <el-table-column label="模板编号" min-width="200">
        <template #default="{ row }"><span class="ca-mono">{{ row.record_id }}</span></template>
      </el-table-column>
      <el-table-column label="条目数 / 状态" min-width="190">
        <template #default="{ row }">
          {{ itemCountOf(row) }} 条 ·
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div v-if="hasClinicalRequestItems(row)" class="ca-warn-text" role="alert" style="margin-top: 4px">
            含临床申请条目，禁止展开
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" fixed="right">
        <template #default="{ row }">
          <el-button size="small" type="primary" link :disabled="isClosed" @click="openApply(row.record_id)">用于本次展开</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="ca-section-title">本次住院已展开的套餐（{{ applied.length }}）</div>
    <div v-if="appliedError" class="ca-error" role="alert">{{ appliedError }}</div>
    <el-table v-loading="appliedLoading" :data="applied" empty-text="暂无已展开的医嘱套餐">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="sp-detail">
            <div class="ca-meta">展开时间 {{ formatDateTime(row.effective_at_ms) }}</div>
            <details class="ca-tech-details">
              <summary>技术信息（仅供核对）</summary>
              <div class="ca-meta" style="margin-top: 6px">
                套餐记录编号 <span class="ca-mono">{{ row.record_id }}</span> ·
                模板编号 <span class="ca-mono">{{ row.source_id || '—' }}</span>
              </div>
              <pre class="sp-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="套餐名称 / 模板编号" min-width="240">
        <template #default="{ row }">
          <strong>{{ dataOf(row).name || '医嘱套餐' }}</strong>
          <div class="ca-meta">模板编号 <span class="ca-mono">{{ row.source_id || '—' }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 版本" min-width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">{{ itemCountOf(row) }} 条 · v{{ row.version }}</div>
        </template>
      </el-table-column>
      <el-table-column label="生效时间" min-width="150">
        <template #default="{ row }">{{ formatDateTime(row.effective_at_ms) }}</template>
      </el-table-column>
    </el-table>

    <div v-if="lastApplied.length > 0" class="ca-hint" style="margin-top: 12px">
      最近一次展开返回 {{ lastApplied.length }} 条记录：
      <span v-for="item in lastApplied" :key="item.record_id" class="ca-chip" style="margin-right: 4px">
        {{ labelOf(INPATIENT_RECORD_TYPE_LABELS, item.resource_type) }}
      </span>
      <details class="ca-tech-details">
        <summary>技术信息（仅供核对）</summary>
        <div class="ca-meta" style="margin-top: 4px">
          记录编号：
          <span v-for="item in lastApplied" :key="item.record_id" class="ca-mono" style="margin-right: 6px">{{ item.business_no || item.record_id }}</span>
        </div>
      </details>
    </div>

    <el-dialog v-model="applyVisible" title="展开医嘱套餐" width="600px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="展开医嘱套餐说明" text="展开会按模板内容一次创建套餐及全部医嘱条目，请确认模板已发布且适用于当前住院记录。" />
      </div>
      <div v-if="applyError" class="ca-dialog-error" role="alert">{{ applyError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitApply">
        <el-form-item label="模板编号（必填）" required>
          <el-input v-model="applyForm.template_record_id" maxlength="64" placeholder="请输入模板编号" :disabled="applying" />
        </el-form-item>
        <div v-if="matchedTemplate" class="ca-meta">
          已匹配本会话模板：{{ dataOf(matchedTemplate).name }}（{{ itemCountOf(matchedTemplate) }} 条）
        </div>
        <div v-if="matchedTemplate && hasClinicalRequestItems(matchedTemplate)" class="ca-dialog-error" role="alert">
          该模板包含临床申请条目，展开后无法继续推进并会阻断出院；请改用临床记录页签单独创建申请，或重新发布仅含医嘱的模板。
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="applying" @click="applyVisible = false">取消</el-button>
        <el-button type="primary" :loading="applying" @click="submitApply">确认展开</el-button>
      </template>
    </el-dialog>

    <ClinicalOrderSetTemplateDialog v-model="templateVisible" @created="onTemplateCreated" />
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { applyDoctorOrderSet } from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  INPATIENT_RECORD_TYPE_LABELS,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordDataOf
} from '@/utils/caseAssistant'
import { useSpecialtyRecords } from '../useSpecialtyRecords'
import CaHelpTip from './CaHelpTip.vue'
import ClinicalOrderSetTemplateDialog from './ClinicalOrderSetTemplateDialog.vue'

const ORDER_SET_GUIDE_TEXT = '选择或填写已发布模板编号后应用到当前住院；模板发布后即可使用，本页会记住本次会话新建的模板。医嘱套餐仅支持医嘱、药品医嘱条目，展开时会一次生成套餐及全部子项。含检验/影像申请条目的旧模板无法继续推进并会阻断出院，请勿使用；请改用临床记录页签单独创建申请，或重新发布仅含医嘱的模板。'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const {
  records: applied, loading: appliedLoading, error: appliedError, load: loadApplied
} = useSpecialtyRecords({
  encounter: props.encounter,
  resourceType: 'ORDER_SET',
  predicate: (record) => record.source_type === 'ORDER_SET_TEMPLATE'
})

const templates = ref([])
const templateVisible = ref(false)
const applyVisible = ref(false)
const applying = ref(false)
const applyError = ref('')
const lastApplied = ref([])
const applyForm = reactive({ template_record_id: '' })

function dataOf(row) {
  return recordDataOf(row)
}

function itemCountOf(row) {
  const items = dataOf(row).items
  return Array.isArray(items) ? items.length : 0
}

function hasClinicalRequestItems(row) {
  const items = dataOf(row).items
  return Array.isArray(items) && items.some(
    (item) => String(item?.resource_type || '').trim().toUpperCase() === 'CLINICAL_REQUEST'
  )
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

const matchedTemplate = computed(() => templates.value.find(
  (item) => item.record_id === applyForm.template_record_id.trim()
) || null)

function onTemplateCreated(template) {
  if (template?.record_id && !templates.value.some((item) => item.record_id === template.record_id)) {
    templates.value.unshift(template)
  }
}

function openApply(templateId) {
  applyForm.template_record_id = templateId || ''
  applyError.value = ''
  applyVisible.value = true
}

async function submitApply() {
  if (applying.value) return null
  applyError.value = ''
  const templateId = applyForm.template_record_id.trim()
  if (!templateId) {
    applyError.value = '请填写医嘱套餐模板编号'
    return null
  }
  if (matchedTemplate.value && hasClinicalRequestItems(matchedTemplate.value)) {
    applyError.value = '该模板包含临床申请条目，展开后无法继续推进并会阻断出院；请改用临床记录页签单独创建申请，或重新发布仅含医嘱的模板'
    return null
  }
  applying.value = true
  try {
    const result = await applyDoctorOrderSet({
      encounter_no: props.encounter.encounter_no,
      template_record_id: templateId
    })
    const records = Array.isArray(result?.records) ? result.records : []
    lastApplied.value = records
    applyVisible.value = false
    ElMessage.success(`已展开医嘱套餐，共 ${records.length} 条记录`)
    await loadApplied()
    return records
  } catch (failure) {
    if (failure?.code === 40901) {
      applyError.value = '请求编号已被其他展开操作使用或数据冲突，已刷新列表；请核对后重试。'
      await loadApplied()
    } else {
      applyError.value = failure?.message || '展开医嘱套餐失败'
    }
    return null
  } finally {
    applying.value = false
  }
}

onMounted(loadApplied)
</script>

<style scoped>
.sp-detail { padding: 8px 16px 10px; }
.sp-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 8px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
</style>
