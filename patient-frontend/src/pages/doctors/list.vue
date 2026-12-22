<template>
  <view class="page">
    <view class="filter-panel">
      <view class="search-box">
        <text class="search-icon">⌕</text>
        <input
          v-model="keyword"
          class="search-input"
          placeholder="搜索医生、科室或擅长领域"
          placeholder-class="search-placeholder"
          confirm-type="search"
        />
        <text v-if="keyword" class="clear" @tap="keyword = ''">×</text>
      </view>

      <scroll-view scroll-x class="department-scroll" :show-scrollbar="false">
        <view class="chips">
          <view class="chip" :class="{ on: !selected }" @tap="select()">全部</view>
          <view
            v-for="department in departments"
            :key="department.key"
            class="chip"
            :class="{ on: selected === department.key }"
            @tap="select(department.key)"
          >
            {{ department.name }}
          </view>
        </view>
      </scroll-view>

      <view class="title-filter">
        <text class="filter-label">职称</text>
        <scroll-view scroll-x class="title-scroll" :show-scrollbar="false">
          <view class="title-chips">
            <view class="title-chip" :class="{ on: !selectedTitle }" @tap="selectedTitle = ''">全部职称</view>
            <view
              v-for="title in titleOptions"
              :key="title"
              class="title-chip"
              :class="{ on: selectedTitle === title }"
              @tap="selectedTitle = title"
            >{{ title }}</view>
          </view>
        </scroll-view>
      </view>
    </view>

    <view v-if="!USE_UNIFIED_GATEWAY || (!loading && !gatewayLoadFailed)" class="summary">
      <text>为您找到 <b>{{ filteredDoctors.length }}</b> 位医生</text>
      <text v-if="keyword" class="result-keyword">“{{ keyword }}”</text>
    </view>

    <view
      v-for="doctor in filteredDoctors"
      :key="doctor.id"
      class="doctor-card"
      @tap="open(doctor.id)"
    >
      <image
        v-if="doctorAvatar(doctor.avatar)"
        class="portrait portrait-photo"
        :src="doctorAvatar(doctor.avatar)"
        :alt="doctor.name"
        mode="aspectFill"
      />
      <view v-else class="portrait">{{ doctor.name.slice(0, 1) }}</view>
      <view class="doctor-info">
        <view class="doctor-heading">
          <text class="doctor-name">{{ doctor.name }}</text>
          <text v-if="doctor.title || !USE_UNIFIED_GATEWAY" class="doctor-title">{{ doctor.title || '医师' }}</text>
        </view>
        <text v-if="doctor.departmentName" class="department-name">{{ doctor.departmentName }}</text>
        <text v-if="doctor.specialty" class="specialty">擅长：{{ doctor.specialty }}</text>
        <view class="card-footer">
          <text v-if="!USE_UNIFIED_GATEWAY" class="schedule-hint">查看出诊时间与可预约号源</text>
          <text class="detail-link">医生主页 ›</text>
        </view>
      </view>
    </view>

    <view v-if="USE_UNIFIED_GATEWAY && loading" class="empty-state">正在加载医生</view>
    <view v-else-if="gatewayLoadFailed" class="empty-state">
      <text class="empty-title">医生列表暂时无法加载</text>
      <button @tap="loadGatewayDirectory">重新加载</button>
    </view>
    <view v-else-if="!loading && !filteredDoctors.length" class="empty-state">
      <view class="empty-icon">⌕</view>
      <text class="empty-title">没有找到相关医生</text>
      <text class="empty-copy">试试更换关键词或选择其他科室</text>
      <button v-if="keyword || selected || selectedTitle" @tap="resetFilter">清除筛选</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { onLoad } from '@dcloudio/uni-app'
import { gatewayDepartmentNames, listGatewayDoctors } from '@/api/gateway-doctors'
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { API_BASE_URL, showError } from '@/utils/request'
import { useDoctorsStore } from '@/stores/doctors'

const doctorStore = useDoctorsStore()
const legacy = storeToRefs(doctorStore)
const gatewayDoctors = ref<DirectoryDoctor[]>([])
const gatewayDepartment = ref<string>()
const gatewayLoading = ref(false)
const gatewayLoadFailed = ref(false)
const departments = computed(() => USE_UNIFIED_GATEWAY
  ? gatewayDepartmentNames(gatewayDoctors.value).map(name => ({ key: name, name }))
  : legacy.departments.value.map(({ id, name }) => ({ key: id, name })))
const selected = computed(() => USE_UNIFIED_GATEWAY ? gatewayDepartment.value : legacy.selectedDepartmentId.value)
const loading = computed(() => USE_UNIFIED_GATEWAY ? gatewayLoading.value : legacy.loading.value)
const doctors = computed(() => USE_UNIFIED_GATEWAY
  ? gatewayDoctors.value.filter(doctor => !gatewayDepartment.value || doctor.departmentName === gatewayDepartment.value)
  : legacy.doctors.value)
