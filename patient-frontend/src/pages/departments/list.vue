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
          <view v-for="department in visibleDepartments" :key="department.id" class="department-group">
            <view
              class="department-row"
              :class="{ expanded: expandedDepartmentId === department.id }"
              @tap="toggleDepartment(department.id)"
            >
              <view class="department-copy">
                <text class="department-name">{{ department.name }}</text>
                <text v-if="department.description" class="department-description">
                  {{ department.description }}
                </text>
              </view>
              <text class="expand-icon" :class="{ rotated: expandedDepartmentId === department.id }">⌄</text>
            </view>

            <view v-if="expandedDepartmentId === department.id" class="expanded-panel">
              <view v-if="loadingDoctorIds.includes(department.id)" class="inline-state">
                正在加载医生
              </view>
              <view v-else-if="failedDoctorIds.includes(department.id)" class="inline-state error-state">
                <text>医生信息加载失败</text>
                <text class="retry-link" @tap.stop="loadDoctorsForDepartment(department.id)">重试</text>
              </view>
              <template v-else-if="doctorCache[department.id]?.length">
                <view
                  v-for="doctor in doctorCache[department.id]"
                  :key="doctor.id"
                  class="doctor-row"
                  @tap="openDoctor(doctor.id)"
                >
                  <view class="doctor-avatar">{{ doctor.name.slice(0, 1) }}</view>
                  <view class="doctor-info">
                    <view class="doctor-heading">
                      <text class="doctor-name">{{ doctor.name }}</text>
                      <text v-if="doctor.title" class="doctor-title">{{ doctor.title }}</text>
                    </view>
                    <text v-if="doctor.specialty" class="doctor-specialty">{{ doctor.specialty }}</text>
                  </view>
                  <text class="doctor-link">查看</text>
                </view>
                <view class="all-doctors-link" @tap="openDepartment(department.id)">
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
import { getDepartments, getDoctors } from '@/api/patient'
import { showError } from '@/utils/request'
import type { Department, Doctor } from '@/types/api'

const departments = ref<Department[]>([])
const keyword = ref('')
const selectedCategory = ref('全部')
const expandedDepartmentId = ref<number>()
const doctorCache = ref<Record<number, Doctor[]>>({})
const loadingDoctorIds = ref<number[]>([])
const failedDoctorIds = ref<number[]>([])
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
  return categoryRules.find(category => category.pattern.test(name))?.name || '其他'
}

const categories = computed(() => {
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
    departments.value = await getDepartments()
  } catch (error) {
    loadFailed.value = true
    showError(error)
  } finally {
    loading.value = false
  }
}

async function loadDoctorsForDepartment(id: number) {
  if (loadingDoctorIds.value.includes(id)) return
  loadingDoctorIds.value = [...loadingDoctorIds.value, id]
  failedDoctorIds.value = failedDoctorIds.value.filter(item => item !== id)

  try {
    doctorCache.value = { ...doctorCache.value, [id]: await getDoctors(id) }
  } catch (error) {
    failedDoctorIds.value = [...failedDoctorIds.value, id]
    showError(error)
  } finally {
    loadingDoctorIds.value = loadingDoctorIds.value.filter(item => item !== id)
  }
}

function toggleDepartment(id: number) {
  if (expandedDepartmentId.value === id) {
    expandedDepartmentId.value = undefined
    return
  }

  expandedDepartmentId.value = id
  if (!Object.prototype.hasOwnProperty.call(doctorCache.value, id)) {
    void loadDoctorsForDepartment(id)
  }
}

function openDepartment(id: number) {
  uni.navigateTo({ url: `/pages/schedules/clinic?departmentId=${id}` })
}

function openDoctor(id: number) {
  uni.navigateTo({ url: `/pages/doctors/detail?id=${id}` })
}

function selectCategory(name: string) {
  selectedCategory.value = name
  expandedDepartmentId.value = undefined
}

function resetFilters() {
  keyword.value = ''
  selectCategory('全部')
}

onLoad(loadDepartments)
</script>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  height: 100vh;
  overflow: hidden;
  background: var(--yn-paper);
  color: var(--yn-ink);
}

.search-area {
  flex: none;
  padding: 18rpx 24rpx;
  background: var(--yn-paper);
  border-bottom: 1rpx solid var(--yn-line);
}

.search-box {
  display: flex;
  align-items: center;
  height: 78rpx;
  padding: 0 20rpx;
  border: 1rpx solid #C9D2CD;
  border-radius: 8rpx;
  background: var(--yn-paper);
}

.search-icon {
  flex: none;
  margin-right: 13rpx;
  color: var(--yn-teal-mark);
  font-size: 38rpx;
  line-height: 1;
}

.search-input {
  flex: 1;
  min-width: 0;
  height: 78rpx;
  color: var(--yn-ink);
  font-size: 26rpx;
}

.search-placeholder {
  color: var(--yn-muted);
}

.clear-button {
  flex: none;
  width: 42rpx;
  height: 42rpx;
  color: var(--yn-muted);
  text-align: center;
  line-height: 40rpx;
  font-size: 34rpx;
}

.department-layout {
  display: flex;
  flex: 1;
  min-height: 0;
}

.category-list {
  flex: none;
  width: 188rpx;
  height: 100%;
  background: var(--yn-neutral);
}

.category-option {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 88rpx;
  padding: 0 16rpx 0 22rpx;
  border-bottom: 1rpx solid var(--yn-line);
  color: var(--yn-ink);
  font-size: 25rpx;
  line-height: 1.35;
}

