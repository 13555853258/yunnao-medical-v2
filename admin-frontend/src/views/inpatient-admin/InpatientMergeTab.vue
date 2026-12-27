<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">提交患者合并申请</div>
      <div class="ipa-hint">
        患者合并为受控双人审批流程：先登记源患者与目标患者、原因及证据 JSON；审批时需填写独立的第二审批人 ID，
        且第二审批人须已具备 PATIENT_MERGE_APPROVE 权限（可先在本页面的「住院主数据 → 人员资质」中配置）。
      </div>
      <div v-if="createError" class="ipa-error" role="alert">{{ createError }}</div>
      <el-form label-position="top" @submit.prevent="submitCreate">
        <div class="ipa-form-grid">
          <el-form-item label="源患者 ID（必填，将被合并）" required>
            <el-input v-model="createForm.source_patient_id" maxlength="64" placeholder="例如 P10002" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="目标患者 ID（必填，保留主档）" required>
            <el-input v-model="createForm.target_patient_id" maxlength="64" placeholder="例如 P10001" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="合并原因（必填）" required class="ipa-full">
            <el-input v-model="createForm.reason" maxlength="1000" placeholder="例如 同一患者重复建档" :disabled="createBusy" />
          </el-form-item>
          <el-form-item label="证据 JSON 对象（可选，默认空对象）" class="ipa-full">
            <el-input v-model="createForm.evidence_json" type="textarea" :rows="2" placeholder='例如 {"idCardMatch":true}' :disabled="createBusy" />
          </el-form-item>
        </div>
      </el-form>
      <div class="ipa-actions">
        <el-button type="primary" :loading="createBusy" :disabled="!token || createBusy" @click="submitCreate">创建合并申请</el-button>
      </div>
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">患者合并队列</div>
      <div class="ipa-toolbar">
        <el-select v-model="statusFilter" clearable placeholder="全部状态" style="width: 160px">
          <el-option label="待审批（PENDING）" value="PENDING" />
          <el-option label="已通过（APPROVED）" value="APPROVED" />
          <el-option label="已拒绝（REJECTED）" value="REJECTED" />
        </el-select>
        <el-button :loading="loading" :disabled="!token" @click="reload">查询</el-button>
      </div>
      <div v-if="error" class="ipa-error" role="alert">{{ error }}</div>
      <el-table v-loading="loading" :data="candidates" empty-text="暂无患者合并申请">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="ipa-detail">
              <div class="ipa-meta">
                申请编号 <span class="ipa-mono">{{ row.candidate_id }}</span> ·
                创建人 {{ row.created_by || '—' }} · {{ formatTime(row.created_at_ms) }}
              </div>
              <pre class="ipa-json">{{ prettyJson(row.evidence_json) }}</pre>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="合并患者" min-width="220">
          <template #default="{ row }">
            <div><strong>{{ row.source_patient_id }}</strong> → <strong>{{ row.target_patient_id }}</strong></div>
            <div class="ipa-meta"><span class="ipa-mono">{{ row.candidate_id }}</span></div>
          </template>
        </el-table-column>
        <el-table-column label="合并原因" min-width="220">
          <template #default="{ row }"><div class="ipa-pre">{{ row.reason || '—' }}</div></template>
        </el-table-column>
        <el-table-column label="状态 / 版本" min-width="120">
          <template #default="{ row }">
            <el-tag size="small" effect="plain" :type="row.status === 'APPROVED' ? 'success' : row.status === 'REJECTED' ? 'danger' : 'warning'">
              {{ labelOf(MERGE_STATUS_LABELS, row.status) }}
            </el-tag>
            <div class="ipa-meta">v{{ row.version }}</div>
          </template>
        </el-table-column>
        <el-table-column label="审批信息" min-width="200">
          <template #default="{ row }">
            <template v-if="row.decided_by">
              <div>{{ row.decided_by }} · 第二审批 {{ row.secondary_actor_id || '—' }}</div>
              <div class="ipa-meta">{{ formatTime(row.decided_at_ms) }} · {{ row.decision_reason || '—' }}</div>
            </template>
            <span v-else class="ipa-meta">待双人审批</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.status === 'PENDING'" size="small" type="primary" link :disabled="!token" @click="openDecide(row)">审批</el-button>
            <span v-else class="ipa-meta">只读</span>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager :page="page" :limit="limit" :count="candidates.length" :loading="loading" @update:page="changePage" />
    </section>

    <el-dialog v-model="decideVisible" title="患者合并双人审批" width="580px" :close-on-click-modal="false">
      <div v-if="decideTarget" class="ipa-hint">
        <strong>{{ decideTarget.source_patient_id }}</strong> → <strong>{{ decideTarget.target_patient_id }}</strong> ·
        <span class="ipa-mono">{{ decideTarget.candidate_id }}</span> · v{{ decideTarget.version }}
      </div>
      <div v-if="decideError" class="ipa-error" role="alert">{{ decideError }}</div>
      <el-form label-position="top" @submit.prevent="submitDecide">
        <el-form-item label="审批决定（必填）" required>
          <el-select v-model="decideForm.action" style="width: 100%" :disabled="decideBusy">
            <el-option label="同意合并（APPROVE）" value="APPROVE" />
            <el-option label="拒绝合并（REJECT）" value="REJECT" />
          </el-select>
        </el-form-item>
        <el-form-item label="第二审批人 ID（必填，须具备 PATIENT_MERGE_APPROVE 权限且不能为 TECH_ADMIN）" required>
          <el-input v-model="decideForm.secondary_actor_id" maxlength="64" placeholder="例如 QUALITY_001" :disabled="decideBusy" />
        </el-form-item>
        <el-form-item label="审批原因（必填）" required>
          <el-input v-model="decideForm.reason" maxlength="1000" :disabled="decideBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="decideBusy" @click="decideVisible = false">取消</el-button>
        <el-button type="primary" :loading="decideBusy" @click="submitDecide">提交审批决定</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { newAdminRequestId } from '@/api/medicalRecordAdmin'