const selectedTitle = ref('')
const keyword = ref('')
const doctorAvatar = (avatar?: string) => {
  if (!avatar) return ''
  return avatar.startsWith('/') ? `${API_BASE_URL}${avatar}` : avatar
}

const titleOptions = computed(() => {
  const priority = ['主任医师', '副主任医师', '主治医师', '医师']
  const available = [...new Set(doctors.value.map(doctor => doctor.title).filter(Boolean) as string[])]
  return available.sort((a, b) => {
    const aIndex = priority.indexOf(a)
    const bIndex = priority.indexOf(b)
    return (aIndex < 0 ? 99 : aIndex) - (bIndex < 0 ? 99 : bIndex)
  })
})

const filteredDoctors = computed(() => {
  const value = keyword.value.trim().toLowerCase()
  return doctors.value.filter(doctor => {
    if (selectedTitle.value && doctor.title !== selectedTitle.value) return false
    if (!value) return true
    return [doctor.name, doctor.departmentName, doctor.title, doctor.specialty]
      .filter(Boolean)
      .some(field => String(field).toLowerCase().includes(value))
  })
})

async function select(key?: number | string) {
  selectedTitle.value = ''
  if (USE_UNIFIED_GATEWAY) {
    gatewayDepartment.value = typeof key === 'string' ? key : undefined
    return
  }
  try {
    await doctorStore.loadDoctors(typeof key === 'number' ? key : undefined)
  } catch (error) {
    showError(error)
  }
}
function resetFilter() {
  keyword.value = ''
  selectedTitle.value = ''
  if (selected.value) select()
}
const open = (id: number | string) => uni.navigateTo({ url: `/pages/doctors/detail?id=${encodeURIComponent(id)}` })

async function loadGatewayDirectory() {
  gatewayLoading.value = true
  gatewayLoadFailed.value = false
  try {
    gatewayDoctors.value = await listGatewayDoctors()
    const selectedName = gatewayDepartment.value
    if (selectedName) {
      const names = gatewayDepartmentNames(gatewayDoctors.value)
      gatewayDepartment.value = names.find(name => name === selectedName || encodeURIComponent(name) === selectedName) ?? selectedName
    }
  } catch (error) {
    gatewayLoadFailed.value = true
    showError(error)
  } finally {
    gatewayLoading.value = false
  }
}

onLoad(async query => {
  const search = query?.keyword || ''
  try {
    keyword.value = decodeURIComponent(search)
  } catch {
    keyword.value = search
  }
  if (USE_UNIFIED_GATEWAY) {
    gatewayDepartment.value = query?.deptName || undefined
    await loadGatewayDirectory()
    return
  }
  const departmentId = query?.departmentId ? Number(query.departmentId) : undefined
  try {
    await doctorStore.initialize(departmentId)
  } catch (error) {
    showError(error)
  }
})
</script>

