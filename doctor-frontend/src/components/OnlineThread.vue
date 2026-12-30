<script setup>
import { onUnmounted, ref, watch } from 'vue'
import { gateway, reportText } from '../api/online'

const props = defineProps({ detail: { type: Object, required: true } })
const images = ref({})
let version = 0
function clear() {
  version++
  Object.values(images.value)
    .filter(Boolean)
    .forEach((url) => URL.revokeObjectURL(url))
  images.value = {}
}
onUnmounted(clear)
watch(
  () => props.detail,
  (detail) => {
    clear()
    const current = version
    const ids = new Set(detail.messages?.flatMap((message) => message.media_ids || []))
    ids.forEach(async (id) => {
      try {
        const blob = await gateway('/media/images/' + encodeURIComponent(id), { image: true })
        if (current === version) images.value[id] = URL.createObjectURL(blob)
      } catch {
        if (current === version) images.value[id] = null
      }
    })
  },
  { immediate: true },
)
</script>
<template>
  <article
    v-for="(message, i) in detail.messages"
    :key="i"
    :class="{ mine: message.role === 'assistant' }"
  >
    <small
      >{{ message.role === 'assistant' ? '医生' : message.role === 'exam_upload' ? '检查报告' : '患者' }}
      {{
        message.created_at_ms
          ? new Date(message.created_at_ms).toLocaleString('zh-CN', { hour12: false })
          : ''
      }}</small
    >
    <p>{{ message.role === 'exam_upload' ? reportText(message.content) : message.content }}</p>
    <template v-for="id in message.media_ids" :key="id">
      <el-image
        v-if="images[id]"
        :src="images[id]"
        :preview-src-list="[images[id]]"
        preview-teleported
        fit="contain"
      />
      <small v-else>{{ images[id] === null ? '图片不可用' : '加载中…' }}</small>
    </template>
  </article>
  <p v-if="detail.diagnosis">{{ detail.diagnosis }}　{{ detail.advice }}</p>
  <p v-for="drug in detail.prescription?.items" :key="drug.drug_id">
    {{ drug.drug_name }} {{ drug.spec }} × {{ drug.boxes }} 盒　{{ drug.dosage }} {{ drug.frequency }}
    {{ drug.duration }}
  </p>
</template>
<style scoped>
article {
  padding: 12px 14px;
  border-bottom: 1px dashed var(--yn-line);
  overflow-wrap: anywhere;
}
article:last-child {
  border: none;
}
article p {
  white-space: pre-wrap;
  margin-top: 5px;
  line-height: 1.65;
}
small {
  color: #27639a;
  font-size: 13px;
}
.mine {
  background: #f3f8f5;
  border-left: 3px solid #95bda7;
  padding-left: 11px;
}
.mine small {
  color: var(--yn-teal-text);
}
.el-image {
  width: 120px;
  height: 110px;
  margin: 6px;
}
</style>
