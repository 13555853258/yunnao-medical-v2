<template>
  <div class="ca-page">
    <button type="button" class="ca-back" @click="goBack">← 返回住院工作台</button>

    <div v-if="loading && !document" class="ca-card"><div class="ca-empty">正在加载文书…</div></div>
    <div v-else-if="fatalError && !document" class="ca-card">
      <div class="ca-error">{{ fatalError }}</div>
      <el-button type="primary" @click="loadAll">重新加载</el-button>
    </div>

    <template v-else-if="document">
      <div class="ca-page-head">
        <div>
          <h1>
            {{ document.title || labelOf(DOC_TYPE_LABELS, document.doc_type) }}
            <el-tag size="small" effect="plain" :type="DOCUMENT_STATUS_TONES[document.status] || 'info'" style="margin-left: 8px; vertical-align: middle">
              {{ labelOf(DOCUMENT_STATUS_LABELS, document.status) }}
            </el-tag>
          </h1>
          <p>
            {{ labelOf(DOC_TYPE_LABELS, document.doc_type) }}
            · 当前版本 v{{ document.current_version }}
            · 文书 <span class="ca-mono">{{ document.document_id }}</span>
            · 住院 <span class="ca-mono">{{ document.encounter_no }}</span>
          </p>
        </div>
        <div class="ca-page-actions">
          <el-button :loading="loading" @click="refreshDocument">刷新</el-button>
          <el-button plain @click="openRevisionDialog">发起修订</el-button>
        </div>
      </div>

      <div v-if="fatalError" class="ca-error" role="alert">{{ fatalError }}</div>

      <div v-if="versionConflict" class="ca-warn" role="alert">
        文书版本已变化（可能其他医生刚保存或 AI 已生成新版本）。你的编辑内容已保留，没有覆盖任何数据。
        <el-button size="small" type="warning" plain style="margin-left: 8px" :loading="loading" @click="refreshDocument">
          刷新最新版本信息
        </el-button>
        <el-button size="small" plain :loading="loading" @click="resetEditorFromCurrent">放弃我的修改并载入最新版本内容</el-button>
      </div>
      <div v-if="editorStale" class="ca-hint" role="alert">
        服务端已有新版本 v{{ staleVersion }}，当前编辑区仍基于旧版本内容。为避免覆盖他人或 AI 的修改，保存已暂停。
        请先点击
        <el-button size="small" text type="primary" :disabled="loading" @click="resetEditorFromCurrent">载入最新版本内容</el-button>
        （会覆盖编辑区当前内容），再重新编辑或保存。
      </div>

      <div class="doc-layout">
        <div class="doc-main">
          <div class="ca-card">
            <div class="ca-card-head">
              <div>
                <h3>文书内容</h3>
                <p>
                  每次保存都会生成不可变的新版本，旧版本和签署不会被覆盖。保存后服务端会自动对新版本发起质控，旧版本的质控结论不再生效。
                </p>
              </div>
              <span v-if="canEdit && dirty" class="ca-chip" style="border-color: #d9b45b; color: #8a5a00; background: #fff8e6">有未保存修改</span>
              <span v-else-if="canEdit" class="ca-meta">编辑中</span>
            </div>

            <div v-if="!canEdit && dirty" class="ca-warn" role="alert" style="margin-bottom: 12px">
              当前文书状态已变为“{{ labelOf(DOCUMENT_STATUS_LABELS, document.status) }}”，不再可编辑；但你在状态变化前有未保存的草稿修改，系统已保留、不会自动提交。
              <el-button size="small" plain style="margin-left: 8px" @click="discardPreservedDraft">放弃未保存的草稿</el-button>
            </div>

            <div v-if="canEdit" class="doc-editor">
              <div v-for="section in sectionKeys" :key="section" class="doc-section">
                <label class="doc-label">{{ section }}</label>
                <el-input
                  v-model="draft.sections[section]"
                  type="textarea"
                  :rows="4"
                  maxlength="10000"
                  show-word-limit
                  :disabled="saving"
                  :placeholder="`请输入“${section}”内容`"
                />
              </div>
              <div class="doc-section">
                <label class="doc-label">叙述性正文（narrative，可选）</label>
                <el-input
                  v-model="draft.narrative"
                  type="textarea"
                  :rows="4"
                  maxlength="50000"
                  :disabled="saving"
                  placeholder="可选的结构化叙述正文；与上方章节内容一并保存"
                />
              </div>
              <div class="doc-section">
                <label class="doc-label">保存原因（必填）</label>
                <el-input v-model="saveReason" maxlength="500" :disabled="saving" placeholder="例如 补充今日查房记录" />
              </div>
              <div class="ca-toolbar" style="margin-bottom: 0">
                <el-button type="primary" :loading="saving" :disabled="saving || editorStale || versionConflict" @click="saveDraft">保存为新草稿版本</el-button>
                <span class="ca-meta">当前基于 v{{ document.current_version }} 编辑；保存成功后生成 v{{ document.current_version + 1 }}。</span>
              </div>
              <div v-if="editError" class="ca-error" style="margin: 10px 0 0">{{ editError }}</div>
            </div>

            <div v-else>
              <div class="ca-hint">
                <template v-if="document.status === 'SUBMITTED'">文书已提交，等待医生签署，当前版本不可再编辑。</template>
                <template v-else-if="document.status === 'SIGNED'">文书已签署，正式内容只读。如确需更正，请点击页面右上角“发起修订”生成新的修订草稿。</template>
                <template v-else-if="document.status === 'ARCHIVED'">文书已归档，正式内容只读。归档后的更正需要走修订流程并重新完成质控与签署。</template>
                <template v-else>当前状态不可编辑。</template>
              </div>
              <div v-for="section in currentSectionKeys" :key="section" class="doc-section">
                <div class="doc-label">{{ section }}</div>
                <div class="doc-readonly ca-pre">{{ document.current?.sections?.[section] || '（空）' }}</div>
              </div>
              <div v-if="document.current?.narrative" class="doc-section">
                <div class="doc-label">叙述性正文（narrative）</div>
                <div class="doc-readonly ca-pre">{{ document.current.narrative }}</div>
              </div>
              <div v-if="dirty" class="doc-section">
                <div class="doc-label">未保存的草稿内容（已保留，当前状态不可提交）</div>
                <div v-for="section in Object.keys(draft.sections)" :key="`draft-${section}`" class="doc-section">
                  <div class="doc-label">{{ section }}</div>
                  <div class="doc-readonly ca-pre">{{ draft.sections[section] || '（空）' }}</div>
                </div>
                <div v-if="draft.narrative" class="doc-section">
                  <div class="doc-label">叙述性正文（narrative）</div>
                  <div class="doc-readonly ca-pre">{{ draft.narrative }}</div>
                </div>
              </div>
            </div>
          </div>

          <div class="ca-card">
            <div class="ca-card-head">
              <div>
                <h3>当前版本质控与缺陷</h3>
                <p>质控结果绑定文书版本。保存或 AI 生成产生新版本后，旧版本的通过状态不能继续沿用。</p>
              </div>
              <div class="ca-inline-actions">
                <el-button :loading="defectsLoading" @click="handleDefectsUpdated">刷新缺陷</el-button>
                <el-button type="primary" plain :loading="qualityCreating" @click="startDocumentQuality">对当前版本发起质控</el-button>
              </div>
            </div>
            <div class="ca-hint">
              提交前必须通过当前版本的确定性规则质控；AI 生成的内容还必须等待 AI 质控完成。存在阻断缺陷时不能提交。
            </div>

            <div v-if="qualityRun" class="run-card">
              <div class="run-head">
                <div class="run-tags">
                  <span class="ca-meta">运行 <span class="ca-mono">{{ qualityRun.run_id }}</span></span>
                  <el-tag size="small" effect="plain" :type="qualityRun.deterministic_status === 'PASS' ? 'success' : 'danger'">
                    {{ labelOf(QUALITY_DETERMINISTIC_LABELS, qualityRun.deterministic_status) }}
                  </el-tag>
                  <el-tag size="small" effect="plain" :type="AI_STATUS_TONES[qualityRun.ai_status] || 'info'">
                    {{ labelOf(AI_STATUS_LABELS, qualityRun.ai_status) }}
                  </el-tag>
                  <span class="ca-meta">阻断 {{ qualityRun.blocker_count ?? 0 }} · 缺陷 {{ qualityRun.defect_count ?? 0 }}</span>
                </div>
                <span class="ca-meta">
                  文书版本 v{{ qualityRun.document_version ?? '—' }}
                  <template v-if="qualityRun.document_version !== document.current_version">（旧版本，已失效）</template>
                  <el-button
                    v-if="['PENDING', 'PROCESSING'].includes(qualityRun.ai_status) && qualityRun.document_version === document.current_version"
                    size="small"
                    text
                    type="primary"
                    :loading="qualityPolling"
                    @click="refreshQualityRun"
                  >刷新状态</el-button>
                </span>
              </div>
              <div v-if="qualityRun.ai_status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
                AI 质控失败：不得视为质控通过。请稍后重新发起质控或由医生人工核查。
              </div>
              <div v-if="qualityRun.document_version !== document.current_version" class="ca-warn" style="margin: 8px 0 0">
                该质控结论属于旧版本，不对当前版本 v{{ document.current_version }} 生效；请重新发起质控。
              </div>
            </div>
            <div v-else class="ca-meta" style="margin-bottom: 10px">
              保存新版本后服务端会自动发起当前版本质控，但自动运行不会返回可追踪的运行编号；请以文书状态与下方缺陷列表为准（可点击“刷新缺陷”查看最新结果）。
              如需新的可追踪运行，可点击“对当前版本发起质控”。
            </div>

            <div v-if="defectsLoading" class="ca-empty">正在加载缺陷…</div>
            <QualityDefectList v-else :defects="defects" :current-version-id="document.current?.version_id || ''" @updated="handleDefectsUpdated" />
          </div>
        </div>

        <div class="doc-side">
          <div class="ca-card">
            <div class="ca-card-head">
              <div><h3>文书状态与操作</h3></div>
            </div>
            <div class="side-actions">
              <el-button
                v-if="canSubmit"
                type="primary"
                style="width: 100%"
                :disabled="dirty || editorStale || versionConflict"
                @click="openSubmitDialog"
              >提交文书</el-button>
              <span v-if="canSubmit && (dirty || editorStale || versionConflict)" class="ca-meta">
                当前有未保存的修改或版本冲突，请先保存/载入最新版本后再提交。
              </span>
              <el-button
                v-if="document.status === 'SUBMITTED'"
                type="primary"
                style="width: 100%"
                @click="openSignDialog"
              >医生签署</el-button>
              <el-button
                v-if="canRevise"
                plain
                style="width: 100%"
                @click="openRevisionDialog"
              >{{ document.status === 'ARCHIVED' ? '归档后修订' : '发起修订' }}</el-button>
              <el-button
                v-if="canGenerate"
                plain
                style="width: 100%"
                :disabled="generationActive"
                @click="openGenerationDialog"
              >AI 生成草稿{{ generationActive ? '（任务处理中）' : '' }}</el-button>
            </div>
            <div class="ca-meta" style="margin-top: 10px">
              <template v-if="canEdit">可编辑状态：保存新版本后，再完成质控、提交与签署。</template>
              <template v-else-if="document.status === 'SUBMITTED'">已提交，下一步由医生核对内容并签署。</template>
              <template v-else-if="document.status === 'SIGNED'">已签署，内容锁定；更正需发起修订并重新质控、签署。</template>
              <template v-else-if="document.status === 'ARCHIVED'">已归档，更正需走修订流程。</template>
              <template v-else>当前状态不可编辑。</template>
            </div>

            <div class="ca-section-title">当前版本信息</div>
            <div class="side-info">
              <div><span>版本</span><b>v{{ document.current_version }}</b></div>
              <div><span>版本 ID</span><b class="ca-mono">{{ document.current?.version_id || '—' }}</b></div>
              <div><span>来源</span><b>{{ labelOf(DOCUMENT_SOURCE_LABELS, document.current?.source_type) }}</b></div>
              <div v-if="document.current?.author_id"><span>作者</span><b class="ca-mono">{{ document.current.author_id }}</b></div>
              <template v-if="document.current?.model_provider">
                <div><span>模型提供方</span><b>{{ document.current.model_provider }}</b></div>
                <div v-if="document.current?.model_name"><span>模型</span><b>{{ document.current.model_name }}</b></div>
              </template>
              <div v-if="document.current?.prompt_version"><span>Prompt 版本</span><b>{{ document.current.prompt_version }}</b></div>
              <div v-if="document.current?.generation_task_id"><span>生成任务</span><b class="ca-mono">{{ document.current.generation_task_id }}</b></div>
              <div v-if="document.current?.revision_of_version"><span>修订自</span><b>v{{ document.current.revision_of_version }}</b></div>
              <div v-if="document.current?.reason"><span>原因</span><b>{{ document.current.reason }}</b></div>
              <div><span>创建时间</span><b>{{ formatDateTime(document.current?.created_at_ms) }}</b></div>
              <div><span>模板</span><b class="ca-mono">{{ document.template_id || '—' }}</b></div>
              <div v-if="document.template_version"><span>模板版本</span><b>v{{ document.template_version }}</b></div>
              <div><span>发生时间</span><b>{{ formatDateTime(document.occurred_at_ms) }}</b></div>
              <div v-if="document.sequence_no"><span>同类序号</span><b>#{{ document.sequence_no }}</b></div>
            </div>

            <template v-if="document.current?.signature">
              <div class="ca-section-title">签署信息</div>
              <div class="side-info">
                <div><span>签署人</span><b class="ca-mono">{{ document.current.signature.signer_id || '—' }}</b></div>
                <div><span>签署时间</span><b>{{ formatDateTime(document.current.signature.signed_at_ms) }}</b></div>
                <div><span>签署声明</span><b>{{ document.current.signature.statement || '—' }}</b></div>
                <div><span>内容哈希</span><b class="ca-mono">{{ document.current.signature.content_hash || '—' }}</b></div>
              </div>
            </template>

            <template v-if="document.current?.citations && document.current.citations.length > 0">
              <div class="ca-section-title">引用来源（{{ document.current.citations.length }}）</div>
              <div v-for="(citation, index) in document.current.citations" :key="index" class="citation-item">
                <div class="ca-meta">
                  <span class="ca-chip ca-mono">{{ citation.field || '—' }}</span>
                  <span class="ca-mono" style="margin-left: 6px">{{ citation.evidence_id || '—' }}</span>
                </div>
                <div class="ca-pre" style="font-size: 13px">{{ citation.quote || '—' }}</div>
              </div>
            </template>
          </div>

          <div class="ca-card">
            <div class="ca-card-head">
              <div><h3>版本历史</h3></div>
              <el-button size="small" text type="primary" :loading="versionsLoading" @click="loadVersions">刷新</el-button>
            </div>
            <div v-if="versions.length === 0" class="ca-empty">暂无版本记录</div>
            <div v-for="version in sortedVersions" :key="version.version_id" class="version-item" :class="{ current: version.version_no === document.current_version }">
              <div class="version-head">
                <strong>v{{ version.version_no }}</strong>
                <span v-if="version.version_no === document.current_version" class="ca-chip">当前版本</span>
                <span v-if="version.signed" class="ca-chip" style="border-color: #9bc2a0; color: #287c39">已签署</span>
                <el-button size="small" text type="primary" @click="previewVersion(version)">查看</el-button>
              </div>
              <div class="ca-meta">
                {{ labelOf(DOCUMENT_SOURCE_LABELS, version.source_type) }}
                <template v-if="version.author_id"> · <span class="ca-mono">{{ version.author_id }}</span></template>
                <template v-if="version.revision_of_version"> · 修订自 v{{ version.revision_of_version }}</template>
                · {{ formatDateTime(version.created_at_ms) }}
              </div>
              <div v-if="version.reason" class="ca-meta">原因：{{ version.reason }}</div>
              <div v-if="version.model_name" class="ca-meta">模型：{{ version.model_provider || '—' }} / {{ version.model_name }}</div>
            </div>
          </div>
        </div>
      </div>

      <!-- AI 生成任务卡片 -->
      <div v-if="generationTask" class="ca-card" style="margin-top: 0">
        <div class="task-head">
          <div class="task-tags">
            <strong>AI 文书生成任务</strong>
            <el-tag size="small" effect="plain" :type="GENERATION_STATUS_TONES[generationTask.status] || 'info'">
              {{ labelOf(GENERATION_STATUS_LABELS, generationTask.status) }}
            </el-tag>
            <span class="ca-meta">{{ labelOf(DOC_TYPE_LABELS, generationTask.doc_type) }} · 任务 <span class="ca-mono">{{ generationTask.task_id }}</span></span>
          </div>
          <div class="ca-inline-actions">
            <el-button
              v-if="['PENDING', 'PROCESSING'].includes(generationTask.status)"
              size="small"
              plain
              :loading="generationRefreshing"
              @click="refreshGenerationTask"
            >刷新状态</el-button>
            <el-button
              v-if="generationTask.status === 'READY'"
              size="small"
              type="primary"
              @click="reloadAfterGeneration"
            >载入 AI 生成结果</el-button>
            <el-button size="small" text @click="clearGenerationTask">收起</el-button>
          </div>
        </div>
        <div v-if="generationAwaitingRefresh" class="ca-warn" style="margin: 8px 0 0" role="alert">
          自动轮询已暂停（任务可能仍未结束）。请点击“刷新状态”确认最新结果，或点击“收起”后重新发起新的生成任务。
        </div>
        <div v-if="generationTask.status === 'READY'" class="ca-hint" style="margin: 8px 0 0">
          AI 已生成候选内容并创建新版本，仍须医生审核、修改、质控、提交与签署。READY 不代表已通过质控或签署。
          结果版本：<span class="ca-mono">{{ generationTask.result_version_id || '—' }}</span>
        </div>
        <div v-else-if="generationTask.status === 'FAILED'" class="ca-warn" style="margin: 8px 0 0">
          AI 生成失败，未创建文书版本。错误码：<span class="ca-mono">{{ generationTask.error_code || '—' }}</span>
          <template v-if="generationTask.error_message">，原因：{{ generationTask.error_message }}</template>。
          FAILED 不会自动恢复，请确认模型配置后由医生重新发起。
        </div>
        <div v-else class="ca-meta" style="margin-top: 6px">
          {{ generationTask.status === 'PENDING' ? '任务已受理，等待处理…' : 'AI 正在生成候选草稿，请稍候…' }}
          （{{ generationTask.model_provider || '模型未配置' }}<template v-if="generationTask.model_name"> / {{ generationTask.model_name }}</template>）
        </div>
      </div>

      <!-- 保存原因、提交、签署、修订、AI 对话框 -->
      <el-dialog v-model="submitVisible" title="提交文书" width="500px" :close-on-click-modal="false">
        <div class="ca-dialog-tip">提交前会检查阻断缺陷与当前版本质控状态；请确认文书内容、质控结果和版本均为最新。</div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="提交原因（必填）" required>
            <el-input v-model="submitReason" maxlength="500" placeholder="例如 完成今日查房记录" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="submitting" @click="submitVisible = false">取消</el-button>
          <el-button type="primary" :loading="submitting" @click="confirmSubmit">确认提交</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="signVisible" title="医生签署" width="560px" :close-on-click-modal="false">
        <div class="ca-dialog-warn">签署后当前版本内容锁定，不可再直接编辑。签署记录会绑定版本号、医生身份、时间和内容哈希。</div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="签署声明（必填，最多 500 字）" required>
            <el-input v-model="signStatement" type="textarea" :rows="3" maxlength="500" show-word-limit />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="signing" @click="signVisible = false">取消</el-button>
          <el-button type="primary" :loading="signing" @click="confirmSign">确认签署</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="revisionVisible" title="发起修订" width="500px" :close-on-click-modal="false">
        <div class="ca-dialog-tip">
          将基于已签署的当前版本创建下一修订草稿；历史版本和签署记录会保留。新版本需要重新完成质控、提交与签署。
        </div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="修订原因（必填）" required>
            <el-input v-model="revisionReason" maxlength="500" placeholder="例如 更正文书中的书写错误" />
          </el-form-item>
        </el-form>
        <template #footer>
          <el-button :disabled="revising" @click="revisionVisible = false">取消</el-button>
          <el-button type="primary" :loading="revising" @click="confirmRevision">确认发起修订</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="generationVisible" title="AI 生成文书草稿" width="580px" :close-on-click-modal="false">
        <div class="ca-dialog-tip">
          生成候选内容是异步任务。READY 只表示已生成可编辑版本，仍需医生审核、质控、提交与签署；FAILED 不会创建版本。
        </div>
        <div v-if="dirty" class="ca-dialog-warn">当前编辑区有未保存修改。AI 生成将基于服务端当前版本创建下一版本，不包含未保存的修改。</div>
        <el-form class="ca-dialog-form" label-position="top">
          <el-form-item label="医生补充要点（可选，最多 8000 字）">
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
          <el-button type="primary" :loading="generationSubmitting" @click="confirmGeneration">创建生成任务</el-button>
        </template>
      </el-dialog>

      <el-dialog v-model="versionPreviewVisible" title="查看历史版本" width="680px">
        <template v-if="versionPreview">
          <div class="ca-meta" style="margin-bottom: 10px">
            v{{ versionPreview.version_no }} · {{ labelOf(DOCUMENT_SOURCE_LABELS, versionPreview.source_type) }}
            · {{ formatDateTime(versionPreview.created_at_ms) }}
            <span v-if="versionPreview.signed"> · 已签署</span>
          </div>
          <div v-for="section in Object.keys(versionPreview.sections || {})" :key="section" class="doc-section">
            <div class="doc-label">{{ section }}</div>
            <div class="doc-readonly ca-pre">{{ versionPreview.sections[section] || '（空）' }}</div>
          </div>
          <div v-if="versionPreview.narrative" class="doc-section">
            <div class="doc-label">叙述性正文（narrative）</div>
            <div class="doc-readonly ca-pre">{{ versionPreview.narrative }}</div>
          </div>
        </template>
        <template #footer>
          <el-button @click="versionPreviewVisible = false">关闭</el-button>
        </template>
      </el-dialog>
    </template>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  createDocumentGenerationTask,
  createQualityRun,
  getDocument,
  getDocumentGenerationTask,
  getQualityRun,
  listDocumentTemplates,
  listDocumentVersions,
  listQualityDefects,
  reviseDocument,
  signDocument,
  submitDocument,
  updateDocumentVersion
} from '@/api/caseAssistant'
import {
  AI_EDITABLE_DOCUMENT_STATUSES,
  AI_STATUS_LABELS,
  AI_STATUS_TONES,
  DOCUMENT_SOURCE_LABELS,
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUS_TONES,
  DOC_TYPE_LABELS,
  EDITABLE_DOCUMENT_STATUSES,
  GENERATION_STATUS_LABELS,
  GENERATION_STATUS_TONES,
  QUALITY_DETERMINISTIC_LABELS,
  SUBMITTABLE_DOCUMENT_STATUSES,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import QualityDefectList from './components/QualityDefectList.vue'

const props = defineProps({
  encounterNo: { type: String, required: true },
  documentId: { type: String, required: true }
})

const router = useRouter()
const DEFAULT_SIGN_STATEMENT = '本人已核对文书内容，确认内容真实、准确，并同意签署。'

const document = ref(null)
const versions = ref([])
const loading = ref(false)
const versionsLoading = ref(false)
const fatalError = ref('')
const editError = ref('')
const versionConflict = ref(false)
const editorStale = ref(false)
const staleVersion = ref(0)

const draft = reactive({ sections: {}, narrative: '' })
const editorBaseline = ref(null)
const templateSections = ref([])
const saveReason = ref('人工修订文书内容')
let templateLoadedFor = ''

const saving = ref(false)
const submitting = ref(false)
const signing = ref(false)
const revising = ref(false)

const submitVisible = ref(false)
const submitReason = ref('提交审签')
const signVisible = ref(false)
const signStatement = ref(DEFAULT_SIGN_STATEMENT)
const revisionVisible = ref(false)
const revisionReason = ref('')
const versionPreviewVisible = ref(false)
const versionPreview = ref(null)

const generationVisible = ref(false)
const generationSubmitting = ref(false)
const generationRefreshing = ref(false)
const generationNotes = ref('')
const generationTask = ref(null)
const generationPolling = ref(false)
let generationTimer = null
let generationAttempts = 0

const qualityRun = ref(null)
const qualityCreating = ref(false)
const qualityPolling = ref(false)
let qualityTimer = null
let qualityAttempts = 0

const defects = ref([])
const defectsLoading = ref(false)
let disposed = false

const canEdit = computed(() =>
  Boolean(document.value && EDITABLE_DOCUMENT_STATUSES.includes(document.value.status))
)
const canGenerate = computed(() =>
  Boolean(document.value && AI_EDITABLE_DOCUMENT_STATUSES.includes(document.value.status))
)
const canSubmit = computed(() =>
  Boolean(document.value && SUBMITTABLE_DOCUMENT_STATUSES.includes(document.value.status))
)
const canRevise = computed(() =>
  Boolean(document.value && ['SIGNED', 'ARCHIVED'].includes(document.value.status) && document.value.current?.signed)
)
const generationActive = computed(() =>
  Boolean(generationTask.value && ['PENDING', 'PROCESSING'].includes(generationTask.value.status)) || generationPolling.value
)
const generationAwaitingRefresh = computed(() =>
  Boolean(
    generationTask.value &&
    ['PENDING', 'PROCESSING'].includes(generationTask.value.status) &&
    !generationPolling.value
  )
)

const sectionKeys = computed(() => {
  const keys = Object.keys(draft.sections)
  if (keys.length > 0) return keys
  return Object.keys(document.value?.current?.sections || {})
})
const currentSectionKeys = computed(() => Object.keys(document.value?.current?.sections || {}))

const sortedVersions = computed(() =>
  [...versions.value].sort((a, b) => Number(b.version_no || 0) - Number(a.version_no || 0))
)

// 与“编辑器基准快照”比较，而不是与最新服务端版本比较：
// 这样在服务端出现新版本后，未编辑过的草稿不会被误判为“有未保存修改”。
// 注意：即使文书状态变为不可编辑，只要本地仍有未保存草稿，dirty 仍应为 true，
// 以便页面保留/展示草稿并维持离开与关闭页面的保护。
const dirty = computed(() => {
  if (!editorBaseline.value) return false
  const base = editorBaseline.value
  const keys = new Set([...Object.keys(base.sections || {}), ...Object.keys(draft.sections || {})])
  for (const key of keys) {
    if (String(draft.sections[key] ?? '') !== String(base.sections[key] ?? '')) return true
  }
  return String(draft.narrative ?? '') !== String(base.narrative ?? '')
})

function normalizeSectionInput(value) {
  return String(value ?? '')
}

function snapshotFromDocument(doc = document.value) {
  const current = doc?.current || {}
  const source = current.sections || {}
  const sourceKeys = Object.keys(source)
  const keys = sourceKeys.length > 0 ? sourceKeys : templateSections.value
  const sections = {}
  keys.forEach((key) => { sections[key] = source[key] ?? '' })
  return {
    version: doc?.current_version ?? 0,
    versionId: current.version_id || '',
    sections,
    narrative: current.narrative || ''
  }
}

function setEditorBaseline(snapshot) {
  editorBaseline.value = {
    version: snapshot.version,
    versionId: snapshot.versionId,
    sections: { ...snapshot.sections },
    narrative: snapshot.narrative
  }
}

function updateEditorBaseline(snapshot) {
  setEditorBaseline(snapshot)
  editorStale.value = false
  staleVersion.value = snapshot.version
  versionConflict.value = false
}

function syncEditorFromDocument() {
  const snapshot = snapshotFromDocument()
  draft.sections = { ...snapshot.sections }
  draft.narrative = snapshot.narrative
  updateEditorBaseline(snapshot)
}

/**
 * 应用服务端返回的最新文书对象：
 * - 版本未变：只更新文书状态（签名/提交/质控状态），保留用户正在编辑的内容；
 * - 版本变了且本地没有未保存修改：自动同步编辑区到最新版本；
 * - 版本变了且本地有未保存修改：保留输入并标记 editorStale，阻止用旧草稿覆盖新版本。
 */
function applyLoadedDocument(nextDoc, { initial = false } = {}) {
  const baseline = editorBaseline.value
  const hadLocalEdits = Boolean(baseline) && dirty.value
  document.value = nextDoc
  versionConflict.value = false
  if (!nextDoc) return
  if (initial || !baseline) {
    syncEditorFromDocument()
    return
  }
  const baselineStillCurrent =
    baseline.version === nextDoc.current_version &&
    baseline.versionId === (nextDoc.current?.version_id || '')
  if (baselineStillCurrent) return
  if (!hadLocalEdits) {
    syncEditorFromDocument()
  } else {
    editorStale.value = true
    staleVersion.value = nextDoc.current_version
  }
}

async function loadTemplateSections(doc = document.value) {
  if (!doc) return
  const key = `${doc.document_id}:${doc.template_id || ''}:${doc.template_version || ''}`
  if (templateLoadedFor === key) return
  try {
    const data = await listDocumentTemplates({ doc_type: doc.doc_type, limit: 100, offset: 0 })
    const templates = Array.isArray(data?.templates) ? data.templates : []
    const bound = templates.find((item) => item.template_id && item.template_id === doc.template_id)
      || templates.find((item) => item.version === doc.template_version && item.published !== false)
      || templates.find((item) => item.published !== false)
      || templates[0]
    templateSections.value = Array.isArray(bound?.sections) ? bound.sections : []
    templateLoadedFor = key
  } catch {
    // 模板只用于在文书章节为空时补齐键，不阻塞编辑
    templateSections.value = []
  }
}

function goBack() {
  router.push({
    name: 'CaseAssistantEncounter',
    params: { encounterNo: props.encounterNo },
    query: { tab: 'documents' }
  })
}

async function loadVersions() {
  versionsLoading.value = true
  try {
    const data = await listDocumentVersions(props.documentId, { limit: 100, offset: 0 })
    versions.value = Array.isArray(data?.versions) ? data.versions : []
  } catch (failure) {
    ElMessage.error(failure?.message || '加载版本历史失败')
  } finally {
    versionsLoading.value = false
  }
}

async function loadDocument() {
  loading.value = true
  try {
    const data = await getDocument(props.documentId)
    const nextDoc = data?.document || null
    if (!nextDoc) {
      if (!document.value) fatalError.value = '服务端未返回文书数据'
      return false
    }
    fatalError.value = ''
    const initial = !document.value || document.value.document_id !== nextDoc.document_id
    if (initial) await loadTemplateSections(nextDoc)
    applyLoadedDocument(nextDoc, { initial })
    return true
  } catch (failure) {
    if (!document.value) fatalError.value = failure?.message || '加载文书失败'
    else ElMessage.error(failure?.message || '刷新文书失败')
    return false
  } finally {
    loading.value = false
  }
}

async function refreshDocument() {
  const ok = await loadDocument()
  await Promise.all([loadVersions(), refreshDefects()])
  if (ok && editorStale.value) {
    ElMessage.info('服务端已有新版本，当前编辑区仍基于旧版本；请载入最新版本内容后再保存')
  }
}

async function loadAll() {
  loading.value = true
  fatalError.value = ''
  editError.value = ''
  try {
    const data = await getDocument(props.documentId)
    const nextDoc = data?.document || null
    if (!nextDoc) {
      document.value = null
      fatalError.value = '服务端未返回文书数据'
      return
    }
    // 先加载模板，再一次性发布文书并初始化编辑区：避免模板请求期间编辑器提前渲染，
    // 用户输入随后被 syncEditorFromDocument() 静默覆盖。
    await loadTemplateSections(nextDoc)
    document.value = nextDoc
    editorBaseline.value = null
    syncEditorFromDocument()
    saveReason.value = '人工修订文书内容'
    versionConflict.value = false
    editorStale.value = false
    await Promise.all([loadVersions(), refreshDefects()])
  } catch (failure) {
    fatalError.value = failure?.message || '加载文书失败'
  } finally {
    loading.value = false
  }
}

async function refreshDefects() {
  if (!document.value) return
  defectsLoading.value = true
  try {
    const data = await listQualityDefects({ document_id: document.value.document_id, limit: 100, offset: 0 })
    defects.value = Array.isArray(data?.defects) ? data.defects : []
  } catch (failure) {
    ElMessage.error(failure?.message || '加载文书缺陷失败')
  } finally {
    defectsLoading.value = false
  }
}

/**
 * 质控运行、缺陷裁决可能改变文书状态（QC_BLOCKED / READY_TO_SUBMIT），只刷新文书元数据。
 */
async function refreshDocumentState() {
  if (!document.value) return
  try {
    const data = await getDocument(document.value.document_id)
    const next = data?.document
    if (!next || next.document_id !== document.value?.document_id) return
    applyLoadedDocument(next)
  } catch {
    // 状态刷新失败不阻塞当前界面，用户可手动点击刷新
  }
}

async function handleDefectsUpdated() {
  await refreshDocumentState()
  await refreshDefects()
}

function stopQualityPolling() {
  if (qualityTimer) clearTimeout(qualityTimer)
  qualityTimer = null
  qualityPolling.value = false
}

function scheduleQualityPoll(runId) {
  if (disposed || qualityTimer) return
  if (qualityAttempts >= 90) {
    stopQualityPolling()
    ElMessage.info('AI 质控仍在处理中，请稍后点击“刷新状态”查看结果')
    return
  }
  qualityAttempts += 1
  qualityPolling.value = true
  qualityTimer = setTimeout(async () => {
    qualityTimer = null
    try {
      const data = await getQualityRun(runId)
      if (!qualityRun.value || qualityRun.value.run_id !== runId) return
      qualityRun.value = { ...qualityRun.value, ...(data?.run || {}) }
      if (data?.run && ['PENDING', 'PROCESSING'].includes(data.run.ai_status)) {
        scheduleQualityPoll(runId)
      } else {
        stopQualityPolling()
        await refreshDocumentState()
        await refreshDefects()
      }
    } catch (failure) {
      stopQualityPolling()
      ElMessage.error(failure?.message || '查询质控运行状态失败')
    }
  }, 2000)
}

async function refreshQualityRun() {
  const runId = qualityRun.value?.run_id
  if (!runId) return
  try {
    const data = await getQualityRun(runId)
    // 请求期间可能已发起新的质控运行（或已清空运行）；旧运行响应必须丢弃，
    // 不能覆盖新运行信息或为旧运行重新调度轮询。
    if (!qualityRun.value || qualityRun.value.run_id !== runId) return
    const run = data?.run
    if (run) {
      qualityRun.value = { ...qualityRun.value, ...run, run_id: runId }
    }
    if (run && ['PENDING', 'PROCESSING'].includes(run.ai_status)) {
      qualityAttempts = 0
      scheduleQualityPoll(runId)
    } else {
      stopQualityPolling()
      await refreshDocumentState()
      await refreshDefects()
    }
  } catch (failure) {
    if (!qualityRun.value || qualityRun.value.run_id !== runId) return
    ElMessage.error(failure?.message || '刷新质控状态失败')
  }
}

async function startDocumentQuality() {
  if (qualityCreating.value || !document.value) return
  qualityCreating.value = true
  try {
    const data = await createQualityRun({
      encounter_no: document.value.encounter_no,
      document_id: document.value.document_id
    })
    const run = data?.run
    if (!run) throw new Error('服务端未返回质控运行结果')
    stopQualityPolling()
    qualityAttempts = 0
    qualityRun.value = run
    ElMessage.success('质控运行已创建')
    if (['PENDING', 'PROCESSING'].includes(run.ai_status)) scheduleQualityPoll(run.run_id)
    await refreshDocumentState()
    await refreshDefects()
  } catch (failure) {
    ElMessage.error(failure?.message || '发起质控失败')
  } finally {
    qualityCreating.value = false
  }
}

async function handleMutationVersionConflict() {
  versionConflict.value = true
  await loadDocument()
  ElMessage.warning('文书版本已变化，已刷新最新状态，请核对后重新操作')
}

async function saveDraft() {
  if (saving.value || !document.value || !canEdit.value) return
  const reason = saveReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写保存原因')
    return
  }
  if (versionConflict.value) {
    ElMessage.warning('文书版本已变化，请先刷新最新版本信息并确认后再保存')
    return
  }
  if (editorStale.value) {
    ElMessage.warning('编辑区内容基于旧版本，请先点击“载入最新版本内容”后再保存')
    return
  }
  if (!dirty.value) {
    ElMessage.warning('文书内容没有修改')
    return
  }

  const payloadSections = {}
  let total = 0
  for (const key of sectionKeys.value) {
    const value = normalizeSectionInput(draft.sections[key])
    if (value.length > 10000) {
      editError.value = `“${key}”内容超过 10000 字限制`
      return
    }
    total += value.length
    payloadSections[key] = value
  }
  if (total > 50000) {
    editError.value = '文书内容总长度超过 50000 字限制'
    return
  }
  if (String(draft.narrative ?? '').length > 50000) {
    editError.value = '叙述性正文超过 50000 字限制'
    return
  }

  saving.value = true
  editError.value = ''
  const submittedSections = { ...payloadSections }
  const submittedNarrative = normalizeSectionInput(draft.narrative)
  const saveDocument = document.value
  const saveDocumentId = saveDocument.document_id
  try {
    const previousVersion = saveDocument.current_version
    const previousVersionId = saveDocument.current?.version_id || ''
    const data = await updateDocumentVersion(saveDocumentId, {
      expected_version: previousVersion,
      sections: submittedSections,
      narrative: submittedNarrative,
      reason
    })
    const updated = data?.document
    if (!updated) throw new Error('服务端未返回保存后的文书')
    const current = document.value
    const currentVersionId = current?.current?.version_id || ''
    const switchedDocument = !current || current.document_id !== saveDocumentId
    // 保存请求挂起期间，刷新/状态同步可能已经载入了更新的版本或状态；
    // 此时迟到的保存响应不能把文书版本与状态回退到旧结果。
    const documentChangedDuringSave =
      switchedDocument ||
      current.current_version !== previousVersion ||
      currentVersionId !== previousVersionId
    if (!switchedDocument) {
      if (!documentChangedDuringSave) {
        document.value = updated
        if (updated.current_version !== previousVersion) {
          stopQualityPolling()
          qualityRun.value = null
        }
      } else if (
        updated.current_version !== previousVersion &&
        current.current_version <= updated.current_version
      ) {
        // 保存期间已载入的正是本次保存生成的新版本（或更早的中间态），旧版本质控结论同样已失效。
        stopQualityPolling()
        qualityRun.value = null
      }
      const savedSnapshot = snapshotFromDocument(updated)
      const draftMatchesSubmitted =
        sectionKeys.value.every(
          (key) => normalizeSectionInput(draft.sections[key]) === normalizeSectionInput(submittedSections[key])
        ) && normalizeSectionInput(draft.narrative) === submittedNarrative
      if (!documentChangedDuringSave) {
        if (draftMatchesSubmitted) {
          syncEditorFromDocument()
        } else {
          // 保存请求进行期间编辑区又产生了新输入：以刚保存的版本为基线保留新输入，不能静默覆盖。
          updateEditorBaseline(savedSnapshot)
        }
      } else {
        // 保存成功对应的基准仍是服务端实际返回的保存结果；草稿保留用户当前输入（含请求期间输入）。
        // 若当前已载入的文书与该保存结果不同，保持 editorStale 提示，且不要清除现有冲突提示。
        setEditorBaseline(savedSnapshot)
        const currentMatchesSaved =
          current.current_version === savedSnapshot.version &&
          (current.current?.version_id || '') === savedSnapshot.versionId
        if (currentMatchesSaved) {
          editorStale.value = false
          staleVersion.value = savedSnapshot.version
        } else {
          editorStale.value = true
          staleVersion.value = current.current_version || savedSnapshot.version
        }
      }
      saveReason.value = '人工修订文书内容'
    }
    // 若保存挂起期间已切到另一份文书，旧文书的保存结果只提示成功，不得改写新文书的基线、脏状态或提示。
    ElMessage.success(`已保存为 v${updated.current_version}，服务端已自动发起当前版本质控`)
    await Promise.all([loadVersions(), refreshDefects()])
  } catch (failure) {
    if (document.value?.document_id !== saveDocumentId) {
      ElMessage.error(failure?.message || '上一份文书保存失败')
      return
    }
    if (failure?.code === 40901) {
      versionConflict.value = true
      editError.value = ''
      const ok = await loadDocument()
      if (ok) {
        ElMessage.warning('文书版本已变化，已获取最新版本信息；你的输入仍保留，请先载入最新版本内容后再保存')
      } else {
        ElMessage.warning('文书版本已变化，你的输入已保留；请刷新最新版本信息后重新确认保存')
      }
    } else {
      editError.value = failure?.message || '保存文书失败'
      ElMessage.error(editError.value)
    }
  } finally {
    saving.value = false
  }
}

