<template>
  <span
    class="ca-help"
    @mouseenter="open = true"
    @mouseleave="open = false"
  >
    <el-tooltip
      :visible="open"
      :content="text"
      :placement="placement"
      popper-class="ca-help-tooltip"
      :show-after="0"
      :hide-after="0"
    >
      <button
        type="button"
        class="ca-help-btn"
        :aria-label="`查看说明：${label}`"
        :aria-expanded="open ? 'true' : 'false'"
        @mouseenter="open = true"
        @mouseleave="open = false"
        @focus="open = true"
        @blur="open = false"
        @click.stop="toggle"
        @keydown.enter.prevent.stop="toggle"
        @keydown.space.prevent.stop="toggle"
        @keydown.esc.prevent.stop="close"
      >?</button>
    </el-tooltip>
    <span class="ca-sr-only">{{ text }}</span>
  </span>
</template>

<script setup>
import { ref } from 'vue'

defineProps({
  text: { type: String, required: true },
  label: { type: String, default: '说明' },
  placement: { type: String, default: 'top' }
})

const open = ref(false)

function toggle() {
  open.value = !open.value
}

function close() {
  open.value = false
}
</script>
