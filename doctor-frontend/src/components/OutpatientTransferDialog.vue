<template>
  <el-dialog
    :model-value="modelValue"
    title="门诊转住院"
    width="680px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template v-if="created">
      <div class="transfer-result" role="status">
        <h3>预入院登记成功</h3>
        <dl>
          <dt>预入院号</dt>
          <dd class="mono">{{ created.pre_admission_no || '—' }}</dd>
          <dt>病案号</dt>
          <dd class="mono">{{ created.case_no || '—' }}</dd>
          <dt>患者编号</dt>
          <dd class="mono">{{ created.patient_id || visit?.patient_id || '—' }}</dd>
          <dt>状态</dt>
          <dd>{{ statusText }}</dd>
          <dt>床位</dt>
          <dd>{{ reservedBedText }}</dd>
          <dt>来源就诊</dt>
          <dd class="mono">{{ created.source_encounter_id || visit?.encounter_id || '—' }}</dd>
        </dl>
        <p class="transfer-tip">
          {{
            created.reserved_bed_id
              ? '住院病案已自动建立或复用，并已预留床位。请前往「住院管理 → 待入院」确认入院并补全入院信息。'
              : '住院病案已自动建立或复用。请前往「住院管理 → 待入院」为该患者预留床位并确认入院。'
          }}
        </p>
        <div class="transfer-import">
          <div>
            <strong>把门诊病历与健康档案带入住院病案</strong>
            <p class="transfer-meta">
              生成导入候选并核对差异后选择采纳字段；已签门诊就诊会进入住院病案的既往就诊。
            </p>
          </div>
          <el-button :disabled="!created.case_no" @click="importVisible = true"
            >导入门诊/健康档案资料</el-button
          >
        </div>
      </div>
      <CaseImportDialog
        v-model="importVisible"
        :case-no="created.case_no || ''"
        :patient-id="created.patient_id || visit?.patient_id || ''"
      />
    </template>
    <template v-else>
      <div class="transfer-tip">
        将已签署的门诊就诊转为住院：系统会校验您对目标病区的授权，并自动建立或复用患者住院病案。提交后进入所选病区床位等待队列，可在住院管理中继续预留床位并确认入院。
      </div>
      <div v-if="loadError" class="transfer-error" role="alert">
        {{ loadError }}
        <el-button link type="primary" size="small" :disabled="loadingWards" @click="loadWards">
          重试
        </el-button>
      </div>
      <div v-if="error" class="transfer-error" role="alert">{{ error }}</div>
      <el-form class="transfer-form" label-position="top" @submit.prevent="submit">
        <div class="transfer-grid">
          <el-form-item label="患者 / 门诊就诊">
            <div class="transfer-readonly">
              {{ visit?.patient_id || '—' }} · {{ visit?.encounter_id || '—' }}
            </div>
          </el-form-item>
          <el-form-item label="门诊科室">
            <div class="transfer-readonly">{{ visit?.department || '—' }}</div>
          </el-form-item>
          <el-form-item label="目标病区（必填）" required>
            <el-select
              v-model="form.ward_id"
              placeholder="请选择病区"
              style="width: 100%"
              :loading="loadingWards"
              :disabled="submitting"
              @change="onWardChange"
            >
              <el-option
                v-for="ward in enabledWards"
                :key="ward.ward_id"
                :label="`${ward.name}（${ward.department}）${ward.demo ? ' · 演示' : ''}`"
                :value="ward.ward_id"
              />
            </el-select>
            <div
              v-if="!loadingWards && !loadError && facilityLoaded && enabledWards.length === 0"
              class="transfer-meta"
            >
              当前账号暂无可访问的启用病区，请联系管理员配置医生-病区授权。
            </div>
          </el-form-item>
          <el-form-item label="科室（必填）" required>
            <el-input
              v-model="form.department"
              placeholder="选择病区后自动填充，可修改"
              maxlength="128"
              :disabled="submitting"
            />
          </el-form-item>
          <el-form-item label="同时预留床位（可选）">
            <el-select
              v-model="form.bed_id"
              clearable
              filterable
              placeholder="不选则进入等待床位队列"
              style="width: 100%"
              :loading="loadingBeds"
              :disabled="submitting || !form.ward_id"
            >
              <el-option
                v-for="bed in availableBeds"
                :key="bed.bed_id"
                :label="bedLabel(bed)"
                :value="bed.bed_id"
              />
            </el-select>
            <div v-if="bedError" class="transfer-meta">{{ bedError }}</div>
            <div
              v-else-if="form.ward_id && !loadingBeds && !availableBeds.length"
              class="transfer-meta"
            >
              该病区当前没有空闲床位，可先登记并进入等待床位队列。
            </div>
            <div v-else-if="form.ward_id" class="transfer-meta">
              选填：预留后转住院成功即为“已预留床位”，可直接前往住院管理确认入院；床位性别等限制以服务端校验为准。
            </div>
          </el-form-item>
          <el-form-item label="优先级（必填）" required>
            <el-select v-model="form.priority" style="width: 100%" :disabled="submitting">
              <el-option
                v-for="value in INPATIENT_PRIORITY_OPTIONS"
                :key="value"
                :label="PRIORITY_LABELS[value] || value"
                :value="value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="预计入院时间（可选）">
            <el-date-picker
              v-model="form.expected_admitted_at"
              type="datetime"
              placeholder="可留空"
              style="width: 100%"
              :disabled="submitting"
            />
          </el-form-item>
          <el-form-item label="入院原因（必填）" required class="transfer-full">
            <el-input
              v-model="form.admission_reason"
              maxlength="1000"
              show-word-limit
              placeholder="例如 门诊诊断明确需进一步住院治疗"
              :disabled="submitting"
            />
          </el-form-item>
          <el-form-item label="初步诊断（可选）" class="transfer-full">
            <el-input
              v-model="form.preliminary_diagnosis"
              maxlength="1000"
              placeholder="默认取门诊诊断，可修改"
              :disabled="submitting"
            />
          </el-form-item>
          <el-form-item label="注意事项（可选）" class="transfer-full">
            <el-input
              v-model="form.attention"
              type="textarea"
              :rows="2"
              maxlength="1000"
              placeholder="例如 需隔离、需备血等"
              :disabled="submitting"
            />
          </el-form-item>
        </div>
      </el-form>
    </template>
    <template #footer>
      <template v-if="created">
        <el-button @click="close">关闭</el-button>
        <el-button type="primary" @click="goInpatient">
          {{ created.reserved_bed_id ? '前往确认入院' : '前往住院管理' }}
        </el-button>
      </template>
      <template v-else>
        <el-button :disabled="submitting" @click="close">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="loadingWards"
          @click="submit"
        >
          确认转住院
        </el-button>
      </template>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { createPreAdmission, listBeds, listWards } from '@/api/caseAssistant'
