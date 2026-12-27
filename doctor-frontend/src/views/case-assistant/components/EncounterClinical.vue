<template>
  <div>
    <div class="ca-hint">
      住院临床工作台覆盖医嘱/申请、专科流程（会诊、MDT、手术、输血、抢救）、观察体征、出入量与早期预警、临床结果、约束管路、护理计划与健康宣教以及护理等级/主管医生交接/终末离院。
      所有状态转换、双人核对与终末流程均由服务端门禁控制；医生端不提供绕过执行。
    </div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="临床记录与医嘱" name="records" lazy>
        <ClinicalRecordsPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="专科流程与便捷医嘱" name="specialty" lazy>
        <ClinicalSpecialtyPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="观察与生命体征" name="observations" lazy>
        <ClinicalObservationsPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="风险量表评估" name="risk-scale" lazy>
        <ClinicalRiskScalePanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="出入量与早期预警" name="fluid" lazy>
        <ClinicalFluidEwsPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="临床结果" name="results" lazy>
        <ClinicalResultsPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="约束与管路" name="devices" lazy>
        <ClinicalCareDevicesPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="护理计划与宣教" name="plans" lazy>
        <ClinicalCarePlanPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="护理等级 / 交接 / 终末" name="governance" lazy>
        <ClinicalGovernancePanel :encounter="encounter" @refresh-encounter="$emit('refresh-encounter')" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ClinicalRecordsPanel from './ClinicalRecordsPanel.vue'
import ClinicalSpecialtyPanel from './ClinicalSpecialtyPanel.vue'
import ClinicalObservationsPanel from './ClinicalObservationsPanel.vue'
import ClinicalRiskScalePanel from './ClinicalRiskScalePanel.vue'
import ClinicalFluidEwsPanel from './ClinicalFluidEwsPanel.vue'
import ClinicalResultsPanel from './ClinicalResultsPanel.vue'
import ClinicalCareDevicesPanel from './ClinicalCareDevicesPanel.vue'
import ClinicalCarePlanPanel from './ClinicalCarePlanPanel.vue'
import ClinicalGovernancePanel from './ClinicalGovernancePanel.vue'

defineProps({
  encounter: { type: Object, required: true }
})
defineEmits(['refresh-encounter'])

const activeTab = ref('records')
</script>
