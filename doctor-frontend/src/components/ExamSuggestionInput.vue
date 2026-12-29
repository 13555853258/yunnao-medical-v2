<script setup>
import { computed, nextTick, ref, useId, watch } from 'vue'
import { catalog } from '../api/outpatient-exams'

defineProps({
  label: { type: String, default: '检查项目' },
  required: Boolean,
})
const model = defineModel({ type: String, default: '' })
const inputId = useId()
const listId = useId()
const input = ref()
const menu = ref()
const items = ref([])
const open = ref(false)
const loading = ref(false)
const attempted = ref(false)
const loadError = ref('')
const activeIndex = ref(0)

const current = computed(() => {
  const raw = model.value || ''
  const parts = raw.split(/[,，、\n]/).map((part) => part.trim())
  const filled = parts.filter(Boolean)
  const catalogNames = new Set(items.value.map((item) => item.name))
  const allKnown =
    !/[,，、\n]\s*$/.test(raw) && filled.length > 0 && filled.every((name) => catalogNames.has(name))
  if (allKnown) return { selected: filled, query: '', allKnown: true }
  return {
    selected: parts.slice(0, -1).filter(Boolean),
    query: (parts.at(-1) || '').trim().toLowerCase().replace(/\s+/g, ''),
    allKnown: false,
  }
})

const candidates = computed(() => {
  const { selected, query } = current.value
  const chosen = new Set(selected)
  return items.value
    .filter((item) => !chosen.has(item.name))
    .filter((item) => {
      if (!query) return true
      return `${item.name} ${item.code || ''}`.toLowerCase().replace(/\s+/g, '').includes(query)
    })
    .sort((a, b) => {
      const aName = a.name.toLowerCase().replace(/\s+/g, '')
      const bName = b.name.toLowerCase().replace(/\s+/g, '')
      const aStarts = aName.startsWith(query) ? 0 : 1
      const bStarts = bName.startsWith(query) ? 0 : 1
      return aStarts - bStarts || a.name.localeCompare(b.name, 'zh-CN')
    })
})

const activeId = computed(() =>
  open.value && candidates.value[activeIndex.value] ? `${listId}-option-${activeIndex.value}` : undefined,
)

function revealActive() {
  nextTick(() => {
    if (!open.value) return
    menu.value
      ?.querySelector('[role="option"][aria-selected="true"]')
      ?.scrollIntoView?.({ block: 'nearest' })
  })
}

watch(candidates, () => {
  activeIndex.value = 0
  revealActive()
})

async function loadCatalog(force = false) {
  if (loading.value || (attempted.value && !force)) return
  attempted.value = true
  loading.value = true
  loadError.value = ''
  try {
    const result = await catalog()
    items.value = Array.isArray(result?.items) ? result.items : []
  } catch (error) {
    loadError.value = error?.message || '检查目录暂不可用'
  } finally {
    loading.value = false
  }
}

function show() {
  open.value = true
  revealActive()
  void loadCatalog()
}

function onInput(event) {
  model.value = event.target.value
  activeIndex.value = 0
  show()
}

function select(item) {
  const value = model.value || ''
  if (current.value.allKnown) {
    model.value = value + '，' + item.name
  } else {
    const boundary = Math.max(
      value.lastIndexOf(','),
      value.lastIndexOf('，'),
      value.lastIndexOf('、'),
      value.lastIndexOf('\n'),
    )
    model.value = boundary < 0 ? item.name : value.slice(0, boundary + 1) + item.name
  }
  open.value = false
  activeIndex.value = 0
  nextTick(() => input.value?.focus())
}