import {
  createPatientMergeCandidate,
  decidePatientMergeCandidate,
  listPatientMergeCandidates,
  type PatientMergeCandidateDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'

const props = defineProps<{ token: string }>()
const limit = 20
const MERGE_STATUS_LABELS: Record<string, string> = {
  PENDING: '待审批', APPROVED: '已通过', REJECTED: '已拒绝'
}

function labelOf(map: Record<string, string>, value: string) {
  return map[value] || value || '—'
}

function formatTime(ms: number) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('zh-CN', { hour12: false })
}

function prettyJson(raw: string) {
  if (!raw) return '{}'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

function normalizeJsonObject(text: string): string | null {
  const raw = String(text || '').trim() || '{}'
  try {
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return JSON.stringify(parsed)
  } catch {
    return null
  }
}

// 创建
const createBusy = ref(false)
const createError = ref('')
const createForm = reactive({
  source_patient_id: '',
  target_patient_id: '',
  reason: '',
  evidence_json: ''
})
let createRequestId = ''

async function submitCreate() {
  if (createBusy.value) return
  createError.value = ''
  if (!props.token) {
    createError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const source = createForm.source_patient_id.trim()
  const target = createForm.target_patient_id.trim()
  if (!source || !target) {
    createError.value = '请填写源患者 ID 和目标患者 ID'
    return
  }
  if (source === target) {
    createError.value = '源患者与目标患者不能相同'
    return
  }
  if (!createForm.reason.trim()) {
    createError.value = '请填写合并原因'
    return
  }
  const evidence = normalizeJsonObject(createForm.evidence_json)
  if (evidence === null) {
    createError.value = '证据必须是合法的 JSON 对象'
    return
  }
  createBusy.value = true
  createRequestId = createRequestId || newAdminRequestId()
  try {
    await createPatientMergeCandidate(props.token, {
      source_patient_id: source,
      target_patient_id: target,
      reason: createForm.reason.trim(),
      evidence_json: evidence
    }, createRequestId)
    createRequestId = ''
    Object.assign(createForm, { source_patient_id: '', target_patient_id: '', reason: '', evidence_json: '' })
    ElMessage.success('患者合并申请已提交')
    await loadCandidates()
  } catch (failure) {
    createError.value = failure instanceof Error ? failure.message : '提交患者合并申请失败'
  } finally {
    createBusy.value = false
  }
}

// 列表
const candidates = ref<PatientMergeCandidateDTO[]>([])
const loading = ref(false)
const error = ref('')
const page = ref(1)
const statusFilter = ref('')

async function loadCandidates() {
  if (!props.token) return
  loading.value = true
  error.value = ''
  try {
    const data = await listPatientMergeCandidates(props.token, {
      status: statusFilter.value || undefined,
      limit,
      offset: (page.value - 1) * limit
    })
    candidates.value = Array.isArray(data?.candidates) ? data.candidates : []
  } catch (failure) {
    candidates.value = []
    error.value = failure instanceof Error ? failure.message : '加载患者合并队列失败'
  } finally {
    loading.value = false
  }
}

function reload() {
  page.value = 1
  loadCandidates()
}

function changePage(next: number) {
  page.value = next
  loadCandidates()
}

// 审批
const decideVisible = ref(false)
const decideBusy = ref(false)
const decideError = ref('')
const decideTarget = ref<PatientMergeCandidateDTO | null>(null)
const decideForm = reactive({ action: 'APPROVE' as 'APPROVE' | 'REJECT', secondary_actor_id: '', reason: '' })
let decideRequestId = ''

function openDecide(row: PatientMergeCandidateDTO) {
  decideTarget.value = row
  Object.assign(decideForm, { action: 'APPROVE', secondary_actor_id: '', reason: '' })
  decideError.value = ''
  decideRequestId = ''
  decideVisible.value = true
}

async function submitDecide() {
  if (decideBusy.value || !decideTarget.value) return
  decideError.value = ''
  if (!props.token) {
    decideError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const secondary = decideForm.secondary_actor_id.trim()
  if (!secondary) {
    decideError.value = '请填写第二审批人 ID'
    return
  }
  if (secondary === 'TECH_ADMIN') {
    decideError.value = '第二审批人不能为 TECH_ADMIN，需要独立的院内人员'
    return
  }
  if (!decideForm.reason.trim()) {
    decideError.value = '请填写审批原因'
    return
  }
  decideBusy.value = true
  decideRequestId = decideRequestId || newAdminRequestId()
  try {
    await decidePatientMergeCandidate(props.token, decideTarget.value.candidate_id, {
      action: decideForm.action,
      expected_version: decideTarget.value.version,
      reason: decideForm.reason.trim(),
      secondary_actor_id: secondary
    }, decideRequestId)
    decideVisible.value = false
    decideRequestId = ''
    ElMessage.success(decideForm.action === 'APPROVE' ? '已通过患者合并' : '已拒绝患者合并')
    await loadCandidates()
  } catch (failure: unknown) {
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      decideError.value = '合并申请版本已变化，已刷新列表；请关闭后核对最新状态。'
      await loadCandidates()
    } else {
      decideError.value = err?.message || '提交审批决定失败'
    }
  } finally {
    decideBusy.value = false
  }
}

onMounted(() => {
  if (props.token) loadCandidates()
})
</script>
