<script setup>
import { computed, ref } from 'vue'
import { splitNames } from '../api/online'
import { findDrugs, validBoxes } from '../api/outpatient'

const items = defineModel({ type: Array, required: true })
defineProps({ reissue: Boolean })
const query = ref('')
const results = ref()
const loading = ref(false)
const searchError = ref('')
const total = computed(() =>
  items.value.every(validBoxes)
    ? items.value.reduce((sum, item) => sum + item.unit_price_cents * item.boxes, 0)
    : null,
)

async function search() {
  if (loading.value) return
  const names = [...new Set(splitNames(query.value))]
  results.value = undefined
  if (!names.length || names.length > 20) {
    searchError.value = '请输入 1 至 20 个完整药品通用名'
    return
  }
  searchError.value = ''
  loading.value = true
  try {
    results.value = await findDrugs(names)
  } catch (e) {
    searchError.value = e.message
  } finally {
    loading.value = false
  }
}

function selected(drug) {
  return items.value.some((item) => item.drug_id === drug.drug_id)
}
function add(drug) {
  if (!drug.status || !drug.stock || selected(drug) || items.value.length >= 20) return
  items.value = [...items.value, { ...drug, boxes: 1, dosage: '', frequency: '', duration: '' }]
}
</script>

<template>
  <div class="rx">
    <div class="rx-head">
      <h3>{{ reissue ? '重新开方' : '门诊处方' }}</h3>
      <span v-if="items.length && total !== null"
        >共 {{ items.length }} 项　预计药费 ￥{{ (total / 100).toFixed(2) }}</span
      >
      <span v-else-if="items.length" role="alert">请核对药品盒数</span>
      <span v-else-if="!reissue">无需开药时可直接签署病历</span>
    </div>
    <p v-if="items.length" class="local-note">
      {{
        reissue
          ? '重新开方不会改写已签署的病历。请核对当前处方，离开本页不会保存未签药品。'
          : '药品随病历草稿保存，签署时将再次核对药价、库存与过敏史。'
      }}
    </p>
    <div class="lookup">
      <input
        type="search"
        v-model="query"
        aria-label="药品通用名"
        placeholder="完整药品通用名，多个名称用逗号分隔"
        :disabled="loading"
        @input="results = undefined"
        @keydown.enter.prevent="search"
      />
      <el-button native-type="button" :loading="loading" @click="search">查药</el-button>
    </div>
    <p role="alert" v-if="searchError">{{ searchError }}</p>
    <p v-if="results?.length === 0">未查到药品，请核对完整通用名。</p>
    <div v-for="drug in results" :key="drug.drug_id" class="result">
      <span>{{ drug.name }}　{{ drug.spec }}</span>
      <span>￥{{ (drug.unit_price_cents / 100).toFixed(2) }}/盒</span>
      <span>{{ drug.status ? '库存 ' + drug.stock + ' 盒' : '停售' }}</span>
      <el-button
        native-type="button"
        type="primary"
        size="small"
        :disabled="!drug.status || !drug.stock || selected(drug) || items.length >= 20"
        @click="add(drug)"
      >
        {{ selected(drug) ? '已添加' : '添加' }}
      </el-button>
    </div>
    <div v-for="(item, index) in items" :key="item.drug_id" class="item">
      <div class="row">
        <strong>{{ item.name }}　{{ item.spec }}</strong>
        <span v-if="validBoxes(item)"
          >￥{{ ((item.unit_price_cents * item.boxes) / 100).toFixed(2) }}</span
        >
        <span v-else role="alert">可开 1 至 {{ Math.min(999, item.stock ?? 999) }} 盒</span>
        <el-button
          native-type="button"
          type="danger"
          link
          @click="items = items.filter((_, i) => i !== index)"
          >移除</el-button
        >
      </div>
      <div class="fields">
        <label
          >盒数<input
            v-model.number="item.boxes"
            type="number"
            min="1"
            :max="Math.min(999, item.stock ?? 999)"
            step="1"
        /></label>
        <label>用量<input maxlength="100" v-model="item.dosage" placeholder="每次用量" /></label>
        <label>频次<input maxlength="100" v-model="item.frequency" placeholder="用药频次" /></label>
        <label>疗程<input maxlength="100" v-model="item.duration" placeholder="用药时长" /></label>
      </div>
    </div>
  </div>
</template>

<style scoped>
.rx {
  margin: 18px 0;
  border-top: 1px solid var(--yn-line);
}
.rx-head,
.lookup,
.row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.rx-head {
  justify-content: space-between;
  flex-wrap: wrap;
  margin: 12px 0;
}
h3 {
  font-size: 16px;
}
.rx-head span,
p {
  color: var(--yn-muted);
  font-size: 13px;
}
p {
  margin-top: 8px;
}
[role='alert'] {
  color: #b83825;
}
input {
  min-width: 0;
  width: 100%;
  border: 1px solid #cad2cb;
  border-radius: 2px;
  padding: 6px 8px;
  font: inherit;
  color: var(--yn-ink);
}
input:focus {
  outline: 1px solid var(--yn-teal-mark);
}
.lookup input {
  flex: 1;
}
.local-note {
  margin-bottom: 10px;
  color: #85510a;
}
.lookup {
  margin-bottom: 10px;
}
.result,
.fields {
  display: grid;
  grid-template-columns: 1fr 94px 92px 72px;
  align-items: center;
  gap: 8px;
}
.result {
  padding: 8px 12px;
  background: #f7f9f7;
  border-bottom: 1px solid var(--yn-line);
}
.item {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--yn-line);
}
.row {
  flex-wrap: wrap;
  margin-bottom: 8px;
}
.row strong {
  flex: 1;
}
.fields {
  grid-template-columns: 78px repeat(3, minmax(0, 1fr));
}
label {
  min-width: 0;
  color: var(--yn-muted);
}
label input {
  display: block;
  margin-top: 4px;
}
@media (max-width: 650px) {
  .result {
    grid-template-columns: 1fr 1fr 72px;
    padding-inline: 6px;
  }
  .result > span:first-child {
    grid-column: 1 / -1;
  }
  .fields {
    grid-template-columns: 1fr 1fr;
  }
  .row strong {
    flex-basis: 100%;
  }
}
</style>