/**
 * 放弃本地草稿并载入最新版本内容：必须真正向服务端重新获取最新文书。
 * 失败时保留当前草稿、版本冲突/旧版本提示，不得把本地旧内容当作“最新版本”。
 */
async function resetEditorFromCurrent() {
  if (loading.value) return
  const targetId = document.value?.document_id || props.documentId
  if (!targetId) return
  loading.value = true
  try {
    const data = await getDocument(targetId)
    const nextDoc = data?.document || null
    if (!nextDoc || nextDoc.document_id !== targetId) {
      throw new Error('服务端未返回最新文书')
    }
    if (props.documentId !== targetId) return
    await loadTemplateSections(nextDoc)
    document.value = nextDoc
    syncEditorFromDocument()
    fatalError.value = ''
    editError.value = ''
    ElMessage.success('已载入最新版本内容')
    await Promise.all([loadVersions(), refreshDefects()])
  } catch (failure) {
    ElMessage.error(failure?.message || '获取最新版本失败，请稍后重试')
  } finally {
    loading.value = false
  }
}

function discardPreservedDraft() {
  syncEditorFromDocument()
  ElMessage.info('已放弃未保存的草稿修改')
}

function openSubmitDialog() {
  if (versionConflict.value) {
    ElMessage.warning('文书版本已变化，请先刷新最新版本信息并确认后再提交')
    return
  }
  if (editorStale.value) {
    ElMessage.warning('编辑区内容基于旧版本，请先载入最新版本内容后再提交')
    return
  }
  if (dirty.value) {
    ElMessage.warning('当前有未保存的修改，请先保存为新草稿版本后再提交')
    return
  }
  submitReason.value = '提交审签'
  submitVisible.value = true
}

