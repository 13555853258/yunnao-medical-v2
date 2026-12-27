<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">创建病区标准草稿</div>
      <div class="ipa-hint">
        病区标准定义病区类型、支持的护理等级与计费/配置 JSON；新标准为 DRAFT，需再发布（PUBLISHED）后才能用于住院周期迁移。
      </div>
      <div v-if="createError" class="ipa-error" role="alert">{{ createError }}</div>
      <el-form label-position="top" @submit.prevent="submitCreate">
        <div class="ipa-form-grid">
          <el-form-item label="病区 ID（必填）" required>
            <el-input v-model="createForm.ward_id" maxlength="64" placeholder="例如 WARD_1" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="病区类型（必填）" required>
            <el-select v-model="createForm.ward_type" style="width: 100%" :disabled="createBusy">
              <el-option v-for="item in WARD_TYPE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="支持的护理等级（必填，至少一项）" required class="ipa-full">
            <el-checkbox-group v-model="createForm.supported_care_levels" :disabled="createBusy">
              <el-checkbox v-for="item in CARE_LEVEL_OPTIONS" :key="item.value" :value="item.value">{{ item.label }}</el-checkbox>
            </el-checkbox-group>
          </el-form-item>
          <el-form-item label="生效时间（必填）" required>
            <el-date-picker v-model="createForm.effective_from" type="datetime" placeholder="选择时间" style="width: 100%" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="配置 JSON 对象（必填）" required>
            <el-input v-model="createForm.config_json" type="textarea" :rows="2" placeholder='例如 {"round_interval_minutes":240}' :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="创建原因（必填）" required class="ipa-full">
            <el-input v-model="createForm.reason" maxlength="500" placeholder="例如 呼吸病区标准升级" :disabled="createBusy" />
          </el-form-item>
        </div>
      </el-form>
      <div class="ipa-actions">
        <el-button type="primary" :loading="createBusy" :disabled="!token || createBusy" @click="submitCreate">保存标准草稿</el-button>
      </div>
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">病区标准列表</div>
      <div class="ipa-toolbar">
        <el-input v-model="filters.ward_id" clearable placeholder="按病区 ID 筛选" style="width: 180px" @keyup.enter="reload" />
        <el-select v-model="filters.status" clearable placeholder="全部状态" style="width: 150px">
          <el-option label="草稿（DRAFT）" value="DRAFT" />
          <el-option label="已发布（PUBLISHED）" value="PUBLISHED" />
          <el-option label="已停用（RETIRED）" value="RETIRED" />
        </el-select>
        <el-button :loading="loading" :disabled="!token" @click="reload">查询</el-button>
      </div>
      <div v-if="error" class="ipa-error" role="alert">{{ error }}</div>
      <div v-if="impact" class="ipa-result" role="status">
        <strong>标准影响预览（{{ impact.standard_id }}）</strong>：在院周期 {{ impact.active_encounters }} 个 · 护理任务 {{ impact.active_nursing_tasks }} 条 ·
        活动费用 {{ impact.active_charges }} 笔 · 预估影响金额 ¥{{ (Number(impact.estimated_impact_amount_cents || 0) / 100).toFixed(2) }}
      </div>
      <el-table v-loading="loading" :data="standards" empty-text="暂无病区标准">
        <el-table-column label="病区 / 类型" min-width="160">
          <template #default="{ row }">
            <div>病区 {{ row.ward_id }}</div>
            <div class="ipa-meta">{{ labelOf(WARD_TYPE_LABELS, row.ward_type) }} · <span class="ipa-mono">{{ row.standard_id }}</span></div>
          </template>
        </el-table-column>
        <el-table-column label="状态 / 版本" min-width="130">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.status === 'PUBLISHED' ? 'success' : row.status === 'DRAFT' ? 'warning' : 'info'">
              {{ labelOf(STANDARD_STATUS_LABELS, row.status) }}
            </el-tag>
            <div class="ipa-meta">标准 v{{ row.standard_version }} · 修订 v{{ row.version }}</div>
          </template>
        </el-table-column>
        <el-table-column label="护理等级 / 生效" min-width="200">
          <template #default="{ row }">
            <div>{{ careLevelsText(row.supported_care_levels) }}</div>
            <div class="ipa-meta">生效 {{ formatTime(row.effective_from_ms) }} · {{ row.reason || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right">
          <template #default="{ row }">
            <el-button size="small" type="primary" link :disabled="!token" @click="loadImpact(row)">影响预览</el-button>
            <el-button v-if="row.status === 'DRAFT'" size="small" type="success" link :disabled="!token" @click="openPublish(row)">发布</el-button>
            <el-button v-if="row.status === 'PUBLISHED'" size="small" type="warning" link :disabled="!token" @click="openMigrate(row)">迁移住院周期</el-button>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="page"
        :limit="limit"
        :count="standards.length"
        :loading="loading"
        :has-next="hasNext"
        @update:page="changePage"
      />
    </section>

    <el-dialog v-model="publishVisible" title="发布病区标准" width="520px" :close-on-click-modal="false">
      <div v-if="publishTarget" class="ipa-hint">
        标准 <span class="ipa-mono">{{ publishTarget.standard_id }}</span> · v{{ publishTarget.version }} ·
        病区 {{ publishTarget.ward_id }}
      </div>
      <div v-if="publishError" class="ipa-error" role="alert">{{ publishError }}</div>
      <el-form label-position="top" @submit.prevent="submitPublish">
        <el-form-item label="发布原因（必填）" required>
          <el-input v-model="publishReason" maxlength="500" placeholder="例如 审核完成，正式启用" :disabled="publishBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="publishBusy" @click="publishVisible = false">取消</el-button>
        <el-button type="primary" :loading="publishBusy" @click="submitPublish">确认发布</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="migrateVisible" title="迁移住院周期到病区标准" width="580px" :close-on-click-modal="false">
      <div v-if="migrateTarget" class="ipa-hint">
        目标标准 <span class="ipa-mono">{{ migrateTarget.standard_id }}</span>（病区 {{ migrateTarget.ward_id }}）。
        迁移会更新住院周期的标准绑定，请填写住院周期当前最新版本号用于冲突校验。
      </div>
      <div v-if="migrateError" class="ipa-error" role="alert">{{ migrateError }}</div>
      <el-form label-position="top" @submit.prevent="submitMigrate">
        <el-form-item label="住院号（必填）" required>
          <el-input v-model="migrateForm.encounter_no" maxlength="64" placeholder="例如 ENC_20261227_0001" :disabled="migrateBusy" />
        </el-form-item>
        <el-form-item label="住院周期最新版本号（必填）" required>
          <el-input-number v-model="migrateForm.expected_version" :min="1" :step="1" style="width: 100%" :disabled="migrateBusy" />
        </el-form-item>
        <el-form-item label="迁移原因（必填）" required>
          <el-input v-model="migrateForm.reason" maxlength="500" placeholder="例如 病区标准切换，按新标准执行" :disabled="migrateBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="migrateBusy" @click="migrateVisible = false">取消</el-button>
        <el-button type="primary" :loading="migrateBusy" @click="submitMigrate">确认迁移</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createWardStandard,
  listWardStandards,
  migrateInpatientWardStandard,
  previewWardStandardImpact,
  publishWardStandard,
  type WardStandardDTO,
  type WardStandardImpactDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'
import { formatTime, hasTokenValue, labelOf, normalizeJsonObject, slicePage, toMs } from './shared'
import { useIdempotentRequest } from './useIdempotentRequest'

const props = defineProps<{ token: string }>()
const limit = 20
const PAGE_SIZE = limit + 1

const WARD_TYPE_OPTIONS = [
  { value: 'GENERAL', label: '普通病区（GENERAL）' },
  { value: 'ICU', label: '重症监护（ICU）' },
  { value: 'ISOLATION', label: '隔离病区（ISOLATION）' },
  { value: 'MATERNITY', label: '产科（MATERNITY）' },
  { value: 'PEDIATRIC', label: '儿科（PEDIATRIC）' },
  { value: 'SPECIALTY', label: '专科病区（SPECIALTY）' }
]
const WARD_TYPE_LABELS: Record<string, string> = {
  GENERAL: '普通病区', ICU: '重症监护', ISOLATION: '隔离病区',
  MATERNITY: '产科', PEDIATRIC: '儿科', SPECIALTY: '专科病区'
}
const CARE_LEVEL_OPTIONS = [
  { value: 'SPECIAL', label: '特级护理' },
  { value: 'LEVEL_1', label: '一级护理' },
  { value: 'LEVEL_2', label: '二级护理' },
  { value: 'LEVEL_3', label: '三级护理' },
  { value: 'SELF_CARE', label: '自理' }
]
const CARE_LEVEL_LABELS: Record<string, string> = Object.fromEntries(
  CARE_LEVEL_OPTIONS.map((item) => [item.value, item.label])
)
const STANDARD_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿', PUBLISHED: '已发布', RETIRED: '已停用'
}

function careLevelsText(levels: string[] | undefined) {
  if (!Array.isArray(levels) || levels.length === 0) return '—'
  return levels.map((item) => labelOf(CARE_LEVEL_LABELS, item)).join('、')
}

// 创建草稿
const createBusy = ref(false)
const createError = ref('')
const createForm = reactive({
  ward_id: '',
  ward_type: 'GENERAL',
  supported_care_levels: ['SPECIAL', 'LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'SELF_CARE'] as string[],
  config_json: '{}',
  effective_from: new Date() as Date | null,
  reason: ''
})
const createRequest = useIdempotentRequest(() => props.token)

function resetCreateState() {
  createBusy.value = false
  createError.value = ''
  Object.assign(createForm, {
    ward_id: '',
    ward_type: 'GENERAL',
    supported_care_levels: ['SPECIAL', 'LEVEL_1', 'LEVEL_2', 'LEVEL_3', 'SELF_CARE'],
    config_json: '{}',
    effective_from: new Date(),
    reason: ''
  })
  createRequest.reset()
}

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!hasTokenValue(props.token)) {
    createError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const wardId = createForm.ward_id.trim()
  if (!wardId) {
    createError.value = '请填写病区 ID'
    return
  }
  if (createForm.supported_care_levels.length === 0) {
    createError.value = '请至少选择一个支持的护理等级'
    return
  }
  const effectiveFrom = toMs(createForm.effective_from)
  if (effectiveFrom <= 0) {
    createError.value = '请填写生效时间'
    return
  }
  const configJson = normalizeJsonObject(createForm.config_json)
  if (configJson === null) {
    createError.value = '配置内容必须是合法的 JSON 对象'
    return
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写创建原因'
    return
  }
  const token = props.token
  const payload = {
    ward_id: wardId,
    ward_type: createForm.ward_type,
    supported_care_levels: [...createForm.supported_care_levels],
    config_json: configJson,
    effective_from_ms: effectiveFrom,
    reason: createForm.reason.trim()
  }
  const requestId = createRequest.take(payload)
  createBusy.value = true
  try {
    await createWardStandard(token, payload, requestId)
    if (token !== props.token) return
    createRequest.reset()
    createForm.reason = ''
    ElMessage.success('病区标准草稿已保存')
    await loadStandards()
  } catch (failure) {
    if (token !== props.token) return
    createError.value = failure instanceof Error ? failure.message : '创建病区标准失败'
  } finally {
    if (token === props.token) createBusy.value = false
  }
}

// 列表
const standards = ref<WardStandardDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const hasNext = ref(false)
const filters = reactive({ ward_id: '', status: '' })
const appliedFilters = reactive({ ward_id: '', status: '' })
const impact = ref<WardStandardImpactDTO | null>(null)
let loadSeq = 0

async function loadStandards() {
  if (!hasTokenValue(props.token)) return
  const token = props.token
  const seq = ++loadSeq
  loading.value = true
  error.value = ''
  try {
    const data = await listWardStandards(token, {
      ward_id: appliedFilters.ward_id || undefined,
      status: appliedFilters.status || undefined,
      limit: PAGE_SIZE,
      offset: (page.value - 1) * limit
    })
    if (seq !== loadSeq || token !== props.token) return
    const pageData = slicePage(data?.standards, limit)
    standards.value = pageData.items
    hasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== loadSeq || token !== props.token) return
    standards.value = []
    hasNext.value = false
    error.value = failure instanceof Error ? failure.message : '加载病区标准失败'
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}

function reload() {
  appliedFilters.ward_id = filters.ward_id.trim()
  appliedFilters.status = filters.status || ''
  page.value = 1
  loadStandards()
}

function changePage(next: number) {
  if (next < 1 || next === page.value) return
  page.value = next
  loadStandards()
}

async function loadImpact(row: WardStandardDTO) {
  error.value = ''
  impact.value = null
  if (!hasTokenValue(props.token)) return
  const token = props.token
  try {
    const data = await previewWardStandardImpact(token, row.standard_id)
    if (token !== props.token) return
    impact.value = data?.impact || null
  } catch (failure) {
    if (token !== props.token) return
    error.value = failure instanceof Error ? failure.message : '加载标准影响预览失败'
  }
}

// 发布
const publishVisible = ref(false)
const publishBusy = ref(false)
const publishError = ref('')
const publishTarget = ref<WardStandardDTO | null>(null)
const publishReason = ref('')
const publishRequest = useIdempotentRequest(() => props.token)

function openPublish(row: WardStandardDTO) {
  publishTarget.value = row
  publishReason.value = ''
  publishError.value = ''
  publishRequest.reset()
  publishVisible.value = true
}

async function submitPublish() {
  if (publishBusy.value || !publishTarget.value) return
  publishError.value = ''
  if (!hasTokenValue(props.token)) {
    publishError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!publishReason.value.trim()) {
    publishError.value = '请填写发布原因'
    return
  }
  const token = props.token
  const target = publishTarget.value
  const payload = { expected_version: target.version, reason: publishReason.value.trim() }
  const requestId = publishRequest.take({ standard_id: target.standard_id, ...payload })
  publishBusy.value = true
  try {
    await publishWardStandard(token, target.standard_id, payload, requestId)
    if (token !== props.token) return
    publishVisible.value = false
    publishRequest.reset()
    ElMessage.success('病区标准已发布')
    await loadStandards()
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      publishError.value = '病区标准版本已变化，已刷新列表；请关闭后核对最新版本。'
      await loadStandards()
    } else {
      publishError.value = err?.message || '发布病区标准失败'
    }
  } finally {
    if (token === props.token) publishBusy.value = false
  }
}

