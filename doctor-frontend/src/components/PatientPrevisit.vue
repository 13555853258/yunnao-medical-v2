<script setup>
import { onMounted, ref } from 'vue'
import { gateway } from '../api/online'

const props = defineProps({ encounterId: { type: String, required: true } })
const result = ref()
const error = ref('')
async function load() {
  error.value = ''
  try {
    result.value = await gateway('/ai-triage/doctor/encounters/' + encodeURIComponent(props.encounterId) + '/previsit')
  } catch (e) {
    error.value = e.message
  }
}
onMounted(load)
</script>

<template>
  <section class="patient-previsit">
    <h2>候诊预问诊</h2>
    <p v-if="error" role="alert">{{ error }} <el-button link type="primary" @click="load">重试</el-button></p>
    <p v-else-if="!result">正在查询…</p>
    <p v-else-if="result.summary"><small>患者已确认，请在面诊时核实</small>{{ result.summary }}</p>
    <p v-else>患者未提交补充自述</p>
  </section>
</template>

<style scoped>
.patient-previsit { border: 1px solid var(--yn-line); }
h2 { background: #f4f7f5; font-size: 16px; padding: 10px 14px; border-bottom: 1px solid var(--yn-line); }
p { padding: 12px 14px; overflow-wrap: anywhere; white-space: pre-wrap; }
small { display: block; color: var(--yn-muted); margin-bottom: 6px; }
</style>
