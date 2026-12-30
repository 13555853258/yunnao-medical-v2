<template>
  <section class="ipa-card">
    <div class="ipa-card-title">管理网关凭据</div>
    <div class="ipa-token-row">
      <el-input
        :model-value="modelValue"
        type="password"
        show-password
        clearable
        autocomplete="off"
        placeholder="请输入部署环境配置的 AdminToken（不会保存）"
        @update:model-value="$emit('update:modelValue', $event)"
      />
      <el-button :disabled="!hasToken" @click="clearToken">清除令牌</el-button>
    </div>
    <div class="ipa-hint" style="margin-top: 10px; margin-bottom: 0">
      管理令牌仅保存在当前页面内存，不写入浏览器存储；刷新页面或切换页面即清除。
      住院管理域使用受控管理接口 <code>/v1/inpatient/admin/*</code>，请核对部署环境的管理网关地址与 AdminToken。
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'

const props = defineProps<{ modelValue: string }>()
const emit = defineEmits<{ (e: 'update:modelValue', value: string): void }>()

const hasToken = computed(() => props.modelValue.trim().length > 0)

async function clearToken() {
  try {
    await ElMessageBox.confirm('清除后需要重新输入管理令牌才能继续操作。', '清除管理令牌', {
      type: 'warning',
      confirmButtonText: '确认清除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  emit('update:modelValue', '')
  ElMessage.success('管理令牌已从页面清除')
}
</script>
