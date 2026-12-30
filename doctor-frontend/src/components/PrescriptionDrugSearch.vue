<script setup>
import { onUnmounted, ref, watch } from 'vue'
import { splitNames } from '../api/online'
import { findDrugs } from '../api/outpatient'

const props = defineProps({ items: { type: Array, required: true } })
const emit = defineEmits(['add'])
const query = defineModel({ type: String, default: '' })
const results = ref([])
const loading = ref(false)
const error = ref('')
let version = 0
let timer

function invalidate() {
  clearTimeout(timer)
  version++
  results.value = []
  loading.value = false
  error.value = ''
}

watch(query, (value) => {
  invalidate()
  if (value.trim()) timer = setTimeout(search, 250)
}, { immediate: true, flush: 'sync' })
onUnmounted(invalidate)

async function search() {
  if (loading.value) return
  invalidate()
  const keywords = [...new Set(splitNames(query.value))]
  if (!keywords.length || keywords.length > 20) {
    error.value = '请输入 1 至 20 个搜索词，用逗号分隔'
    return
  }
  const request = version
  loading.value = true
  try {
    const drugs = await findDrugs(keywords)
    if (request !== version) return
    results.value = drugs
    if (!drugs.length) error.value = '未找到匹配药品，请更换药名、拼音或首字母'
  } catch (e) {
    if (request === version) error.value = e.message
  } finally {
    if (request === version) loading.value = false
  }
}

function selected(drug) {
  return props.items.some((item) => item.drug_id === drug.drug_id)
}
</script>

<template>
  <div class="drug-search">
    <div class="lookup">
      <input
        v-model="query"
        type="search"
        aria-label="药品通用名、拼音或首字母"
        placeholder="药名、拼音或首字母，多个用逗号分隔"
        autocomplete="off"
        @keydown.enter.prevent="!$event.isComposing && search()"
      />
      <el-button native-type="button" :loading="loading" @click="search">查药</el-button>
    </div>
    <p v-if="error" role="alert">{{ error }}</p>
    <p v-else-if="results.length === 20" role="status">最多显示 20 项，可补充关键词缩小范围</p>
    <div v-if="results.length" class="results">
      <div v-for="drug in results" :key="drug.drug_id" class="result">
        <span class="name">{{ drug.name }} <small>{{ drug.spec }}</small></span>
        <span>￥{{ (drug.unit_price_cents / 100).toFixed(2) }}/盒</span>
        <span>{{ !drug.status ? '停售' : !drug.stock ? '缺货' : '库存 ' + drug.stock + ' 盒' }}</span>
        <el-button
          native-type="button"
          type="primary"
          size="small"
          :disabled="!drug.status || !drug.stock || selected(drug) || items.length >= 20"
          @click="emit('add', drug)"
        >{{ selected(drug) ? '已添加' : '添加' }}</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.drug-search { container-type: inline-size; margin: 10px 0; }
.lookup { display: flex; align-items: center; gap: 8px; }
.lookup input {
  flex: 1;
  min-width: 0;
  padding: 7px 9px;
  font: inherit;
  color: var(--yn-ink);
  border: 1px solid #cad2cb;
  border-radius: 4px;
}
.lookup input:focus { outline: 1px solid var(--yn-teal-mark); }
p { color: var(--yn-muted); font-size: 13px; margin: 8px 0; }
.results { max-height: 280px; overflow-y: auto; margin-top: 8px; }
.result {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 94px 92px 64px;
  align-items: center;
  gap: 8px;
  padding: 9px 6px;
  background: #f7f9f7;
  font-size: 13px;
  border-bottom: 1px solid var(--yn-line);
}
.name { overflow-wrap: anywhere; font-weight: 600; }
.name small { color: var(--yn-muted); font-size: 13px; font-weight: 400; }
@container (max-width: 480px) {
  .result { grid-template-columns: 1fr 1fr 64px; }
  .name { grid-column: 1 / -1; }
}
</style>
