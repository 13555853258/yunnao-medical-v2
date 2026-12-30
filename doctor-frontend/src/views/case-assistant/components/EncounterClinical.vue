<template>
  <div>
    <div class="ca-tabs-with-help">
      <el-tabs v-model="activeTab">
        <el-tab-pane label="临床记录与医嘱" name="records" lazy>
          <ClinicalRecordsPanel :encounter="encounter" />
        </el-tab-pane>
        <el-tab-pane label="观察与生命体征" name="observations" lazy>
          <ClinicalObservationsPanel :encounter="encounter" />
        </el-tab-pane>
        <el-tab-pane label="检查检验结果" name="results" lazy>
          <ClinicalResultsPanel :encounter="encounter" />
        </el-tab-pane>
        <el-tab-pane label="更多临床流程" name="more" lazy>
          <div class="ca-tabs-with-help">
            <el-tabs v-model="moreTab" type="border-card">
              <el-tab-pane label="专科流程与便捷医嘱" name="specialty" lazy>
                <ClinicalSpecialtyPanel :encounter="encounter" />
              </el-tab-pane>
              <el-tab-pane label="风险量表评估" name="risk-scale" lazy>
                <ClinicalRiskScalePanel :encounter="encounter" />
              </el-tab-pane>
              <el-tab-pane label="出入量与早期预警" name="fluid" lazy>
                <ClinicalFluidEwsPanel :encounter="encounter" />
              </el-tab-pane>
              <el-tab-pane label="约束与管路" name="devices" lazy>
                <ClinicalCareDevicesPanel :encounter="encounter" />
              </el-tab-pane>
              <el-tab-pane label="护理计划与宣教" name="plans" lazy>
                <ClinicalCarePlanPanel :encounter="encounter" />
              </el-tab-pane>
              <el-tab-pane label="护理等级 / 主治医生交接 / 终末" name="governance" lazy>
                <ClinicalGovernancePanel :encounter="encounter" @refresh-encounter="$emit('refresh-encounter')" />
              </el-tab-pane>
            </el-tabs>
            <CaHelpTip class="ca-help-abs" label="更多临床流程说明" :text="MORE_CLINICAL_GUIDE_TEXT" />
          </div>
        </el-tab-pane>
      </el-tabs>
      <CaHelpTip class="ca-help-abs" label="医嘱与记录说明" :text="CLINICAL_GUIDE_TEXT" />
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ClinicalRecordsPanel from './ClinicalRecordsPanel.vue'
import ClinicalObservationsPanel from './ClinicalObservationsPanel.vue'
import ClinicalResultsPanel from './ClinicalResultsPanel.vue'
import ClinicalSpecialtyPanel from './ClinicalSpecialtyPanel.vue'
import ClinicalRiskScalePanel from './ClinicalRiskScalePanel.vue'
import ClinicalFluidEwsPanel from './ClinicalFluidEwsPanel.vue'
import ClinicalCareDevicesPanel from './ClinicalCareDevicesPanel.vue'
import ClinicalCarePlanPanel from './ClinicalCarePlanPanel.vue'
import ClinicalGovernancePanel from './ClinicalGovernancePanel.vue'
import CaHelpTip from './CaHelpTip.vue'

const CLINICAL_GUIDE_TEXT = '在这里完成日常医嘱与临床记录、观察与生命体征，并查看检查检验结果。专科流程与低频辅助功能收在“更多临床流程”中，按需展开使用。需要签名归档的正式病历请到「病历文书」页签。'
const MORE_CLINICAL_GUIDE_TEXT = '专科流程与低频辅助能力：会诊、MDT、手术、输血、抢救、便捷医嘱（口头医嘱 / 用药重整 / 医嘱套餐）、风险量表、出入量与早期预警、约束与管路、护理计划与宣教、护理等级 / 主治医生交接 / 终末离院。仅在需要时展开对应面板。'

defineProps({
  encounter: { type: Object, required: true }
})
defineEmits(['refresh-encounter'])

const activeTab = ref('records')
const moreTab = ref('specialty')
</script>