import CaseImportDialog from '@/views/case-assistant/components/CaseImportDialog.vue'
import {
  GENDER_LABELS_MAP,
  INPATIENT_PRIORITY_OPTIONS,
  PRE_ADMISSION_STATUS_LABELS,
  PRIORITY_LABELS,
  labelOf,
  toEpochMs
} from '@/utils/caseAssistant'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  visit: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'created'])
const router = useRouter()

const wards = ref([])
const loadingWards = ref(false)
const beds = ref([])
const bedNames = ref({})
const loadingBeds = ref(false)
const bedError = ref('')
const facilityLoaded = ref(false)
const loadError = ref('')
const error = ref('')
const submitting = ref(false)
const created = ref(null)
const importVisible = ref(false)
const form = reactive({
  ward_id: '',
  bed_id: '',
  department: '',
  priority: 'NORMAL',
  admission_reason: '',
  preliminary_diagnosis: '',
  expected_admitted_at: null,
  attention: ''
})
let request
let loadSeq = 0
let bedLoadSeq = 0

const enabledWards = computed(() => wards.value.filter((ward) => ward.enabled !== false))
const availableBeds = computed(() =>
  beds.value.filter((bed) => String(bed.status || 'AVAILABLE').toUpperCase() === 'AVAILABLE')
)
const statusText = computed(() => {
  if (!created.value) return '—'
  return (
    labelOf(PRE_ADMISSION_STATUS_LABELS, created.value.status) ||
    created.value.status ||
    '—'
  )
})
const reservedBedText = computed(() => {
  const bedId = created.value?.reserved_bed_id
  if (!bedId) {
    return created.value?.status === 'WAITING' ? '等待床位分配' : '—'
  }
  return bedNames.value[bedId] ? `${bedNames.value[bedId]}（${bedId}）` : bedId
})

