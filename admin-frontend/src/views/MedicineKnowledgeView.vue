<template>
  <section class="knowledge-library">
    <header class="knowledge-header">
      <div class="knowledge-header-copy">
        <h1>药品知识库</h1>
        <p>核对药品资料并发布到患者端用药助手。</p>
      </div>
      <div class="knowledge-header-actions">
        <el-button :icon="Download" @click="downloadMedicineKnowledgeCsvTemplate">下载 CSV 模板</el-button>
        <el-button :icon="Upload" :loading="importing" @click="openImport">导入 CSV</el-button>
        <input ref="fileInput" class="file-input" type="file" accept=".csv,text/csv" @change="handleImportFile" />
        <el-button type="primary" :icon="Plus" @click="openEditor()">新增药品知识</el-button>
      </div>
    </header>

    <el-alert v-if="error" :title="error" type="error" show-icon :closable="false" />
    <el-alert
      v-if="importResult"
      :title="`已导入 ${importResult.imported} 条，失败 ${importResult.failed} 条`"
      :description="importResult.errors.length ? importResult.errors.join('；') : '导入内容已保存为草稿，请逐条核对来源后发布。'"
      :type="importResult.failed ? 'warning' : 'success'"
      show-icon
      closable
      @close="importResult = null"
    />

    <section class="knowledge-list" aria-labelledby="medicine-list-title">
      <div class="knowledge-list-head">
        <h2 id="medicine-list-title" class="knowledge-list-title">药品条目</h2>
        <span v-if="!loading && !error" class="knowledge-count">共 {{ articles.length }} 条</span>
      </div>
      <el-table class="knowledge-table" v-loading="loading" :data="articles" row-key="id" empty-text="暂无药品知识">
        <el-table-column label="药品" min-width="214">
          <template #default="{ row }">
            <div class="knowledge-entry">
              <strong class="knowledge-entry-title" :title="row.generic_name">{{ row.generic_name }}</strong>
              <div class="knowledge-meta">
                <span class="knowledge-ellipsis" :title="[row.strength, row.dosage_form].filter(Boolean).join(' ')">{{ [row.strength, row.dosage_form].filter(Boolean).join(' ') || '规格与剂型未填写' }}</span>
                <span v-if="row.brand_names.length" class="knowledge-ellipsis medicine-brand" :title="`商品名：${row.brand_names.join('、')}`">{{ row.brand_names.join('、') }}</span>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="版本与状态" width="154">
          <template #default="{ row }">
            <div class="knowledge-version">
              <div class="knowledge-version-line">
                <span>第 {{ row.version }} 版</span>
                <span class="knowledge-status" :class="row.status === 'PUBLISHED' ? 'is-published' : 'is-draft'">{{ statusName[row.status as ManagedMedicineKnowledge['status']] }}</span>
              </div>
              <small v-if="row.published_version && row.published_version !== row.version">患者端可见第 {{ row.published_version }} 版</small>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="source_title" label="来源" min-width="314" class-name="knowledge-source" show-overflow-tooltip />
        <el-table-column label="操作" width="156" align="right">
          <template #default="{ row }">
            <div class="knowledge-actions">
              <el-button link type="primary" @click="openEditor(row)">{{ canEdit(row) ? '编辑' : '查看' }}</el-button>
              <el-button v-if="row.status === 'DRAFT'" link type="primary" :disabled="busy" @click="publish(row)">发布到患者端</el-button>
            </div>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog v-model="editorOpen" class="knowledge-editor" :title="selected ? (readonly ? '查看药品知识' : '编辑药品知识') : '新增药品知识'" width="min(860px, 94vw)" destroy-on-close>
      <el-alert v-if="editorError" :title="editorError" type="error" :closable="false" />
      <el-form label-position="top" :disabled="readonly" class="medicine-form">
        <el-form-item label="通用名称"><el-input v-model="form.generic_name" maxlength="160" /></el-form-item>
        <el-form-item label="规格"><el-input v-model="form.strength" maxlength="120" placeholder="例如：0.25 g" /></el-form-item>
        <el-form-item label="商品名"><el-input v-model="form.brand_names_text" type="textarea" :rows="2" placeholder="每行填写一个商品名" /></el-form-item>
        <el-form-item label="别名"><el-input v-model="form.aliases_text" type="textarea" :rows="2" placeholder="每行填写一个别名或常用称呼" /></el-form-item>
        <el-form-item label="成分"><el-input v-model="form.ingredient" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="剂型"><el-input v-model="form.dosage_form" maxlength="120" placeholder="例如：片剂、胶囊、口服混悬液" /></el-form-item>
        <el-form-item label="给药途径"><el-input v-model="form.route" maxlength="120" placeholder="例如：口服、外用" /></el-form-item>
        <el-form-item label="常见用途"><el-input v-model="form.common_uses_text" type="textarea" :rows="3" placeholder="每行填写一项" /></el-form-item>
        <el-form-item label="用法用量"><el-input v-model="form.directions" type="textarea" :rows="4" /></el-form-item>
        <el-form-item label="儿童用药说明"><el-input v-model="form.pediatric_guidance" type="textarea" :rows="4" /></el-form-item>
        <el-form-item label="禁忌"><el-input v-model="form.contraindications" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="不良反应"><el-input v-model="form.adverse_reactions" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="注意事项"><el-input v-model="form.precautions" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="储存要求"><el-input v-model="form.storage" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="药物相互作用说明"><el-input v-model="form.interaction_notes" type="textarea" :rows="3" /></el-form-item>
        <el-form-item label="资料来源标题"><el-input v-model="form.source_title" maxlength="200" /></el-form-item>
        <el-form-item label="资料来源链接"><el-input v-model="form.source_url" maxlength="500" /></el-form-item>
        <el-form-item label="来源说明"><el-input v-model="form.source_note" type="textarea" :rows="3" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editorOpen = false">关闭</el-button>
        <el-button v-if="!readonly" type="primary" :loading="busy" @click="save">保存草稿</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Plus, Upload } from '@element-plus/icons-vue'