async function confirmSubmit() {
  if (submitting.value || !document.value) return
  const reason = submitReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写提交原因')
    return
  }
  submitting.value = true
  try {
    const data = await submitDocument(document.value.document_id, {
      expected_version: document.value.current_version,
      reason
    })
    document.value = data?.document || document.value
    submitVisible.value = false
    ElMessage.success('文书已提交，等待医生签署')
    await loadVersions()
  } catch (failure) {
    if (failure?.code === 40901) {
      await handleMutationVersionConflict()
      submitVisible.value = false
    } else {
      ElMessage.error(failure?.message || '提交文书失败')
    }
  } finally {
    submitting.value = false
  }
}

function openSignDialog() {
  signStatement.value = DEFAULT_SIGN_STATEMENT
  signVisible.value = true
}

async function confirmSign() {
  if (signing.value || !document.value) return
  const statement = signStatement.value.trim()
  if (!statement) {
    ElMessage.warning('请填写签署声明')
    return
  }
  if (statement.length > 500) {
    ElMessage.warning('签署声明最多 500 字')
    return
  }
  signing.value = true
  try {
    const data = await signDocument(document.value.document_id, {
      expected_version: document.value.current_version,
      statement
    })
    document.value = data?.document || document.value
    signVisible.value = false
    ElMessage.success('文书已签署')
    await loadVersions()
  } catch (failure) {
    if (failure?.code === 40901) {
      await handleMutationVersionConflict()
      signVisible.value = false
    } else {
      ElMessage.error(failure?.message || '签署文书失败')
    }
  } finally {
    signing.value = false
  }
}

