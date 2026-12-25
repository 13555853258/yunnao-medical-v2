<template>
  <section class="knowledge-library">
    <header class="knowledge-header">
      <div class="knowledge-header-copy">
        <h1>医院知识库</h1>
        <p>核对就医指引、适用范围和来源后，发布到患者端「就医帮助」。</p>
      </div>
      <div class="knowledge-header-actions">
        <el-button type="primary" :icon="Plus" :disabled="busy" @click="openEditor()">新增条目</el-button>
      </div>
    </header>
    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    <section class="knowledge-list" aria-labelledby="hospital-list-title">
      <div class="knowledge-list-head">
        <h2 id="hospital-list-title" class="knowledge-list-title">知识条目</h2>
        <span v-if="!loading && !error" class="knowledge-count">共 {{ articles.length }} 条</span>
      </div>
      <el-table class="knowledge-table" v-loading="loading" :data="articles" row-key="id" empty-text="暂无知识条目">
        <el-table-column label="问题" min-width="246">
          <template #default="{ row }">
            <div class="knowledge-entry">
              <strong class="knowledge-entry-title" :title="row.question">{{ row.question }}</strong>
              <div class="knowledge-meta">
                <span class="knowledge-category">{{ knowledgeCategories[row.category as KnowledgeEntry['category']] }}</span>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="版本与状态" width="154">
          <template #default="{ row }">
            <div class="knowledge-version">
              <div class="knowledge-version-line">
                <span>第 {{ row.version }} 版</span>
                <span class="knowledge-status" :class="row.status === 'PUBLISHED' ? 'is-published' : 'is-draft'">
                  {{ row.status === 'PUBLISHED' ? '已发布' : '草稿' }}
                </span>
              </div>
              <small v-if="row.published_version">患者端可见第 {{ row.published_version }} 版</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="source_title" label="来源" min-width="234" class-name="knowledge-source" show-overflow-tooltip />
        <el-table-column label="操作" width="180" align="right">
          <template #default="{ row }">
            <div class="knowledge-actions">
              <el-button link type="primary" :disabled="busy" @click="openEditor(row)">编辑</el-button>
              <el-button v-if="row.status !== 'PUBLISHED'" link type="primary" :disabled="busy" @click="publish(row)">发布</el-button>
              <el-button v-if="row.published_version" link type="primary" @click="showFeedback(row)">查看反馈</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog v-model="editorOpen" class="knowledge-editor" :title="selected ? '知识条目' : '新增条目'" width="min(680px, 94vw)">
      <el-alert v-if="editorError" :title="editorError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="busy">
        <el-form-item label="分类"><el-select v-model="form.category"><el-option v-for="(label, key) in knowledgeCategories" :key="key" :value="key" :label="label" /></el-select></el-form-item>
        <el-form-item label="问题"><el-input v-model="form.question" maxlength="160" /></el-form-item>
        <el-form-item label="发布内容"><el-input v-model="form.answer" type="textarea" :rows="5" maxlength="4000" /></el-form-item>
        <el-form-item label="院区"><el-input v-model="form.campus" /></el-form-item>
        <el-form-item v-if="form.category === 'EXAM_PREPARATION'" label="检查名称"><el-input v-model="form.exam_name" /></el-form-item>
        <el-form-item label="来源标题"><el-input v-model="form.source_title" /></el-form-item>
        <el-form-item label="来源链接"><el-input v-model="form.source_url" /></el-form-item>
        <el-form-item label="来源说明"><el-input v-model="form.source_note" placeholder="可填写院内公告、窗口或核对方式" /></el-form-item>
        <el-form-item v-if="form.category === 'LOCATION'" label="导航地点编号"><el-input v-model="form.navigation_location_id" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editorOpen = false">关闭</el-button>
        <el-button type="primary" :loading="busy" @click="save">保存草稿</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="feedbackOpen" title="患者反馈" width="min(620px, 94vw)">
      <el-alert v-if="feedbackError" :title="feedbackError" type="error" :closable="false" />
      <el-table v-else v-loading="feedbackLoading" :data="feedback" empty-text="暂无反馈">
        <el-table-column prop="version" label="版本" width="70" />
        <el-table-column label="评价" width="90"><template #default="{ row }">{{ row.helpful ? '有帮助' : '无帮助' }}</template></el-table-column>
        <el-table-column prop="reason" label="说明" />
        <el-table-column label="提交时间" min-width="155"><template #default="{ row }">{{ new Date(row.updated_at_ms).toLocaleString('zh-CN') }}</template></el-table-column>
      </el-table>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { hospitalKnowledge, knowledgeCategories } from '@/api/hospital-knowledge'
import type { KnowledgeEntry, ManagedKnowledge } from '@/api/hospital-knowledge'

const articles = ref<ManagedKnowledge[]>([])
const selected = ref<ManagedKnowledge>()
const editorOpen = ref(false)
const feedbackOpen = ref(false)
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const editorError = ref('')
const feedbackError = ref('')
const feedbackLoading = ref(false)
const feedback = ref<Awaited<ReturnType<typeof hospitalKnowledge.feedback>>['items']>([])
const message = (cause: unknown) => cause instanceof Error ? cause.message : '操作失败，请重试'
const empty = (): KnowledgeEntry => ({
  category: 'FIRST_VISIT', question: '', answer: '', campus: '', exam_name: '',
  source_title: '', source_url: '', source_note: '', navigation_location_id: '',
})
const form = ref(empty())

async function load() {
  loading.value = true
  error.value = ''
  try { articles.value = (await hospitalKnowledge.list()).items }
  catch (cause) { error.value = message(cause) }
  finally { loading.value = false }
}

function openEditor(row?: ManagedKnowledge) {
  selected.value = row
  const fields = empty()
  form.value = row ? Object.assign(fields, Object.fromEntries(
    (Object.keys(fields) as Array<keyof KnowledgeEntry>).map(key => [key, row[key] ?? ''])
  )) : fields
  editorError.value = ''
  editorOpen.value = true
}

async function save() {
  if (busy.value) return
  busy.value = true
  editorError.value = ''
  const entry = {
    ...form.value,
    exam_name: form.value.category === 'EXAM_PREPARATION' ? form.value.exam_name : null,
    navigation_location_id: form.value.category === 'LOCATION' ? form.value.navigation_location_id : null,
  }
  try {
    if (selected.value) await hospitalKnowledge.save(selected.value.id, selected.value.version, entry)
    else await hospitalKnowledge.create(entry)
    editorOpen.value = false
    await load()
  } catch (cause) { editorError.value = message(cause) }
  finally { busy.value = false }
}

async function publish(row: ManagedKnowledge) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const confirmed = await ElMessageBox.confirm(
      '请确认已核对指引内容、适用范围和来源。发布后，患者可在「就医帮助」中查看此版本。',
      '发布知识条目',
      { type: 'warning', confirmButtonText: '确认发布' },
    ).then(() => true, () => false)
    if (!confirmed) return
    await hospitalKnowledge.publish(row.id, row.version)
    await load()
  } catch (cause) { error.value = message(cause) }
  finally { busy.value = false }
}

async function showFeedback(row: ManagedKnowledge) {
  feedbackError.value = ''
  feedback.value = []
  feedbackOpen.value = true
  feedbackLoading.value = true
  try { feedback.value = (await hospitalKnowledge.feedback(row.id)).items }
  catch (cause) { feedbackError.value = message(cause) }
  finally { feedbackLoading.value = false }
}

onMounted(load)
</script>

<style src="./knowledge/KnowledgeLibrary.css"></style>
