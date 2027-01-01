<template>
  <el-dialog
    :model-value="modelValue"
    title="病区与床位管理"
    width="1000px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-toolbar">
      <span class="ca-toolbar-label">选择病区</span>
      <el-select
        v-model="selectedWardId"
        placeholder="请选择病区"
        style="width: 360px"
        :loading="wardsLoading"
        @change="loadBeds"
      >
        <el-option
          v-for="ward in wards"
          :key="ward.ward_id"
          :label="wardLabel(ward)"
          :value="ward.ward_id"
        />
      </el-select>
      <el-button :loading="wardsLoading" @click="reloadAll">刷新</el-button>
      <el-button type="primary" plain @click="openWardDialog">新建病区</el-button>
      <el-button type="primary" plain :disabled="!selectedWardId" @click="openBedDialog">新建床位</el-button>
      <CaHelpTip class="ca-help-toolbar-end" label="病区与床位管理说明" text="入院、转床、出院时会自动占用或释放床位。这里只维护病区、空床，以及空闲床位的清洁、停用、维修和恢复状态。" />
    </div>

    <div v-if="error" class="ca-error">{{ error }}</div>

    <div v-if="selectedWard" class="ca-meta" style="margin-bottom: 10px">
      当前病区：<strong>{{ selectedWard.name }}</strong> · {{ selectedWard.department }}
      <span v-if="selectedWard.demo" class="ca-demo" style="margin-left: 6px">演示数据</span>
      <span v-if="!selectedWard.enabled" class="ca-chip" style="margin-left: 6px">已停用</span>
      <span class="ca-meta" style="margin-left: 6px">编号 <span class="ca-mono">{{ selectedWard.ward_id }}</span></span>
    </div>

    <el-table v-loading="bedsLoading" :data="beds" empty-text="该病区暂无床位" style="width: 100%" max-height="360">
      <el-table-column label="房间" prop="room_no" min-width="90" />
      <el-table-column label="床号" prop="bed_no" min-width="80" />
      <el-table-column label="性别限制" min-width="90">
        <template #default="{ row }">{{ genderLabel(row.allowed_gender) }}</template>
      </el-table-column>
      <el-table-column label="隔离类型" min-width="100">
        <template #default="{ row }">{{ row.isolation_kind || '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" min-width="150">
        <template #default="{ row }">
          <el-tag size="small" effect="plain" :type="BED_STATUS_TONES[row.status] || 'info'">
            {{ bedStatusLabel(row.status) }}
          </el-tag>
          <span v-if="row.demo" class="ca-demo" style="margin-left: 6px">演示</span>
        </template>
      </el-table-column>
      <el-table-column label="版本" width="70">
        <template #default="{ row }">{{ versionLabel(row.version) }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="180">
        <template #default="{ row }">
          <span v-if="row.status === 'OCCUPIED'" class="ca-meta">占用中，由入院/转床/出院变更</span>
          <el-button v-else size="small" type="primary" link @click="openBedStatusDialog(row)">变更状态</el-button>
        </template>
      </el-table-column>
    </el-table>

    <div v-if="!selectedWardId" class="ca-empty">请选择一个病区查看床位，或先新建病区。</div>

    <el-dialog v-model="wardDialogVisible" title="新建病区" width="460px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="病区名称（必填）" required>
          <el-input v-model="wardForm.name" maxlength="128" placeholder="例如 呼吸内科一病区" />
        </el-form-item>
        <el-form-item label="所属科室（必填）" required>
          <el-input v-model="wardForm.department" maxlength="128" placeholder="例如 呼吸内科" />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="wardForm.demo">演示数据</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="wardCreating" @click="wardDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="wardCreating" @click="submitWard">创建病区</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="bedDialogVisible" title="新建床位" width="500px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">说明</span>
        <CaHelpTip label="新建床位说明" text="新床位将归属当前选中的病区，初始状态：空闲。" />
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="房间号（必填）" required>
          <el-input v-model="bedForm.room_no" maxlength="64" placeholder="例如 301" />
        </el-form-item>
        <el-form-item label="床号（必填）" required>
          <el-input v-model="bedForm.bed_no" maxlength="64" placeholder="例如 1" />
        </el-form-item>
        <el-form-item label="允许性别（必填）" required>
          <el-select v-model="bedForm.allowed_gender" style="width: 100%">
            <el-option v-for="item in GENDER_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
        </el-form-item>
        <el-form-item label="隔离类型（可选）">
          <el-input v-model="bedForm.isolation_kind" maxlength="64" placeholder="例如 接触隔离、呼吸道隔离" />
        </el-form-item>
        <el-form-item>
          <el-checkbox v-model="bedForm.demo">演示数据</el-checkbox>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="bedCreating" @click="bedDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="bedCreating" @click="submitBed">创建床位</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="bedStatusVisible" title="变更床位状态" width="460px" append-to-body :close-on-click-modal="false" class="ca-dialog">
      <div v-if="bedStatusTarget" class="ca-dialog-tip">
        床位：{{ bedStatusTarget.room_no }} 房 {{ bedStatusTarget.bed_no }} 床（当前：{{ bedStatusLabel(bedStatusTarget.status) }}）
      </div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="目标状态" required>
          <el-select v-model="bedStatusForm.status" style="width: 100%">
            <el-option
              v-for="status in bedStatusOptions"
              :key="status"
              :label="bedStatusLabel(status)"
              :value="status"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="原因（必填）" required>
          <el-input v-model="bedStatusForm.reason" maxlength="500" placeholder="例如：出院后进行终末清洁" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="bedStatusSaving" @click="bedStatusVisible = false">取消</el-button>
        <el-button type="primary" :loading="bedStatusSaving" @click="submitBedStatus">确认变更</el-button>
      </template>
    </el-dialog>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  createBed,
  createWard,
  listBeds,
  listWards,
  updateBedStatus
} from '@/api/caseAssistant'
import {
  BED_STATUS_LABELS,
  BED_STATUS_TONES,
  GENDER_LABELS_MAP,
  GENDER_OPTIONS
} from '@/utils/caseAssistant'
import CaHelpTip from './CaHelpTip.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const wards = ref([])
const wardsLoading = ref(false)
const selectedWardId = ref('')
const beds = ref([])
const bedsLoading = ref(false)
const error = ref('')