function carryEditsIntoRevision() {
  const baseline = editorBaseline.value
  const editedSections = Object.entries(draft.sections).filter(
    ([key, value]) => normalizeSectionInput(value) !== normalizeSectionInput(baseline.sections[key])
  )
  const narrative = draft.narrative
  const narrativeEdited = normalizeSectionInput(narrative) !== normalizeSectionInput(baseline.narrative)

  syncEditorFromDocument()
  Object.assign(draft.sections, Object.fromEntries(editedSections))
  if (narrativeEdited) draft.narrative = narrative
}

function openRevisionDialog() {
  if (!canRevise.value) {
    ElMessage.warning('只有已签署的当前版本才能发起修订')
    return
  }
  revisionReason.value = ''
  revisionVisible.value = true
}

async function confirmRevision() {
  if (revising.value || !document.value) return
  const reason = revisionReason.value.trim()
  if (!reason) {
    ElMessage.warning('请填写修订原因')
    return
  }
  const documentId = document.value.document_id
  const signedVersion = document.value.current_version
  revising.value = true
  try {
    const data = await reviseDocument(documentId, { expected_version: signedVersion, reason })
    if (disposed || props.documentId !== documentId) return
    const updated = data?.document
    if (!updated) throw new Error('服务端未返回修订后的文书')
    revisionVisible.value = false
    if (document.value?.current_version > updated.current_version) return

    stopQualityPolling()
    qualityRun.value = null
    if (updated.current_version !== signedVersion + 1) {
      applyLoadedDocument(updated)
    } else {
      document.value = updated
      if (dirty.value) {
        carryEditsIntoRevision()
      } else {
        syncEditorFromDocument()
        saveReason.value = '人工修订文书内容'
      }
    }

    if (dirty.value) {
      ElMessage.success('已创建修订草稿。之前的修改仍未保存，请核对内容后继续。')
    } else {
      ElMessage.success('已创建修订草稿，请修改后重新保存、质控、提交与签署')
    }
    await Promise.all([loadVersions(), refreshDefects()])
  } catch (failure) {
    if (disposed || props.documentId !== documentId) return
    if (failure?.code === 40901) {
      await handleMutationVersionConflict()
      revisionVisible.value = false
    } else {
      ElMessage.error(failure?.message || '发起修订失败')
    }
  } finally {
    revising.value = false
  }
}

