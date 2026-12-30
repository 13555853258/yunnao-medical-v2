<template>
  <div>
    <div v-if="isClosed" class="ca-warn">
      住院记录已关闭（{{ labelOf(ENCOUNTER_STATUS_LABELS, encounter?.status) }}），临床记录只读，不能新建记录或执行操作。
    </div>
    <div class="ca-toolbar">
      <el-select v-model="createOption" style="width: 160px" :disabled="creating">
        <el-option
          v-for="item in createTypes"
          :key="item"
          :label="INPATIENT_RECORD_TYPE_LABELS[item]"
          :value="item"
        />
      </el-select>
      <el-button type="primary" :disabled="creating || isClosed" @click="openCreate(createOption)">新建记录</el-button>
      <el-select v-model="resourceFilter" clearable placeholder="全部记录类型" style="width: 170px" @change="search">
        <el-option
          v-for="item in resourceFilters"
          :key="item"
          :label="INPATIENT_RECORD_TYPE_LABELS[item] || '其他类型'"
          :value="item"
        />
      </el-select>
      <el-select v-model="statusFilter" clearable filterable placeholder="全部状态" style="width: 170px" @change="search">
        <el-option
          v-for="item in statusFilters"
          :key="item"
          :label="INPATIENT_RECORD_STATUS_LABELS[item] || '其他状态'"
          :value="item"
        />
      </el-select>
      <el-button type="primary" plain :loading="loading" @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <el-button :loading="loading" @click="loadRecords">刷新</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="临床记录说明" :text="RECORDS_GUIDE_TEXT" />
    </div>

    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <el-table v-loading="loading" :data="records" empty-text="暂无住院临床记录">
      <el-table-column type="expand">
        <template #default="{ row }">
          <div class="rec-detail">
            <div class="ca-meta">
              {{ labelOf(INPATIENT_RECORD_TYPE_LABELS, row.resource_type) }} ·
              业务编号 <span class="ca-mono">{{ row.business_no }}</span> ·
              记录编号 <span class="ca-mono">{{ row.record_id }}</span>
            </div>
            <details class="ca-tech-details">
              <summary>查看记录详情</summary>
              <pre class="rec-json">{{ prettyJson(row.data_json) }}</pre>
            </details>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="类型 / 编号" min-width="200">
        <template #default="{ row }">
          <div>{{ labelOf(INPATIENT_RECORD_TYPE_LABELS, row.resource_type) }}</div>
          <div class="ca-meta">编号 <span class="ca-mono">{{ row.business_no }}</span></div>
        </template>
      </el-table-column>
      <el-table-column label="状态 / 优先级" min-width="130">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="INPATIENT_RECORD_STATUS_TONES[row.status] || 'info'">
            {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, row.status) }}
          </el-tag>
          <div class="ca-meta" style="margin-top: 4px">
            {{ labelOf(PRIORITY_LABELS, row.priority) }} · v{{ row.version }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="摘要 / 数据" min-width="240">
        <template #default="{ row }">
          <div class="ca-pre">{{ summary(row) }}</div>
          <div class="ca-meta">生效时间 {{ formatDateTime(row.effective_at_ms) }} · 更新时间 {{ formatDateTime(row.updated_at_ms) }}</div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="135" fixed="right">
        <template #default="{ row }">
          <el-button
            v-if="actionsOf(row).length > 0"
            size="small"
            type="primary"
            link
            :disabled="isClosed"
            @click="openTransition(row)"
          >执行操作</el-button>
          <span v-else class="ca-meta">当前无可用操作</span>
        </template>
      </el-table-column>
    </el-table>
    <CaPager v-model:page="page" v-model:limit="limit" :count="records.length" :loading="loading" may-have-more />

    <ClinicalRecordCreateDialog
      v-model="createVisible"
      :type="createType"
      :form="createForm"
      :creating="creating"
      :error="createError"
      :exam-catalog="examCatalog"
      :exam-catalog-loading="examCatalogLoading"
      :exam-catalog-error="examCatalogError"
      @update:type="openCreate($event)"
      @exam-item-change="onExamItemChange"
      @retry-catalog="loadExamCatalog"
      @submit="submitCreate"
    />

    <el-dialog v-model="transitionVisible" title="处理临床记录" width="620px" :close-on-click-modal="false">
      <div v-if="transitionTarget" class="ca-dialog-tip">
        {{ labelOf(INPATIENT_RECORD_TYPE_LABELS, transitionTarget.resource_type) }} ·
        编号 <span class="ca-mono">{{ transitionTarget.business_no }}</span> ·
        当前状态 {{ labelOf(INPATIENT_RECORD_STATUS_LABELS, transitionTarget.status) }} · 第 {{ transitionTarget.version }} 版
      </div>
      <div v-if="transitionError" class="ca-dialog-error" role="alert">{{ transitionError }}</div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitTransition">
        <div class="rec-grid">
          <el-form-item label="目标操作（必填）" required>
            <el-select v-model="transitionForm.action" style="width: 100%" :disabled="transitioning" @change="onTransitionActionChange">
              <el-option
                v-for="action in actionsOf(transitionTarget)"
                :key="action"
                :label="INPATIENT_RECORD_TRANSITION_LABELS[action] || '其他操作'"
                :value="action"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="生效时间（可选，默认当前时间）">
            <el-date-picker v-model="transitionForm.effective_at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="transitioning" />
          </el-form-item>
          <el-form-item
            :label="actionNeedsSecondary(transitionTarget, transitionForm.action) ? '第二执行者医生工号（必填）' : '第二执行者医生工号（双人核对时必填）'"
            :required="actionNeedsSecondary(transitionTarget, transitionForm.action)"
          >
            <el-input v-model="transitionForm.secondary_actor_id" maxlength="64" placeholder="例如 DOC_002" :disabled="transitioning" />
          </el-form-item>
          <el-form-item label="操作原因（必填）" required>
            <el-input v-model="transitionForm.reason" maxlength="500" placeholder="例如 已核对患者身份，开始执行" :disabled="transitioning" />
          </el-form-item>
          <el-form-item v-if="showDispositionInput" :label="dispositionLabel" required class="rec-grid-full">
            <el-input
              v-model="transitionForm.disposition"
              type="textarea"
              :rows="2"
              maxlength="500"
              :placeholder="dispositionPlaceholder"
              :disabled="transitioning"
            />
            <div class="ca-meta" style="margin-top: 4px">
              处置结果会写入记录的 disposition 字段；关闭危急值/安全事件或废弃输血制品时必填。
            </div>
          </el-form-item>
          <el-form-item v-if="transitionForm.action === 'DISCARD'" label="退回 / 废弃血量（ml，必填）" required>
            <el-input-number
              v-model="transitionForm.wasted_volume_ml"
              :min="0"
              :step="10"
              :disabled="transitioning"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="其他补充说明数据（选填，高级 JSON）" class="rec-grid-full">
            <el-input v-model="transitionForm.data_json" type="textarea" :rows="4" placeholder='例如 {"reviewer_id":"DOC_001","reviewed_at_ms":1700000000000,"review_result":"同意"}；留空表示不追加数据' :disabled="transitioning" />
            <div class="ca-meta" style="margin-top: 4px">通常无需填写；如需填写，请按模板提供 JSON 对象。</div>
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button :disabled="transitioning" @click="transitionVisible = false">取消</el-button>
        <el-button type="primary" :loading="transitioning" @click="submitTransition">确认执行</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import {
  CLOSED_ENCOUNTER_STATUSES,
  ENCOUNTER_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_LABELS,
  INPATIENT_RECORD_STATUS_TONES,
  INPATIENT_RECORD_TRANSITION_LABELS,
  INPATIENT_RECORD_TYPE_LABELS,
  PRIORITY_LABELS,
  formatDateTime,
  labelOf,
  prettyJsonText,
  recordActionOptions
} from '@/utils/caseAssistant'
import { CLINICAL_RECORD_STATUS_FILTERS } from '@/utils/encounterLabels'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'
import ClinicalRecordCreateDialog from './ClinicalRecordCreateDialog.vue'

const RECORDS_GUIDE_TEXT = '医嘱、药品医嘱、通用临床申请（仅检验/影像）、知情同意与患者确认项由医生在此创建和推进；会诊、手术、输血由专科面板专用入口维护，出院申请见专用出院弹窗，费用与结算不在此入口维护。如记录已被他人更新，系统会提示刷新后重试，不会覆盖他人修改。'
import {
  CLINICAL_CREATE_TYPES,
  CLINICAL_RESOURCE_FILTERS,
  SAFETY_RECORD_TYPES,
  useClinicalRecords
} from '../useClinicalRecords'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const createTypes = CLINICAL_CREATE_TYPES
const resourceFilters = CLINICAL_RESOURCE_FILTERS
const statusFilters = CLINICAL_RECORD_STATUS_FILTERS
const createOption = ref('ORDER')
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))
const showDispositionInput = computed(
  () =>
    transitionForm.action === 'DISCARD' ||
    (transitionForm.action === 'CLOSE' &&
      Boolean(transitionTarget.value) &&
      SAFETY_RECORD_TYPES.includes(transitionTarget.value.resource_type))
)
const dispositionLabel = computed(() =>
  transitionForm.action === 'DISCARD' ? '处置说明（废弃 / 退回原因，必填）' : '处置说明（必填）'
)
const dispositionPlaceholder = computed(() =>
  transitionForm.action === 'DISCARD'
    ? '例如 血袋破损，已按规范退回血库并记录'
    : '例如 复查血钾 4.2 mmol/L，已解除警报并完成交班'
)

const {
  records,
  loading,
  error,
  resourceFilter,
  statusFilter,
  page,
  limit,
  loadRecords,
  search,
  resetFilters,
  createVisible,
  creating,
  createError,
  createType,
  createForm,
  examCatalog,
  examCatalogLoading,
  examCatalogError,
  loadExamCatalog,
  onExamItemChange,
  openCreate,
  submitCreate,
  transitionVisible,
  transitioning,
  transitionError,
  transitionTarget,
  transitionForm,
  openTransition,
  onTransitionActionChange,
  actionNeedsSecondary,
  submitTransition,
  summary
} = useClinicalRecords({ encounter: () => props.encounter })

onMounted(loadRecords)

function actionsOf(record) {
  return recordActionOptions(record)
}

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}
</script>

<style scoped>
.rec-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.rec-grid-full { grid-column: 1 / -1; }
.rec-detail { padding: 8px 16px 10px; }
.rec-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 640px) {
  .rec-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
