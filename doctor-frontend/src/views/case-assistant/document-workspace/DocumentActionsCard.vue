<template>
  <div class="ca-card">
    <div class="ca-card-head">
      <div>
        <div class="actions-title-row">
          <h3>文书状态与操作</h3>
          <CaHelpTip label="提交与签署说明" text="提交＝确认当前版本内容进入签署环节并锁定；签署＝医生正式电子签名，会记录签署人、时间和内容哈希。" />
        </div>
      </div>
    </div>
    <div class="side-actions">
      <el-button
        v-if="canSubmitAndSign"
        type="primary"
        style="width: 100%"
        :disabled="dirty || editorStale || versionConflict"
        @click="emit('submit-sign')"
      >提交并签署</el-button>
      <el-button
        v-if="canSubmit"
        :type="canSubmitAndSign ? 'default' : 'primary'"
        :plain="canSubmitAndSign"
        style="width: 100%"
        :disabled="dirty || editorStale || versionConflict"
        @click="emit('submit')"
      >提交文书</el-button>
      <span v-if="canSubmit && (dirty || editorStale || versionConflict)" class="ca-meta">
        当前有未保存的修改，或文书已被更新；请先保存或载入最新内容后再提交。
      </span>
      <el-button
        v-if="document.status === 'SUBMITTED'"
        type="primary"
        style="width: 100%"
        :disabled="dirty || editorStale || versionConflict"
        @click="emit('sign')"
      >医生签署</el-button>
      <span v-if="document.status === 'SUBMITTED' && (dirty || editorStale || versionConflict)" class="ca-meta">
        当前有未保存的修改，或文书已被更新；请先保存或载入最新内容后再签署。
      </span>
      <el-button
        v-if="canRevise"
        plain
        style="width: 100%"
        :disabled="generationActive"
        :title="generationActive ? 'AI 生成任务进行中，请等待完成后再发起修订' : ''"
        @click="emit('revision')"
      >{{ document.status === 'ARCHIVED' ? '归档后修订' : '发起修订' }}</el-button>
      <div v-if="(canGenerate || canGenerateRevision) && aiGenerationNotice" class="ca-warn ai-generation-notice" role="status">
        {{ aiGenerationNotice }}
      </div>
      <el-button
        v-if="canGenerate"
        plain
        style="width: 100%"
        :disabled="generationActive || aiGenerationDisabled"
        @click="emit('generate')"
      >AI 生成初稿{{ generationActive ? '（正在生成）' : '' }}</el-button>
      <template v-if="canGenerateRevision || (canRevise && document.status === 'ARCHIVED')">
        <el-button
          v-if="canGenerateRevision"
          plain
          type="primary"
          style="width: 100%"
          :disabled="generationActive || aiGenerationDisabled"
          @click="emit('generate-revision')"
        >AI 生成修订稿{{ generationActive ? '（正在生成）' : '' }}</el-button>
        <template v-else>
          <el-button plain disabled style="width: 100%">AI 生成修订稿</el-button>
          <span class="ca-meta">归档病案不可 AI 修订，请使用“归档后修订”。</span>
        </template>
      </template>
    </div>
    <div class="ca-meta" style="margin-top: 10px">
      <template v-if="canEdit">可编辑：保存新版本后，再完成检查、提交与签署。</template>
      <template v-else-if="document.status === 'SUBMITTED'">已提交，下一步由医生核对内容并签署。</template>
      <template v-else-if="document.status === 'SIGNED'">已签署，内容只读；更正需发起修订并重新检查、签署。</template>
      <template v-else-if="document.status === 'ARCHIVED'">已归档，更正需发起修订。</template>
      <template v-else>当前状态不可编辑。</template>
    </div>

    <div class="ca-section-title">当前版本</div>
    <div class="side-info">
      <div><span>版本</span><b>第 {{ document.current_version }} 版</b></div>
      <div><span>来源</span><b>{{ labelOf(DOCUMENT_SOURCE_LABELS, document.current?.source_type) }}</b></div>
      <div v-if="document.current?.author_id"><span>填写 / 生成人</span><b>工号 {{ document.current.author_id }}</b></div>
      <div v-if="document.current?.revision_of_version"><span>修订自</span><b>第 {{ document.current.revision_of_version }} 版</b></div>
      <div v-if="document.current?.reason"><span>修改说明</span><b>{{ document.current.reason }}</b></div>
      <div><span>保存时间</span><b>{{ formatDateTime(document.current?.created_at_ms) }}</b></div>
      <div><span>记录时间</span><b>{{ formatDateTime(document.occurred_at_ms) }}</b></div>
      <div v-if="document.sequence_no"><span>同类序号</span><b>#{{ document.sequence_no }}</b></div>
    </div>

    <template v-if="document.current?.signature">
      <div class="ca-section-title">签署信息</div>
      <div class="side-info">
        <div>
          <span>签署人</span>
          <b>{{ document.current.signature.signer_id ? `工号 ${document.current.signature.signer_id}` : '—' }}</b>
        </div>
        <div><span>签署时间</span><b>{{ formatDateTime(document.current.signature.signed_at_ms) }}</b></div>
        <div><span>签署声明</span><b>{{ document.current.signature.statement || '—' }}</b></div>
      </div>
    </template>

    <template v-if="citations.length > 0">
      <div class="ca-section-title">内容依据（{{ citations.length }}）</div>
      <div v-for="(citation, index) in citations" :key="index" class="citation-item">
        <div class="ca-meta">{{ documentSectionLabel(citation.field) }}</div>
        <div class="ca-pre" style="font-size: 13px">{{ citation.quote || '—' }}</div>
      </div>
    </template>

    <details class="ca-tech-details">
      <summary>技术信息（仅供核对）</summary>
      <div class="side-info tech-info">
        <div><span>文书编号</span><b class="ca-mono">{{ document.document_id || '—' }}</b></div>
        <div><span>版本编号</span><b class="ca-mono">{{ document.current?.version_id || '—' }}</b></div>
        <div v-if="document.current?.author_id"><span>作者工号</span><b class="ca-mono">{{ document.current.author_id }}</b></div>
        <div v-if="document.current?.model_provider"><span>模型提供方</span><b>{{ document.current.model_provider }}</b></div>
        <div v-if="document.current?.model_name"><span>模型名称</span><b>{{ document.current.model_name }}</b></div>
        <div v-if="document.current?.prompt_version"><span>Prompt 版本</span><b>{{ document.current.prompt_version }}</b></div>
        <div v-if="document.current?.generation_task_id"><span>生成记录编号</span><b class="ca-mono">{{ document.current.generation_task_id }}</b></div>
        <div><span>模板</span><b class="ca-mono">{{ document.template_id || '—' }}</b></div>
        <div v-if="document.template_version"><span>模板版本</span><b>v{{ document.template_version }}</b></div>
        <template v-if="document.current?.signature">
          <div><span>签署人工号</span><b class="ca-mono">{{ document.current.signature.signer_id || '—' }}</b></div>
          <div><span>内容哈希</span><b class="ca-mono">{{ document.current.signature.content_hash || '—' }}</b></div>
        </template>
        <div v-for="(citation, index) in citations" :key="`tech-citation-${index}`">
          <span>依据 {{ index + 1 }}</span>
          <b class="ca-mono">{{ citation.field || '—' }} · {{ citation.evidence_id || '—' }}</b>
        </div>
      </div>
    </details>

    <template v-if="canDelete">
      <div class="ca-section-title danger-title">危险操作</div>
      <div class="ca-meta">删除后该文书的所有版本、检查记录与 AI 生成记录都会一并清除且无法恢复。</div>
      <el-button type="danger" plain style="width: 100%; margin-top: 8px" @click="emit('delete')">删除草稿</el-button>
    </template>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { DOCUMENT_SOURCE_LABELS, formatDateTime, labelOf } from '@/utils/caseAssistant'
