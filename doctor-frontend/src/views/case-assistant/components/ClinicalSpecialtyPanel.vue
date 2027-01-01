<template>
  <div class="ca-tabs-with-help">
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="院内会诊" name="consultation" lazy>
        <ClinicalConsultationPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="多学科讨论（MDT）" name="mdt" lazy>
        <ClinicalMdtPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="手术与安全核查" name="surgery" lazy>
        <ClinicalSurgeryPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="输血与核对" name="transfusion" lazy>
        <ClinicalTransfusionPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="抢救" name="rescue" lazy>
        <ClinicalRescuePanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="便捷医嘱（口头/重整/套餐）" name="cpoe" lazy>
        <ClinicalCpoePanel :encounter="encounter" />
      </el-tab-pane>
    </el-tabs>
    <CaHelpTip class="ca-help-abs" label="专科流程说明" :text="SPECIALTY_GUIDE_TEXT" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ClinicalConsultationPanel from './ClinicalConsultationPanel.vue'
import ClinicalMdtPanel from './ClinicalMdtPanel.vue'
import ClinicalSurgeryPanel from './ClinicalSurgeryPanel.vue'
import ClinicalTransfusionPanel from './ClinicalTransfusionPanel.vue'
import ClinicalRescuePanel from './ClinicalRescuePanel.vue'
import ClinicalCpoePanel from './ClinicalCpoePanel.vue'
import CaHelpTip from './CaHelpTip.vue'

const SPECIALTY_GUIDE_TEXT = '专科流程覆盖院内会诊、多学科讨论（MDT）、手术与安全核查、输血与核对、抢救，以及口头医嘱、用药重整与医嘱套餐。各流程请按步骤完成核对、执行与确认，操作记录会留存备查。'

defineProps({
  encounter: { type: Object, required: true }
})

const activeTab = ref('consultation')
</script>