<style scoped>
.page { min-height: 100vh; padding: 0 28rpx 48rpx; background: var(--yn-canvas); }
.filter-panel { position: sticky; top: 0; z-index: 5; margin: 0 -28rpx; padding: 20rpx 28rpx 22rpx; background: var(--yn-paper); border-bottom: 2rpx solid var(--yn-line); }
.search-box { height: 84rpx; display: flex; align-items: center; padding: 0 24rpx; border: 2rpx solid var(--yn-line); border-radius: 14rpx; background: var(--yn-paper); }
.search-box:focus-within { border-color: var(--yn-teal-mark); }
.search-icon { color: var(--yn-teal-ink); font-size: 38rpx; line-height: 1; margin-right: 14rpx; }
.search-input { flex: 1; height: 82rpx; color: var(--yn-ink); font-size: 26rpx; }
.search-placeholder { color: var(--yn-muted); }
.clear { width: 44rpx; height: 44rpx; border-radius: 50%; background: var(--yn-neutral); color: var(--yn-muted); text-align: center; line-height: 40rpx; font-size: 34rpx; }
.department-scroll { width: 100%; margin-top: 20rpx; white-space: nowrap; }
.chips { display: flex; gap: 14rpx; padding-right: 10rpx; }
.chip { flex: none; padding: 13rpx 23rpx; border: 2rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); color: var(--yn-ink); font-size: 24rpx; }
.chip.on { border-color: var(--yn-teal-mark); background: var(--yn-teal-mark); color: #fff; font-weight: 600; }
.title-filter { display: flex; align-items: center; margin-top: 18rpx; }
.filter-label { flex: none; margin-right: 16rpx; color: var(--yn-ink); font-size: 23rpx; font-weight: 700; }
.title-scroll { flex: 1; min-width: 0; white-space: nowrap; }
.title-chips { display: flex; gap: 12rpx; padding-right: 8rpx; }
.title-chip { flex: none; padding: 11rpx 19rpx; border: 2rpx solid var(--yn-line); border-radius: 10rpx; background: var(--yn-paper); color: var(--yn-ink); font-size: 22rpx; }
.title-chip.on { border-color: var(--yn-teal-mark); background: var(--yn-paper); color: var(--yn-teal-ink); font-weight: 700; }
.summary { display: flex; justify-content: space-between; align-items: center; margin: 25rpx 2rpx 18rpx; color: var(--yn-ink); font-size: 24rpx; }
.result-keyword { max-width: 260rpx; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--yn-teal-ink); }
.doctor-card { display: flex; align-items: flex-start; padding: 24rpx 20rpx 0; margin-bottom: 18rpx; border: 2rpx solid var(--yn-line); border-radius: 14rpx; background: var(--yn-paper); }
.portrait { width: 108rpx; height: 108rpx; flex: none; border-radius: 50%; background: var(--yn-teal-light); display: flex; align-items: center; justify-content: center; color: var(--yn-teal-ink); font-size: 38rpx; font-weight: 700; }
.portrait-photo { display: block; object-fit: cover; }
.doctor-info { flex: 1; min-width: 0; margin-left: 22rpx; }
.doctor-heading { display: flex; align-items: center; flex-wrap: wrap; }
.doctor-name { color: var(--yn-ink); font-size: 31rpx; font-weight: 750; }
.doctor-title { margin-left: 12rpx; padding: 5rpx 11rpx; border-radius: 5rpx; background: var(--yn-neutral); color: var(--yn-ink); font-size: 21rpx; }
.department-name, .specialty { display: block; }
.department-name { margin: 11rpx 0 8rpx; color: var(--yn-teal-ink); font-size: 24rpx; }
.specialty { color: var(--yn-ink); font-size: 23rpx; line-height: 1.55; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.card-footer { display: flex; justify-content: space-between; align-items: center; gap: 12rpx; margin-top: 16rpx; padding: 16rpx 0; border-top: 2rpx solid var(--yn-line); font-size: 22rpx; }
.schedule-hint { color: var(--yn-muted); }
.detail-link { flex: none; margin-left: auto; color: var(--yn-teal-ink); font-weight: 700; }
.empty-state { display: flex; flex-direction: column; align-items: center; padding: 120rpx 30rpx; color: var(--yn-muted); }
.empty-icon { width: 98rpx; height: 98rpx; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--yn-neutral); color: var(--yn-muted); font-size: 48rpx; }
.empty-title { margin-top: 24rpx; color: var(--yn-ink); font-size: 29rpx; font-weight: 700; }
.empty-copy { margin-top: 10rpx; font-size: 23rpx; }
.empty-state button { margin-top: 30rpx; padding: 0 32rpx; height: 72rpx; line-height: 72rpx; border: 0; border-radius: 10rpx; background: var(--yn-teal-mark); color: #fff; font-size: 24rpx; }

.page { background: #fff; color: #202621; }
.filter-panel { background: #fff; border-bottom-color: #D5DAD6; }
.search-box { border-color: #D5DAD6; border-radius: 6rpx; background: #fff; }
.search-box:focus-within { border-color: #477F6B; }
.search-icon, .detail-link, .result-keyword { color: #477F6B; }
.search-input, .filter-label, .summary, .doctor-name, .specialty, .empty-title { color: #202621; }
.search-input { font-size: 28rpx; }
.search-placeholder, .clear, .schedule-hint, .empty-copy, .empty-state { color: #4D5751; }
.clear { border-radius: 4rpx; background: #F2F3F2; }
.chip, .title-chip { border-color: #D5DAD6; border-radius: 6rpx; background: #fff; color: #202621; }
.chip.on { border-color: #477F6B; background: #477F6B; color: #fff; }
.title-chip.on { border-color: #477F6B; background: #477F6B; color: #fff; }
.doctor-card { border: 1rpx solid #D5DAD6; border-radius: 6rpx; background: #fff; }
.portrait { background: #E7F2EC; color: #477F6B; }
.doctor-name { font-size: 33rpx; font-weight: 800; }
.doctor-title { border-radius: 4rpx; background: #F2F3F2; color: #202621; }
.department-name { color: #477F6B; font-size: 26rpx; }
.specialty { font-size: 25rpx; }
.card-footer { border-top-color: #D5DAD6; }
.detail-link { font-weight: 750; }
.empty-icon { border-radius: 6rpx; background: #E7F2EC; color: #477F6B; }
.empty-title { font-size: 30rpx; font-weight: 750; }
.empty-state button { border-radius: 4rpx; background: #477F6B; }
</style>

