<template>
  <view class="exam-combobox">
    <input
      class="exam-combobox-input"
      :value="text"
      :disabled="disabled"
      :placeholder="placeholder"
      placeholder-style="color: #68716C"
      role="combobox"
      aria-autocomplete="list"
      :aria-expanded="menuVisible"
      :aria-controls="listId"
      :aria-activedescendant="activeId"
      :aria-label="label"
      autocomplete="off"
      @tap="show"
      @focus="onFocus"
      @blur="onBlur"
      @input="onInput"
      @keydown="onKeydown"
    />
    <view v-if="menuVisible" :id="listId" class="exam-combobox-menu" role="listbox" :aria-label="label + '候选'">
      <view v-if="!candidates.length" class="exam-combobox-empty">{{ emptyText }}</view>
      <view
        v-for="(name, index) in candidates"
        :id="optionId(index)"
        :key="name"
        class="exam-combobox-option"
        :class="{ active: index === activeIndex }"
        role="option"
        :aria-selected="index === activeIndex"
        @mouseenter="activeIndex = index"
        @mousedown.prevent
        @tap="select(name)"
      >{{ name }}</view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'

let comboboxSeed = 0

interface KeyEventLike {
  key?: string
  keyCode?: number
  isComposing?: boolean
  preventDefault?: () => void
}

const props = withDefaults(defineProps<{
  modelValue?: string
  suggestions?: string[]
  disabled?: boolean
  placeholder?: string
  label?: string
}>(), {
  modelValue: '',
  suggestions: () => [],
  disabled: false,
  placeholder: '填写或选择检查项目',
  label: '检查名称',
})

const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const listId = `exam-combobox-list-${++comboboxSeed}`
const open = ref(false)
const activeIndex = ref(0)
let navigated = false
let closeTimer: ReturnType<typeof setTimeout> | undefined

const text = computed(() => props.modelValue || '')

const options = computed(() => {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of props.suggestions || []) {
    const name = typeof item === 'string' ? item.trim() : ''
    if (name && !seen.has(name)) {
      seen.add(name)
      result.push(name)
    }
  }
  return result
})

const candidates = computed(() => {
  const value = text.value.trim()
  if (options.value.includes(value)) return options.value.filter(name => name !== value)
  const needle = value.toLowerCase().replace(/\s+/g, '')
  return options.value.filter(name => name.toLowerCase().replace(/\s+/g, '').includes(needle))
})

const menuVisible = computed(() => open.value && !props.disabled && options.value.length > 0)
const emptyText = computed(() => !options.value.includes(text.value.trim())
  ? '没有匹配的检查项目，可直接填写自定义名称'
  : '已选择医生建议的检查项目')
const activeId = computed(() => {
  if (!menuVisible.value) return undefined
  return candidates.value[activeIndex.value] ? optionId(activeIndex.value) : undefined
})

function optionId(index: number) {
  return `${listId}-option-${index}`
}

function clearCloseTimer() {
  if (closeTimer !== undefined) {
    clearTimeout(closeTimer)
    closeTimer = undefined
  }
}

function show() {
  if (props.disabled) return
  clearCloseTimer()
  if (!open.value) { activeIndex.value = 0; navigated = false }
  open.value = true
}

function onFocus() {
  show()
}

function onBlur() {
  clearCloseTimer()
  closeTimer = setTimeout(() => {
    open.value = false
    closeTimer = undefined
  }, 160)
}

function onInput(event: Event) {
  if (props.disabled) return
  const detail = (event as unknown as { detail?: { value?: unknown } }).detail
  const target = (event as unknown as { target?: { value?: unknown } | null }).target
  const value = typeof detail?.value === 'string' ? detail.value : target?.value
  if (typeof value !== 'string') return
  navigated = false
  emit('update:modelValue', value)
  activeIndex.value = 0
  show()
}

function select(name: string) {
  if (props.disabled) return
  clearCloseTimer()
  emit('update:modelValue', name)
  open.value = false
  activeIndex.value = 0
}

function onKeydown(event: KeyEventLike) {
  if (props.disabled || event.isComposing || event.keyCode === 229) return
  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') navigated = true
  if (event.key === 'ArrowDown') {
    event.preventDefault?.()
    if (!open.value) {
      show()
      return
    }
    if (candidates.value.length) activeIndex.value = (activeIndex.value + 1) % candidates.value.length
  } else if (event.key === 'ArrowUp') {
    if (!open.value || !candidates.value.length) return
    event.preventDefault?.()
    activeIndex.value = (activeIndex.value - 1 + candidates.value.length) % candidates.value.length
  } else if (event.key === 'Enter') {
    if (!open.value || !candidates.value[activeIndex.value]) return
    event.preventDefault?.()
    if (!navigated && (!text.value.trim() || options.value.includes(text.value.trim()))) open.value = false
    else select(candidates.value[activeIndex.value])
  } else if (event.key === 'Escape' && open.value) {
    event.preventDefault?.()
    open.value = false
  }
}

watch(candidates, list => {
  if (!list.length) activeIndex.value = 0
  else if (activeIndex.value >= list.length) activeIndex.value = list.length - 1
})

watch(() => props.disabled, disabled => {
  if (disabled) {
    clearCloseTimer()
    open.value = false
  }
})

onUnmounted(clearCloseTimer)
</script>

<style scoped>
.exam-combobox { position: relative; flex: 1; min-width: 0; }
.exam-combobox-input { box-sizing: border-box; width: 100%; font-size: 28rpx; line-height: 1.65; color: var(--yn-ink); }
.exam-combobox-input[disabled] { color: var(--yn-muted); }
.exam-combobox-menu {
  position: absolute;
  z-index: 20;
  top: calc(100% + 8rpx);
  right: 0;
  left: 0;
  max-height: min(300rpx, 24vh);
  overflow-y: auto;
  background: var(--yn-paper);
  border: 1rpx solid var(--yn-line);
  border-radius: 8rpx;
  box-shadow: 0 12rpx 28rpx rgba(37, 41, 35, 0.09);
}
.exam-combobox-option, .exam-combobox-empty {
  padding: 16rpx 18rpx;
  font-size: 26rpx;
  line-height: 1.4;
  color: var(--yn-ink);
}
.exam-combobox-option { border-bottom: 1rpx solid var(--yn-rail); }
.exam-combobox-option:last-child { border-bottom: none; }
.exam-combobox-option.active { background: var(--yn-teal-light); color: var(--yn-teal-ink); }
.exam-combobox-empty { color: var(--yn-muted); font-size: 24rpx; }
</style>
