<template>
  <view v-if="editable || ids.length" class="attachments" :class="{ compact }">
    <button v-if="editable && ids.length < 3" class="add" :disabled="disabled" @tap="select">
      {{ ids.length ? '继续添加' : '添加图片' }}
    </button>
    <text v-if="editable" class="hint">{{ ids.length }}/3</text>
    <text v-else class="hint">图片附件 {{ ids.length }} 张</text>
    <view v-if="ids.length" class="photos">
      <view v-for="(id, index) in ids" :key="id" class="photo">
        <button class="open" :disabled="loading" @tap="preview(id)">
          <image v-if="paths[id]" :src="paths[id]" mode="aspectFill" :alt="'图片 ' + (index + 1)" />
          <text v-else>查看图片 {{ index + 1 }}</text>
        </button>
        <button v-if="editable" class="remove" :disabled="disabled" @tap="emit('remove', index)">移除</button>
      </view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { ref, onUnmounted } from 'vue'
import { downloadGatewayImage, releaseGatewayImage } from '@/api/gateway-images'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

const props = defineProps<{ ids: string[]; editable?: boolean; disabled?: boolean; compact?: boolean }>()
const emit = defineEmits<{ (e: 'remove', index: number): void; (e: 'choose', paths: string[]): void }>()
const paths = ref<Record<string, string>>({})
const loading = ref(false)
let disposed = false
function select() {
  if (props.disabled || props.ids.length >= 3) return
  uni.chooseImage({
    count: 3 - props.ids.length,
    sizeType: ['compressed'],
    success: result => {
      if (disposed || props.disabled) return
      const files = Array.isArray(result.tempFiles) ? result.tempFiles : [result.tempFiles]
      if (files.some(file => file?.size > 5 * 1024 * 1024)) {
        showError(new Error('单张图片不能超过 5 MB'))
        return
      }
      const picked = Array.isArray(result.tempFilePaths) ? result.tempFilePaths : [result.tempFilePaths]
      if (picked.length + props.ids.length > 3) {
        showError(new Error('每次最多添加 3 张图片'))
        return
      }
      emit('choose', picked)
    },
    fail: err => {
      if (!err.errMsg?.includes('cancel')) showError(new Error('无法选择图片，请检查相机或相册权限'))
    },
  })
}

// Fetch attachments only on demand. The image endpoint requires a patient token.
async function preview(id: string) {
  if (loading.value) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!token) return
  loading.value = true
  try {
    if (!paths.value[id]) {
      const path = await downloadGatewayImage(id)
      if (disposed || token !== uni.getStorageSync(PATIENT_TOKEN_KEY)) {
        releaseGatewayImage(path)
        return
      }
      paths.value[id] = path
    }
    uni.previewImage({ urls: [paths.value[id]] })
  } catch (e) {
    showError(e)
  } finally {
    loading.value = false
  }
}

onUnmounted(() => {
  disposed = true
  Object.values(paths.value).forEach(releaseGatewayImage)
})
</script>

<style scoped>
.attachments, .photos, .photo { display: flex; align-items: center; flex-wrap: wrap; gap: 12rpx; }
.attachments { padding: 10rpx 0; }
.attachments.compact { padding: 0; gap: 16rpx; }
.photos { width: 100%; }
.photo { flex-direction: column; gap: 4rpx; }
button { margin: 0; padding: 0 14rpx; line-height: 56rpx; font-size: 24rpx; color: var(--yn-teal-text); background: var(--yn-paper); border: 1rpx solid var(--yn-teal-border); border-radius: 6rpx; }
button::after { border: none; }
.remove { border: none; line-height: 40rpx; }
.open image { display: block; width: 112rpx; height: 112rpx; }
.hint { color: var(--yn-muted); font-size: 23rpx; }
</style>
