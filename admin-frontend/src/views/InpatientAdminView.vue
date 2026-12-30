<template>
  <div class="inpatient-admin">
    <div class="page-head">
      <div>
        <h1>住院管理</h1>
        <p>填写一次管理令牌，即可为医生授予病区或患者访问权限。管理令牌仅保存在当前页面内存，刷新页面即清除。</p>
      </div>
      <el-tag :type="hasToken ? 'success' : 'warning'" effect="plain">
        {{ hasToken ? '已填写管理令牌' : '尚未填写管理令牌' }}
      </el-tag>
    </div>

    <section class="card token-card">
      <div class="card-title">管理令牌 AdminToken</div>
      <div class="token-row">
        <el-input
          v-model="adminToken"
          type="password"
          show-password
          clearable
          autocomplete="off"
          placeholder="请输入管理令牌 AdminToken（仅保存在当前页面内存）"
        />
        <el-button :disabled="!hasToken" @click="clearToken">清除令牌</el-button>
      </div>
      <div class="hint">
        两个授权表单共用此令牌，调用业务网关的 <code>/admin/medical-record-assistant/*</code> 接口；令牌不写入浏览器存储。
      </div>
    </section>

    <div class="section-head">
      <h2>医生授权</h2>
    </div>

    <div class="grid">
      <section class="card">
        <div class="card-title">医生-病区授权</div>
        <div class="hint">用于医生查看/处理目标病区的病案与床位；停用授权时取消“启用”。</div>
        <el-form label-position="top" class="form-grid" @submit.prevent="submitWard">
          <el-form-item label="目标医生 ID（必填）" required>
            <el-input v-model="wardForm.target_doctor_id" maxlength="64" placeholder="例如 DOC_001" :disabled="wardBusy" />
          </el-form-item>
          <el-form-item label="病区 ID（必填）" required>
            <el-input v-model="wardForm.ward_id" maxlength="64" placeholder="例如 WARD_DEMO_01" :disabled="wardBusy" />
          </el-form-item>
          <el-form-item label="授权角色（必填）" required>
            <el-select v-model="wardForm.assignment_role" style="width: 100%" :disabled="wardBusy">
              <el-option v-for="item in roles" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="状态">
            <el-switch v-model="wardForm.active" active-text="启用授权" inactive-text="停用授权" :disabled="wardBusy" />
          </el-form-item>
          <el-form-item label="生效时间（可选，默认立即）">
            <el-date-picker v-model="wardForm.valid_from" type="datetime" placeholder="可留空" style="width: 100%" :disabled="wardBusy" />
          </el-form-item>
          <el-form-item label="失效时间（可选，留空长期有效）">
            <el-date-picker v-model="wardForm.valid_until" type="datetime" placeholder="可留空" style="width: 100%" :disabled="wardBusy" />
          </el-form-item>
          <el-form-item label="授权原因（必填）" required class="full">
            <el-input v-model="wardForm.reason" maxlength="500" placeholder="例如 开通呼吸内科住院病区权限" :disabled="wardBusy" />
          </el-form-item>
        </el-form>
        <div v-if="wardError" class="error" role="alert">{{ wardError }}</div>
        <div v-if="wardResult" class="result" role="status">
          <strong>医生-病区授权已保存</strong>
          <pre>{{ wardResult }}</pre>
        </div>
        <div class="actions">
          <el-button type="primary" :loading="wardBusy" :disabled="!hasToken || wardBusy" @click="submitWard">保存病区授权</el-button>
        </div>
      </section>

      <section class="card">
        <div class="card-title">医生-患者授权</div>
        <div class="hint">授权医生管理指定患者的住院病案；停用授权时取消“启用”。</div>
        <el-form label-position="top" class="form-grid" @submit.prevent="submitPatient">
          <el-form-item label="目标医生 ID（必填）" required>
            <el-input v-model="patientForm.target_doctor_id" maxlength="64" placeholder="例如 DOC_001" :disabled="patientBusy" />
          </el-form-item>
          <el-form-item label="患者 ID（必填）" required>
            <el-input v-model="patientForm.patient_id" maxlength="64" placeholder="例如 P10001" :disabled="patientBusy" />
          </el-form-item>
          <el-form-item label="状态">
            <el-switch v-model="patientForm.active" active-text="启用授权" inactive-text="停用授权" :disabled="patientBusy" />
          </el-form-item>
          <el-form-item label="失效时间（可选，留空长期有效）">
            <el-date-picker v-model="patientForm.valid_until" type="datetime" placeholder="可留空" style="width: 100%" :disabled="patientBusy" />
          </el-form-item>
          <el-form-item label="授权原因（必填）" required class="full">
            <el-input v-model="patientForm.reason" maxlength="500" placeholder="例如 患者转入随访管理" :disabled="patientBusy" />
          </el-form-item>
        </el-form>
        <div v-if="patientError" class="error" role="alert">{{ patientError }}</div>
        <div v-if="patientResult" class="result" role="status">
          <strong>医生-患者授权已保存</strong>
          <pre>{{ patientResult }}</pre>
        </div>
        <div class="actions">
          <el-button type="primary" :loading="patientBusy" :disabled="!hasToken || patientBusy" @click="submitPatient">保存患者授权</el-button>
        </div>
      </section>
    </div>

  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  upsertDoctorPatientGrant,
  upsertDoctorWardAssignment,
  type DoctorPatientGrantPayload,
  type DoctorWardAssignmentPayload,
} from '@/api/medicalRecordAdmin'
import { toMs } from '@/views/inpatient-admin/shared'
import { useIdempotentRequest } from '@/views/inpatient-admin/useIdempotentRequest'

const roles: Array<{ value: DoctorWardAssignmentPayload['assignment_role']; label: string }> = [
  { value: 'ATTENDING', label: '主管医生（ATTENDING）' },
  { value: 'COVERING', label: '值班/覆盖（COVERING）' },
  { value: 'CONSULTANT', label: '会诊医生（CONSULTANT）' },
]

const adminToken = ref('')
const hasToken = computed(() => adminToken.value.trim().length > 0)

async function clearToken() {
  try {
    await ElMessageBox.confirm('清除后需要重新输入管理令牌才能继续操作。', '清除管理令牌', {
      type: 'warning',
      confirmButtonText: '确认清除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  adminToken.value = ''
  ElMessage.success('管理令牌已从页面清除')
}

// 医生-病区授权
const wardBusy = ref(false)
const wardError = ref('')
const wardResult = ref('')
const wardRequest = useIdempotentRequest(() => adminToken.value)
const wardForm = reactive({
  target_doctor_id: '',
  ward_id: '',
  assignment_role: 'ATTENDING' as DoctorWardAssignmentPayload['assignment_role'],
  active: true,
  valid_from: null as Date | null,
  valid_until: null as Date | null,
  reason: '',
})

async function submitWard() {
  if (wardBusy.value) return
  wardError.value = ''
  wardResult.value = ''
  if (!hasToken.value) {
    wardError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const doctorId = wardForm.target_doctor_id.trim()
  const wardId = wardForm.ward_id.trim()
  const reason = wardForm.reason.trim()
  if (!doctorId || !wardId) {
    wardError.value = '请填写目标医生 ID 和病区 ID'
    return
  }
  if (!reason) {
    wardError.value = '请填写授权原因'
    return
  }
  const fromMs = toMs(wardForm.valid_from)
  const untilMs = toMs(wardForm.valid_until)
  if (untilMs > 0 && fromMs > 0 && untilMs <= fromMs) {
    wardError.value = '失效时间必须晚于生效时间'
    return
  }
  if (untilMs > 0 && untilMs <= Date.now()) {
    wardError.value = '失效时间必须晚于当前时间'
    return
  }
  const payload: DoctorWardAssignmentPayload = {
    target_doctor_id: doctorId,
    ward_id: wardId,
    assignment_role: wardForm.assignment_role,
    active: wardForm.active,
    reason,
  }
  if (fromMs > 0) payload.valid_from_ms = fromMs
  if (untilMs > 0) payload.valid_until_ms = untilMs
  const token = adminToken.value
  const requestId = wardRequest.take(payload)
  wardBusy.value = true
  try {
    const data = await upsertDoctorWardAssignment(token, payload, requestId)
    if (token !== adminToken.value) return
    wardRequest.reset()
    wardResult.value = JSON.stringify(data?.assignment || data, null, 2)
    ElMessage.success('医生-病区授权已保存')
  } catch (failure) {
    if (token !== adminToken.value) return
    wardError.value = failure instanceof Error ? failure.message : '保存医生-病区授权失败'
  } finally {
    if (token === adminToken.value) wardBusy.value = false
  }
}

// 医生-患者授权
const patientBusy = ref(false)
const patientError = ref('')
const patientResult = ref('')
const patientRequest = useIdempotentRequest(() => adminToken.value)
const patientForm = reactive({
  target_doctor_id: '',
  patient_id: '',
  active: true,
  valid_until: null as Date | null,
  reason: '',
})

async function submitPatient() {
  if (patientBusy.value) return
  patientError.value = ''
  patientResult.value = ''
  if (!hasToken.value) {
    patientError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const doctorId = patientForm.target_doctor_id.trim()
  const patientId = patientForm.patient_id.trim()
  const reason = patientForm.reason.trim()
  if (!doctorId || !patientId) {
    patientError.value = '请填写目标医生 ID 和患者 ID'
    return
  }
  if (!reason) {
    patientError.value = '请填写授权原因'
    return
  }
  const untilMs = toMs(patientForm.valid_until)
  if (untilMs > 0 && untilMs <= Date.now()) {
    patientError.value = '失效时间必须晚于当前时间'
    return
  }
  const payload: DoctorPatientGrantPayload = {
    target_doctor_id: doctorId,
    patient_id: patientId,
    active: patientForm.active,
    reason,
  }
  if (untilMs > 0) payload.valid_until_ms = untilMs
  const token = adminToken.value
  const requestId = patientRequest.take(payload)
  patientBusy.value = true
  try {
    const data = await upsertDoctorPatientGrant(token, payload, requestId)
    if (token !== adminToken.value) return
    patientRequest.reset()
    patientResult.value = JSON.stringify(data, null, 2)
    ElMessage.success('医生-患者授权已保存')
  } catch (failure) {
    if (token !== adminToken.value) return
    patientError.value = failure instanceof Error ? failure.message : '保存医生-患者授权失败'
  } finally {
    if (token === adminToken.value) patientBusy.value = false
  }
}

function resetWriteState() {
  wardBusy.value = false
  wardError.value = ''
  wardResult.value = ''
  wardRequest.reset()
  patientBusy.value = false
  patientError.value = ''
  patientResult.value = ''
  patientRequest.reset()
}

watch(adminToken, (next, previous) => {
  if (next === previous) return
  resetWriteState()
})
</script>

<style scoped>
.inpatient-admin { padding: 8px 0 32px; color: #202621; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.page-head h1 { margin: 0 0 8px; font-size: 26px; font-weight: 700; }
.page-head p { max-width: 780px; margin: 0; color: #68716c; font-size: 13px; line-height: 1.7; }
.card { margin-bottom: 16px; padding: 18px 20px; border: 1px solid #d5dad6; border-radius: 4px; background: #fff; }
.card-title { margin-bottom: 8px; font-size: 16px; font-weight: 700; }
.hint { color: #68716c; font-size: 12px; line-height: 1.7; }
.hint code { padding: 1px 4px; border-radius: 3px; background: #f1f3f1; font-size: 11px; }
.token-row { display: flex; gap: 10px; margin: 8px 0; }
.token-row .el-input { max-width: 560px; }
.section-head { display: flex; align-items: center; margin: 0 0 10px; }
.section-head h2 { margin: 0; font-size: 18px; font-weight: 700; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.grid .card { margin-bottom: 0; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; margin-top: 10px; }
.form-grid .full { grid-column: 1 / -1; }
.error { margin: 8px 0; padding: 8px 10px; border: 1px solid #e6b8b0; border-radius: 3px; background: #fdeceb; color: #9b3a2c; font-size: 12px; line-height: 1.6; }
.result { margin: 8px 0; padding: 8px 10px; border: 1px solid #b9d1be; border-radius: 3px; background: #f7fbf8; color: #274d32; font-size: 12px; line-height: 1.6; }
.result pre { max-height: 180px; margin: 6px 0 0; overflow: auto; color: #35533f; font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; }
.actions { display: flex; justify-content: flex-end; margin-top: 10px; }
@media (max-width: 900px) {
  .grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .form-grid { grid-template-columns: minmax(0, 1fr); }
  .page-head { flex-direction: column; }
}
</style>
