<template>
  <div>
    <div class="ca-hint">
      在这里完成日常医嘱与临床记录、观察与生命体征。专科流程与低频辅助功能已收起，保持主流程简洁。
    </div>
    <el-tabs v-model="activeTab">
      <el-tab-pane label="临床记录与医嘱" name="records" lazy>
        <ClinicalRecordsPanel :encounter="encounter" />
      </el-tab-pane>
      <el-tab-pane label="观察与生命体征" name="observations" lazy>
        <ClinicalObservationsPanel :encounter="encounter" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup>
import { ref } from 'vue'
import ClinicalRecordsPanel from './ClinicalRecordsPanel.vue'
import ClinicalObservationsPanel from './ClinicalObservationsPanel.vue'

defineProps({
  encounter: { type: Object, required: true }
})
defineEmits(['refresh-encounter'])

const activeTab = ref('records')
</script>
