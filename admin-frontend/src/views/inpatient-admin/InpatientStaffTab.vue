<template>
  <div>
    <div class="ipa-grid">
      <section class="ipa-card">
        <div class="ipa-card-title">人员资质维护</div>
        <div class="ipa-hint">
          为医生、护士、药师、质控等院内人员登记岗位、能级、状态与权限标识；写操作需要当前版本由服务端维护，
          更新成功返回最新资质与版本号。<strong>保存为整体替换</strong>：未填写的职称、能级、有效期或未重新填写的权限会被清空/覆盖。
          修改现有人员前，请先填写人员 ID 并点击「读取现有资质」回填全部字段后再修改。
        </div>
        <div v-if="credentialNotice" class="ipa-warn" role="status">{{ credentialNotice }}</div>
        <div v-if="credentialLoaded" class="ipa-result" role="status">
          已读取现有资质（<span class="ipa-mono">{{ credentialLoaded.credential_id }}</span> · v{{ credentialLoaded.version }}）；
          保存将整体替换现有资质，请核对全部字段后再保存。
        </div>
        <div v-if="credentialError" class="ipa-error" role="alert">{{ credentialError }}</div>
        <div v-if="credentialResult" class="ipa-result" role="status">
          资质已保存：<span class="ipa-mono">{{ credentialResult.credential_id }}</span> ·
          {{ credentialResult.staff_id }} · {{ credentialResult.job_role }} · {{ credentialResult.status }} · v{{ credentialResult.version }}
        </div>
        <el-form label-position="top" @submit.prevent="submitCredential">
          <div class="ipa-form-grid">
            <el-form-item label="人员 ID（必填）" required>
              <el-input v-model="credentialForm.staff_id" maxlength="64" placeholder="例如 DOC_001 / NURSE_001" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="人员类别（必填）" required>
              <el-select v-model="credentialForm.staff_kind" style="width: 100%" :disabled="credentialBusy || credentialReading">
                <el-option v-for="item in STAFF_KIND_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="岗位角色（必填）" required>
              <el-input v-model="credentialForm.job_role" maxlength="64" placeholder="例如 主治医师 / 责任护士" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="职称（可选）">
              <el-input v-model="credentialForm.professional_title" maxlength="64" placeholder="例如 主治医师" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="护理能级（可选）">
              <el-input v-model="credentialForm.nursing_level" maxlength="32" placeholder="例如 N2" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="在岗状态（必填）" required>
              <el-select v-model="credentialForm.status" style="width: 100%" :disabled="credentialBusy || credentialReading">
                <el-option v-for="item in STAFF_STATUS_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="生效时间（可选，默认立即）">
              <el-date-picker v-model="credentialForm.valid_from" type="datetime" placeholder="可留空" style="width: 100%" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="失效时间（可选，留空长期有效）">
              <el-date-picker v-model="credentialForm.valid_until" type="datetime" placeholder="可留空" style="width: 100%" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="权限标识（必填，逗号或换行分隔）" required class="ipa-full">
              <el-input v-model="credentialForm.permissions" type="textarea" :rows="2" placeholder="例如 INPATIENT_RECORD_VIEW, NURSING_TASK_EXECUTE" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
            <el-form-item label="变更原因（必填）" required class="ipa-full">
              <el-input v-model="credentialForm.reason" maxlength="500" placeholder="例如 新入职人员开通住院权限" :disabled="credentialBusy || credentialReading" />
            </el-form-item>
          </div>
        </el-form>
        <div class="ipa-actions">
          <el-button :loading="credentialReading" :disabled="!token || credentialBusy || credentialReading" @click="readCredential">读取现有资质</el-button>
          <el-button type="primary" :loading="credentialBusy" :disabled="!token || credentialBusy || credentialReading" @click="submitCredential">保存人员资质</el-button>
        </div>
      </section>

      <section class="ipa-card">
        <div class="ipa-card-title">操作授权校验</div>
        <div class="ipa-hint">按人员、病区、操作标识与指定时间校验服务端授权结果（包含临时覆盖与有效期）；校验本身不会修改数据。</div>
        <div v-if="authError" class="ipa-error" role="alert">{{ authError }}</div>
        <el-form label-position="top" @submit.prevent="submitAuth">
          <div class="ipa-form-grid">
            <el-form-item label="被校验人员 ID（必填）" required>
              <el-input v-model="authForm.staff_id" maxlength="64" placeholder="例如 DOC_001" :disabled="authBusy" />
            </el-form-item>
            <el-form-item label="人员类别（可选）">
              <el-select v-model="authForm.staff_kind" clearable style="width: 100%" :disabled="authBusy">
                <el-option v-for="item in STAFF_KIND_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="病区 ID（可选）">
              <el-input v-model="authForm.ward_id" maxlength="64" placeholder="例如 WARD_1" :disabled="authBusy" />
            </el-form-item>
            <el-form-item label="操作标识（可选）">
              <el-input v-model="authForm.action" maxlength="64" placeholder="例如 INPATIENT_RECORD_VIEW" :disabled="authBusy" />
            </el-form-item>
            <el-form-item label="校验时间（可选，默认当前时间）">
              <el-date-picker v-model="authForm.at" type="datetime" placeholder="可留空" style="width: 100%" :disabled="authBusy" />
            </el-form-item>
          </div>
        </el-form>
        <div class="ipa-actions">
          <el-button type="primary" plain :loading="authBusy" :disabled="!token || authBusy" @click="submitAuth">校验授权</el-button>
        </div>
        <div v-if="authResult" class="ipa-result" role="status" style="margin-top: 12px">
          <div>
            校验结果：
            <el-tag size="small" :type="authResult.allowed ? 'success' : 'danger'" effect="plain">
              {{ authResult.allowed ? '允许' : '拒绝' }}
            </el-tag>
          </div>
          <div v-if="(authResult.reasons || []).length > 0" class="ipa-meta" style="margin-top: 6px">
            服务端返回原因：{{ formatAuthReasons(authResult.reasons).join('；') }}
          </div>
          <div v-if="authResult.credential" class="ipa-meta" style="margin-top: 6px">
            当前资质：{{ authResult.credential.job_role }}（{{ authResult.credential.status }}） ·
            权限 {{ (authResult.credential.permissions || []).join(', ') || '—' }} ·
            v{{ authResult.credential.version }}
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getStaffAuthorization,
  upsertStaffCredential,
  type StaffCredentialDTO,
  type StaffCredentialPayload
} from '@/api/inpatientAdmin'
import { formatAuthReasons, hasTokenValue, splitList, toMs } from './shared'
import { useIdempotentRequest } from './useIdempotentRequest'

