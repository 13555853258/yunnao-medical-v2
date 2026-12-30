<template>
  <view class="page">
    <view class="search-area">
      <view class="search-box">
        <text class="search-icon">⌕</text>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索科室名称"
          placeholder-class="search-placeholder"
          confirm-type="search"
        />
        <text v-if="keyword" class="clear-button" @tap="keyword = ''">×</text>
      </view>
    </view>

    <view class="department-layout">
      <scroll-view class="category-list" scroll-y :show-scrollbar="false">
        <view
          v-for="category in categories"
          :key="category.name"
          class="category-option"
          :class="{ active: selectedCategory === category.name }"
          @tap="selectCategory(category.name)"
        >
          <text class="category-name">{{ category.name }}</text>
        </view>
      </scroll-view>

      <scroll-view class="department-list" scroll-y :show-scrollbar="false">
        <view v-if="loading" class="loading-state">正在加载科室</view>

        <template v-else>
          <view v-for="department in visibleDepartments" :key="department.key" class="department-group">
            <view
              class="department-row"
              :class="{ expanded: expandedDepartment === department.key }"
              @tap="toggleDepartment(department.key)"
            >
              <view class="department-copy">
                <text class="department-name">{{ department.name }}</text>
                <text v-if="department.description" class="department-description">
                  {{ department.description }}
                </text>
              </view>
              <text class="expand-icon" :class="{ rotated: expandedDepartment === department.key }">⌄</text>
            </view>

            <view v-if="expandedDepartment === department.key" class="expanded-panel">
              <view v-if="loadingDoctorIds.includes(department.key)" class="inline-state">
                正在加载医生
              </view>
              <view v-else-if="failedDoctorIds.includes(department.key)" class="inline-state error-state">
                <text>医生信息加载失败</text>
                <text class="retry-link" @tap.stop="loadDoctorsForDepartment(department.key)">重试</text>
              </view>
              <template v-else-if="doctorCache.get(department.key)?.length">
                <view
                  v-for="doctor in doctorCache.get(department.key)"
                  :key="doctor.id"
                  class="doctor-row"
                  @tap="openDoctor(doctor.id)"
                >
                  <image class="doctor-avatar" :src="doctorAvatar(doctor)" mode="aspectFill" />
                  <view class="doctor-info">
                    <view class="doctor-heading">
                      <text class="doctor-name">{{ doctor.name }}</text>
                      <text v-if="doctor.title" class="doctor-title">{{ doctor.title }}</text>
                    </view>
                    <text v-if="doctor.specialty" class="doctor-specialty">{{ doctor.specialty }}</text>
                  </view>
                  <text class="doctor-link">查看</text>
                </view>
                <view class="all-doctors-link" @tap="openDepartment(department.key)">
                  查看门诊排班 <text>›</text>
                </view>
              </template>
              <view v-else class="inline-state">该科室暂未查询到医生</view>
            </view>
          </view>

          <view v-if="!loadFailed && !visibleDepartments.length" class="empty-state">
            <view class="empty-mark">⌕</view>
            <text class="empty-title">没有找到相关科室</text>
            <text class="empty-copy">请更换关键词或选择其他分类</text>
            <text v-if="keyword || selectedCategory !== '全部'" class="reset-link" @tap="resetFilters">
              查看全部科室
            </text>
          </view>
        </template>

        <view v-if="!loading && loadFailed" class="empty-state load-error">
          <text class="empty-title">科室列表暂时无法加载</text>
          <text class="reset-link" @tap="loadDepartments">重新加载</text>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { listGatewayDoctors } from '@/api/gateway-doctors'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { getDepartments, getDoctors } from '@/api/patient'
import { API_BASE_URL, showError } from '@/utils/request'
import { doctorAvatarUrl } from '@/utils/doctor-avatar'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

type DepartmentKey = string | number
const departments = ref<{ key: DepartmentKey; name: string; description?: string }[]>([])
const keyword = ref('')
const selectedCategory = ref('全部')
const expandedDepartment = ref<DepartmentKey>()
const doctorCache = ref(new Map<DepartmentKey, DirectoryDoctor[]>())
const loadingDoctorIds = ref<DepartmentKey[]>([])
const failedDoctorIds = ref<DepartmentKey[]>([])
const loading = ref(true)
const loadFailed = ref(false)

