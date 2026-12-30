<template>
  <view class="location-picker">
    <view class="picker-heading"><text>{{ title }}</text><button class="close-picker" @tap="$emit('close')">收起</button></view>
    <text v-if="hint" class="picker-hint">{{ hint }}</text>
    <input v-model="query" class="location-search" placeholder="搜索科室、地标或房间号" maxlength="80" confirm-type="search" />
    <view class="location-floors">
      <button class="floor-chip" :class="{ active: selectedFloor === null }" @tap="selectedFloor = null">全部楼层</button>
      <button v-for="floor in floors" :key="floor" class="floor-chip" :class="{ active: selectedFloor === floor }" @tap="selectedFloor = floor">{{ floor }}楼</button>
    </view>
    <text class="picker-hint">{{ results.length }} 个地点</text>
    <scroll-view scroll-y class="location-results">
      <button v-for="location in results" :key="location.id" class="location-result" :class="{ chosen: location.id === selectedId }" @tap="$emit('select', location.id)">
        <text class="location-name">{{ location.name }}</text>
        <view class="location-meta">
          <text class="location-floor">{{ location.floor }}楼</text>
          <view v-if="location.id === selectedId" class="chosen-mark"><image class="chosen-icon" src="/static/icons/nav/check.svg" mode="aspectFit" /><text>已选</text></view>
        </view>
      </button>
      <view v-if="!results.length" class="no-results">{{ locations.length ? '未找到地点，请换个名称或楼层试试。' : '暂无可选地点，请刷新后重试。' }}</view>
    </scroll-view>
  </view>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
const props = defineProps<{ locations: { id: string; name: string; floor: number }[]; title: string; hint?: string; selectedId?: string }>()
defineEmits<{ (event: 'select', id: string): void; (event: 'close'): void }>()
const query = ref('')
const selectedFloor = ref<number | null>(null)
const floors = computed(() => [...new Set(props.locations.map(location => location.floor))].sort((a, b) => a - b))
const results = computed(() => {
  const text = query.value.trim().toLowerCase()
  return props.locations.filter(location => (selectedFloor.value === null || location.floor === selectedFloor.value) && (!text || location.name.toLowerCase().includes(text) || location.id.toLowerCase().includes(text)))
})
</script>
<style scoped>
.location-picker{margin:12px 0;padding:14px;border:1px solid #dce7e1;border-radius:var(--yn-radius-card,8px);background:#f7faf8}
.picker-heading{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:14px;font-weight:600;color:#283e32}
.close-picker{margin:0;padding:4px 0 4px 12px;background:transparent;color:#527563;font-size:13px;line-height:1.5}.close-picker::after{border:0}
.picker-hint{display:block;margin:8px 0;color:#74847a;font-size:12px;line-height:1.6}
.location-search{box-sizing:border-box;width:100%;height:42px;margin-top:10px;padding:0 12px;border:1px solid #dce7e1;border-radius:8px;background:#fff;font-size:14px;color:#283e32}
.location-floors{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.floor-chip{margin:0;padding:5px 10px;border-radius:7px;background:#edf2ef;color:#607469;font-size:12px;line-height:1.6}.floor-chip::after,.location-result::after{border:0}.floor-chip.active{background:#477f6b;color:#fff}
.location-results{max-height:224px}.location-result{box-sizing:border-box;display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;margin:0;padding:12px 8px;border-bottom:1px solid #e6ede8;border-radius:0;background:transparent;text-align:left;font-size:14px;line-height:1.5;color:#283e32}.location-result.chosen{background:#e8f1ec}.location-name{flex:1;min-width:0;overflow-wrap:anywhere}.location-meta{display:flex;align-items:center;gap:8px;flex-shrink:0}.location-floor{flex-shrink:0;color:#74847a;font-size:12px}.chosen-mark{display:flex;align-items:center;gap:3px;color:#277056;font-size:12px}.chosen-icon{width:13px;height:13px;flex-shrink:0}.no-results{padding:18px 4px;color:#74847a;font-size:13px;line-height:1.7}
</style>
