<template>
  <div class="ipa-pager">
    <el-button size="small" :disabled="page <= 1 || loading" @click="$emit('update:page', page - 1)">上一页</el-button>
    <span>第 {{ page }} 页 · 本页 {{ count }} 条</span>
    <el-button size="small" :disabled="loading || count < limit" @click="$emit('update:page', page + 1)">下一页</el-button>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  page: number
  limit: number
  count: number
  loading?: boolean
}>()
defineEmits<{ (e: 'update:page', value: number): void }>()
</script>
