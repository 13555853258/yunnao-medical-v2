<template>
  <div class="ca-pager">
    <span>每页</span>
    <el-select
      :model-value="limit"
      size="small"
      style="width: 78px"
      :disabled="loading"
      @update:model-value="$emit('update:limit', Number($event))"
    >
      <el-option v-for="size in sizes" :key="size" :label="String(size)" :value="size" />
    </el-select>
    <span>第 {{ page }} 页</span>
    <el-button size="small" :disabled="page <= 1 || loading" @click="$emit('update:page', page - 1)">上一页</el-button>
    <el-button size="small" :disabled="!hasNext || loading" @click="$emit('update:page', page + 1)">下一页</el-button>
  </div>
</template>

<script setup>
import { computed, watch } from 'vue'

// 列表接口不返回 total，默认以“本页条数小于 limit”作为已到末页的约定。
// 开启兼容模式（mayHaveMore / allowShortPageNext）后，只要本页非空就允许尝试下一页，
// 直到后端返回空页（count === 0）才停止；若当前已在后续页且本页为空，则自动退回上一页。
const props = defineProps({
  page: { type: Number, default: 1 },
  limit: { type: Number, default: 20 },
  count: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  mayHaveMore: { type: Boolean, default: false },
  allowShortPageNext: { type: Boolean, default: false }
})
const emit = defineEmits(['update:page', 'update:limit'])

const sizes = [20, 50, 100]
const allowTrialNext = computed(() => props.mayHaveMore || props.allowShortPageNext)
const hasNext = computed(() => {
  if (allowTrialNext.value) return props.count > 0
  return props.count >= props.limit
})

// 空页自动退回上一页；按 page:count 去重，父组件未及时回写 page 时不会反复触发。
let lastEmptyPageKey = ''
watch(
  () => [props.count, props.page, props.loading],
  ([count, page, loading]) => {
    if (loading) return
    if (count > 0 || page <= 1) {
      lastEmptyPageKey = ''
      return
    }
    const key = `${page}:${count}`
    if (key === lastEmptyPageKey) return
    lastEmptyPageKey = key
    emit('update:page', page - 1)
  },
  { immediate: true }
)
</script>