import { documentSectionLabel } from '@/utils/documentLabels'
import CaHelpTip from '../components/CaHelpTip.vue'

const props = defineProps({
  document: { type: Object, required: true },
  canEdit: { type: Boolean, default: false },
  canSubmit: { type: Boolean, default: false },
  canSubmitAndSign: { type: Boolean, default: false },
  canRevise: { type: Boolean, default: false },
  canGenerate: { type: Boolean, default: false },
  canGenerateRevision: { type: Boolean, default: false },
  generationActive: { type: Boolean, default: false },
  aiGenerationDisabled: { type: Boolean, default: false },
  aiGenerationNotice: { type: String, default: '' },
  canDelete: { type: Boolean, default: false },
  dirty: { type: Boolean, default: false },
  editorStale: { type: Boolean, default: false },
  versionConflict: { type: Boolean, default: false }
})

const emit = defineEmits(['submit', 'submit-sign', 'sign', 'revision', 'generate', 'generate-revision', 'delete'])

const citations = computed(() => {
  const list = props.document?.current?.citations
  return Array.isArray(list) ? list : []
})
</script>

<style scoped>
.actions-title-row { display: flex; align-items: center; gap: 6px; }
.danger-title { color: #9c2a2a; }
.danger-title::before { background: #9c2a2a; }
.side-actions { display: flex; flex-direction: column; gap: 8px; }
.side-actions .el-button { margin-left: 0; }
.side-info { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.side-info > div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; font-size: 12px; line-height: 1.55; }
.side-info span { color: #68716b; }
.side-info b { color: #242724; font-weight: 400; word-break: break-word; }
.citation-item { margin-bottom: 8px; padding: 6px 8px; border-left: 2px solid #cbd3ce; background: #fafcfa; }
.ca-tech-details { margin-top: 12px; padding-top: 10px; border-top: 1px dashed #e1e7e2; color: #68716b; font-size: 12px; }
.ca-tech-details summary { color: #35553d; font-size: 12px; cursor: pointer; }
.ca-tech-details .tech-info { margin-top: 8px; }
</style>