const props = defineProps<{ token: string }>()

const STAFF_KIND_OPTIONS = [
  { value: 'DOCTOR', label: '医生（DOCTOR）' },
  { value: 'NURSE', label: '护士（NURSE）' },
  { value: 'PHARMACIST', label: '药师（PHARMACIST）' },
  { value: 'REGISTRAR', label: '病案管理员（REGISTRAR）' },
  { value: 'CASHIER', label: '收费员（CASHIER）' },
  { value: 'INFECTION_CONTROL', label: '感控（INFECTION_CONTROL）' },
  { value: 'QUALITY', label: '质控（QUALITY）' },
  { value: 'ARCHIVER', label: '归档（ARCHIVER）' },
  { value: 'STATISTICIAN', label: '统计（STATISTICIAN）' },
  { value: 'OTHER', label: '其他（OTHER）' }
]
const STAFF_STATUS_OPTIONS = [
  { value: 'ACTIVE', label: '在职（ACTIVE）' },
  { value: 'ON_LEAVE', label: '休假（ON_LEAVE）' },
  { value: 'DISABLED', label: '停用（DISABLED）' },
  { value: 'OUT_FOR_TRAINING', label: '外出进修（OUT_FOR_TRAINING）' },
  { value: 'ROTATION', label: '轮转（ROTATION）' },
  { value: 'TEMPORARY_SUPPORT', label: '临时支援（TEMPORARY_SUPPORT）' }
]

