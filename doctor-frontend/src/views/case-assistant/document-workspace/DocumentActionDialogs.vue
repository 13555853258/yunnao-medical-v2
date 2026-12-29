<template>
  <el-dialog v-model="submitVisible" title="提交文书" width="500px" :close-on-click-modal="false">
    <div class="ca-dialog-help-row">
      <span class="ca-meta">提交说明</span>
      <CaHelpTip label="提交文书说明" text="提交前会检查当前版本是否通过检查、是否还有“必须先改”的问题；请确认内容、检查结果和版本都是最新的。" />
    </div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="提交原因（必填）" required>
        <el-input v-model="submitReason" maxlength="500" placeholder="例如 完成今日查房记录" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="submitting" @click="submitVisible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="emit('confirm-submit')">确认提交</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="signVisible" title="医生签署" width="560px" :close-on-click-modal="false">
    <div class="ca-dialog-warn">签署后当前版本内容将锁定，不能再直接编辑。系统会保存签署医生、签署时间和内容校验信息。</div>
    <div v-if="dirty" class="ca-dialog-warn">
      当前编辑区有未保存的修改。签署只针对已提交的当前版本，未保存的修改不会包含在签署内容中。请先保存并重新提交后再签署。
    </div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="签署声明（必填，最多 500 字）" required>
        <el-input v-model="signStatement" type="textarea" :rows="3" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="signing" @click="signVisible = false">取消</el-button>
      <el-button type="primary" :loading="signing" @click="emit('confirm-sign')">确认签署</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="revisionVisible" title="发起修订" width="500px" :close-on-click-modal="false">
    <div class="ca-dialog-help-row">
      <span class="ca-meta">修订说明</span>
      <CaHelpTip label="发起修订说明" text="会基于已签署的当前版本生成一份修订稿；历史版本和签署记录都会保留。修订稿需要重新保存、检查、提交和签署。" />
    </div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="修订原因（必填）" required>
        <el-input v-model="revisionReason" maxlength="500" placeholder="例如 更正文书中的书写错误" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="revising" @click="revisionVisible = false">取消</el-button>
      <el-button type="primary" :loading="revising" @click="emit('confirm-revision')">确认发起修订</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="generationVisible" title="AI 生成文书初稿" width="580px" :close-on-click-modal="false">
    <div class="ca-dialog-help-row">
      <span class="ca-meta">生成说明</span>
      <CaHelpTip label="AI 生成文书初稿说明" text="AI 会在后台写一份初稿并保存为新版本；生成后请你核对、修改，再检查、提交和签署。生成失败不会产生新版本。" />
    </div>
    <div v-if="dirty" class="ca-dialog-warn">当前有未保存的修改。AI 只会基于已保存的版本生成下一版，不会包含未保存的内容。</div>
    <el-form class="ca-dialog-form" label-position="top">
      <el-form-item label="想补充给 AI 的要点（选填）">
        <el-input
          v-model="generationNotes"
          type="textarea"
          :rows="4"
          maxlength="8000"
          show-word-limit
          placeholder="例如：患者今日体温正常，咳嗽减轻，继续原方案"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button :disabled="generationSubmitting" @click="generationVisible = false">取消</el-button>
      <el-button type="primary" :loading="generationSubmitting" @click="emit('confirm-generation')">开始生成</el-button>
    </template>
  </el-dialog>

  <el-dialog v-model="versionPreviewVisible" title="查看历史版本" width="680px">
    <template v-if="versionPreview">
      <div class="ca-meta" style="margin-bottom: 10px">
        第 {{ versionPreview.version_no }} 版 · {{ labelOf(DOCUMENT_SOURCE_LABELS, versionPreview.source_type) }}
        · {{ formatDateTime(versionPreview.created_at_ms) }}
        <span v-if="versionPreview.signed"> · 已签署</span>
      </div>
      <div v-for="section in Object.keys(versionPreview.sections || {})" :key="section" class="doc-section">
        <div class="doc-label">{{ documentSectionLabel(section) }}</div>
        <div class="doc-readonly ca-pre">{{ versionPreview.sections[section] || '（空）' }}</div>
      </div>
      <div v-if="versionPreview.narrative" class="doc-section">
        <div class="doc-label">补充说明</div>
        <div class="doc-readonly ca-pre">{{ versionPreview.narrative }}</div>
      </div>
    </template>
    <template #footer>
      <el-button @click="versionPreviewVisible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { DOCUMENT_SOURCE_LABELS, formatDateTime, labelOf } from '@/utils/caseAssistant'
import { documentSectionLabel } from '@/utils/documentLabels'
import CaHelpTip from '../components/CaHelpTip.vue'

const submitVisible = defineModel('submitVisible', { type: Boolean, default: false })
const submitReason = defineModel('submitReason', { type: String, default: '' })
const signVisible = defineModel('signVisible', { type: Boolean, default: false })
const signStatement = defineModel('signStatement', { type: String, default: '' })
const revisionVisible = defineModel('revisionVisible', { type: Boolean, default: false })
const revisionReason = defineModel('revisionReason', { type: String, default: '' })
const generationVisible = defineModel('generationVisible', { type: Boolean, default: false })
const generationNotes = defineModel('generationNotes', { type: String, default: '' })
const versionPreviewVisible = defineModel('versionPreviewVisible', { type: Boolean, default: false })

defineProps({
  submitting: { type: Boolean, default: false },
  signing: { type: Boolean, default: false },
  revising: { type: Boolean, default: false },
  generationSubmitting: { type: Boolean, default: false },
  dirty: { type: Boolean, default: false },
  versionPreview: { type: Object, default: null }
})

const emit = defineEmits(['confirm-submit', 'confirm-sign', 'confirm-revision', 'confirm-generation'])
</script>

<style scoped>
.doc-section { margin-bottom: 14px; }
.doc-label { display: block; margin-bottom: 6px; color: #34443a; font-size: 13px; font-weight: 600; }
.doc-readonly { padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 13px; min-height: 38px; }
</style>
