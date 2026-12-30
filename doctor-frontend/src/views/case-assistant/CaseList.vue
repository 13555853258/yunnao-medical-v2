<template>
  <div class="ca-page">
    <div class="ca-page-head">
      <div>
        <h1>病案列表</h1>
        <p>维护患者住院病案，办理预入院并进入住院工作台。</p>
      </div>
      <div class="ca-page-actions">
        <el-button :loading="loading" @click="load">刷新</el-button>
        <el-button type="primary" @click="openCreate">新建病案</el-button>
      </div>
    </div>

    <div class="ca-card">
      <div class="ca-toolbar">
        <el-input
          v-model="filters.patient_id"
          class="ca-grow"
          placeholder="按患者编号筛选，例如 P10001"
          clearable
          @keyup.enter="search"
          @clear="search"
        />
        <el-button type="primary" plain @click="search">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <span class="ca-meta">仅显示当前医生授权范围内的病案。</span>
      </div>

      <div v-if="error" class="ca-error">
        {{ error }}
        <el-button size="small" text type="primary" @click="load">重试</el-button>
      </div>

      <el-table v-loading="loading" :data="cases" empty-text="暂无病案" style="width: 100%">
        <el-table-column label="病案号" min-width="170">
          <template #default="{ row }">
            <router-link
              class="ca-link"
              :to="{ name: 'CaseAssistantCaseDetail', params: { caseNo: row.case_no } }"
            >{{ row.case_no }}</router-link>
          </template>
        </el-table-column>
        <el-table-column label="患者编号" prop="patient_id" min-width="110" />
        <el-table-column label="姓名" min-width="100">
          <template #default="{ row }">{{ profileValueText(row.profile, row.field_states, 'display_name') }}</template>
        </el-table-column>
        <el-table-column label="性别 / 年龄" min-width="110">
          <template #default="{ row }">
            {{ profileValueText(row.profile, row.field_states, 'gender') }} /
            {{ profileValueText(row.profile, row.field_states, 'age') }}
          </template>
        </el-table-column>
        <el-table-column label="过敏史" min-width="170">
          <template #default="{ row }">
            <span :class="{ 'ca-warn-text': ['NOT_PROVIDED', 'IMPORT_FAILED', 'CONFLICT'].includes(row.field_states?.allergies) }">
              {{ profileValueText(row.profile, row.field_states, 'allergies') }}
            </span>
            <el-tag
              v-if="row.field_states?.allergies && row.field_states.allergies !== 'AVAILABLE'"
              size="small"
              effect="plain"
              class="ca-inline-tag"
              :type="FIELD_STATE_TONES[row.field_states.allergies] || 'info'"
            >{{ profileFieldState(row.field_states.allergies) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="版本" width="72">
          <template #default="{ row }">v{{ row.version ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="最近更新" min-width="140">
          <template #default="{ row }">{{ formatDateTime(row.updated_at_ms || row.created_at_ms) }}</template>
        </el-table-column>
        <el-table-column label="标记" width="80">
          <template #default="{ row }">
            <span v-if="row.demo" class="ca-demo">演示数据</span>
            <span v-else class="ca-muted">—</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button
              size="small"
              type="primary"
              link
              @click="router.push({ name: 'CaseAssistantCaseDetail', params: { caseNo: row.case_no } })"
            >查看病案</el-button>
          </template>
        </el-table-column>
      </el-table>

      <CaPager
        v-model:page="page"
        v-model:limit="limit"
        :count="cases.length"
        :loading="loading"
        may-have-more
      />
    </div>

    <el-dialog v-model="createVisible" title="新建住院病案" width="480px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="新建住院病案说明" text="同一患者只需建立一份病案；重复创建会直接打开已有病案。" />
      </div>
      <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submitCreate">
        <el-form-item label="患者编号（必填）" required>
          <el-input v-model="createForm.patient_id" placeholder="例如 P10001" maxlength="64" clearable />
        </el-form-item>
        <el-form-item label="建档原因（可选）">
          <el-input v-model="createForm.reason" placeholder="例如 首次住院评估" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="creating" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="submitCreate">创建 / 打开病案</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { createCase, listCases } from '@/api/caseAssistant'
import {
  FIELD_STATE_TONES,
  formatDateTime,
  profileFieldState,
  profileValueText
} from '@/utils/caseAssistant'
import CaPager from './components/CaPager.vue'
import CaHelpTip from './components/CaHelpTip.vue'

const router = useRouter()

const filters = reactive({ patient_id: '' })
const cases = ref([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const limit = ref(20)

const createVisible = ref(false)
const creating = ref(false)
const createForm = reactive({ patient_id: '', reason: '' })

let listSeq = 0
async function load() {
  const seq = ++listSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listCases({
      patient_id: filters.patient_id.trim() || undefined,
      limit: limit.value,
      offset: (page.value - 1) * limit.value
    })
    if (seq !== listSeq) return
    cases.value = Array.isArray(data?.cases) ? data.cases : []
  } catch (failure) {
    if (seq !== listSeq) return
    error.value = failure?.message || '加载住院病案失败'
  } finally {
    if (seq === listSeq) loading.value = false
  }
}

function search() {
  if (page.value === 1) load()
  else page.value = 1
}

function resetFilters() {
  filters.patient_id = ''
  search()
}

watch(page, () => load())
watch(limit, () => {
  if (page.value === 1) load()
  else page.value = 1
})

function openCreate() {
  createForm.patient_id = ''
  createForm.reason = ''
  createVisible.value = true
}

async function submitCreate() {
  const patientId = createForm.patient_id.trim()
  if (!patientId) {
    ElMessage.warning('请填写患者编号')
    return
  }
  creating.value = true
  try {
    const data = await createCase({
      patient_id: patientId,
      reason: createForm.reason.trim() || '建立住院病案'
    })
    const caseNo = data?.inpatient_case?.case_no
    if (!caseNo) throw new Error('未获取到病案号，请稍后重试')
    ElMessage.success('病案已就绪，正在打开')
    createVisible.value = false
    router.push({ name: 'CaseAssistantCaseDetail', params: { caseNo } })
  } catch (failure) {
    if (failure?.code === 40401) {
      ElMessage.error('未找到该患者，或当前账号暂无该患者的病案管理权限；请联系管理员确认授权后重试')
    } else {
      ElMessage.error(failure?.message || '创建病案失败')
    }
  } finally {
    creating.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.ca-link { color: #167346; font-weight: 600; text-decoration: none; }
.ca-link:hover { text-decoration: underline; }
.ca-warn-text { color: #9c6a10; }
.ca-inline-tag { margin-left: 6px; }
</style>
