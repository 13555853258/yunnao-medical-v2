<template>
  <div>
    <div class="ca-hint">
      出入量由服务端按北京时间自然日汇总入量（INTAKE）与出量（OUTPUT）观察记录；早期预警评分仅使用近 24 小时生命体征，
      高风险时服务端会自动生成升级护理任务，医生端不能手工伪造评分。
    </div>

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
            {{ labelOf(RISK_LEVEL_LABELS, ews.risk_level) }}
          </el-tag>
          <span v-if="ews.task_id" class="ca-warn-text">
            已自动生成升级护理任务 <span class="ca-mono">{{ ews.task_id }}</span>
          </span>
        </div>
        <div v-if="ewsRows.length" class="ca-kv-grid" style="margin-top: 8px">
          <div v-for="item in ewsRows" :key="item.key" class="ca-kv">
            <span class="ca-kv-label">{{ item.key }}</span>
            <div class="ca-kv-value">{{ item.value }}</div>
          </div>
        </div>
        <div v-else class="ca-meta" style="margin-top: 8px">
          近 24 小时生命体征数据不完整或均为正常范围，未产生异常评分项。
        </div>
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
  labelOf,
  parseJsonObject
} from '@/utils/caseAssistant'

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

const ewsRows = computed(() => {
  const components = parseJsonObject(ews.value?.components_json, {})
  return Object.entries(components).map(([key, value]) => ({
    key,
    value: typeof value === 'object' ? JSON.stringify(value) : String(value)
  }))
})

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
    fluidError.value = failure?.message || '查询出入量失败'
    return null
  } finally {
    if (seq === fluidSeq) fluidLoading.value = false
  }
}

async function calculateEws() {
  if (ewsLoading.value) return
  if (isClosed.value) {
    ElMessage.warning('住院周期已关闭，不能计算早期预警评分')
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
      ElMessage.warning(`早期预警评分 ${data.total_score} 分，风险等级：${labelOf(RISK_LEVEL_LABELS, data.risk_level)}`)
    } else {
      ElMessage.success('早期预警评分已计算')
    }
  } catch (failure) {
    ElMessage.error(failure?.message || '计算早期预警评分失败')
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
@media (max-width: 720px) {
  .obs-summary { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