import { medicineKnowledge, type ManagedMedicineKnowledge, type MedicineKnowledgeEntry, type MedicineKnowledgeImportResult } from '@/api/medicine-knowledge'
import { downloadMedicineKnowledgeCsvTemplate } from '@/api/medicine-knowledge-csv'

const statusName: Record<ManagedMedicineKnowledge['status'], string> = { DRAFT: '草稿', PUBLISHED: '已发布' }

interface MedicineKnowledgeForm extends Omit<MedicineKnowledgeEntry, 'brand_names' | 'aliases' | 'common_uses'> {
  brand_names_text: string
  aliases_text: string
  common_uses_text: string
}

const articles = ref<ManagedMedicineKnowledge[]>([])
const selected = ref<ManagedMedicineKnowledge>()
const editorOpen = ref(false)
const loading = ref(false)
const busy = ref(false)
const error = ref('')
const editorError = ref('')
const importing = ref(false)
const importResult = ref<MedicineKnowledgeImportResult | null>(null)
const fileInput = ref<HTMLInputElement>()
const readonly = computed(() => !!selected.value && !canEdit(selected.value))

function emptyForm(): MedicineKnowledgeForm {
  return {
    generic_name: '',
    brand_names_text: '',
    aliases_text: '',
    ingredient: '',
    strength: '',
    dosage_form: '',
    route: '',
    common_uses_text: '',
    directions: '',
    pediatric_guidance: '',
    contraindications: '',
    adverse_reactions: '',
    precautions: '',
    storage: '',
    interaction_notes: '',
    source_title: '',
    source_url: '',
    source_note: '',
  }
}

const form = ref<MedicineKnowledgeForm>(emptyForm())
const canEdit = (row: ManagedMedicineKnowledge) => ['DRAFT', 'PUBLISHED'].includes(row.status)
const message = (cause: unknown) => cause instanceof Error ? cause.message : '操作失败，请重试'

async function load() {
  loading.value = true
  error.value = ''
  try {
    articles.value = (await medicineKnowledge.list()).items
  } catch (cause) {
    error.value = message(cause)
  } finally {
    loading.value = false
  }
}

function openImport() {
  importResult.value = null
  fileInput.value?.click()
}

async function handleImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (!file.name.toLowerCase().endsWith('.csv')) {
    error.value = '请选择 CSV 文件。Excel 文件请先另存为 CSV UTF-8 格式。'
    return
  }
  importing.value = true
  error.value = ''
  importResult.value = null
  try {
    importResult.value = await medicineKnowledge.importCsv(file)
    await load()
    if (!importResult.value.failed) ElMessage.success(`已导入 ${importResult.value.imported} 条药品知识草稿`)
  } catch (cause) {
    error.value = message(cause)
  } finally {
    importing.value = false
  }
}

