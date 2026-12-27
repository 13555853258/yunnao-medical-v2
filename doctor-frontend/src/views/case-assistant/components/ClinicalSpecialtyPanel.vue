<template>
  <div>
    <div class="ca-hint">
      专科流程覆盖会诊、MDT、手术、输血、抢救、口头医嘱、用药重整与医嘱套餐。
      所有状态转换由服务端专用接口和安全门禁控制，医生端不提供绕过核查的入口。
    </div>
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

defineProps({
  encounter: { type: Object, required: true }
})

const activeTab = ref('consultation')
</script>
