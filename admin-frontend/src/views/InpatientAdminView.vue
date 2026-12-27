<template>
  <div class="inpatient-admin">
    <div class="page-head">
      <div>
        <span class="eyebrow">CONTROLLED OPERATIONS</span>
        <h1>住院授权与受控运维</h1>
        <p>为医生授予病区/患者访问范围，或重建归档检索索引。管理令牌仅保存在当前页面内存，不写入浏览器存储，刷新页面即清除。</p>
      </div>
      <el-tag :type="hasToken ? 'success' : 'warning'" effect="plain">
        {{ hasToken ? '已填写管理令牌' : '尚未填写管理令牌' }}
      </el-tag>
    </div>

    <section class="card token-card">
      <div class="card-title">管理网关凭据</div>
      <div class="token-row">
        <el-input
          v-model="adminToken"
          type="password"
          show-password
          clearable
          autocomplete="off"
          placeholder="请输入部署环境配置的 AdminToken（不会保存）"
        />
        <el-button :disabled="!hasToken" @click="clearToken">清除令牌</el-button>
      </div>
      <div class="hint">
        医生-病区/患者授权与归档索引重建由业务网关（默认 8080）的 <code>/admin/medical-record-assistant/*</code> 提供；
        住院主数据与运营页面由管理网关（默认 8090）的 <code>/v1/inpatient/admin/*</code> 提供。
        医生端使用前还须确保目标医生具备有效登录凭据；授权角色 ATTENDING/COVERING/CONSULTANT 分别代表主管、值班覆盖与会诊角色。
      </div>
    </section>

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

    <section class="card index-card">
      <div class="card-title">归档检索索引</div>
      <div class="hint">
        归档检索索引由服务端持久化；如出现归档已生成但检索缺失，可由管理员重建索引。本操作不会修改归档快照与哈希。
      </div>
      <div v-if="indexError" class="error" role="alert">{{ indexError }}</div>
      <div v-if="indexResult" class="result" role="status">
        <strong>索引重建完成，共处理 {{ indexResult.rebuilt_count ?? 0 }} 条归档记录。</strong>
      </div>
      <div class="actions">
        <el-button type="primary" plain :loading="indexBusy" :disabled="!hasToken || indexBusy" @click="submitIndex">重建归档检索索引</el-button>
      </div>
    </section>

    <section class="card notes-card">
      <div class="card-title">后续管理入口说明</div>
      <ul>
        <li>文书模板版本发布/回滚由服务端管理接口维护，需要管理员凭据及模板版本号；当前页面仅覆盖最常用的医生可见范围授权与检索索引重建。</li>
        <li>住院组织（院区/科室）、护士站与床位归属、人员资质与临时覆盖授权请使用「住院主数据」页面（/inpatient-master-admin）的对应页签。</li>
        <li>病区标准与迁移、病房排班、患者合并、审计与病案修订请使用「住院运营」页面（/inpatient-operations-admin）的对应页签；住院价格发布依赖业务网关工作人员通道生成的双人审批，暂未提供表单。</li>
        <li>患者端与医生端构建产物不包含 AdminToken；请勿将通过此页面使用的令牌写入患者端或医生端。</li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  rebuildArchiveSearchIndex,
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
  if (untilMs > 0 && fromMs === 0 && untilMs <= Date.now()) {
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

// 索引重建
const indexBusy = ref(false)
const indexError = ref('')
const indexResult = ref<{ rebuilt_count?: number } | null>(null)
const indexRequest = useIdempotentRequest(() => adminToken.value)

async function submitIndex() {
  if (indexBusy.value) return
  indexError.value = ''
  indexResult.value = null
  if (!hasToken.value) {
    indexError.value = '请先填写管理令牌 AdminToken'
    return
  }
  try {
    await ElMessageBox.confirm('重建归档检索索引不会修改归档快照与哈希，是否继续？', '重建归档检索索引', {
      type: 'info',
      confirmButtonText: '确认重建',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  const token = adminToken.value
  const payload = {}
  const requestId = indexRequest.take(payload)
  indexBusy.value = true
  try {
    const data = await rebuildArchiveSearchIndex(token, requestId)
    if (token !== adminToken.value) return
    indexRequest.reset()
    indexResult.value = data || { rebuilt_count: 0 }
    ElMessage.success('归档检索索引重建完成')
  } catch (failure) {
    if (token !== adminToken.value) return
    indexError.value = failure instanceof Error ? failure.message : '重建归档检索索引失败'
  } finally {
    if (token === adminToken.value) indexBusy.value = false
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
  indexBusy.value = false
  indexError.value = ''
  indexResult.value = null
  indexRequest.reset()
}

watch(adminToken, (next, previous) => {
  if (next === previous) return
  resetWriteState()
})
</script>

<style scoped>
.inpatient-admin { padding: 8px 0 32px; color: #202621; }
.page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
.eyebrow { display: block; color: #477f6b; font-size: 11px; font-weight: 700; letter-spacing: 1.8px; }
.page-head h1 { margin: 6px 0 8px; font-size: 26px; font-weight: 700; }
.page-head p { max-width: 780px; margin: 0; color: #68716c; font-size: 13px; line-height: 1.7; }
.card { margin-bottom: 16px; padding: 18px 20px; border: 1px solid #d5dad6; border-radius: 4px; background: #fff; }
.card-title { margin-bottom: 8px; font-size: 16px; font-weight: 700; }
.hint { color: #68716c; font-size: 12px; line-height: 1.7; }
.hint code { padding: 1px 4px; border-radius: 3px; background: #f1f3f1; font-size: 11px; }
.token-row { display: flex; gap: 10px; margin: 8px 0; }
.token-row .el-input { max-width: 560px; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.grid .card { margin-bottom: 0; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 14px; margin-top: 10px; }
.form-grid .full { grid-column: 1 / -1; }
.error { margin: 8px 0; padding: 8px 10px; border: 1px solid #e6b8b0; border-radius: 3px; background: #fdeceb; color: #9b3a2c; font-size: 12px; line-height: 1.6; }
.result { margin: 8px 0; padding: 8px 10px; border: 1px solid #b9d1be; border-radius: 3px; background: #f7fbf8; color: #274d32; font-size: 12px; line-height: 1.6; }
.result pre { max-height: 180px; margin: 6px 0 0; overflow: auto; color: #35533f; font-size: 11px; white-space: pre-wrap; overflow-wrap: anywhere; }
.actions { display: flex; justify-content: flex-end; margin-top: 10px; }
.index-card .actions { justify-content: flex-start; }
.notes-card ul { margin: 6px 0 0; padding-left: 18px; color: #68716c; font-size: 12px; line-height: 1.8; }
@media (max-width: 900px) {
  .grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 640px) {
  .form-grid { grid-template-columns: minmax(0, 1fr); }
  .page-head { flex-direction: column; }
}
</style>
