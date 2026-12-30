<template>
  <div class="ca-tabs-with-help">
    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="口头医嘱 / 代录" name="verbal" lazy>
        <ClinicalVerbalOrderPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="用药重整" name="recon" lazy>
        <ClinicalMedReconPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="医嘱套餐" name="order-set" lazy>
        <ClinicalOrderSetPanel :encounter="encounter" />
      </el-tab-pane>
    </el-tabs>
    <CaHelpTip class="ca-help-abs" label="便捷医嘱说明" :text="CPOE_GUIDE_TEXT" />
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ClinicalVerbalOrderPanel from './ClinicalVerbalOrderPanel.vue'
import ClinicalMedReconPanel from './ClinicalMedReconPanel.vue'
import ClinicalOrderSetPanel from './ClinicalOrderSetPanel.vue'
import CaHelpTip from './CaHelpTip.vue'

const CPOE_GUIDE_TEXT = '便捷医嘱入口包括口头/代录药品医嘱（需下达医生本人确认）、用药重整（逐项核对院外与在院用药并确认）以及医嘱套餐（发布模板后展开）。提交时会自动校验记录版本、药品目录与流程状态，避免覆盖他人修改。'

defineProps({
  encounter: { type: Object, required: true }
})

const activeTab = ref('verbal')
</script>
