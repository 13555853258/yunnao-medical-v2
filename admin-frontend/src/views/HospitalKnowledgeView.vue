<template>
  <section class="knowledge">
    <header class="heading">
      <div><h1>医院知识库</h1><p>录入就医指引，提交医生审核。审核通过后可发布到患者端「就医帮助」。</p></div>
      <el-button type="primary" @click="openEditor()">新增条目</el-button>
    </header>
    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    <el-table v-loading="loading" :data="articles" row-key="id" empty-text="暂无知识条目">
      <el-table-column label="问题" min-width="220">
        <template #default="{ row }"><strong>{{ row.question }}</strong><small>{{ knowledgeCategories[row.category as KnowledgeEntry['category']] }} · {{ row.source_title }}</small></template>
      </el-table-column>
      <el-table-column label="版本及状态" min-width="170">
        <template #default="{ row }"><span>第 {{ row.version }} 版 · {{ statusName[row.status as ManagedKnowledge['status']] }}</span><small v-if="row.published_version">患者端可见第 {{ row.published_version }} 版</small><small v-if="row.review_note">{{ row.review_note }}</small></template>
      </el-table-column>
      <el-table-column label="操作" min-width="250">
        <template #default="{ row }">
          <el-button link type="primary" @click="openEditor(row)">{{ canEdit(row) ? '编辑' : '查看' }}</el-button>
          <el-button v-if="row.status === 'DRAFT'" link type="primary" :disabled="busy" @click="advance(row, 'submit')">提交审核</el-button>
          <el-button v-if="row.status === 'APPROVED'" link type="primary" :disabled="busy" @click="advance(row, 'publish')">发布</el-button>
          <el-button v-if="row.published_version" link type="primary" @click="showFeedback(row)">查看反馈</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="editorOpen" :title="selected ? '知识条目' : '新增条目'" width="min(680px, 94vw)">
      <el-alert v-if="editorError" :title="editorError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="readonly">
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
        <el-button v-if="!readonly" type="primary" :loading="busy" @click="save">保存草稿</el-button>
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
import { computed, onMounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { hospitalKnowledge, knowledgeCategories } from '@/api/hospital-knowledge'
import type { KnowledgeEntry, ManagedKnowledge } from '@/api/hospital-knowledge'

const statusName = { DRAFT: '草稿', PENDING_REVIEW: '待审核', APPROVED: '审核通过', REJECTED: '退回修改', PUBLISHED: '已发布' }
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
const canEdit = (row: ManagedKnowledge) => ['DRAFT', 'REJECTED', 'PUBLISHED'].includes(row.status)
const readonly = computed(() => !!selected.value && !canEdit(selected.value))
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

async function advance(row: ManagedKnowledge, action: 'submit' | 'publish') {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (action === 'publish' && !await ElMessageBox.confirm('将这个已审核版本发布到患者端？', '发布知识条目').then(() => true, () => false)) return
    await hospitalKnowledge.advance(row.id, row.version, action)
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

<style scoped>
.knowledge { max-width: 1160px; margin: 0 auto; }
.heading { display: flex; gap: 16px; justify-content: space-between; align-items: center; margin-bottom: 18px; border-bottom: 2px solid #388647; }
.heading h1 { margin: 0; color: #275e38; }
.heading p { color: #58675d; }
small { display: block; margin-top: 4px; color: #59675c; }
</style>