function openGenerationDialog() {
  if (!canGenerate.value) {
    ElMessage.warning('只有草稿或待审核状态的文书可以使用 AI 生成')
    return
  }
  if (generationActive.value) {
    if (generationAwaitingRefresh.value) {
      ElMessage.warning('AI 生成任务状态尚未确认，请先点击任务卡片上的“刷新状态”，或点击“收起”后重新发起')
    } else {
      ElMessage.warning('已有 AI 生成任务正在处理中，请等待任务完成或失败')
    }
    return
  }
  generationNotes.value = ''
  generationVisible.value = true
}

function clearGenerationTask() {
  stopGenerationPolling()
  generationTask.value = null
}

function stopGenerationPolling() {
  if (generationTimer) clearTimeout(generationTimer)
  generationTimer = null
  generationPolling.value = false
}

function scheduleGenerationPoll(taskId) {
  if (disposed || generationTimer) return
  if (!taskId) return
  if (generationAttempts >= 90) {
    stopGenerationPolling()
    ElMessage.info('AI 生成任务仍在处理中，请点击任务卡片上的“刷新状态”继续确认')
    return
  }
  generationAttempts += 1
  generationPolling.value = true
  generationTimer = setTimeout(async () => {
    generationTimer = null
    try {
      const data = await getDocumentGenerationTask(taskId)
      if (!generationTask.value || generationTask.value.task_id !== taskId) return
      const task = data?.task
      if (task) generationTask.value = { ...generationTask.value, ...task }
      if (task && ['PENDING', 'PROCESSING'].includes(task.status)) {
        scheduleGenerationPoll(taskId)
      } else {
        stopGenerationPolling()
        if (task?.status === 'READY') await reloadAfterGeneration()
      }
    } catch (failure) {
      stopGenerationPolling()
      ElMessage.error(`${failure?.message || '查询 AI 生成任务失败'}，请点击任务卡片上的“刷新状态”重试`)
    }
  }, 2000)
}

