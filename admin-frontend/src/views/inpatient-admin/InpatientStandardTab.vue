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
      <AdminListPager :page="page" :limit="limit" :count="standards.length" :loading="loading" @update:page="changePage" />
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
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { newAdminRequestId } from '@/api/medicalRecordAdmin'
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

const props = defineProps<{ token: string }>()
const limit = 20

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

function labelOf(map: Record<string, string>, value: string) {
  return map[value] || value || '—'
}

function careLevelsText(levels: string[] | undefined) {
  if (!Array.isArray(levels) || levels.length === 0) return '—'
  return levels.map((item) => labelOf(CARE_LEVEL_LABELS, item)).join('、')
}

function formatTime(ms: number) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('zh-CN', { hour12: false })
}

function toMs(value: Date | string | number | null | undefined) {
  if (!value) return 0
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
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
let createRequestId = ''

function normalizeJsonObject(text: string): string | null {
  const raw = String(text || '').trim()
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return JSON.stringify(parsed)
  } catch {
    return null
  }
}

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!props.token) {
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
  createBusy.value = true
  createRequestId = createRequestId || newAdminRequestId()
  try {
    await createWardStandard(props.token, {
      ward_id: wardId,
      ward_type: createForm.ward_type,
      supported_care_levels: [...createForm.supported_care_levels],
      config_json: configJson,
      effective_from_ms: effectiveFrom,
      reason: createForm.reason.trim()
    }, createRequestId)
    createRequestId = ''
    createForm.reason = ''
    ElMessage.success('病区标准草稿已保存')
    await loadStandards()
  } catch (failure) {
    createError.value = failure instanceof Error ? failure.message : '创建病区标准失败'
  } finally {
    createBusy.value = false
  }
}

// 列表
const standards = ref<WardStandardDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const filters = reactive({ ward_id: '', status: '' })
const impact = ref<WardStandardImpactDTO | null>(null)

async function loadStandards() {
  if (!props.token) return
  loading.value = true
  error.value = ''
  try {
    const data = await listWardStandards(props.token, {
      ward_id: filters.ward_id.trim() || undefined,
      status: filters.status || undefined,
      limit,
      offset: (page.value - 1) * limit
    })
    standards.value = Array.isArray(data?.standards) ? data.standards : []
  } catch (failure) {
    standards.value = []
    error.value = failure instanceof Error ? failure.message : '加载病区标准失败'
  } finally {
    loading.value = false
  }
}

function reload() {
  page.value = 1
  loadStandards()
}

function changePage(next: number) {
  page.value = next
  loadStandards()
}

async function loadImpact(row: WardStandardDTO) {
  error.value = ''
  impact.value = null
  if (!props.token) return
  try {
    const data = await previewWardStandardImpact(props.token, row.standard_id)
    impact.value = data?.impact || null
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : '加载标准影响预览失败'
  }
}

// 发布
const publishVisible = ref(false)
const publishBusy = ref(false)
const publishError = ref('')
const publishTarget = ref<WardStandardDTO | null>(null)
const publishReason = ref('')
let publishRequestId = ''

function openPublish(row: WardStandardDTO) {
  publishTarget.value = row
  publishReason.value = ''
  publishError.value = ''
  publishRequestId = ''
  publishVisible.value = true
}

async function submitPublish() {
  if (publishBusy.value || !publishTarget.value) return
  publishError.value = ''
  if (!props.token) {
    publishError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!publishReason.value.trim()) {
    publishError.value = '请填写发布原因'
    return
  }
  publishBusy.value = true
  publishRequestId = publishRequestId || newAdminRequestId()
  try {
    await publishWardStandard(props.token, publishTarget.value.standard_id, {
      expected_version: publishTarget.value.version,
      reason: publishReason.value.trim()
    }, publishRequestId)
    publishVisible.value = false
    publishRequestId = ''
    ElMessage.success('病区标准已发布')
    await loadStandards()
  } catch (failure: unknown) {
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      publishError.value = '病区标准版本已变化，已刷新列表；请关闭后核对最新版本。'
      await loadStandards()
    } else {
      publishError.value = err?.message || '发布病区标准失败'
    }
  } finally {
    publishBusy.value = false
  }
}

// 迁移住院周期
const migrateVisible = ref(false)
const migrateBusy = ref(false)
const migrateError = ref('')
const migrateTarget = ref<WardStandardDTO | null>(null)
const migrateForm = reactive({ encounter_no: '', expected_version: 1, reason: '' })
let migrateRequestId = ''

function openMigrate(row: WardStandardDTO) {
  migrateTarget.value = row
  Object.assign(migrateForm, { encounter_no: '', expected_version: 1, reason: '' })
  migrateError.value = ''
  migrateRequestId = ''
  migrateVisible.value = true
}

async function submitMigrate() {
  if (migrateBusy.value || !migrateTarget.value) return
  migrateError.value = ''
  if (!props.token) {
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
  migrateBusy.value = true
  migrateRequestId = migrateRequestId || newAdminRequestId()
  try {
    await migrateInpatientWardStandard(props.token, encounterNo, {
      standard_id: migrateTarget.value.standard_id,
      expected_version: migrateForm.expected_version,
      reason: migrateForm.reason.trim()
    }, migrateRequestId)
    migrateVisible.value = false
    migrateRequestId = ''
    ElMessage.success('住院周期已迁移到目标病区标准')
    await loadStandards()
  } catch (failure: unknown) {
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      migrateError.value = '住院周期版本已变化，请重新查询住院周期最新版本后再提交。'
    } else {
      migrateError.value = err?.message || '迁移住院周期失败'
    }
  } finally {
    migrateBusy.value = false
  }
}

onMounted(() => {
  if (props.token) loadStandards()
})
</script>
