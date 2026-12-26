<script setup lang="ts">
import { ElAlert } from 'element-plus'
import { Lock, Right } from '@element-plus/icons-vue'
import clinicalTeam from '../../assets/clinical-team.png'

const credential = defineModel<string>('credential', { required: true })
defineProps<{
  busy: boolean
  error: string
}>()
const emit = defineEmits<{
  submit: []
}>()
</script>

<template>
  <section class="login-view" aria-label="检验科登录">
    <div class="login-inner">
      <div class="login-visual">
        <img :src="clinicalTeam" alt="医院检验科团队工作场景" />
      </div>
      <form class="login-card" @submit.prevent="emit('submit')">
        <div class="login-content">
          <div class="login-head">
            <span class="brand-mark">
              <svg class="hospital-mark" viewBox="0 0 48 48" aria-hidden="true">
                <circle cx="24" cy="24" r="21" fill="#f5fbf5" stroke="#83b68b" stroke-width="2" />
                <path d="M19 11h10v8h8v10h-8v8H19v-8h-8V19h8z" fill="#287c39" />
              </svg>
            </span>
            <div>
              <h1>检验科工作站登录</h1>
              <p>云脑医疗检验科工作站</p>
            </div>
          </div>
          <p class="login-desc">请输入检验科专用凭据，进入门诊检查队列。</p>
          <label class="field-label" for="lab-credential">工作站凭据</label>
          <el-input
            id="lab-credential"
            v-model="credential"
            type="password"
            size="large"
            required
            autocomplete="off"
            placeholder="输入检验科专用凭据"
            :prefix-icon="Lock"
          />
          <el-alert
            v-if="error"
            class="login-error"
            :title="error"
            type="error"
            :closable="false"
            show-icon
          />
          <el-button
            class="login-submit"
            type="primary"
            size="large"
            native-type="submit"
            :icon="Right"
            :loading="busy"
            >登录</el-button
          >
          <p class="login-note">凭据仅用于本次会话，不会保存到本机。</p>
        </div>
      </form>
    </div>
  </section>
</template>

<style scoped src="./UnifiedLabLogin.css"></style>
