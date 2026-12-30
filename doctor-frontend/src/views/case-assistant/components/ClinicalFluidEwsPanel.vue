<template>
  <div>
    <div class="ca-toolbar">
      <span class="ca-toolbar-label">出入量时间范围</span>
      <el-date-picker
        v-model="fluidRange"
        type="datetimerange"
        range-separator="至"
        start-placeholder="起始时间"
        end-placeholder="结束时间"
        style="width: 360px"
      />
      <el-button type="primary" plain :loading="fluidLoading" @click="loadFluid">汇总出入量</el-button>
      <el-button type="primary" :loading="ewsLoading" :disabled="isClosed" @click="calculateEws">计算早期预警评分</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="出入量与早期预警说明" text="出入量按北京时间自然日汇总入量与出量记录；早期预警评分依据近 24 小时生命体征计算，高风险时会自动生成升级护理任务。" />
    </div>
    <div v-if="fluidError" class="ca-error" role="alert">{{ fluidError }}</div>

    <div v-if="fluid" class="obs-summary">
      <div class="obs-metric"><span>总入量</span><strong>{{ fluid.intake_ml }} ml</strong></div>
      <div class="obs-metric"><span>总出量</span><strong>{{ fluid.output_ml }} ml</strong></div>
      <div class="obs-metric"><span>净平衡</span><strong>{{ fluid.balance_ml }} ml</strong></div>
      <div class="obs-metric"><span>纳入记录</span><strong>{{ fluid.entry_count }} 条</strong></div>
    </div>

    <el-table v-if="fluid" :data="dailyRows" empty-text="所选时间范围内没有带数值的出入量记录">
      <el-table-column prop="date" label="日期（北京时间）" min-width="140" />
      <el-table-column label="入量" min-width="120">
        <template #default="{ row }">{{ row.intake_ml }} ml</template>
      </el-table-column>
      <el-table-column label="出量" min-width="120">
        <template #default="{ row }">{{ row.output_ml }} ml</template>
      </el-table-column>
      <el-table-column label="净平衡" min-width="120">
        <template #default="{ row }">{{ row.balance_ml }} ml</template>
      </el-table-column>
    </el-table>

    <template v-if="ews">
      <div class="ca-section-title">早期预警评分结果</div>
      <div class="obs-ews-card">
        <div class="obs-ews-head">
          <strong>总分 {{ ews.total_score }}</strong>
          <el-tag :type="RISK_LEVEL_TONES[ews.risk_level] || 'info'" effect="plain">
            {{ clinicalLabelOr(RISK_LEVEL_LABELS, ews.risk_level, '未分级') }}
          </el-tag>
          <span v-if="ews.task_id" class="ca-warn-text">已自动生成升级护理任务</span>
        </div>
        <div v-if="ewsRows.length" class="ca-kv-grid" style="margin-top: 8px">
          <div v-for="item in ewsRows" :key="item.key" class="ca-kv">
            <span class="ca-kv-label">{{ item.label }}</span>
            <div class="ca-kv-value">{{ item.value }}</div>
          </div>
        </div>
        <div v-else class="ca-meta" style="margin-top: 8px">
          近 24 小时生命体征数据不完整或均为正常范围，未产生异常评分项。
        </div>
        <details v-if="ews.task_id || ews.components_json" class="ca-tech-details">
          <summary>技术信息（仅供核对）</summary>
          <div v-if="ews.task_id" class="ca-meta">
            升级护理任务编号 <span class="ca-mono">{{ ews.task_id }}</span>
          </div>
          <pre v-if="ews.components_json" class="obs-json">{{ prettyJson(ews.components_json) }}</pre>
        </details>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  calculateDoctorEarlyWarningScore,
  getDoctorFluidBalance
} from '@/api/inpatient'
import {
  CLOSED_ENCOUNTER_STATUSES,
  RISK_LEVEL_LABELS,
  RISK_LEVEL_TONES,
  formatDateTime,
  parseJsonObject,
  prettyJsonText
} from '@/utils/caseAssistant'
import { clinicalErrorMessage, clinicalLabelOr, ewsComponentLabel } from '@/utils/clinicalLabels'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const defaultRange = () => [new Date(Date.now() - 24 * 60 * 60 * 1000), new Date()]
const fluidRange = ref(defaultRange())
const fluid = ref(null)
const fluidLoading = ref(false)
const fluidError = ref('')
const ews = ref(null)
const ewsLoading = ref(false)
const isClosed = computed(() => CLOSED_ENCOUNTER_STATUSES.includes(props.encounter?.status))

