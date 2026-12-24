<script setup>
import { ref } from 'vue'
import { getVisit } from '../api/outpatient'

const props = defineProps({
  prescription: { type: Object, required: true },
  encounterId: { type: String, required: true },
})
const emit = defineEmits(['update'])
const loading = ref(false)
const error = ref('')

async function refresh() {
  if (loading.value) return
  const id = props.encounterId
  loading.value = true
  error.value = ''
  try {
    const result = await getVisit(id)
    if (
      result.encounter_id === props.encounterId &&
      result.prescription?.prescription_id === props.prescription.prescription_id
    ) {
      emit('update', result.prescription)
    }
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="signed-rx">
    <h3>门诊处方</h3>
    <p>处方编号　{{ prescription.prescription_id }}</p>
    <article v-for="item in prescription.items" :key="item.drug_id">
      <strong>{{ item.drug_name }}　{{ item.spec }}</strong>
      <span>{{ item.boxes }} 盒　￥{{ ((item.boxes * item.unit_price_cents) / 100).toFixed(2) }}</span>
      <p>用量　{{ item.dosage }}　频次　{{ item.frequency }}　疗程　{{ item.duration }}</p>
    </article>
    <strong>药费合计　￥{{ (prescription.total_amount_cents / 100).toFixed(2) }}</strong>
    <p v-if="prescription.status === 'ORDERED'">已生成订单　{{ prescription.order_no }}</p>
    <p v-else-if="prescription.status === 'FAILED'" role="alert">
      订单生成失败，{{ prescription.error_message || '请联系收费处核实。' }}
    </p>
    <p v-else>
      处方已签署，正在生成订单。
      <el-button link type="primary" :loading="loading" @click="refresh">刷新状态</el-button>
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>

<style scoped>
.signed-rx {
  padding: 14px;
  overflow-wrap: anywhere;
}
h3 {
  font-size: 16px;
  margin-bottom: 4px;
}
p {
  color: var(--yn-muted);
  margin: 6px 0;
}
article {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 14px;
  padding: 10px 0;
  border-top: 1px solid var(--yn-line);
}
article p {
  width: 100%;
  margin: 0;
}
[role='alert'] {
  color: #b83825;
}
</style>
