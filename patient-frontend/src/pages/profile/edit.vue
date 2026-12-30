<template>
  <view class="page">
    <view class="page-heading">
      <text class="page-title">就诊人资料</text>
      <text class="page-subtitle">{{ USE_UNIFIED_GATEWAY ? '管理健康档案中的就诊信息' : '补全资料，预约时可核对' }}</text>
    </view>

    <view class="section-card identity-card">
      <view class="section-heading">
        <text class="section-title">个人资料</text>
      </view>
      <view v-if="USE_UNIFIED_GATEWAY && !contactReady">
        <text>{{ contactError || '正在加载个人资料…' }}</text>
        <button v-if="contactError && auth.isLoggedIn()" class="save-button" @tap="loadContactFields">重新加载</button>
      </view>
      <template v-else>
        <button class="avatar-button" :open-type="USE_UNIFIED_GATEWAY ? undefined : 'chooseAvatar'" @chooseavatar="chooseAvatar" @tap="selectGatewayAvatar">
          <image v-if="previewUrl" class="avatar" :src="previewUrl" mode="aspectFill" />
          <view v-else class="avatar avatar-placeholder"><image class="avatar-symbol" src="/static/teammate/icons/line-icon-020.svg" mode="aspectFit" aria-hidden="true" /></view>
          <view class="camera"><image class="camera-icon" src="/static/icons/portal/camera.svg" mode="aspectFit" aria-hidden="true" /></view>
        </button>
        <text class="avatar-tip">点击更换头像</text>

        <view class="field">
          <text class="field-label">姓名</text>
          <input
            v-model="name"
            class="text-input"
            :type="USE_UNIFIED_GATEWAY ? 'text' : 'nickname'"
            :maxlength="USE_UNIFIED_GATEWAY ? 64 : 20"
            placeholder="请输入姓名"
            placeholder-class="input-placeholder"
          />
        </view>
        <view class="field">
          <text class="field-label">联系电话</text>
          <input v-if="USE_UNIFIED_GATEWAY" v-model="phone" class="text-input" maxlength="32" placeholder="请输入联系电话" placeholder-class="input-placeholder" />
          <text v-else class="readonly-value">{{ auth.patient?.phone || '尚未绑定' }}</text>
        </view>
        <button v-if="USE_UNIFIED_GATEWAY" class="save-button" :loading="savingContact" @tap="saveContact">保存个人资料</button>
      </template>
    </view>

    <!-- #ifdef MP-WEIXIN -->
    <view v-if="USE_UNIFIED_GATEWAY && auth.isLoggedIn()" class="section-card">
      <view class="section-heading">
        <text class="section-title">微信绑定</text>
      </view>
      <text v-if="wechatStatus?.linked" class="readonly-value">当前患者账号已绑定微信</text>
      <template v-else-if="wechatStatus?.enabled">
        <text class="readonly-value">绑定当前微信后，下次可以用微信登录此患者账号。</text>
        <button class="save-button" :loading="linkingWechat" @tap="linkWechat">绑定微信</button>
      </template>
      <text v-else-if="wechatStatus" class="readonly-value">微信登录尚未配置，请使用患者账号登录。</text>
      <view v-else-if="wechatStatusError">
        <text class="readonly-value">{{ wechatStatusError }}</text>
        <button class="save-button" @tap="loadWechatStatus">重新加载</button>
      </view>
    </view>
    <!-- #endif -->

    <view v-if="USE_UNIFIED_GATEWAY && !profileReady" class="section-card health-card">
      <text>{{ profileError || '正在加载就诊人资料…' }}</text>
      <button v-if="profileError && auth.isLoggedIn()" class="save-button" @tap="loadGatewayFields">重新加载</button>
    </view>
    <view v-else class="section-card health-card">
      <view class="section-heading">
        <text class="section-title">就诊基本信息</text>
      </view>

      <view class="field">
        <text class="field-label">年龄</text>
        <view class="input-suffix">
          <input
            v-model="age"
            class="text-input"
            type="number"
            maxlength="3"
            placeholder="请输入年龄"
            placeholder-class="input-placeholder"
          />
          <text>岁</text>
        </view>
      </view>

      <view class="field">
        <text class="field-label">性别</text>
        <view class="choice-row">
          <view
            v-for="option in genderOptions"
            :key="option"
            class="choice"
            :class="{ selected: gender === option }"
            @tap="gender = option"
          >{{ option }}</view>
        </view>
      </view>

      <view class="field">
        <text class="field-label">{{ USE_UNIFIED_GATEWAY ? '慢性病' : '既往病史' }}</text>
        <textarea
          v-model="pastHistory"
          class="long-input"
          maxlength="500"
          :placeholder="USE_UNIFIED_GATEWAY ? '每行填写一种慢性病，可留空' : '请填写慢性病、手术史等；没有可填写“无”'"
          placeholder-class="input-placeholder"
        />
      </view>

      <view class="field">
        <text class="field-label">{{ USE_UNIFIED_GATEWAY ? '过敏史' : '过敏原及过敏史' }}</text>
        <textarea
          v-model="allergyHistory"
          class="long-input"
          maxlength="500"
          :placeholder="USE_UNIFIED_GATEWAY ? '每行填写一种过敏原，可留空' : '请填写药物或其他过敏信息；没有可填写“无已知过敏”'"
          placeholder-class="input-placeholder"
        />
      </view>
    </view>

    <button v-if="!USE_UNIFIED_GATEWAY || profileReady" class="save-button" :loading="saving" @tap="save">{{ USE_UNIFIED_GATEWAY ? '保存健康档案' : '保存资料' }}</button>
    <text v-if="!USE_UNIFIED_GATEWAY" class="privacy-tip">既往病史和过敏信息暂存在当前设备，待共享接口确定后再同步。</text>
  </view>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
