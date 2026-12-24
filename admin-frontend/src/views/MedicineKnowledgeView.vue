<template>
  <section class="knowledge-page">
    <header class="heading">
      <div>
        <h1>药品知识库</h1>
        <p>维护患者用药查询内容。管理员核对资料后可直接发布到患者端。</p>
      </div>
      <div class="heading-actions">
        <el-button @click="downloadMedicineKnowledgeCsvTemplate">下载 CSV 模板</el-button>
        <el-button :loading="importing" @click="openImport">导入 CSV</el-button>
        <input ref="fileInput" class="file-input" type="file" accept=".csv,text/csv" @change="handleImportFile" />
        <el-button type="primary" @click="openEditor()">新增药品知识</el-button>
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

    <el-table v-loading="loading" :data="articles" row-key="id" empty-text="暂无药品知识">
      <el-table-column label="药品" min-width="230">
        <template #default="{ row }">
          <strong>{{ row.generic_name }}</strong>
          <small>{{ [row.strength, row.dosage_form].filter(Boolean).join(' · ') || '规格与剂型未填写' }}</small>
          <small v-if="row.brand_names.length">商品名：{{ row.brand_names.join('、') }}</small>
        </template>
      </el-table-column>
      <el-table-column label="版本及发布状态" min-width="190">
        <template #default="{ row }">
          <span>第 {{ row.version }} 版 · {{ statusName[row.status as ManagedMedicineKnowledge['status']] }}</span>
          <small v-if="row.published_version">患者端可见第 {{ row.published_version }} 版</small>
        </template>
      </el-table-column>
      <el-table-column label="来源" min-width="180">
        <template #default="{ row }">{{ row.source_title }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="250" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openEditor(row)">{{ canEdit(row) ? '编辑' : '查看' }}</el-button>
          <el-button v-if="row.status === 'DRAFT'" link type="primary" :disabled="busy" @click="publish(row)">发布到患者端</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="editorOpen" :title="selected ? (readonly ? '查看药品知识' : '编辑药品知识') : '新增药品知识'" width="min(860px, 94vw)" destroy-on-close>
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

<style scoped>
.knowledge-page { max-width: 1160px; margin: 0 auto; }
.heading { display: flex; gap: 16px; justify-content: space-between; align-items: center; margin-bottom: 18px; border-bottom: 2px solid #388647; }
.heading-actions { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.file-input { display: none; }
.heading h1 { margin: 0; color: #275e38; }
.heading p { color: #58675d; }
small { display: block; margin-top: 4px; color: #59675c; }
.medicine-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 18px; }
.medicine-form :deep(.el-form-item) { min-width: 0; }
.medicine-form :deep(.el-input), .medicine-form :deep(.el-textarea) { width: 100%; }
@media (max-width: 680px) {
  .heading { align-items: flex-start; flex-direction: column; }
  .heading-actions { width: 100%; }
  .medicine-form { grid-template-columns: 1fr; }
}
</style>