async function refreshGenerationTask() {
  const taskId = generationTask.value?.task_id
  if (!taskId || generationRefreshing.value) return
  generationRefreshing.value = true
  try {
    const data = await getDocumentGenerationTask(taskId)
    if (!generationTask.value || generationTask.value.task_id !== taskId) return
    const task = data?.task
    if (task) generationTask.value = { ...generationTask.value, ...task }
    if (task && ['PENDING', 'PROCESSING'].includes(task.status)) {
      generationAttempts = 0
      scheduleGenerationPoll(taskId)
    } else {
      stopGenerationPolling()
      if (task?.status === 'READY') await reloadAfterGeneration()
    }
  } catch (failure) {
    ElMessage.error(failure?.message || '刷新 AI 生成任务失败')
  } finally {
    generationRefreshing.value = false
  }
}

async function confirmGeneration() {
  if (generationSubmitting.value || !document.value) return
  generationSubmitting.value = true
  try {
    const data = await createDocumentGenerationTask({
      encounter_no: document.value.encounter_no,
      document_id: document.value.document_id,
      doc_type: document.value.doc_type,
      clinician_notes: generationNotes.value.trim() || undefined
    })
    const task = data?.task
    if (!task?.task_id) throw new Error('服务端未返回生成任务编号')
    stopGenerationPolling()
    generationAttempts = 0
    generationTask.value = task
    generationVisible.value = false
    ElMessage.success('AI 生成任务已受理')
    if (['PENDING', 'PROCESSING'].includes(task.status)) scheduleGenerationPoll(task.task_id)
    else if (task.status === 'READY') await reloadAfterGeneration()
  } catch (failure) {
    ElMessage.error(failure?.message || '创建 AI 生成任务失败')
  } finally {
    generationSubmitting.value = false
  }
}