function bedLabel(bed) {
  const gender = labelOf(GENDER_LABELS_MAP, bed.allowed_gender) || '不限性别'
  const isolation = bed.isolation_kind ? ` · ${bed.isolation_kind}` : ''
  const demo = bed.demo ? ' · 演示' : ''
  return `${bed.room_no || '—'} 房 ${bed.bed_no || '—'} 床 · ${gender}${isolation}${demo}`
}

function resetForm() {
  const visit = props.visit || {}
  const diagnosis = String(visit.diagnosis || '').trim().slice(0, 1000)
  form.ward_id = ''
  form.bed_id = ''
  form.department = String(visit.department || '')
  form.priority = 'NORMAL'
  form.admission_reason = diagnosis
  form.preliminary_diagnosis = diagnosis
  form.expected_admitted_at = null
  form.attention = ''
  error.value = ''
  bedError.value = ''
  bedLoadSeq += 1
  beds.value = []
  bedNames.value = {}
  loadingBeds.value = false
  importVisible.value = false
  request = undefined
}

async function loadWards() {
  const seq = ++loadSeq
  loadingWards.value = true
  loadError.value = ''
  try {
    const data = await listWards({ limit: 100 })
    if (seq !== loadSeq) return
    wards.value = Array.isArray(data?.wards) ? data.wards : []
    facilityLoaded.value = true
  } catch (failure) {
    if (seq !== loadSeq) return
    wards.value = []
    facilityLoaded.value = false
    loadError.value = failure?.message || '加载病区失败，请重试'
  } finally {
    if (seq === loadSeq) loadingWards.value = false
  }
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      created.value = null
      facilityLoaded.value = false
      loadError.value = ''
      resetForm()
      loadWards()
    } else {
      loadSeq += 1
    }
  },
  { immediate: true }
)

function onWardChange(wardId) {
  const ward = wards.value.find((item) => item.ward_id === wardId)
  if (ward?.department) form.department = ward.department
  form.bed_id = ''
  loadBeds(wardId)
}

async function loadBeds(wardId) {
  const seq = ++bedLoadSeq
  beds.value = []
  bedError.value = ''
  if (!wardId) {
    loadingBeds.value = false
    return
  }
  loadingBeds.value = true
  try {
    const data = await listBeds({ ward_id: wardId, status: 'AVAILABLE', limit: 100 })
    if (seq !== bedLoadSeq || form.ward_id !== wardId) return
    const list = Array.isArray(data?.beds) ? data.beds : []
    beds.value = list
    const names = { ...bedNames.value }
    list.forEach((bed) => {
      if (bed?.bed_id) names[bed.bed_id] = `${bed.room_no || '—'} 房 ${bed.bed_no || '—'} 床`
    })
    bedNames.value = names
  } catch (failure) {
    if (seq !== bedLoadSeq || form.ward_id !== wardId) return
    bedError.value = `空闲床位加载失败（${failure?.message || '请稍后重试'}），可不选床位直接登记等待队列`
  } finally {
    if (seq === bedLoadSeq) loadingBeds.value = false
  }
}

function close() {
  if (submitting.value) return
  emit('update:modelValue', false)
}

function goInpatient() {
  const patientId = created.value?.patient_id || props.visit?.patient_id
  emit('update:modelValue', false)
  router.push({
    path: '/inpatient',
    query: { tab: 'pending', ...(patientId ? { patient_id: String(patientId) } : {}) }
  })
}