const selectedWard = computed(() => wards.value.find((ward) => ward.ward_id === selectedWardId.value) || null)

const wardDialogVisible = ref(false)
const wardCreating = ref(false)
const wardForm = reactive({ name: '', department: '', demo: false })

const bedDialogVisible = ref(false)
const bedCreating = ref(false)
const bedForm = reactive({ room_no: '', bed_no: '', allowed_gender: 'ANY', isolation_kind: '', demo: false })

const bedStatusVisible = ref(false)
const bedStatusSaving = ref(false)
const bedStatusTarget = ref(null)
const bedStatusForm = reactive({ status: '', reason: '' })

const bedStatusOptions = computed(() => {
  const current = bedStatusTarget.value?.status
  const all = ['AVAILABLE', 'CLEANING', 'DISABLED', 'MAINTENANCE']
  return all.filter((status) => status !== current)
})

function bedStatusLabel(status) {
  if (!status) return '—'
  return BED_STATUS_LABELS[status] || '未知状态'
}

function genderLabel(value) {
  if (!value) return '—'
  if (GENDER_LABELS_MAP[value]) return GENDER_LABELS_MAP[value]
  if (value === '男' || value === '女') return value
  return '未知'
}

function versionLabel(version) {
  if (version === undefined || version === null || version === '') return '—'
  return `v${version}`
}

function wardLabel(ward) {
  const parts = [`${ward.name}（${ward.department}）`]
  if (ward.demo) parts.push('演示')
  if (!ward.enabled) parts.push('已停用')
  return parts.join(' · ')
}

