<script setup>
import { computed, nextTick, ref } from 'vue'

const props = defineProps({
  field: { type: Object, required: true },
  pilot: { type: Object, required: true },
})
const value = defineModel({ type: String, required: true })
const editor = ref()
const end = ref(true)
const composing = ref(false)
const top = ref(0)
const key = props.field.key
const candidate = computed(() => props.pilot.suggestions[key])
const inline = computed(() => candidate.value?.text.startsWith(value.value))
const visible = computed(() => inline.value && end.value && !composing.value)
const canUndo = computed(() => Object.hasOwn(props.pilot.undo || {}, key))

function cursor() {
  const el = editor.value
  end.value = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
  top.value = el.scrollTop
}

async function accept() {
  props.pilot.accept(key)
  await nextTick()
  const el = editor.value
  if (el) {
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
    cursor()
  }
}

function shortcut(event) {
  if (!props.pilot.enabled || event.isComposing || composing.value || event.keyCode === 229) return
  cursor()
  if (event.key === 'Tab' && !event.shiftKey && !event.ctrlKey && !event.altKey && visible.value) {
    event.preventDefault()
    accept()
  } else if (event.key === 'Escape' && candidate.value) {
    event.preventDefault()
    props.pilot.dismiss(key)
  } else if (event.ctrlKey && event.code === 'Space') {
    event.preventDefault()
    props.pilot.refresh()
  } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key === 'z' && canUndo.value) {
    event.preventDefault()
    props.pilot.revert()
  }
}

function compose(state) {
  composing.value = state
  props.pilot.composition(state)
}
</script>

<template>
  <div class="note-field">
    <label :for="'note-' + key" :class="{ required: field.required }">{{ field.label }}</label>
    <div class="body">
      <div class="editor">
        <textarea
          :id="'note-' + key" ref="editor" v-model="value" :name="key" :rows="field.rows" maxlength="2000"
          :aria-describedby="candidate ? 'hint-' + key : undefined"
          @focus="pilot.active = key; cursor()" @click="cursor" @keyup="cursor" @select="cursor"
          @input="cursor" @scroll="cursor" @keydown="shortcut"
          @compositionstart="compose(true)" @compositionend="compose(false)"
        />
        <div v-if="visible" class="ghost" aria-hidden="true">
          <div :style="{ transform: 'translateY(-' + top + 'px)' }"><span>{{ value }}</span>{{ candidate.text.slice(value.length) }}</div>
        </div>
      </div>
      <div v-if="candidate && !composing" :id="'hint-' + key" class="hint">
        <p v-if="!inline" class="change"><del>{{ value }}</del><ins>{{ candidate.text }}</ins></p>
        <details>
          <summary>{{ candidate.education ? '医嘱建议，待核对' : '依据' }}　{{ candidate.label }}</summary>
          <p>{{ candidate.quote }}</p>
          <p v-if="inline">候选全文　{{ candidate.text }}</p>
        </details>
        <button type="button" @click="accept">{{ inline ? '采纳' : '替换本项' }}<kbd v-if="visible && pilot.active === key">Tab</kbd></button>
        <button type="button" class="muted" @click="pilot.dismiss(key)">忽略</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.note-field { display: grid; grid-template-columns: 84px minmax(0,1fr); margin-bottom: 12px; }
label { padding: 6px 12px 0 0; text-align: right; }
.required::before { content: '*'; color: #bf3d2d; padding-right: 4px; }
.editor { position: relative; }
textarea, .ghost {
  display: block; width: 100%; box-sizing: border-box; padding: 6px 10px;
  font: inherit; line-height: 1.55; white-space: pre-wrap; overflow-wrap: break-word;
  border: 1px solid #cad2cb; border-radius: 3px; text-align: left;
}
textarea { color: var(--yn-ink); resize: vertical; }
textarea:focus { outline: 1px solid var(--yn-teal-mark); }
.ghost { position: absolute; inset: 0; overflow: hidden; border-color: transparent; color: #788782; pointer-events: none; }
.ghost span { visibility: hidden; }
.hint { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; font-size: 13px; margin-top: 4px; color: var(--yn-muted); }
details { flex: 1; min-width: 110px; }
details[open], .change { flex-basis: 100%; }
p { overflow-wrap: anywhere; white-space: pre-wrap; margin: 4px 0; }
del, ins { display: block; padding: 3px 8px; }
del { background: #fff6f3; color: #914735; }
ins { background: #eef6f2; color: var(--yn-teal-text); text-decoration: none; }
summary, button { cursor: pointer; }
button { background: none; border: 0; font: inherit; color: var(--yn-teal-text); padding: 2px; }
.muted { color: var(--yn-muted); }
kbd { border: 1px solid var(--yn-line); border-radius: 3px; margin-left: 5px; padding: 0 4px; }
@media (max-width: 520px) {
  .note-field { grid-template-columns: 1fr; }
  label { text-align: left; padding: 0 0 4px; }
}
</style>