async function submit() {
  if (submitting.value || loadingWards.value) return
  error.value = ''
  const visit = props.visit || {}
  const encounterId = String(visit.encounter_id || '').trim()
  const wardId = form.ward_id
  const department = form.department.trim()
  const reason = form.admission_reason.trim()
  if (!encounterId) {
    error.value = '缺少门诊就诊编号，无法办理转住院'
    return
  }
  if (!wardId) {
    error.value = '请选择目标病区'
    return
  }
  if (!department) {
    error.value = '请填写科室'
    return
  }
  if (!reason) {
    error.value = '请填写入院原因'
    return
  }
  const payload = {
    source: 'OUTPATIENT',
    source_encounter_id: encounterId,
    department,
    ward_id: wardId,
    ...(form.bed_id ? { bed_id: form.bed_id } : {}),
    admission_reason: reason,
    preliminary_diagnosis: form.preliminary_diagnosis.trim() || undefined,
    expected_admitted_at_ms: toEpochMs(form.expected_admitted_at) || 0,
    priority: form.priority,
    attention: form.attention.trim() || undefined
  }
  submitting.value = true
  try {
    const fingerprint = JSON.stringify(payload)
    if (request?.fingerprint !== fingerprint) {
      request = { fingerprint, id: crypto.randomUUID() }
    }
    const data = await createPreAdmission(payload, { requestId: request.id })
    const item = data?.pre_admission || {}
    created.value = {
      ...item,
      patient_id: item.patient_id || visit.patient_id,
      source_encounter_id: item.source_encounter_id || encounterId
    }
    request = undefined
    emit('created', created.value)
    ElMessage.success(
      created.value.reserved_bed_id
        ? '门诊转住院登记成功并已预留床位，请前往住院管理确认入院'
        : '门诊转住院登记成功，请前往住院管理继续办理入院'
    )
  } catch (failure) {
    error.value = failure?.message || '转住院登记失败，请稍后重试'
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.transfer-tip {
  margin-bottom: 12px;
  padding: 8px 10px;
  border: 1px solid #d7e5da;
  border-radius: 3px;
  background: #f5faf6;
  color: #35553d;
  font-size: 13px;
  line-height: 1.6;
}
.transfer-error {
  margin-bottom: 12px;
  padding: 8px 10px;
  border: 1px solid #efc4c4;
  border-radius: 3px;
  background: #fff5f5;
  color: #9c2a2a;
  font-size: 13px;
  line-height: 1.6;
}
.transfer-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.transfer-full {
  grid-column: 1 / -1;
}
.transfer-form :deep(.el-form-item) {
  margin-bottom: 14px;
}
.transfer-form :deep(.el-form-item__label) {
  color: #4d5e52;
}
.transfer-readonly {
  min-height: 32px;
  padding: 5px 10px;
  border: 1px solid #dde5df;
  border-radius: 3px;
  background: #f7faf8;
  color: #35553d;
  font-size: 13px;
  line-height: 20px;
  overflow-wrap: anywhere;
}
.transfer-meta {
  margin-top: 4px;
  color: #7a8a7e;
  font-size: 12px;
  line-height: 1.5;
}
.transfer-import {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 4px;
  padding: 10px 12px;
  border: 1px solid #d7e5da;
  border-radius: 3px;
  background: #fafcfb;
}
.transfer-import strong {
  display: block;
  color: #35553d;
  font-size: 13px;
}
.transfer-import .transfer-meta {
  margin: 4px 0 0;
}
.transfer-result h3 {
  margin: 0 0 12px;
  font-size: 16px;
  color: #287c39;
}
.transfer-result dl {
  display: grid;
  grid-template-columns: 92px minmax(0, 1fr);
  margin-bottom: 12px;
  border: 1px solid #d7e5da;
}
.transfer-result dt,
.transfer-result dd {
  padding: 8px 10px;
  border-bottom: 1px solid #e3ece5;
}
.transfer-result dt {
  background: #f5faf6;
  color: #5c7062;
}
.transfer-result dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.transfer-result dt:last-of-type,
.transfer-result dd:last-of-type {
  border-bottom: 0;
}
.mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}
@media (max-width: 640px) {
  .transfer-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
