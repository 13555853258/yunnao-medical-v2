<template>
  <view class="panel">
    <view class="section-head">
      <text class="section-title">问诊方式</text>
    </view>
    <button class="choice ai" :disabled="busy" @tap="emit('ai')">
      <view class="radio" :class="{ checked: ai }" />
      <view class="copy"><text class="name">AI 问诊</text><text class="sub">直接与 AI 对话，无需等待医生上线</text></view>
    </button>
    <template v-if="doctors.length">
      <button class="choice manual-auto" :disabled="busy" @tap="chooseDoctor()">
        <view class="radio" :class="{ checked: !ai && !doctor && !needsChoice }" />
        <view class="copy">
          <text class="name">自动匹配真人医生</text>
          <text class="sub">根据症状和医生专长为您匹配</text>
        </view>
      </button>
      <view class="doctor-picker">
        <button class="choice manual" :disabled="busy" :aria-expanded="showDoctors" @tap="emit('toggle')">
          <view class="radio" :class="{ checked: !!doctor }" />
          <view class="copy">
            <text class="name">{{ doctor ? doctor.name : '指定医生' }}</text>
            <text class="sub">{{ doctor ? doctor.departmentName + '　' + doctor.title : '从在线医生中选择' }}</text>
          </view>
        </button>
        <button v-if="showDoctors" class="link refresh" :disabled="busy" @tap="emit('refresh')">刷新名单</button>
        <button class="link toggle" :disabled="busy" :aria-expanded="showDoctors" @tap="emit('toggle')">
          <text>{{ showDoctors ? '收起' : doctor ? '更换' : '选择' }}</text>
          <image class="arrow" :src="showDoctors ? '/static/icons/care/chevron-up.svg' : '/static/icons/care/chevron-down.svg'" mode="aspectFit" aria-hidden="true" />
        </button>
      </view>
      <ConsultDoctorDirectory v-if="showDoctors" :doctors="doctors" :selected-id="doctor?.id"
        :busy="busy" @choose="chooseDoctor" />
      <text v-else-if="doctor?.specialty" class="specialty">擅长　{{ doctor.specialty }}</text>
    </template>
    <view v-else class="notice empty-directory">
      <text>{{ loadingDoctors ? '正在加载医生名单…' : error ? '医生名单加载失败。' : '暂无医生在线。' }}</text>
      <button v-if="!loadingDoctors" class="link" :disabled="busy" @tap="emit('refresh')">重试</button>
    </view>
  </view>
</template>

<script setup lang="ts">
import type { DirectoryDoctor } from '@/api/gateway-doctors'
import ConsultDoctorDirectory from '@/components/ConsultDoctorDirectory.vue'

defineProps<{
  doctors: DirectoryDoctor[]
  doctor?: DirectoryDoctor
  busy: boolean
  ai: boolean
  loadingDoctors: boolean
  needsChoice: boolean
  showDoctors: boolean
  error: string
}>()
const emit = defineEmits<{
  (e: 'toggle' | 'refresh' | 'ai'): void
  (e: 'choose', id?: DirectoryDoctor['id']): void
}>()
function chooseDoctor(id?: DirectoryDoctor['id']) { emit('choose', id) }
</script>

<style scoped src="./consult-intake-style.css"></style>
