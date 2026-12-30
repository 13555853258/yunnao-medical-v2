<template>
  <view class="directory">
    <view class="search">
      <input v-model="query" :disabled="busy" placeholder="搜索医生、科室或专长" aria-label="搜索医生、科室或专长" />
      <button v-if="query" class="link" :disabled="busy" @tap="query = ''">清空</button>
    </view>
    <view v-if="!keyword && departments.length > 1" class="departments">
      <button v-for="group in departments" :key="group.name" class="department"
        :class="{ active: expanded === group.name }" :aria-expanded="expanded === group.name"
        :disabled="busy" @tap="expanded = expanded === group.name ? '' : group.name">
        <text>{{ group.name }}</text>
        <text class="muted">{{ group.count }}人</text>
        <image class="arrow" :src="expanded === group.name ? '/static/icons/care/chevron-up.svg' : '/static/icons/care/chevron-down.svg'" mode="aspectFit" aria-hidden="true" />
      </button>
    </view>
    <view v-if="matches.length" class="results">
      <button v-for="item in visible" :key="item.id" class="doctor option" :disabled="busy"
        :class="{ active: item.id === selectedId }" :aria-pressed="item.id === selectedId" @tap="emit('choose', item.id)">
        <view class="avatar">
          <image src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" />
        </view>
        <view>
          <text>{{ item.name }}　{{ item.title }}</text>
          <text class="muted">{{ departmentOf(item) }}　{{ item.specialty }}</text>
        </view>
      </button>
      <button v-if="matches.length > limit" :disabled="busy" class="link more" @tap="limit += pageSize">
        查看更多医生（{{ limit }}/{{ matches.length }}）
      </button>
    </view>
    <text v-else class="muted hint">{{ keyword ? '没有匹配的在线医生，请换个关键词。' : '选择科室展开医生名单' }}</text>
  </view>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { DirectoryDoctor } from '@/api/gateway-doctors'

const props = defineProps<{ doctors: DirectoryDoctor[]; selectedId?: DirectoryDoctor['id']; busy: boolean }>()
const emit = defineEmits<{ (e: 'choose', id: DirectoryDoctor['id']): void }>()
const pageSize = 6
const limit = ref(pageSize)
const query = ref('')
const keyword = computed(() => query.value.trim().toLowerCase())
const departmentOf = (item: DirectoryDoctor) => item.departmentName || '其他科室'
const selected = props.doctors.find(item => item.id === props.selectedId)
const expanded = ref(selected ? departmentOf(selected) : '')
const departments = computed(() => {
  const counts = new Map<string, number>()
  for (const item of props.doctors) {
    const name = departmentOf(item)
    counts.set(name, (counts.get(name) || 0) + 1)
  }
  return Array.from(counts, ([name, count]) => ({ name, count }))
})
const matches = computed(() => props.doctors.filter(item => {
  if (keyword.value) return [item.name, departmentOf(item), item.specialty].join(' ').toLowerCase().includes(keyword.value)
  return departments.value.length === 1 || departmentOf(item) === expanded.value
}))
const visible = computed(() => matches.value.slice(0, limit.value))
watch([expanded, keyword], () => { limit.value = pageSize })
</script>

<style scoped>
.directory { padding-bottom: 16rpx; }
.muted { display: block; font-size: 24rpx; color: var(--yn-muted); }
button { margin: 0; border-radius: 10rpx; background: transparent; color: var(--yn-ink); font-size: 26rpx; line-height: 1.55; }
button::after { border: none; }
.link { padding: 12rpx 0; color: var(--yn-teal-mark); }
.more { margin-top: 12rpx; }
.doctor { display: flex; align-items: center; gap: 14rpx; padding: 14rpx; margin-top: 12rpx; text-align: left; border: 1rpx solid var(--yn-line); }
.avatar { display: flex; align-items: center; justify-content: center; flex: none; width: 64rpx; height: 64rpx; border-radius: 50%; background: var(--yn-teal-light); }
.avatar image { width: 40rpx; height: 40rpx; }
.search { display: flex; align-items: center; margin-top: 10rpx; padding: 0 18rpx; background: var(--yn-hover); border-radius: 10rpx; }
.search input { flex: 1; min-width: 0; height: 76rpx; font-size: 26rpx; }
.departments { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12rpx; margin-top: 16rpx; }
.department { display: flex; align-items: center; gap: 6rpx; padding: 14rpx 10rpx; min-height: 76rpx; border: 1rpx solid var(--yn-line); text-align: left; }
.department .muted { flex: none; margin-left: auto; font-size: 22rpx; }
.arrow { flex: none; width: 24rpx; height: 24rpx; }
.hint { margin-top: 16rpx; text-align: center; }
.active { border-color: var(--yn-teal-mark); background: var(--yn-teal-light); }
</style>
