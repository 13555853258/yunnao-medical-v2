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
import { computed } from 'vue'

// 列表接口不返回 total，以“本页条数小于 limit”作为已到末页的约定。
const props = defineProps({
  page: { type: Number, default: 1 },
  limit: { type: Number, default: 20 },
  count: { type: Number, default: 0 },
  loading: { type: Boolean, default: false }
})
defineEmits(['update:page', 'update:limit'])

const sizes = [20, 50, 100]
const hasNext = computed(() => props.count >= props.limit)
</script>