function onKeydown(event) {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!open.value) {
      show()
      return
    }
    if (candidates.value.length) {
      activeIndex.value = (activeIndex.value + 1) % candidates.value.length
      revealActive()
    }
  } else if (event.key === 'ArrowUp') {
    if (!open.value || !candidates.value.length) return
    event.preventDefault()
    activeIndex.value = (activeIndex.value - 1 + candidates.value.length) % candidates.value.length
    revealActive()
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault()
    open.value = false
  } else if (event.key === 'Enter' && open.value && candidates.value[activeIndex.value]) {
    event.preventDefault()
    select(candidates.value[activeIndex.value])
  }
}

function price(item) {
  if (item.price_cents == null || item.price_cents === '') return ''
  const cents = Number(item.price_cents)
  return Number.isFinite(cents) ? `￥${(cents / 100).toFixed(2)}` : ''
}
</script>

<template>
  <div class="exam-field">
    <label :for="inputId">{{ label }}</label>
    <div class="control">
      <input
        :id="inputId"
        ref="input"
        :value="model"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="open"
        :aria-controls="listId"
        :aria-activedescendant="activeId"
        :aria-busy="loading"
        :required="required"
        autocomplete="off"
        placeholder="输入检查名称，多项用逗号分隔"
        @focus="show"
        @click="show"
        @blur="open = false"
        @input="onInput"
        @keydown="onKeydown"
      />
      <ul
        v-if="open"
        :id="listId"
        ref="menu"
        class="menu"
        role="listbox"
        :aria-label="label + '候选'"
      >
        <li v-if="loading" class="status" role="status">正在读取院内检查目录…</li>
        <li v-else-if="loadError" class="status error" role="alert">
          检查目录暂不可用，可直接输入自定义项目
          <button type="button" @mousedown.prevent @click="loadCatalog(true)">重试</button>
        </li>
        <li v-else-if="!candidates.length" class="status" role="status">
          {{ current.query ? '没有匹配的院内检查，可直接保留自定义名称' : '暂无可选检查' }}
        </li>
        <li
          v-for="(item, index) in candidates"
          v-else
          :id="listId + '-option-' + index"
          :key="item.code || item.name"
          class="option"
          :class="{ active: index === activeIndex }"
          role="option"
          :aria-selected="index === activeIndex"
          @mousedown.prevent
          @mouseenter="activeIndex = index"
          @click="select(item)"
        >
          <span>{{ item.name }}</span>
          <small v-if="price(item)">{{ price(item) }}</small>
        </li>
      </ul>
    </div>
    <p class="hint">可选择院内检查，也可直接输入自定义名称；多项用逗号分隔。</p>
  </div>
</template>

<style scoped>
.exam-field { position: relative; }
.exam-field > label { display: block; }
.control { position: relative; }
.control input {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 32px;
  margin-top: 5px;
  padding: 6px 10px;
  min-width: 0;
  font: inherit;
  color: var(--yn-ink);
  background: white;
  border: 1px solid #c9d2cc;
  border-radius: 2px;
}
.control input:focus {
  outline: 1px solid var(--yn-teal-mark);
  outline-offset: -1px;
}
.menu {
  position: absolute;
  z-index: 20;
  top: calc(100% + 4px);
  right: 0;
  left: 0;
  max-height: 240px;
  margin: 0;
  padding: 4px;
  overflow-y: auto;
  list-style: none;
  background: white;
  border: 1px solid #c9d2cc;
  border-radius: 3px;
  box-shadow: 0 6px 18px rgba(25, 55, 35, 0.14);
}
.option,
.status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 9px;
  border-radius: 2px;
  font-size: 13px;
  text-align: left;
}
.option { cursor: pointer; color: var(--yn-ink); }
.option.active { background: #eaf5ed; color: var(--yn-teal-text); }
.option small { flex: none; color: var(--yn-muted); }
.status { color: var(--yn-muted); }
.status.error { align-items: flex-start; flex-direction: column; gap: 4px; color: #9a4c20; }
.status button {
  padding: 0;
  background: transparent;
  border: 0;
  color: var(--yn-teal-text);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}
.hint { margin: 5px 0 0; color: var(--yn-muted); font-size: 12px; }
</style>
