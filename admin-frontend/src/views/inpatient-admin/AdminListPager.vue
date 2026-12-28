<template>
  <div class="ipa-pager">
    <el-button size="small" :disabled="page <= 1 || loading" @click="$emit('update:page', page - 1)">上一页</el-button>
    <span>第 {{ page }} 页 · 本页 {{ count }} 条</span>
    <el-button size="small" :disabled="loading || !hasNext" @click="$emit('update:page', page + 1)">下一页</el-button>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  page: number
  limit: number
  count: number
  loading?: boolean
  /** 由列表加载器通过 limit+1 探测得到的“是否还有下一页”。 */
  hasNext?: boolean
}>(), { loading: false, hasNext: false })
defineEmits<{ (e: 'update:page', value: number): void }>()
</script>