async function reloadAfterGeneration() {
  await loadDocument()
  await loadVersions()
  stopQualityPolling()
  qualityRun.value = null
  await refreshDefects()
  if (generationTask.value?.status === 'READY') {
    if (editorStale.value) {
      ElMessage.warning('AI 已生成新版本，但当前编辑区有未保存修改，未自动覆盖；请载入最新版本内容后再编辑')
    } else {
      ElMessage.success('AI 生成结果已载入，请审核内容并重新质控、提交与签署')
    }
  }
}

function previewVersion(version) {
  versionPreview.value = version
  versionPreviewVisible.value = true
}

watch(
  [() => props.encounterNo, () => props.documentId],
  () => {
    revisionVisible.value = false
    stopQualityPolling()
    stopGenerationPolling()
    document.value = null
    versions.value = []
    defects.value = []
    templateSections.value = []
    editorBaseline.value = null
    templateLoadedFor = ''
    staleVersion.value = 0
    qualityRun.value = null
    generationTask.value = null
    generationRefreshing.value = false
    versionConflict.value = false
    editorStale.value = false
    loadAll()
  }
)

function confirmLeavingDraft() {
  if (dirty.value) {
    try {
      return window.confirm('当前文书有未保存的修改，确定离开吗？')
    } catch {
      return true
    }
  }
  return true
}