const categoryRules = [
  { name: '内科', pattern: /内科|心内|消化|呼吸|肾内|内分泌|风湿|血液|感染|神经内/ },
  { name: '外科', pattern: /外科|普外|骨科|泌尿|神经外|胸外|肛肠|乳腺|烧伤|整形|麻醉|疼痛/ },
  { name: '妇产科', pattern: /妇|产科/ },
  { name: '儿科', pattern: /儿科|儿童/ },
  { name: '眼科', pattern: /眼科|视光/ },
  { name: '耳鼻喉科', pattern: /耳鼻喉|耳科|鼻科|咽喉/ },
  { name: '口腔科', pattern: /口腔|牙科/ },
  { name: '皮肤科', pattern: /皮肤/ },
  { name: '中医与康复', pattern: /中医|针灸|推拿|康复/ },
]

function categoryOf(name: string) {
  if (USE_UNIFIED_GATEWAY) return name
  return categoryRules.find(category => category.pattern.test(name))?.name || '其他'
}

const categories = computed(() => {
  if (USE_UNIFIED_GATEWAY) return [{ name: '全部' }, ...departments.value]
  const present = new Set(departments.value.map(department => categoryOf(department.name)))
  const ordered = categoryRules
    .filter(category => present.has(category.name))
    .map(category => ({ name: category.name }))

  if (present.has('其他')) ordered.push({ name: '其他' })
  return [{ name: '全部' }, ...ordered]
})
const visibleDepartments = computed(() => {
  const value = keyword.value.trim().toLowerCase()
  return departments.value.filter(department => {
    if (selectedCategory.value !== '全部' && categoryOf(department.name) !== selectedCategory.value) return false
    return !value || department.name.toLowerCase().includes(value)
  })
})

async function loadDepartments() {
  loading.value = true
  loadFailed.value = false
  try {
    if (USE_UNIFIED_GATEWAY) {
      const groups = new Map<string, DirectoryDoctor[]>()
      for (const doctor of await listGatewayDoctors()) {
        if (!doctor.departmentName) continue
        const doctors = groups.get(doctor.departmentName) ?? []
        doctors.push(doctor)
        groups.set(doctor.departmentName, doctors)
      }
      doctorCache.value = groups
      departments.value = [...groups.keys()].map(name => ({ key: name, name }))
    } else {
      departments.value = (await getDepartments()).map(({ id, name, description }) => ({ key: id, name, description }))
    }
  } catch (error) {
    loadFailed.value = true
    showError(error)
  } finally {
    loading.value = false
  }
}

async function loadDoctorsForDepartment(id: DepartmentKey) {
  if (typeof id !== 'number' || loadingDoctorIds.value.includes(id)) return
  loadingDoctorIds.value = [...loadingDoctorIds.value, id]
  failedDoctorIds.value = failedDoctorIds.value.filter(item => item !== id)

  try {
    doctorCache.value.set(id, await getDoctors(id))
  } catch (error) {
    failedDoctorIds.value = [...failedDoctorIds.value, id]
    showError(error)
  } finally {
    loadingDoctorIds.value = loadingDoctorIds.value.filter(item => item !== id)
  }
}

function toggleDepartment(id: DepartmentKey) {
  if (expandedDepartment.value === id) {
    expandedDepartment.value = undefined
    return
  }

  expandedDepartment.value = id
  if (!doctorCache.value.has(id)) {
    void loadDoctorsForDepartment(id)
  }
}

function openDepartment(key: DepartmentKey) {
  const query = typeof key === 'string' ? `deptName=${encodeURIComponent(key)}` : `departmentId=${key}`
  const url = '/pages/schedules/clinic?' + query
  uni.navigateTo({ url })
}

function openDoctor(id: number | string) {
  uni.navigateTo({ url: `/pages/doctors/detail?id=${encodeURIComponent(id)}` })
}

function doctorAvatar(doctor: DirectoryDoctor) {
  return doctorAvatarUrl(doctor.id, doctor.avatar, API_BASE_URL)
}

function selectCategory(name: string) {
  selectedCategory.value = name
  expandedDepartment.value = undefined
}

function resetFilters() {
  keyword.value = ''
  selectCategory('全部')
}

onLoad(loadDepartments)
</script>

<style scoped src="./departments-list-style.css"></style>