function listText(values: string[]) {
  return values.join('\n')
}

function toForm(row: ManagedMedicineKnowledge): MedicineKnowledgeForm {
  return {
    generic_name: row.generic_name ?? '',
    brand_names_text: listText(row.brand_names ?? []),
    aliases_text: listText(row.aliases ?? []),
    ingredient: row.ingredient ?? '',
    strength: row.strength ?? '',
    dosage_form: row.dosage_form ?? '',
    route: row.route ?? '',
    common_uses_text: listText(row.common_uses ?? []),
    directions: row.directions ?? '',
    pediatric_guidance: row.pediatric_guidance ?? '',
    contraindications: row.contraindications ?? '',
    adverse_reactions: row.adverse_reactions ?? '',
    precautions: row.precautions ?? '',
    storage: row.storage ?? '',
    interaction_notes: row.interaction_notes ?? '',
    source_title: row.source_title ?? '',
    source_url: row.source_url ?? '',
    source_note: row.source_note ?? '',
  }
}

function openEditor(row?: ManagedMedicineKnowledge) {
  selected.value = row
  form.value = row ? toForm(row) : emptyForm()
  editorError.value = ''
  editorOpen.value = true
}

function toEntry(value: MedicineKnowledgeForm): MedicineKnowledgeEntry {
  const lines = (text: string) => text.split(/\r?\n/).map(item => item.trim()).filter(Boolean)
  return {
    generic_name: value.generic_name.trim(),
    brand_names: lines(value.brand_names_text),
    aliases: lines(value.aliases_text),
    ingredient: (value.ingredient ?? '').trim(),
    strength: (value.strength ?? '').trim(),
    dosage_form: (value.dosage_form ?? '').trim(),
    route: (value.route ?? '').trim(),
    common_uses: lines(value.common_uses_text),
    directions: (value.directions ?? '').trim(),
    pediatric_guidance: (value.pediatric_guidance ?? '').trim(),
    contraindications: (value.contraindications ?? '').trim(),
    adverse_reactions: (value.adverse_reactions ?? '').trim(),
    precautions: (value.precautions ?? '').trim(),
    storage: (value.storage ?? '').trim(),
    interaction_notes: (value.interaction_notes ?? '').trim(),
    source_title: (value.source_title ?? '').trim(),
    source_url: (value.source_url ?? '').trim() || null,
    source_note: (value.source_note ?? '').trim() || null,
  }
}

async function save() {
  const entry = toEntry(form.value)
  if (!entry.generic_name) {
    editorError.value = '请填写药品通用名称'
    return
  }
  if (!entry.directions) {
    editorError.value = '请填写用法用量'
    return
  }
  if (!entry.source_title) {
    editorError.value = '请填写资料来源标题'
    return
  }
  if (busy.value) return
  busy.value = true
  editorError.value = ''
  try {
    if (selected.value) {
      await medicineKnowledge.save(selected.value.id, selected.value.version, entry)
    } else {
      await medicineKnowledge.create(entry)
    }
    editorOpen.value = false
    await load()
  } catch (cause) {
    editorError.value = message(cause)
  } finally {
    busy.value = false
  }
}

async function publish(row: ManagedMedicineKnowledge) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const confirmed = await ElMessageBox.confirm('将这条已核对的药品知识发布到患者端？', '发布药品知识').then(() => true, () => false)
    if (!confirmed) return
    const result = await medicineKnowledge.publish(row.id, row.version)
    ElMessage.success('药品知识已发布')
    articles.value = articles.value.map(item => item.id === row.id ? result : item)
  } catch (cause) {
    error.value = message(cause)
  } finally {
    busy.value = false
  }
}

onMounted(load)
</script>

<style src="./knowledge/KnowledgeLibrary.css"></style>

<style scoped>
.file-input { display: none; }
.medicine-brand { border-left: 1px solid var(--yn-line); padding-left: 8px; }
.medicine-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; }
.medicine-form :deep(.el-form-item) { min-width: 0; }
.medicine-form :deep(.el-input), .medicine-form :deep(.el-textarea) { width: 100%; }
@media (max-width: 680px) {
  .medicine-form { grid-template-columns: 1fr; }
}
</style>