.category-option.active {
  background: var(--yn-paper);
  color: var(--yn-teal-mark);
  font-weight: 700;
}

.category-option.active::before {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 6rpx;
  background: var(--yn-teal-mark);
  content: '';
}

.category-name {
  flex: 1;
  min-width: 0;
}

.department-list {
  flex: 1;
  min-width: 0;
  height: 100%;
  padding: 0 24rpx;
  background: var(--yn-paper);
}

.department-group {
  border-bottom: 2rpx solid var(--yn-line);
}

.department-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 92rpx;
  padding: 17rpx 2rpx;
}

.department-copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  padding-right: 12rpx;
}

.department-name {
  color: var(--yn-ink);
  font-size: 27rpx;
  font-weight: 600;
  line-height: 1.45;
}

.department-description {
  display: -webkit-box;
  overflow: hidden;
  margin-top: 6rpx;
  color: var(--yn-muted);
  font-size: 21rpx;
  line-height: 1.45;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.expand-icon {
  flex: none;
  width: 34rpx;
  color: var(--yn-muted);
  text-align: center;
  font-size: 30rpx;
  transition: transform 160ms ease;
}

.expand-icon.rotated {
  transform: rotate(180deg);
  color: var(--yn-teal-mark);
}

.expanded-panel {
  padding: 0 0 10rpx;
}

.doctor-row {
  display: flex;
  align-items: center;
  min-height: 100rpx;
  padding: 14rpx 2rpx;
  border-top: 1rpx solid var(--yn-line);
}

.doctor-avatar {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 66rpx;
  height: 66rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 50%;
  background: var(--yn-teal-light);
  color: var(--yn-teal-mark);
  font-size: 27rpx;
  font-weight: 700;
}

.doctor-info {
  flex: 1;
  min-width: 0;
  margin-left: 15rpx;
}

.doctor-heading {
  display: flex;
  align-items: baseline;
  min-width: 0;
}

.doctor-name {
  flex: none;
  color: var(--yn-ink);
  font-size: 26rpx;
  font-weight: 650;
}

.doctor-title {
  overflow: hidden;
  margin-left: 11rpx;
  color: var(--yn-muted);
  font-size: 20rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doctor-specialty {
  display: block;
  overflow: hidden;
  margin-top: 7rpx;
  color: var(--yn-muted);
  font-size: 20rpx;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.doctor-link,
.retry-link,
.reset-link {
  flex: none;
  color: var(--yn-teal-mark);
  font-size: 22rpx;
}

.all-doctors-link {
  padding: 15rpx 0 6rpx;
  border-top: 1rpx solid var(--yn-line);
  color: var(--yn-teal-mark);
  text-align: center;
  font-size: 22rpx;
}

.all-doctors-link text {
  margin-left: 4rpx;
  font-size: 28rpx;
}

.loading-state,
.inline-state {
  padding: 25rpx 4rpx;
  color: var(--yn-muted);
  font-size: 22rpx;
}

.inline-state {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-top: 1rpx solid var(--yn-line);
}

.error-state {
  color: #A43D35;
}

.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 110rpx 24rpx;
  color: var(--yn-muted);
  text-align: center;
}

.empty-mark {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 88rpx;
  height: 88rpx;
  border: 1rpx solid var(--yn-line);
  border-radius: 50%;
  color: var(--yn-muted);
  font-size: 42rpx;
}

.empty-title {
  margin-top: 20rpx;
  color: var(--yn-ink);
  font-size: 27rpx;
  font-weight: 650;
}

.empty-copy {
  margin-top: 8rpx;
  font-size: 21rpx;
}

.reset-link {
  margin-top: 20rpx;
}

.load-error {
  padding-top: 36rpx;
}

.page { background: #fff; color: #202621; }
.search-area { background: #fff; border-bottom-color: #D5DAD6; }
.search-box { border-color: #D5DAD6; border-radius: 6rpx; background: #fff; }
.search-icon, .expand-icon.rotated, .doctor-link, .retry-link, .reset-link, .all-doctors-link { color: #477F6B; }
.search-input, .category-option, .department-name, .doctor-name, .empty-title { color: #202621; }
.search-input { font-size: 28rpx; }
.search-placeholder, .clear-button, .department-description, .expand-icon, .doctor-title, .doctor-specialty, .loading-state, .inline-state, .empty-state, .empty-copy { color: #4D5751; }
.category-list { background: #F2F3F2; }
.category-option { border-bottom-color: #D5DAD6; font-size: 27rpx; }
.category-option.active { color: #477F6B; background: #fff; }
.category-option.active::before { background: #477F6B; }
.department-list { background: #fff; }
.department-group { border-bottom-color: #D5DAD6; }
.department-name { font-size: 29rpx; font-weight: 650; }
.department-description { font-size: 22rpx; }
.doctor-row, .inline-state, .all-doctors-link { border-color: #D5DAD6; }
.doctor-avatar { border-color: #D5DAD6; background: #E7F2EC; color: #477F6B; }
.doctor-name { font-size: 28rpx; font-weight: 700; }
.doctor-title, .doctor-specialty { color: #4D5751; }
.doctor-link, .retry-link, .reset-link, .all-doctors-link { font-size: 23rpx; }
.empty-mark { border-color: #D5DAD6; color: #477F6B; }
.empty-title { font-size: 29rpx; font-weight: 700; }
</style>
