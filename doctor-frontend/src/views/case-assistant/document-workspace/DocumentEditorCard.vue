<template>
  <div class="ca-card">
    <div class="ca-card-head">
      <div>
        <div class="editor-title-row">
          <h3>文书内容</h3>
          <CaHelpTip label="文书保存说明" :text="EDITOR_HELP_TEXT" />
        </div>
      </div>
      <span v-if="canEdit && dirty" class="ca-chip" style="border-color: #d9b45b; color: #8a5a00; background: #fff8e6">有未保存修改</span>
      <span v-else-if="canEdit" class="ca-meta">编辑中</span>
    </div>

    <div v-if="!canEdit && dirty" class="ca-warn" role="alert" style="margin-bottom: 12px">
      当前文书状态已变为“{{ labelOf(DOCUMENT_STATUS_LABELS, document.status) }}”，不能再编辑；但你在状态变化前有未保存的草稿修改，系统已保留、不会自动提交。
      <el-button size="small" plain style="margin-left: 8px" @click="emit('discard')">放弃未保存的草稿</el-button>
    </div>

    <div v-if="canEdit" class="doc-editor">
      <div v-for="section in sectionKeys" :key="section" class="doc-section">
        <label class="doc-label">{{ documentSectionLabel(section) }}</label>
        <el-input
          v-model="draft.sections[section]"
          type="textarea"
          :rows="4"
          maxlength="10000"
          show-word-limit
          :disabled="saving"
          :placeholder="`请输入“${documentSectionLabel(section)}”内容`"
        />
      </div>
      <div class="doc-section">
        <label class="doc-label">补充说明（选填）</label>
        <el-input
          v-model="draft.narrative"
          type="textarea"
          :rows="4"
          maxlength="50000"
          :disabled="saving"
          placeholder="可补充病程经过、查体或处理要点等文字说明；与上方章节内容一并保存"
        />
      </div>
      <div class="doc-section">
        <label class="doc-label">这次修改了什么（必填）</label>
        <el-input v-model="saveReason" maxlength="500" :disabled="saving" placeholder="例如 补充今日查房记录" />
      </div>
      <div class="ca-toolbar" style="margin-bottom: 0">
        <el-button type="primary" :loading="saving" :disabled="saving || editorStale || versionConflict" @click="emit('save')">保存为新草稿版本</el-button>
        <span class="ca-meta">当前是第 {{ document.current_version }} 版；保存成功后会生成第 {{ document.current_version + 1 }} 版。</span>
      </div>
      <div v-if="editError" class="ca-error" style="margin: 10px 0 0">{{ editError }}</div>
    </div>

    <div v-else>
      <div class="ca-hint">
        <template v-if="document.status === 'SUBMITTED'">文书已提交，等待医生签署，当前版本不能再编辑。</template>
        <template v-else-if="document.status === 'SIGNED'">文书已签署，正式内容只读。如确需更正，请点击页面右上角“发起修订”，会生成一份新的修订稿。</template>
        <template v-else-if="document.status === 'ARCHIVED'">文书已归档，正式内容只读。归档后的更正需要发起修订，并重新检查、签署。</template>
        <template v-else>当前状态不可编辑。</template>
      </div>
      <div v-for="section in currentSectionKeys" :key="section" class="doc-section">
        <div class="doc-label">{{ documentSectionLabel(section) }}</div>
        <div class="doc-readonly ca-pre">{{ document.current?.sections?.[section] || '（空）' }}</div>
      </div>
      <div v-if="document.current?.narrative" class="doc-section">
        <div class="doc-label">补充说明</div>
        <div class="doc-readonly ca-pre">{{ document.current.narrative }}</div>
      </div>
      <div v-if="dirty" class="doc-section">
        <div class="doc-label">未保存的草稿内容（已保留，当前状态不可提交）</div>
        <div v-for="section in Object.keys(draft.sections)" :key="`draft-${section}`" class="doc-section">
          <div class="doc-label">{{ documentSectionLabel(section) }}</div>
          <div class="doc-readonly ca-pre">{{ draft.sections[section] || '（空）' }}</div>
        </div>
        <div v-if="draft.narrative" class="doc-section">
          <div class="doc-label">补充说明</div>
          <div class="doc-readonly ca-pre">{{ draft.narrative }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { DOCUMENT_STATUS_LABELS, labelOf } from '@/utils/caseAssistant'
import { documentSectionLabel } from '@/utils/documentLabels'
import CaHelpTip from '../components/CaHelpTip.vue'

const EDITOR_HELP_TEXT = '每保存一次都会生成一个新版本，旧版本和已签署内容都会被保留、不会被覆盖。保存后系统会自动检查这一版；旧版本“已通过”的结果不会沿用到新版本，需要重新检查。'

const draft = defineModel('draft', { type: Object, required: true })
const saveReason = defineModel('saveReason', { type: String, required: true })

defineProps({
  document: { type: Object, required: true },
  canEdit: { type: Boolean, default: false },
  dirty: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  editorStale: { type: Boolean, default: false },
  versionConflict: { type: Boolean, default: false },
  editError: { type: String, default: '' },
  sectionKeys: { type: Array, default: () => [] },
  currentSectionKeys: { type: Array, default: () => [] }
})

const emit = defineEmits(['save', 'discard'])
</script>

<style scoped>
.editor-title-row { display: flex; align-items: center; gap: 6px; }
.doc-section { margin-bottom: 14px; }
.doc-label { display: block; margin-bottom: 6px; color: #34443a; font-size: 13px; font-weight: 600; }
.doc-readonly { padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 13px; min-height: 38px; }
</style>
