<template>
  <div>
    <div class="ca-toolbar">
      <span class="ca-toolbar-label">事件类型</span>
      <el-select
        v-model="eventType"
        class="ca-grow"
        clearable
        filterable
        allow-create
        default-first-option
        placeholder="全部事件类型"
        @change="search"
      >
        <el-option v-for="(label, value) in ENCOUNTER_EVENT_TYPE_LABELS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-button type="primary" plain @click="search">查询</el-button>
      <el-button :loading="loading" @click="load">刷新</el-button>
    </div>
    <div v-if="error" class="ca-error" role="alert">{{ error }}</div>

    <div v-if="loading && events.length === 0" class="ca-empty" role="status">正在加载住院事件…</div>
    <div v-else-if="!loading && events.length === 0" class="ca-empty">暂无住院事件</div>
    <div v-for="event in events" :key="event.event_id" class="timeline-item">
      <div class="timeline-head">
        <strong>{{ labelOf(ENCOUNTER_EVENT_TYPE_LABELS, event.event_type) }}</strong>
        <span class="ca-meta">生效 {{ formatDateTime(event.effective_at_ms) }} · 记录 {{ formatDateTime(event.recorded_at_ms) }}</span>
      </div>
      <div class="ca-meta">
        操作人工号 <span class="ca-mono">{{ event.actor_id || '—' }}</span>
        <template v-if="event.actor_role"> · {{ actorRoleLabel(event.actor_role) }}</template>
      </div>
      <details
        v-if="event.event_id || event.request_id || event.actor_id || event.payload_json"
        class="ca-tech-details"
      >
        <summary>技术信息（仅供核对）</summary>
        <div v-if="event.event_id" class="ca-meta">事件编号 <span class="ca-mono">{{ event.event_id }}</span></div>
        <div v-if="event.request_id" class="ca-meta">请求标识 <span class="ca-mono">{{ event.request_id }}</span></div>
        <div v-if="event.actor_id" class="ca-meta">操作人工号 <span class="ca-mono">{{ event.actor_id }}</span></div>
        <template v-if="event.payload_json">
          <div class="ca-meta" style="margin-top: 4px">事件内容</div>
          <pre class="ca-mono">{{ prettyJsonText(event.payload_json) }}</pre>
        </template>
      </details>
    </div>

    <CaPager v-model:page="page" v-model:limit="limit" :count="events.length" :loading="loading" />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue'
import { listEncounterEvents } from '@/api/caseAssistant'
import {
  ENCOUNTER_EVENT_TYPE_LABELS,
  actorRoleLabel,
  formatDateTime,
  labelOf,
  prettyJsonText
} from '@/utils/caseAssistant'
import CaPager from './CaPager.vue'

const props = defineProps({
  encounter: { type: Object, required: true }
})

const events = ref([])
const loading = ref(false)
const error = ref('')
const eventType = ref('')
const page = ref(1)
const limit = ref(20)

let eventsSeq = 0
async function load() {
  const seq = ++eventsSeq
  const encounterNo = props.encounter.encounter_no
  const limitValue = limit.value
  const offsetValue = (page.value - 1) * limitValue
  loading.value = true
  error.value = ''
  try {
    const data = await listEncounterEvents(encounterNo, {
      event_type: eventType.value ? String(eventType.value).trim() || undefined : undefined,
      limit: limitValue,
      offset: offsetValue
    })
    if (seq !== eventsSeq) return
    events.value = Array.isArray(data?.events) ? data.events : []
  } catch (failure) {
    if (seq !== eventsSeq) return
    error.value = failure?.message || '加载住院事件失败'
  } finally {
    if (seq === eventsSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) load()
  else page.value = 1
}

watch(page, () => load())
watch(limit, () => {
  if (page.value === 1) load()
  else page.value = 1
})
onMounted(load)
</script>

<style scoped>
.timeline-item { position: relative; margin-bottom: 10px; padding: 10px 12px 10px 16px; border: 1px solid #e1e7e2; border-left: 3px solid #167346; border-radius: 3px; background: #fff; }
.timeline-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 4px; }
.timeline-head strong { color: #242724; font-size: 14px; }
.ca-tech-details { margin-top: 6px; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #4f5a52; cursor: pointer; user-select: none; }
.ca-tech-details pre { margin: 6px 0 0; padding: 8px; max-height: 200px; overflow: auto; border: 1px solid #e1e7e2; background: #f8f9f8; white-space: pre-wrap; }
</style>