onBeforeRouteLeave(confirmLeavingDraft)
onBeforeRouteUpdate((to, from) => {
  const sameDocument = to.params.documentId === from.params.documentId &&
    to.params.encounterNo === from.params.encounterNo
  return sameDocument || confirmLeavingDraft()
})

function handleBeforeUnload(event) {
  if (dirty.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}

onMounted(() => {
  loadAll()
  window.addEventListener('beforeunload', handleBeforeUnload)
})

onBeforeUnmount(() => {
  disposed = true
  stopGenerationPolling()
  stopQualityPolling()
  window.removeEventListener('beforeunload', handleBeforeUnload)
})
</script>

<style scoped>
.doc-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.doc-main { min-width: 0; }
.doc-side { min-width: 0; }
.doc-section { margin-bottom: 14px; }
.doc-label { display: block; margin-bottom: 6px; color: #34443a; font-size: 13px; font-weight: 600; }
.doc-readonly { padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; font-size: 13px; min-height: 38px; }
.side-actions { display: flex; flex-direction: column; gap: 8px; }
.side-actions .el-button { margin-left: 0; }
.side-info { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
.side-info > div { display: grid; grid-template-columns: 92px minmax(0, 1fr); gap: 8px; font-size: 12px; line-height: 1.55; }
.side-info span { color: #68716b; }
.side-info b { color: #242724; font-weight: 400; word-break: break-word; }
.version-item { margin-bottom: 8px; padding: 8px 10px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fff; }
.version-item.current { border-color: #9bc2a0; background: #f7fbf8; }
.version-head { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 3px; }
.version-head strong { color: #242724; font-size: 14px; }
.version-head .el-button { margin-left: auto; }
.citation-item { margin-bottom: 8px; padding: 6px 8px; border-left: 2px solid #cbd3ce; background: #fafcfa; }
.task-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.task-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.run-card { margin-bottom: 10px; padding: 10px 12px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.run-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.run-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
@media (max-width: 1080px) {
  .doc-layout { grid-template-columns: minmax(0, 1fr); }
}
</style>
