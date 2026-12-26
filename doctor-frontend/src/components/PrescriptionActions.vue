<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  prescriptionStatus,
  withdrawPrescription,
  reissuePrescription,
  prescriptionItems,
} from '../api/outpatient'
import SignedOutpatientPrescription from './SignedOutpatientPrescription.vue'
import OutpatientPrescriptionEditor from './OutpatientPrescriptionEditor.vue'

const props = defineProps({ visit: { type: Object, required: true } })
const medicines = defineModel('medicines', { type: Array, required: true })
const saving = defineModel('saving', { type: Boolean, required: true })
const emit = defineEmits(['update'])
const rx = ref(props.visit.prescription)
const error = ref('')
const order = ref('')
const reason = ref('')
const sheet = ref(null)
const loading = ref(false)
const statusLabel = {
  UNPAID: '待缴费',
  PAID: '已付款，待取药',
  PICKED_UP: '已取药',
  REFUNDED: '已退款',
  REFUNDING: '退款中',
  CANCELLED: '已取消',
  FAILED: '支付失败',
  PAYING: '支付中',
  DISPENSE_PENDING: '待配药',
}
const canWithdraw = computed(
  () =>
    rx.value?.status === 'FAILED' ||
    ['UNPAID', 'PAID', 'REFUNDING', 'REFUNDED', 'CANCELLED', 'FAILED'].includes(order.value),
)
const canPrint = computed(() => ['UNPAID', 'PAID', 'PICKED_UP'].includes(order.value))

function date(ms) {
  return new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
}

async function loadOrder() {
  if (rx.value?.status !== 'ORDERED' || loading.value) return
  const current = rx.value
  loading.value = true
  error.value = order.value = ''
  try {
    const data = await prescriptionStatus(props.visit.encounter_id)
    if (
      data.prescription_id !== current.prescription_id ||
      data.order_no !== current.order_no ||
      data.total_amount_cents !== current.total_amount_cents
    )
      throw Error('处方已更新，请重新打开病历。')
    order.value = data.order_status
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
watch(rx, loadOrder, { immediate: true })

let request
async function submit() {
  if (saving.value || loading.value) return
  const { encounter_id, version, patient_id } = props.visit
  const withdraw = !!rx.value
  error.value = ''
  saving.value = true
  try {
    const body = { version }
    let prompt
    if (withdraw) {
      if (!canWithdraw.value || !reason.value.trim()) throw Error('请核对状态并填写撤方原因。')
      body.reason = reason.value.trim()
      body.prescription_id = rx.value.prescription_id
      prompt =
        '确认撤销患者 ' +
        patient_id +
        ' 的处方 ' +
        body.prescription_id +
        '？未支付的订单将取消，已支付未取药的订单将退款并恢复库存。已取药不能撤销。'
    } else {
      if (!medicines.value.length) throw Error('请先添加药品。')
      body.rx_items = prescriptionItems(medicines.value)
      const amount = body.rx_items.reduce((cents, line) => cents + line.boxes * line.unit_price_cents, 0)
      prompt =
        '为患者 ' +
        patient_id +
        ' 重新签发 ' +
        body.rx_items.length +
        ' 项药品，药费 ￥' +
        (amount / 100).toFixed(2) +
        '。确认后将生成新订单，可能自动扣除患者预存余额。'
    }
    const label = withdraw ? '撤销处方' : '签发新处方'
    const confirmed = await ElMessageBox.confirm(prompt, label, {
      type: 'warning',
      confirmButtonText: label,
      cancelButtonText: '返回核对',
    }).then(
      () => true,
      () => false,
    )
    if (!confirmed) return
    const key = JSON.stringify(body)
    if (request?.key !== key) request = { key, id: crypto.randomUUID() }
    const result = await (withdraw ? withdrawPrescription : reissuePrescription)(
      encounter_id,
      body,
      request.id,
    )
    emit('update', result)
    ElMessage.success(withdraw ? '处方已撤销，可重新开方' : '已签发新处方')
  } catch (e) {
    error.value = e.message
  } finally {
    saving.value = false
  }
}

async function printPrescription() {
  await loadOrder()
  if (!canPrint.value || !sheet.value) return
  const copy = sheet.value.cloneNode(true)
  copy.classList.add('print-copy')
  document.body.append(copy)
  document.body.classList.add('printing-rx')
  try {
    window.print()
  } finally {
    copy.remove()
    document.body.classList.remove('printing-rx')
  }
}
</script>

<template>
  <div class="rx-actions">
    <template v-if="rx">
      <div ref="sheet" class="print-sheet">
        <p class="print-only">
          患者编号　{{ visit.patient_id }}　科室　{{ visit.department }}　医生　{{ visit.doctor_name }}
        </p>
        <p class="print-only">诊断　{{ visit.diagnosis }}</p>
        <SignedOutpatientPrescription
          :prescription="rx"
          :encounter-id="visit.encounter_id"
          @update="rx = $event"
        />
      </div>
      <div v-if="rx.status === 'ORDERED'" class="row">
        <strong>{{ statusLabel[order] || (loading ? '正在核对药费' : '订单状态待核对') }}</strong>
        <el-button link type="primary" :disabled="loading || saving" @click="loadOrder"
          >刷新药费状态</el-button
        >
        <el-button v-if="canPrint" :disabled="loading || saving" @click="printPrescription"
          >打印处方</el-button
        >
      </div>
      <p v-if="order === 'PICKED_UP'">药品已经取走，不能线上撤方。请联系药房处理。</p>
      <div v-if="canWithdraw" class="row">
        <input
          v-model="reason"
          maxlength="200"
          aria-label="撤方原因"
          placeholder="请填写撤方原因"
          :disabled="saving"
        />
        <el-button type="danger" plain :disabled="!reason.trim() || saving" @click="submit"
          >撤销处方</el-button
        >
      </div>
    </template>
    <form v-else-if="visit.prescription_history?.length" @submit.prevent="submit">
      <fieldset :disabled="saving">
        <OutpatientPrescriptionEditor v-model="medicines" reissue />
        <el-button native-type="submit" type="primary" :disabled="!medicines.length || saving"
          >签发新处方</el-button
        >
      </fieldset>
    </form>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <details v-if="visit.prescription_history?.length">
      <summary>已撤销处方（{{ visit.prescription_history.length }}）</summary>
      <article v-for="row in visit.prescription_history" :key="row.prescription.prescription_id">
        <p>{{ date(row.withdrawn_at_ms) }}　撤销原因　{{ row.reason }}</p>
        <SignedOutpatientPrescription
          :prescription="row.prescription"
          :encounter-id="visit.encounter_id"
        />
      </article>
    </details>
  </div>
</template>

<style scoped>
.rx-actions {
  padding: 0 14px 14px;
  overflow-wrap: anywhere;
}
fieldset {
  min-width: 0;
  border: 0;
}
.row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin: 8px 0 12px;
}
input {
  min-width: 150px;
  flex: 1;
  padding: 7px 10px;
  font: inherit;
  border: 1px solid var(--yn-line);
}
summary {
  color: var(--yn-teal-text);
  cursor: pointer;
}
details,
article {
  border-top: 1px solid var(--yn-line);
  margin-top: 12px;
  padding-top: 10px;
}
.error {
  color: #b83825;
}
.print-only,
.print-copy {
  display: none;
}
@media print {
  :global(body.printing-rx > :not(.print-copy)) {
    display: none !important;
  }
  .print-copy, .print-only {
    display: block;
    color: #000;
    overflow-wrap: anywhere;
  }
  .print-copy :deep(article) {
    break-inside: avoid;
  }
}
</style>
