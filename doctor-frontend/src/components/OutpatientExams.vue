<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  catalog,
  orders,
  requestExam,
  cancelExam,
  reviewExam,
  examLabels,
} from '../api/outpatient-exams'
import { ElMessageBox } from 'element-plus'

const props = defineProps({
  encounterId: { type: String, required: true },
  readonly: Boolean,
  disabled: Boolean,
})
const emit = defineEmits(['blocked', 'reviewed'])
const items = ref([])
const exams = ref([])
const code = ref('')
const note = ref('')
const error = ref('')
const busy = ref(false)
const syncing = ref(false)
const pending = computed(() =>
  exams.value.filter((item) => !['CANCELLED', 'REVIEWED'].includes(item.status)),
)
const ordered = (key) => pending.value.some((row) => row.code === key)
let timer
let generation = 0
let lastSubmission

async function load() {
  const revision = ++generation
  syncing.value = true
  try {
    const results = []
    do {
      const result = await orders(props.encounterId, results.length)
      if (generation !== revision) return
      results.push(...result.items)
      if (!result.items.length || results.length >= result.total) break
    } while (true)
    exams.value = results
    emit('blocked', pending.value.length > 0)
    emit('reviewed', results.filter(row => row.status === 'REVIEWED').map(row => row.exam_id).sort().join(','))
    if (!props.readonly && !items.value.length) {
      const result = await catalog()
      if (generation === revision) items.value = result.items
    }
    if (revision === generation) error.value = ''
  } catch (failure) {
    if (revision === generation) error.value = failure.message
  } finally {
    if (revision === generation) syncing.value = false
  }
}

onMounted(() => {
  load()
  timer = setInterval(() => {
    if (!busy.value && !syncing.value && !props.readonly && !error.value && pending.value.length) load()
  }, 12000)
})
onUnmounted(() => {
  clearInterval(timer)
  generation++
})

async function submit(action, exam) {
  if (props.disabled || props.readonly || busy.value) return
  busy.value = true
  error.value = ''
  try {
    const name = exam.name
    const text =
      action === 'order'
        ? '确认开立' +
          name +
          '，检查费 ￥' +
          (exam.price_cents / 100).toFixed(2) +
          '？患者缴费后由检验科受理。'
        : action === 'cancel'
          ? '撤销尚未缴费的' + name + '申请？'
          : '已核对' + name + '报告内容，确认阅毕？'
    const ok = await ElMessageBox.confirm(text, '检查申请', {
      confirmButtonText: '确认',
      cancelButtonText: '返回',
    }).then(
      () => true,
      () => false,
    )
    if (!ok || props.disabled || props.readonly) return
    if (action === 'order') {
      const data = { code: exam.code, note: note.value.trim() }
      const key = JSON.stringify(data)
      if (lastSubmission?.key !== key) lastSubmission = { key, id: crypto.randomUUID() }
      await requestExam(props.encounterId, data, lastSubmission.id)
      code.value = note.value = ''
      lastSubmission = undefined
    } else if (action === 'cancel') await cancelExam(exam.exam_id)
    else await reviewExam(exam.exam_id)
    await load()
  } catch (failure) {
    error.value = failure.message
  } finally {
    busy.value = false
  }
}
const selection = computed(() => items.value.find((item) => item.code === code.value))
</script>
<template>
  <section class="exams">
    <header>
      <h2>检查申请与报告</h2>
      <el-button link :disabled="busy || syncing" @click="load">刷新</el-button>
    </header>
    <p v-if="error" role="alert">{{ error }}</p>
    <fieldset v-if="!readonly" :disabled="disabled || busy || !items.length">
      <select v-model="code" aria-label="检查项目">
        <option value="">选择检查项目</option>
        <option v-for="item in items" :key="item.code" :value="item.code" :disabled="ordered(item.code)">
          {{ item.name }}　￥{{ (item.price_cents / 100).toFixed(2)
          }}{{ ordered(item.code) ? '（已开立）' : '' }}
        </option>
      </select>
      <input v-model="note" maxlength="500" aria-label="检查备注" placeholder="检查备注（选填）" />
      <el-button
        native-type="button"
        type="primary"
        :disabled="!selection || ordered(code) || disabled || busy"
        @click="submit('order', selection)"
        >开立检查</el-button
      >
    </fieldset>
    <p v-if="!exams.length && !error">{{ syncing ? '正在读取检查申请' : '本次就诊尚无检查项目' }}</p>
    <p v-else-if="pending.length" class="notice">
      还有
      {{ pending.length }} 项检查未完成。可先保存病历草稿，报告发布后从「待阅报告」返回，阅毕后再签署。
    </p>
    <article v-for="row in exams" :key="row.exam_id">
      <div class="summary">
        <strong>{{ row.name }}</strong><span>￥{{ (row.price_cents / 100).toFixed(2) }}</span>
        <span :class="{ notice: row.status === 'PUBLISHED' }">{{ examLabels[row.status] }}</span>
        <el-button
          v-if="row.status === 'UNPAID' && !readonly"
          native-type="button"
          type="danger"
          link
          :disabled="busy || disabled"
          @click="submit('cancel', row)"
          >撤销申请</el-button
        >
      </div>
      <p v-if="row.note">检查备注　{{ row.note }}</p>
      <template v-if="row.status === 'PUBLISHED' || row.status === 'REVIEWED'">
        <p>报告摘要　{{ row.summary }}</p>
        <p class="report">{{ row.report_text }}</p>
        <el-button
          v-if="row.status === 'PUBLISHED' && !readonly"
          type="primary"
          native-type="button"
          :disabled="busy || disabled"
          @click="submit('review', row)"
          >确认已阅</el-button
        >
      </template>
    </article>
  </section>
</template>
<style scoped>
.exams {
  background: white;
  border: 1px solid var(--yn-line);
  margin: 14px 0;
  color: var(--yn-ink);
  overflow-wrap: anywhere;
}
header,
.summary,
fieldset {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
header {
  background: #f4f7f5;
  border-bottom: 1px solid var(--yn-line);
  padding: 9px 14px;
  justify-content: space-between;
}
h2 {
  font-size: 16px;
}
fieldset {
  padding: 14px;
  border: 0;
  min-width: 0;
}
select,
input {
  min-width: 0;
  flex: 1 1 190px;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid #c9d2cc;
  font: inherit;
  color: inherit;
  background: white;
}
article {
  padding: 12px 14px;
  border-top: 1px solid var(--yn-line);
}
p {
  margin: 8px 14px 12px;
  color: var(--yn-muted);
  white-space: pre-wrap;
}
article p {
  margin: 8px 0;
}
.notice,
[role='alert'] {
  color: #aa461c;
}
.report {
  color: var(--yn-ink);
}
</style>
