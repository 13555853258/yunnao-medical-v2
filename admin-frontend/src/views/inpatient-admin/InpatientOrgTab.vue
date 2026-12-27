<template>
  <div>
    <div class="ipa-grid">
      <section class="ipa-card">
        <div class="ipa-card-title">院区管理</div>
        <div class="ipa-hint">院区是科室与病区的主数据顶层；新院区创建后状态为 ACTIVE，版本从 1 开始。</div>
        <div class="ipa-toolbar">
          <el-input v-model="campusForm.name" maxlength="128" placeholder="新院区名称，例如 东院区" :disabled="campusBusy" />
          <el-button type="primary" :loading="campusBusy" :disabled="!token || campusBusy" @click="submitCampus">创建院区</el-button>
          <el-checkbox v-model="campusIncludeDisabled" @change="reloadCampuses">包含停用院区</el-checkbox>
          <el-button :loading="campusLoading" :disabled="!token" @click="reloadCampuses">刷新</el-button>
        </div>
        <div v-if="campusError" class="ipa-error" role="alert">{{ campusError }}</div>
        <el-table v-loading="campusLoading" :data="campuses" empty-text="暂无院区数据">
          <el-table-column label="院区名称 / ID" min-width="190">
            <template #default="{ row }">
              <div>{{ row.name }}</div>
              <div class="ipa-meta ipa-mono">{{ row.campus_id }}</div>
            </template>
          </el-table-column>
          <el-table-column label="状态 / 版本" width="120">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="row.status === 'ACTIVE' ? 'success' : 'info'">{{ row.status }}</el-tag>
              <div class="ipa-meta">v{{ row.version }}</div>
            </template>
          </el-table-column>
        </el-table>
        <AdminListPager :page="campusPage" :limit="limit" :count="campuses.length" :loading="campusLoading" @update:page="changeCampusPage" />
      </section>

      <section class="ipa-card">
        <div class="ipa-card-title">科室管理</div>
        <div class="ipa-hint">科室必须归属于院区，支持按院区筛选、创建草稿（ACTIVE）以及带版本号的启用/停用。</div>
        <div class="ipa-toolbar">
          <el-input v-model="deptForm.campus_id" maxlength="64" placeholder="所属院区 ID（必填）" style="width: 190px" :disabled="deptBusy" />
          <el-input v-model="deptForm.name" maxlength="128" placeholder="科室名称（必填）" :disabled="deptBusy" />
          <el-button type="primary" :loading="deptBusy" :disabled="!token || deptBusy" @click="submitDepartment">创建科室</el-button>
        </div>
        <div class="ipa-toolbar">
          <el-input v-model="deptCampusFilter" clearable placeholder="按院区 ID 筛选" style="width: 190px" @keyup.enter="reloadDepartments" />
          <el-checkbox v-model="deptIncludeDisabled" @change="reloadDepartments">包含停用科室</el-checkbox>
          <el-button :loading="deptLoading" :disabled="!token" @click="reloadDepartments">查询</el-button>
        </div>
        <div v-if="deptError" class="ipa-error" role="alert">{{ deptError }}</div>
        <el-table v-loading="deptLoading" :data="departments" empty-text="暂无科室数据">
          <el-table-column label="科室名称 / ID" min-width="170">
            <template #default="{ row }">
              <div>{{ row.name }}</div>
              <div class="ipa-meta ipa-mono">{{ row.department_id }} · 院区 {{ row.campus_id }}</div>
            </template>
          </el-table-column>
          <el-table-column label="状态 / 版本" width="120">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="row.status === 'ACTIVE' ? 'success' : 'info'">
                {{ row.status === 'ACTIVE' ? '启用' : '停用' }}
              </el-tag>
              <div class="ipa-meta">v{{ row.version }}</div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="100" fixed="right">
            <template #default="{ row }">
              <el-button size="small" type="primary" link :disabled="!token" @click="openStatus(row)">
                {{ row.status === 'ACTIVE' ? '停用' : '启用' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
        <AdminListPager :page="deptPage" :limit="limit" :count="departments.length" :loading="deptLoading" @update:page="changeDeptPage" />
      </section>
    </div>

    <el-dialog v-model="statusVisible" :title="statusTarget?.status === 'ACTIVE' ? '停用科室' : '启用科室'" width="520px" :close-on-click-modal="false">
      <div v-if="statusTarget" class="ipa-hint">
        科室 <strong>{{ statusTarget.name }}</strong>（<span class="ipa-mono">{{ statusTarget.department_id }}</span>） · v{{ statusTarget.version }}
      </div>
      <div v-if="statusError" class="ipa-error" role="alert">{{ statusError }}</div>
      <el-form label-position="top" @submit.prevent="submitStatus">
        <el-form-item label="变更原因（必填）" required>
          <el-input v-model="statusReason" maxlength="500" placeholder="例如 科室撤并，停止新收治" :disabled="statusBusy" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="statusBusy" @click="statusVisible = false">取消</el-button>
        <el-button type="primary" :loading="statusBusy" @click="submitStatus">确认{{ statusTarget?.status === 'ACTIVE' ? '停用' : '启用' }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { newAdminRequestId } from '@/api/medicalRecordAdmin'
import {
  createCampus,
  createDepartment,
  listCampuses,
  listDepartments,
  setDepartmentDisabled,
  type CampusDTO,
  type DepartmentDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'

const props = defineProps<{ token: string }>()
const limit = 20

// 院区
const campuses = ref<CampusDTO[]>([])
const campusLoading = ref(false)
const campusBusy = ref(false)
const campusError = ref('')
const campusPage = ref(1)
const campusIncludeDisabled = ref(true)
const campusForm = reactive({ name: '' })
let campusRequestId = ''

async function loadCampuses() {
  if (!props.token) return
  campusLoading.value = true
  campusError.value = ''
  try {
    const data = await listCampuses(props.token, {
      include_disabled: campusIncludeDisabled.value,
      limit,
      offset: (campusPage.value - 1) * limit
    })
    campuses.value = Array.isArray(data?.campuses) ? data.campuses : []
  } catch (failure) {
    campuses.value = []
    campusError.value = failure instanceof Error ? failure.message : '加载院区失败'
  } finally {
    campusLoading.value = false
  }
}

function reloadCampuses() {
  campusPage.value = 1
  loadCampuses()
}

function changeCampusPage(page: number) {
  campusPage.value = page
  loadCampuses()
}

async function submitCampus() {
  if (campusBusy.value) return
  campusError.value = ''
  if (!props.token) {
    campusError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const name = campusForm.name.trim()
  if (!name) {
    campusError.value = '请填写院区名称'
    return
  }
  campusBusy.value = true
  campusRequestId = campusRequestId || newAdminRequestId()
  try {
    await createCampus(props.token, { name }, campusRequestId)
    campusForm.name = ''
    campusRequestId = ''
    ElMessage.success('院区已创建')
    await loadCampuses()
  } catch (failure) {
    campusError.value = failure instanceof Error ? failure.message : '创建院区失败'
  } finally {
    campusBusy.value = false
  }
}

// 科室
const departments = ref<DepartmentDTO[]>([])
const deptLoading = ref(false)
const deptBusy = ref(false)
const deptError = ref('')
const deptPage = ref(1)
const deptCampusFilter = ref('')
const deptIncludeDisabled = ref(true)
const deptForm = reactive({ campus_id: '', name: '' })
let deptRequestId = ''

async function loadDepartments() {
  if (!props.token) return
  deptLoading.value = true
  deptError.value = ''
  try {
    const data = await listDepartments(props.token, {
      campus_id: deptCampusFilter.value.trim() || undefined,
      include_disabled: deptIncludeDisabled.value,
      limit,
      offset: (deptPage.value - 1) * limit
    })
    departments.value = Array.isArray(data?.departments) ? data.departments : []
  } catch (failure) {
    departments.value = []
    deptError.value = failure instanceof Error ? failure.message : '加载科室失败'
  } finally {
    deptLoading.value = false
  }
}

function reloadDepartments() {
  deptPage.value = 1
  loadDepartments()
}

function changeDeptPage(page: number) {
  deptPage.value = page
  loadDepartments()
}

async function submitDepartment() {
  if (deptBusy.value) return
  deptError.value = ''
  if (!props.token) {
    deptError.value = '请先填写管理令牌 AdminToken'
    return
  }
  const campusId = deptForm.campus_id.trim()
  const name = deptForm.name.trim()
  if (!campusId || !name) {
    deptError.value = '请填写所属院区 ID 和科室名称'
    return
  }
  deptBusy.value = true
  deptRequestId = deptRequestId || newAdminRequestId()
  try {
    await createDepartment(props.token, { campus_id: campusId, name }, deptRequestId)
    deptForm.name = ''
    deptRequestId = ''
    ElMessage.success('科室已创建')
    await loadDepartments()
  } catch (failure) {
    deptError.value = failure instanceof Error ? failure.message : '创建科室失败'
  } finally {
    deptBusy.value = false
  }
}

// 科室启停
const statusVisible = ref(false)
const statusBusy = ref(false)
const statusError = ref('')
const statusTarget = ref<DepartmentDTO | null>(null)
const statusReason = ref('')
let statusRequestId = ''

function openStatus(row: DepartmentDTO) {
  statusTarget.value = row
  statusReason.value = ''
  statusError.value = ''
  statusRequestId = ''
  statusVisible.value = true
}

async function submitStatus() {
  if (statusBusy.value || !statusTarget.value) return
  statusError.value = ''
  if (!props.token) {
    statusError.value = '请先填写管理令牌 AdminToken'
    return
  }
  if (!statusReason.value.trim()) {
    statusError.value = '请填写变更原因'
    return
  }
  statusBusy.value = true
  statusRequestId = statusRequestId || newAdminRequestId()
  try {
    await setDepartmentDisabled(
      props.token,
      statusTarget.value.department_id,
      {
        disabled: statusTarget.value.status === 'ACTIVE',
        expected_version: statusTarget.value.version,
        reason: statusReason.value.trim()
      },
      statusRequestId
    )
    statusVisible.value = false
    statusRequestId = ''
    ElMessage.success(statusTarget.value.status === 'ACTIVE' ? '科室已停用' : '科室已启用')
    await loadDepartments()
  } catch (failure: unknown) {
    const err = failure as { code?: number; message?: string }
    if (err?.code === 40901) {
      statusError.value = '科室版本已变化，已刷新最新列表；请关闭后重新打开核对。'
      await loadDepartments()
    } else {
      statusError.value = err?.message || '更新科室状态失败'
    }
  } finally {
    statusBusy.value = false
  }
}

onMounted(() => {
  if (props.token) {
    loadCampuses()
    loadDepartments()
  }
})
</script>