async function loadWards() {
  wardsLoading.value = true
  error.value = ''
  try {
    const data = await listWards({ include_disabled: true, limit: 100 })
    wards.value = Array.isArray(data?.wards) ? data.wards : []
    if (selectedWardId.value && !wards.value.some((ward) => ward.ward_id === selectedWardId.value)) {
      selectedWardId.value = ''
      beds.value = []
    }
    if (!selectedWardId.value && wards.value.length > 0) {
      const preferred = wards.value.find((ward) => ward.enabled) || wards.value[0]
      selectedWardId.value = preferred.ward_id
    }
    if (selectedWardId.value) await loadBeds()
    else beds.value = []
  } catch (failure) {
    error.value = failure?.message || '加载病区失败'
  } finally {
    wardsLoading.value = false
  }
}

async function loadBeds() {
  if (!selectedWardId.value) {
    beds.value = []
    return
  }
  bedsLoading.value = true
  error.value = ''
  try {
    const data = await listBeds({ ward_id: selectedWardId.value, limit: 100 })
    beds.value = Array.isArray(data?.beds) ? data.beds : []
  } catch (failure) {
    error.value = failure?.message || '加载床位失败'
  } finally {
    bedsLoading.value = false
  }
}

async function reloadAll() {
  await loadWards()
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) loadWards()
  }
)

function openWardDialog() {
  wardForm.name = ''
  wardForm.department = selectedWard.value?.department || ''
  wardForm.demo = false
  wardDialogVisible.value = true
}

async function submitWard() {
  const name = wardForm.name.trim()
  const department = wardForm.department.trim()
  if (!name) {
    ElMessage.warning('请填写病区名称')
    return
  }
  if (!department) {
    ElMessage.warning('请填写所属科室')
    return
  }
  wardCreating.value = true
  try {
    const data = await createWard({ name, department, demo: wardForm.demo })
    ElMessage.success('病区已创建')
    wardDialogVisible.value = false
    const newId = data?.ward?.ward_id
    if (newId) {
      selectedWardId.value = newId
      await loadWards()
    } else {
      await loadWards()
    }
  } catch (failure) {
    ElMessage.error(failure?.message || '创建病区失败')
  } finally {
    wardCreating.value = false
  }
}

function openBedDialog() {
  if (!selectedWardId.value) {
    ElMessage.warning('请先选择病区')
    return
  }
  bedForm.room_no = ''
  bedForm.bed_no = ''
  bedForm.allowed_gender = 'ANY'
  bedForm.isolation_kind = ''
  bedForm.demo = false
  bedDialogVisible.value = true
}

async function submitBed() {
  const roomNo = bedForm.room_no.trim()
  const bedNo = bedForm.bed_no.trim()
  if (!roomNo || !bedNo) {
    ElMessage.warning('请填写房间号和床号')
    return
  }
  bedCreating.value = true
  try {
    await createBed({
      ward_id: selectedWardId.value,
      room_no: roomNo,
      bed_no: bedNo,
      allowed_gender: bedForm.allowed_gender,
      isolation_kind: bedForm.isolation_kind.trim() || undefined,
      demo: bedForm.demo
    })
    ElMessage.success('床位已创建')
    bedDialogVisible.value = false
    await loadBeds()
  } catch (failure) {
    ElMessage.error(failure?.message || '创建床位失败')
  } finally {
    bedCreating.value = false
  }
}

function openBedStatusDialog(bed) {
  bedStatusTarget.value = bed
  bedStatusForm.status = bedStatusOptions.value[0] || 'CLEANING'
  bedStatusForm.reason = ''
  bedStatusVisible.value = true
}

async function submitBedStatus() {
  const bed = bedStatusTarget.value
  if (!bed) return
  if (!bedStatusForm.status) {
    ElMessage.warning('请选择目标状态')
    return
  }
  const reason = bedStatusForm.reason.trim()
  if (!reason) {
    ElMessage.warning('请填写变更原因')
    return
  }
  bedStatusSaving.value = true
  try {
    await updateBedStatus(bed.bed_id, {
      status: bedStatusForm.status,
      expected_version: bed.version,
      reason
    })
    ElMessage.success('床位状态已更新')
    bedStatusVisible.value = false
    await loadBeds()
  } catch (failure) {
    ElMessage.error(failure?.message || '更新床位状态失败')
    if (failure?.code === 40901) {
      bedStatusVisible.value = false
      await loadBeds()
    }
  } finally {
    bedStatusSaving.value = false
  }
}
</script>