// 人员资质
const credentialBusy = ref(false)
const credentialReading = ref(false)
const credentialError = ref('')
const credentialNotice = ref('')
const credentialLoaded = ref<StaffCredentialDTO | null>(null)
const credentialResult = ref<StaffCredentialDTO | null>(null)
const credentialForm = reactive({
  staff_id: '',
  staff_kind: 'DOCTOR',
  job_role: '',
  professional_title: '',
  nursing_level: '',
  status: 'ACTIVE',
  permissions: '',
  valid_from: null as Date | null,
  valid_until: null as Date | null,
  reason: ''
})
const credentialRequest = useIdempotentRequest(() => props.token)

function applyCredentialToForm(credential: StaffCredentialDTO) {
  credentialForm.staff_id = credential.staff_id || credentialForm.staff_id
  credentialForm.staff_kind = credential.staff_kind || 'DOCTOR'
  credentialForm.job_role = credential.job_role || ''
  credentialForm.professional_title = credential.professional_title || ''
  credentialForm.nursing_level = credential.nursing_level || ''
  credentialForm.status = credential.status || 'ACTIVE'
  credentialForm.permissions = (credential.permissions || []).join('\n')
  credentialForm.valid_from = credential.valid_from_ms > 0 ? new Date(credential.valid_from_ms) : null
  credentialForm.valid_until = credential.valid_until_ms > 0 ? new Date(credential.valid_until_ms) : null
  credentialForm.reason = credential.reason || ''
}

function clearCredentialForm() {
  Object.assign(credentialForm, {
    staff_id: '',
    staff_kind: 'DOCTOR',
    job_role: '',
    professional_title: '',
    nursing_level: '',
    status: 'ACTIVE',
    permissions: '',
    valid_from: null,
    valid_until: null,
    reason: ''
  })
}

async function readCredential() {
  if (credentialReading.value || credentialBusy.value) return
  credentialError.value = ''
  credentialNotice.value = ''
  credentialLoaded.value = null
  credentialResult.value = null
  if (!hasTokenValue(props.token)) {
    credentialError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const staffId = credentialForm.staff_id.trim()
  if (!staffId) {
    credentialError.value = '请先填写人员 ID'
    return
  }
  const token = props.token
  credentialReading.value = true
  try {
    const data = await getStaffAuthorization(token, staffId, { at_ms: Date.now() })
    if (token !== props.token) return
    const credential = data?.credential || null
    if (!credential) {
      credentialNotice.value = '未读取到该人员的现有资质（尚未登记或已停用），请核对人员 ID；如为首次登记请完整填写全部字段后再保存。'
      return
    }
    applyCredentialToForm(credential)
    credentialLoaded.value = credential
    credentialResult.value = null
    ElMessage.success('已读取现有资质并回填表单')
  } catch (failure: unknown) {
    if (token !== props.token) return
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40401) {
      credentialNotice.value = '未读取到该人员的现有资质（尚未登记或人员 ID 有误）；如为首次登记请完整填写全部字段后再保存。'
    } else {
      credentialError.value = err?.message || '读取现有资质失败'
    }
  } finally {
    if (token === props.token) credentialReading.value = false
  }
}

