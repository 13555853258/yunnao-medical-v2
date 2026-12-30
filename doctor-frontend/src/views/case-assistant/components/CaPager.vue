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
    <span
      v-if="allowTrialNext"
      class="ca-pager-note"
      title="后端列表接口未返回 total/has_more，且部分列表在分页后才按权限过滤；开启兼容模式后，只要本页非空就允许尝试下一页，直到返回空页。"
    >后端未返回总数，可继续尝试下一页直至空页</span>
  </div>
</template>

<script setup>
import { computed } from 'vue'

// 列表接口不返回 total，默认以“本页条数小于 limit”作为已到末页的约定。
// 兼容模式（mayHaveMore / allowShortPageNext）：后端 ListCases/ListEncounters 先 LIMIT/OFFSET
// 再按权限过滤，过滤后可能出现短页但后面仍有有权限数据；此时只要本页非空就允许尝试下一页，
// 直到后端返回空页（count === 0）才停止。这是后端缺少 total/has_more 时的前端缓解措施。
const props = defineProps({
  page: { type: Number, default: 1 },
  limit: { type: Number, default: 20 },
  count: { type: Number, default: 0 },
  loading: { type: Boolean, default: false },
  mayHaveMore: { type: Boolean, default: false },
  allowShortPageNext: { type: Boolean, default: false }
})
defineEmits(['update:page', 'update:limit'])

const sizes = [20, 50, 100]
const allowTrialNext = computed(() => props.mayHaveMore || props.allowShortPageNext)
const hasNext = computed(() => {
  if (allowTrialNext.value) return props.count > 0
  return props.count >= props.limit
})
</script>

<style scoped>
.ca-pager-note {
  margin-left: 8px;
  color: #8a938d;
  font-size: 12px;
}
</style>