import { getWechatCode, linkGatewayWechat, readGatewayWechatStatus, uploadGatewayAvatar } from '@/api/gateway-profile'
import type { GatewayWechatStatus } from '@/api/gateway-profile'
import { updatePatientInfo, uploadAvatar } from '@/api/patient'
import { useAuthStore } from '@/stores/auth'
import { API_BASE_URL, showError } from '@/utils/request'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import type { Patient } from '@/types/api'
import { getPatientHealthInfo, savePatientHealthInfo } from '@/utils/patient-health-profile'

const auth = useAuthStore()
const name = ref('')
const phone = ref('')
const localAvatar = ref('')
const savedAvatar = ref('')
const contactReady = ref(false)
const contactError = ref('')
const savingContact = ref(false)
const wechatStatus = ref<GatewayWechatStatus>()
const wechatStatusError = ref('')
const linkingWechat = ref(false)
const age = ref('')
const gender = ref('')
const pastHistory = ref('')
const allergyHistory = ref('')
const saving = ref(false)
const fromEntry = ref(false)
const profileReady = ref(false)
const profileError = ref('')
const genderOptions = ['男', '女', '其他']

const previewUrl = computed(() => localAvatar.value || (
  USE_UNIFIED_GATEWAY ? auth.gatewayAvatarUrl : savedAvatar.value
    ? (savedAvatar.value.startsWith('/') ? API_BASE_URL + savedAvatar.value : savedAvatar.value)
    : ''
))

function chooseAvatar(event: { detail: { avatarUrl: string } }) {
  localAvatar.value = event.detail.avatarUrl
}

function selectGatewayAvatar() {
  if (!USE_UNIFIED_GATEWAY || savingContact.value) return
  uni.chooseImage({
    count: 1,
    success: ({ tempFilePaths }) => {
      localAvatar.value = tempFilePaths[0] || ''
    },
  })
}

function showLoginPrompt() {
  uni.showModal({
    title: '请先登录',
    content: '登录后可以保存并管理就诊人资料。',
    confirmText: '去登录',
    success: result => {
      if (result.confirm) uni.navigateTo({ url: '/pages/auth/index' })
    },
  })
}

function lines(value: string) {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
}

async function saveLegacyProfile(patient: Patient, numericAge: number | null) {
  const nickname = name.value.trim() || patient.name || ''
  const avatar = localAvatar.value
    ? await uploadAvatar(localAvatar.value)
    : savedAvatar.value || patient.avatar || ''
  const updates: Partial<Patient> = {}
  if (nickname && nickname !== patient.name) updates.name = nickname
  if (avatar && avatar !== patient.avatar) updates.avatar = avatar
  if (numericAge !== null && numericAge !== patient.age) updates.age = numericAge
  if (gender.value && gender.value !== patient.gender) updates.gender = gender.value
  if (Object.keys(updates).length) {
    await updatePatientInfo(updates)
    await auth.loadProfile()
  }
  savePatientHealthInfo(patient.id, {
    age: numericAge,
    gender: gender.value,
    pastHistory: pastHistory.value,
    allergyHistory: allergyHistory.value,
  })
}