async function submitCredential() {
  if (credentialBusy.value) return
  credentialError.value = ''
  credentialResult.value = null
  if (!hasTokenValue(props.token)) {
    credentialError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const staffId = credentialForm.staff_id.trim()
  const jobRole = credentialForm.job_role.trim()
  const permissions = splitList(credentialForm.permissions)
  if (!staffId) {
    credentialError.value = '请填写人员 ID'
    return
  }
  if (!jobRole) {
    credentialError.value = '请填写岗位角色'
    return
  }
  if (permissions.length === 0) {
    credentialError.value = '请至少填写一个权限标识'
    return
  }
  if (!credentialForm.reason.trim()) {
    credentialError.value = '请填写变更原因'
    return
  }
  const fromMs = toMs(credentialForm.valid_from)
  const untilMs = toMs(credentialForm.valid_until)
  if (untilMs > 0 && fromMs > 0 && untilMs <= fromMs) {
    credentialError.value = '失效时间必须晚于生效时间'
    return
  }
  if (untilMs > 0 && untilMs <= Date.now()) {
    credentialError.value = '失效时间必须晚于当前时间'
    return
  }
  const payload: StaffCredentialPayload = {
    staff_kind: credentialForm.staff_kind,
    job_role: jobRole,
    status: credentialForm.status,
    permissions,
    valid_from_ms: fromMs,
    valid_until_ms: untilMs,
    reason: credentialForm.reason.trim()
  }
  if (credentialForm.professional_title.trim()) payload.professional_title = credentialForm.professional_title.trim()
  if (credentialForm.nursing_level.trim()) payload.nursing_level = credentialForm.nursing_level.trim()
  const token = props.token
  const requestId = credentialRequest.take({ staff_id: staffId, payload })
  credentialBusy.value = true
  try {
    const data = await upsertStaffCredential(token, staffId, payload, requestId)
    if (token !== props.token) return
    credentialResult.value = data?.credential || null
    credentialLoaded.value = null
    credentialNotice.value = ''
    credentialRequest.reset()
    ElMessage.success('人员资质已保存')
  } catch (failure) {
    if (token !== props.token) return
    credentialError.value = failure instanceof Error ? failure.message : '保存人员资质失败'
  } finally {
    if (token === props.token) credentialBusy.value = false
  }
}

// 授权校验
const authBusy = ref(false)
const authError = ref('')
const authResult = ref<{ allowed?: boolean; reasons?: string[]; credential?: StaffCredentialDTO | null } | null>(null)
const authForm = reactive({
  staff_id: '',
  staff_kind: '',
  ward_id: '',
  action: 'INPATIENT_RECORD_VIEW',
  at: null as Date | null
})

async function submitAuth() {
  if (authBusy.value) return
  authError.value = ''
  authResult.value = null
  if (!hasTokenValue(props.token)) {
    authError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const staffId = authForm.staff_id.trim()
  if (!staffId) {
    authError.value = '请填写被校验人员 ID'
    return
  }
  const params: { staff_kind?: string; ward_id?: string; action?: string; at_ms?: number } = {}
  if (authForm.staff_kind) params.staff_kind = authForm.staff_kind
  if (authForm.ward_id.trim()) params.ward_id = authForm.ward_id.trim()
  if (authForm.action.trim()) params.action = authForm.action.trim()
  const atMs = toMs(authForm.at)
  if (atMs > 0) params.at_ms = atMs
  const token = props.token
  authBusy.value = true
  try {
    const result = await getStaffAuthorization(token, staffId, params)
    if (token !== props.token) return
    authResult.value = result
  } catch (failure) {
    if (token !== props.token) return
    authError.value = failure instanceof Error ? failure.message : '校验授权失败'
  } finally {
    if (token === props.token) authBusy.value = false
  }
}

function resetCredentialState() {
  credentialBusy.value = false
  credentialReading.value = false
  credentialError.value = ''
  credentialNotice.value = ''
  credentialLoaded.value = null
  credentialResult.value = null
  clearCredentialForm()
  credentialRequest.reset()
}

function resetAuthState() {
  authBusy.value = false
  authError.value = ''
  authResult.value = null
  Object.assign(authForm, {
    staff_id: '',
    staff_kind: '',
    ward_id: '',
    action: 'INPATIENT_RECORD_VIEW',
    at: null
  })
}

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    resetCredentialState()
    resetAuthState()
  }
)
</script>