const dailyRows = computed(() => {
  const daily = parseJsonObject(fluid.value?.daily_json, {})
  return Object.keys(daily)
    .sort()
    .map((date) => ({
      date,
      intake_ml: daily[date]?.intake_ml ?? 0,
      output_ml: daily[date]?.output_ml ?? 0,
      balance_ml: daily[date]?.balance_ml ?? 0
    }))
})

function formatEwsComponent(value) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const parts = []
    if (value.value !== undefined && value.value !== null) parts.push(`数值 ${value.value}`)
    if (value.score !== undefined && value.score !== null) parts.push(`得分 ${value.score} 分`)
    if (value.measured_at_ms) parts.push(`测量时间 ${formatDateTime(value.measured_at_ms)}`)
    return parts.length ? parts.join(' · ') : '已记录'
  }
  if (value === undefined || value === null || value === '') return '—'
  return `得分 ${value} 分`
}

const ewsRows = computed(() => {
  const components = parseJsonObject(ews.value?.components_json, {})
  return Object.entries(components).map(([key, value]) => ({
    key,
    label: ewsComponentLabel(key),
    value: formatEwsComponent(value)
  }))
})

function prettyJson(raw) {
  return prettyJsonText(raw || '{}')
}

let fluidSeq = 0
async function loadFluid() {
  const seq = ++fluidSeq
  fluidError.value = ''
  const range = Array.isArray(fluidRange.value) ? fluidRange.value : []
  const from = range[0] instanceof Date ? range[0].getTime() : 0
  const to = range[1] instanceof Date ? range[1].getTime() : 0
  if (!from || !to) {
    fluidLoading.value = false
    fluidError.value = '请选择出入量汇总的开始和结束时间'
    return null
  }
  if (from > to) {
    fluidLoading.value = false
    fluidError.value = '开始时间不能晚于结束时间'
    return null
  }
  fluidLoading.value = true
  try {
    const data = await getDoctorFluidBalance({
      encounter_no: props.encounter.encounter_no,
      from_ms: from,
      to_ms: to
    })
    if (seq !== fluidSeq) return null
    fluid.value = data || null
    return data
  } catch (failure) {
    if (seq !== fluidSeq) return null
    fluid.value = null
    fluidError.value = clinicalErrorMessage(failure, '查询出入量失败')
    return null
  } finally {
    if (seq === fluidSeq) fluidLoading.value = false
  }
}

async function calculateEws() {
  if (ewsLoading.value) return
  if (isClosed.value) {
    ElMessage.warning('住院记录已关闭，不能计算早期预警评分')
    return
  }
  ewsLoading.value = true
  try {
    const data = await calculateDoctorEarlyWarningScore({
      encounter_no: props.encounter.encounter_no,
      at_ms: Date.now()
    })
    ews.value = data || null
    if (data?.total_score >= 5) {
      ElMessage.warning(`早期预警评分 ${data.total_score} 分，风险等级：${clinicalLabelOr(RISK_LEVEL_LABELS, data.risk_level, '未分级')}`)
    } else {
      ElMessage.success('早期预警评分已计算')
    }
  } catch (failure) {
    ElMessage.error(clinicalErrorMessage(failure, '计算早期预警评分失败'))
  } finally {
    ewsLoading.value = false
  }
}

onMounted(loadFluid)
</script>

<style scoped>
.obs-summary { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; margin-bottom: 12px; }
.obs-metric { padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.obs-metric span { display: block; color: #6b7a70; font-size: 12px; }
.obs-metric strong { display: block; margin-top: 4px; color: #1f3d2b; font-size: 20px; }
.obs-ews-card { padding: 12px 14px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.obs-ews-head { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.obs-json { margin: 8px 0 0; padding: 10px; overflow-x: auto; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 12px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.ca-tech-details { margin-top: 10px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
@media (max-width: 720px) {
  .obs-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