// 迁移住院周期
const migrateVisible = ref(false)
const migrateBusy = ref(false)
const migrateError = ref('')
const migrateTarget = ref<WardStandardDTO | null>(null)
const migrateForm = reactive({ encounter_no: '', expected_version: 1, reason: '' })
const migrateRequest = useIdempotentRequest(() => props.token)

function openMigrate(row: WardStandardDTO) {
  migrateTarget.value = row
  Object.assign(migrateForm, { encounter_no: '', expected_version: 1, reason: '' })
  migrateError.value = ''
  migrateRequest.reset()
  migrateVisible.value = true
}

async function submitMigrate() {
  if (migrateBusy.value || !migrateTarget.value) return
  migrateError.value = ''
  if (!hasTokenValue(props.token)) {
    migrateError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const encounterNo = migrateForm.encounter_no.trim()
  if (!encounterNo) {
    migrateError.value = '请填写住院号'
    return
  }
  if (!Number.isInteger(migrateForm.expected_version) || migrateForm.expected_version < 1) {
    migrateError.value = '请填写住院周期最新版本号'
    return
  }
  if (!migrateForm.reason.trim()) {
    migrateError.value = '请填写迁移原因'
    return
  }
  const token = props.token
  const target = migrateTarget.value
  const payload = {
    standard_id: target.standard_id,
    expected_version: migrateForm.expected_version,
    reason: migrateForm.reason.trim()
  }
  const requestId = migrateRequest.take({ encounter_no: encounterNo, ...payload })
  migrateBusy.value = true
  try {
    await migrateInpatientWardStandard(token, encounterNo, payload, requestId)
    if (token !== props.token) return
    migrateVisible.value = false
    migrateRequest.reset()
    ElMessage.success('住院周期已迁移到目标病区标准')
    await loadStandards()
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      migrateError.value = '住院周期版本已变化，请重新查询住院周期最新版本后再提交。'
    } else {
      migrateError.value = err?.message || '迁移住院周期失败'
    }
  } finally {
    if (token === props.token) migrateBusy.value = false
  }
}
function resetPublishState() {
  publishVisible.value = false
  publishBusy.value = false
  publishError.value = ''
  publishTarget.value = null
  publishReason.value = ''
  publishRequest.reset()
}
function resetMigrateState() {
  migrateVisible.value = false
  migrateBusy.value = false
  migrateError.value = ''
  migrateTarget.value = null
  Object.assign(migrateForm, { encounter_no: '', expected_version: 1, reason: '' })
  migrateRequest.reset()
}
function resetListState() {
  loadSeq += 1
  standards.value = []
  hasNext.value = false
  loading.value = false
  error.value = ''
  page.value = 1
  Object.assign(filters, { ward_id: '', status: '' })
  Object.assign(appliedFilters, { ward_id: '', status: '' })
  impact.value = null
}
function resetAll() {
  resetCreateState()
  resetListState()
  resetPublishState()
  resetMigrateState()
}
watch(() => props.token, (next, previous) => {
  if (next === previous) return
  resetAll()
  if (hasTokenValue(next)) loadStandards()
})
onMounted(() => {
  if (hasTokenValue(props.token)) loadStandards()
})
</script>
