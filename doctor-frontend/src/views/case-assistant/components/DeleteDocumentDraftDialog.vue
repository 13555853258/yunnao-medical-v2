<template>
  <el-dialog v-if="visible" v-model="visible" title="删除文书草稿" width="520px" :close-on-click-modal="false">
    <div class="ca-dialog-warn delete-draft-warning">
      确定删除《{{ documentName }}》（{{ typeLabel }}，第 {{ versionText }} 版）的草稿吗？删除后该文书的所有版本、检查记录与 AI 生成记录都会一并清除且无法恢复。已提交、已签署或已归档的文书不能删除，只能发起修订。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="删除原因（必填，最多 500 字）" required>
        <el-input
          v-model="reason"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :disabled="busy"
          placeholder="例如 重复创建的草稿，尚未使用"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="busy" @click="visible = false">取消</el-button>
      <el-button type="danger" :loading="busy" @click="submit">确认删除</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { DOC_TYPE_LABELS } from '@/utils/caseAssistant'
import { documentCustomTitle, documentTypeTitle } from '@/utils/documentLabels'

const visible = defineModel('visible', { type: Boolean, default: false })

const props = defineProps({
  document: { type: Object, default: null },
  title: { type: String, default: '' },
  doc_type: { type: String, default: '' },
  current_version: { type: [Number, String], default: '' },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' }
})

const emit = defineEmits(['confirm'])

const reason = ref('')

const resolvedType = computed(() => props.doc_type || props.document?.doc_type || '')
const resolvedTitle = computed(() => props.title || props.document?.title || '')
const resolvedVersion = computed(() => {
  if (props.current_version !== '' && props.current_version !== undefined && props.current_version !== null) {
    return props.current_version
  }
  return props.document?.current_version ?? '—'
})

const typeLabel = computed(() => {
  if (!resolvedType.value) return '病历文书'
  const key = String(resolvedType.value).trim()
  return DOC_TYPE_LABELS[key] || DOC_TYPE_LABELS[key.toUpperCase()] || documentTypeTitle({ doc_type: key })
})

const documentName = computed(() => {
  const custom = documentCustomTitle({ doc_type: resolvedType.value, title: resolvedTitle.value })
  if (custom) return custom
  if (resolvedTitle.value && resolvedTitle.value !== typeLabel.value) return resolvedTitle.value
  return typeLabel.value
})

const versionText = computed(() => resolvedVersion.value ?? '—')

watch(
  visible,
  (open) => {
    if (open) reason.value = ''
  }
)

function submit() {
  if (props.busy) return
  const trimmed = reason.value.trim()
  if (!trimmed) {
    ElMessage.warning('请填写删除原因')
    return
  }
  emit('confirm', trimmed)
}
</script>

<style scoped>
.delete-draft-warning { line-height: 1.7; }
</style>