async function save() {
  if (saving.value) return
  const patient = auth.patient
  if (!auth.isLoggedIn() || (!USE_UNIFIED_GATEWAY && !patient?.id)) {
    showLoginPrompt()
    return
  }
  if (USE_UNIFIED_GATEWAY && !profileReady.value) return

  const enteredAge = age.value.trim()
  const numericAge = enteredAge === '' ? null : Number(enteredAge)
  if (numericAge !== null && (!Number.isInteger(numericAge) || numericAge < 0 || numericAge > 120)) {
    uni.showToast({ title: '请输入有效年龄', icon: 'none' })
    return
  }

  saving.value = true
  try {
    if (USE_UNIFIED_GATEWAY) {
      await auth.saveGatewayProfile({
        age: numericAge ?? 0,
        gender: gender.value,
        allergies: lines(allergyHistory.value),
        chronic_diseases: lines(pastHistory.value),
      })
      uni.showToast({ title: '健康档案已保存', icon: 'success' })
      return
    } else if (patient) {
      await saveLegacyProfile(patient, numericAge)
    }

    uni.showToast({ title: '资料已保存', icon: 'success' })
    setTimeout(() => {
      if (fromEntry.value) uni.reLaunch({ url: '/pages/index/index' })
      else uni.navigateBack()
    }, 600)
  } catch (error) {
    showError(error)
  } finally {
    saving.value = false
  }
}

async function loadContactFields() {
  contactReady.value = false
  contactError.value = ''
  try {
    await auth.loadGatewayContact()
    const contact = auth.gatewayContact
    if (!contact) throw new Error('无法获取个人资料')
    name.value = contact.display_name
    phone.value = contact.phone
    contactReady.value = true
  } catch (error) {
    contactError.value = error instanceof Error ? error.message : '无法获取个人资料'
  }
}

async function saveContact() {
  if (savingContact.value || !contactReady.value) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!token) {
    showLoginPrompt()
    return
  }
  const selectedFile = localAvatar.value
  const displayName = name.value
  const contactPhone = phone.value
  savingContact.value = true
  try {
    const mediaId = selectedFile ? await uploadGatewayAvatar(selectedFile) : auth.gatewayContact?.avatar_media_id || ''
    if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) throw new Error('登录信息已变化，请重新打开资料')
    await auth.saveGatewayContact({ display_name: displayName, phone: contactPhone, avatar_media_id: mediaId })
    if (localAvatar.value === selectedFile) localAvatar.value = ''
    uni.showToast({ title: '个人资料已保存', icon: 'success' })
  } catch (error) {
    showError(error)
  } finally {
    savingContact.value = false
  }
}

async function loadWechatStatus() {
  wechatStatusError.value = ''
  try {
    wechatStatus.value = await readGatewayWechatStatus()
  } catch (error) {
    wechatStatusError.value = error instanceof Error ? error.message : '无法获取微信绑定状态'
  }
}

async function linkWechat() {
  if (linkingWechat.value || !wechatStatus.value?.enabled) return
  const token = uni.getStorageSync(PATIENT_TOKEN_KEY)
  if (!token) {
    showLoginPrompt()
    return
  }
  linkingWechat.value = true
  try {
    const code = await getWechatCode()
    if (uni.getStorageSync(PATIENT_TOKEN_KEY) !== token) throw new Error('登录信息已变化，请重新打开资料')
    const result = await linkGatewayWechat(code)
    wechatStatus.value = { enabled: true, linked: result.linked }
    uni.showToast({ title: '微信已绑定', icon: 'success' })
  } catch (error) {
    showError(error)
  } finally {
    linkingWechat.value = false
  }
}

async function loadGatewayFields() {
  profileReady.value = false
  profileError.value = ''
  if (!auth.isLoggedIn()) {
    profileError.value = '登录后才能加载就诊人资料'
    showLoginPrompt()
    return
  }
  try {
    await auth.loadProfile()
    const profile = auth.gatewayProfile
    if (!profile) throw new Error('无法获取就诊人资料')
    age.value = profile.is_initialized || profile.age ? String(profile.age) : ''
    gender.value = profile.gender
    pastHistory.value = (profile.chronic_diseases || []).join('\n')
    allergyHistory.value = (profile.allergies || []).join('\n')
    profileReady.value = true
  } catch (error) {
    profileError.value = error instanceof Error ? error.message : '无法获取就诊人资料'
  }
}

onLoad(async query => {
  fromEntry.value = query?.from === 'entry'
  if (USE_UNIFIED_GATEWAY) {
    if (!auth.isLoggedIn()) {
      contactError.value = '登录后才能加载个人资料'
      profileError.value = '登录后才能加载就诊人资料'
      showLoginPrompt()
      return
    }
    // #ifdef MP-WEIXIN
    void loadWechatStatus()
    // #endif
    void loadContactFields()
    await loadGatewayFields()
    return
  }
  if (auth.isLoggedIn()) {
    try {
      await auth.loadProfile()
    } catch (error) {
      showError(error)
    }
  }

  name.value = auth.patient?.name || ''
  savedAvatar.value = auth.patient?.avatar || ''

  const healthInfo = getPatientHealthInfo(auth.patient?.id, auth.patient)
  age.value = healthInfo.age === null ? '' : String(healthInfo.age)
  gender.value = healthInfo.gender
  pastHistory.value = healthInfo.pastHistory
  allergyHistory.value = healthInfo.allergyHistory
})
</script>

<style scoped src="./profile-edit-style.css"></style>
