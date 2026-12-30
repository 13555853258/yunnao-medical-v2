<template>
  <div class="ca-card">
    <div class="ca-card-head">
      <div><h3>版本历史</h3></div>
      <el-button size="small" text type="primary" :loading="versionsLoading" @click="emit('refresh')">刷新</el-button>
    </div>
    <div v-if="versions.length === 0" class="ca-empty">暂无版本记录</div>
    <div v-for="version in sortedVersions" :key="version.version_id" class="version-item" :class="{ current: version.version_no === document.current_version }">
      <div class="version-head">
        <strong>第 {{ version.version_no }} 版</strong>
        <span v-if="version.version_no === document.current_version" class="ca-chip">当前版本</span>
        <span v-if="version.signed" class="ca-chip" style="border-color: #9bc2a0; color: #287c39">已签署</span>
        <div class="version-actions">
          <el-button
            v-if="canRestore && Number(version.version_no) !== Number(document.current_version)"
            size="small"
            text
            type="primary"
            :disabled="Boolean(restoreDisabledReason) || Number(restoringVersionNo) === Number(version.version_no)"
            :loading="Number(restoringVersionNo) === Number(version.version_no)"
            :title="restoreDisabledReason || '把这一版的内容恢复为一个新版本，旧版本都会保留'"
            @click="emit('restore', version)"
          >恢复此版本</el-button>
          <el-button size="small" text type="primary" @click="emit('preview', version)">查看</el-button>
        </div>
      </div>
      <div class="ca-meta">
        {{ labelOf(DOCUMENT_SOURCE_LABELS, version.source_type) }}
        <template v-if="version.author_id"> · 填写/生成人工号 <span class="ca-mono">{{ version.author_id }}</span></template>
        <template v-if="version.revision_of_version"> · 修订自第 {{ version.revision_of_version }} 版</template>
        · {{ formatDateTime(version.created_at_ms) }}
      </div>
      <div v-if="version.reason" class="ca-meta">修改说明：{{ version.reason }}</div>
      <div v-if="version.model_name" class="ca-meta" title="AI 生成这版时使用的模型">AI 模型：{{ version.model_provider || '—' }} / {{ version.model_name }}</div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { DOCUMENT_SOURCE_LABELS, formatDateTime, labelOf } from '@/utils/caseAssistant'

const props = defineProps({
  document: { type: Object, required: true },
  versions: { type: Array, default: () => [] },
  versionsLoading: { type: Boolean, default: false },
  canRestore: { type: Boolean, default: false },
  restoreDisabledReason: { type: String, default: '' },
  restoringVersionNo: { type: [Number, String], default: 0 }
})

const emit = defineEmits(['refresh', 'preview', 'restore'])

const sortedVersions = computed(() =>
  [...props.versions].sort((a, b) => Number(b.version_no || 0) - Number(a.version_no || 0))
)
</script>

<style scoped>
.version-item { margin-bottom: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.version-item.current { border-color: #9bc2a0; background: #f7fbf8; }
.version-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 3px; }
.version-head strong { color: #242724; font-size: 14px; }
.version-actions { margin-left: auto; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; }
</style>
