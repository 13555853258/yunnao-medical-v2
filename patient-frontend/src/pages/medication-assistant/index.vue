<template>
  <view class="page safe-bottom">
    <view class="intro">
      <text class="eyebrow">药品资料与咨询</text>
      <text class="title">用药助手</text>
      <text class="intro-copy">搜索药品名称，查看已审核资料，也可以继续询问用药问题。</text>
    </view>

    <view v-if="!USE_UNIFIED_GATEWAY" class="state-card">
      <text>用药助手通过联合网关提供，请使用统一网关模式。</text>
    </view>
    <view v-else-if="!signedIn" class="state-card">
      <text>{{ pageError || '登录后可以查询药品资料并提问。' }}</text>
      <navigator class="login-link" url="/pages/auth/index"><text>前往登录</text><image class="care-chevron" src="/static/icons/care/chevron-right.svg" mode="aspectFit" aria-hidden="true" /></navigator>
    </view>
    <template v-else>
      <view class="panel search-panel">
        <text class="panel-title">搜索药品</text>
        <view class="search-row">
          <input
            v-model="searchText"
            class="search-input"
            type="text"
            maxlength="120"
            confirm-type="search"
            :placeholder="selectedMedicines.length ? '搜索另一种药品，可用于合用问题' : '输入通用名、商品名或药品别名'"
            @confirm="searchMedicines"
          />
          <button class="primary-button search-button" :loading="searching" :disabled="searching" @tap="searchMedicines">搜索</button>
        </view>
        <view class="search-actions">
          <button class="outline-button photo-button" :loading="recognizing" :disabled="recognizing || searching" @tap="chooseAndRecognize">拍药盒识别</button>
          <text class="hint">也可以直接输入药名。可确认一种药品，或再添加第二种药品提问。</text>
        </view>
        <text v-if="recognitionMessage" class="hint recognition-message">{{ recognitionMessage }}</text>
        <text v-if="searchError" class="error-text">{{ searchError }}</text>
        <view v-if="searchResults.length" class="search-results">
          <text class="result-heading">搜索结果</text>
          <view v-for="medicine in searchResults" :key="medicine.id" class="result-row">
            <view class="result-copy">
              <text class="medicine-name">{{ medicine.generic_name }}</text>
              <text class="medicine-meta">{{ medicineMeta(medicine) }}</text>
            </view>
            <button
              class="outline-button select-button"
              :disabled="selectedMedicines.length >= 2 || isSelected(medicine.id)"
              @tap="selectMedicine(medicine)"
            >{{ isSelected(medicine.id) ? '已选择' : selectedMedicines.length >= 2 ? '最多选两种' : '确认药品' }}</button>
          </view>
          <text v-if="selectedMedicines.length >= 2" class="hint">如需更换药品，请先移除已选药品。</text>
        </view>
        <text v-else-if="searched && !searching && !searchError" class="empty-copy">没有找到匹配的已发布药品资料，请检查名称后重试。</text>
      </view>

      <view v-if="selectedMedicines.length" class="selected-section">
        <view class="section-heading">
          <view>
            <text class="panel-title">已确认药品</text>
            <text class="section-subtitle">可选择一种或两种药品提问</text>
          </view>
          <text class="selection-count">{{ selectedMedicines.length }}/2</text>
        </view>

        <view v-for="summary in selectedMedicines" :key="summary.id" class="panel medicine-card">
          <view class="medicine-heading">
            <view class="medicine-heading-copy">
              <text class="medicine-name">{{ summary.generic_name }}</text>
              <text class="medicine-meta">{{ medicineMeta(detailById[summary.id] || summary) }}</text>
            </view>
            <button class="remove-button" :disabled="detailLoading[summary.id]" @tap="removeMedicine(summary.id)">移除</button>
          </view>

          <view v-if="detailLoading[summary.id]" class="inline-state">正在读取已审核的药品资料…</view>
          <view v-else-if="detailErrors[summary.id]" class="inline-state error-text">
            <text>{{ detailErrors[summary.id] }}</text>
            <button class="text-button" @tap="loadMedicineDetail(summary.id)">重试</button>
          </view>
          <template v-else-if="detailById[summary.id]">
            <view class="directions-block">
              <text class="directions-label">用法用量</text>
              <text class="directions-copy" selectable>{{ detailById[summary.id].directions }}</text>
            </view>

            <view class="detail-list">
              <view v-for="section in medicineSections(detailById[summary.id])" :key="section.key" class="detail-item">
                <button class="detail-toggle" @tap="toggleSection(summary.id, section.key)">
                  <text>{{ section.label }}</text>
                  <image class="toggle-icon" :src="isSectionOpen(summary.id, section.key) ? '/static/icons/care/chevron-up.svg' : '/static/icons/care/chevron-down.svg'" mode="aspectFit" aria-hidden="true" />
                </button>
                <view v-if="isSectionOpen(summary.id, section.key)" class="detail-content">
                  <text v-for="(line, index) in section.lines" :key="`${section.key}-${index}`" selectable>{{ line }}</text>
                </view>
              </view>
              <text v-if="!medicineSections(detailById[summary.id]).length" class="empty-copy">其他药品说明暂未提供。</text>
            </view>

            <view class="source-block">
              <view class="source-label source-label-row"><text>资料来源</text><text>{{ detailById[summary.id].source_title }}</text></view>
              <text v-if="detailById[summary.id].source_note" class="source-note" selectable>{{ detailById[summary.id].source_note }}</text>
              <button v-if="detailById[summary.id].source_url" class="text-button" @tap="copySource(detailById[summary.id].source_url!)">复制来源链接</button>
            </view>
          </template>
        </view>
      </view>

      <view class="panel ask-panel">
        <view class="section-heading">
          <view>
            <text class="panel-title">继续提问</text>
            <text class="section-subtitle">{{ selectedMedicines.length ? '问题会结合当前确认的药品资料回答' : '先搜索并确认药品，再开始提问' }}</text>
          </view>
        </view>
        <view class="suggestions">
          <button v-for="prompt in suggestedQuestions" :key="prompt" class="suggestion" :disabled="!selectedMedicines.length || asking" @tap="askSuggested(prompt)">{{ prompt }}</button>
        </view>
        <view class="question-row">
          <input
            v-model="questionText"
            class="question-input"
            type="text"
            maxlength="500"
            confirm-type="send"
            :disabled="!selectedMedicines.length || asking"
            placeholder="例如：这个药需要饭前还是饭后？"
            @confirm="askQuestion"
          />
          <button class="primary-button send-button" :loading="asking" :disabled="!selectedMedicines.length || asking || !questionText.trim()" @tap="askQuestion">发送</button>
        </view>
        <text v-if="questionError" class="error-text">{{ questionError }}</text>
        <text class="safety-note">儿童用药、用量或药物合用资料不足时，系统会提示资料不足，请向医生或药师核对。</text>
      </view>

      <view v-if="answers.length" class="answer-list">
        <text class="panel-title answer-heading">咨询记录</text>
        <view v-for="(item, index) in answers" :key="`${index}-${item.question}`" class="panel answer-card">
          <text class="patient-question">{{ item.question }}</text>
          <view class="answer-status" :class="item.reply.answer_status === 'ANSWERED' ? 'answered' : 'insufficient'">
            {{ item.reply.answer_status === 'ANSWERED' ? '已根据药品资料回答' : '已审核资料不足' }}
          </view>
          <text class="answer-copy" selectable>{{ item.reply.answer }}</text>
          <view v-if="item.reply.sources.length" class="answer-sources">
            <text class="source-label">回答来源</text>
            <view v-for="(source, sourceIndex) in item.reply.sources" :key="`${source.medicine_id}-${source.version}-${sourceIndex}`" class="answer-source">
              <view class="answer-source-heading"><text>{{ source.generic_name }}</text><text>{{ source.title }}</text></view>
              <text v-if="source.note" class="source-note">{{ source.note }}</text>
              <button v-if="source.url" class="text-button" @tap="copySource(source.url)">复制来源链接</button>
            </view>
          </view>
        </view>
      </view>
    </template>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import {
  askMedicineQuestion,
  getPublishedMedicine,
  recognizeMedicinePhoto,
  searchPublishedMedicines,
  type MedicineQuestionReply,
  type PublishedMedicineKnowledge,
} from '@/api/gateway-medication'
import { PATIENT_TOKEN_KEY, USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'

interface MedicineSection {
  key: string
  label: string
  lines: string[]
}

interface AnswerEntry {
  question: string
  reply: MedicineQuestionReply
}

interface MedicineSelection {
  id: string
  generic_name: string
  brand_names?: string[]
  strength?: string | null
  dosage_form?: string | null
  route?: string | null
}

const signedIn = ref(false)
const pageError = ref('')
const searchText = ref('')
const searchResults = ref<MedicineSelection[]>([])
const selectedMedicines = ref<MedicineSelection[]>([])
const detailById = ref<Record<string, PublishedMedicineKnowledge>>({})
const detailLoading = ref<Record<string, boolean>>({})
const detailErrors = ref<Record<string, string>>({})
const openSections = ref<Record<string, boolean>>({})
const searchError = ref('')
const searched = ref(false)
const searching = ref(false)
const recognizing = ref(false)
const recognitionMessage = ref('')
const questionText = ref('')
const questionError = ref('')
const asking = ref(false)
const answers = ref<AnswerEntry[]>([])
const suggestedQuestions = [
  '这个药是治疗什么的？',
  '5 岁孩子能不能使用？',
  '需要饭前还是饭后服用？',
  '两种药能不能一起使用？',
]

function requireLogin() {
  signedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
  if (!signedIn.value) uni.navigateTo({ url: '/pages/auth/index' })
  return signedIn.value
}

async function searchMedicines() {
  const query = searchText.value.trim()
  if (!query || searching.value) return
  if (!requireLogin()) return
  searching.value = true
  searched.value = true
  searchError.value = ''
  searchResults.value = []
  try {
    searchResults.value = (await searchPublishedMedicines(query)).items || []
  } catch (error) {
    searchError.value = error instanceof Error ? error.message : '暂时无法搜索药品，请重试。'
  } finally {
    searching.value = false
  }
}

function chooseAndRecognize() {
  if (!requireLogin() || recognizing.value) return
  uni.chooseImage({
    count: 1,
    sizeType: ['compressed'],
    sourceType: ['camera', 'album'],
    success: async result => {
      const imagePath = result.tempFilePaths?.[0]
      if (!imagePath) {
        recognitionMessage.value = '没有取得照片。你可以重拍，也可以直接输入药品名称。'
        return
      }
      recognizing.value = true
      recognitionMessage.value = ''
      searchError.value = ''
      try {
        const response = await recognizeMedicinePhoto(imagePath)
        if (response.status === 'NO_MATCH' || !response.candidates.length) {
          recognitionMessage.value = `${response.message} 也可以直接输入药品名称。`
          return
        }
        searchResults.value = response.candidates
        searched.value = true
        recognitionMessage.value = response.message
      } catch (error) {
        recognitionMessage.value = error instanceof Error
          ? `${error.message} 也可以直接输入药品名称。`
          : '照片识别暂不可用，你可以直接输入药品名称。'
      } finally {
        recognizing.value = false
      }
    },
    fail: result => {
      if (result.errMsg?.toLowerCase().includes('cancel')) return
      recognitionMessage.value = '暂时无法打开相机或相册。你可以直接输入药品名称。'
    },
  })
}

function isSelected(id: string) {
  return selectedMedicines.value.some(item => item.id === id)
}

async function selectMedicine(medicine: MedicineSelection) {
  if (selectedMedicines.value.length >= 2 || isSelected(medicine.id)) return
  selectedMedicines.value = [...selectedMedicines.value, medicine]
  searchText.value = ''
  searchResults.value = []
  searched.value = false
  await loadMedicineDetail(medicine.id)
}

async function loadMedicineDetail(id: string) {
  detailLoading.value = { ...detailLoading.value, [id]: true }
  detailErrors.value = { ...detailErrors.value, [id]: '' }
  try {
    const medicine = await getPublishedMedicine(id)
    if (!isSelected(id)) return
    detailById.value = { ...detailById.value, [id]: medicine }
  } catch (error) {
    detailErrors.value = {
      ...detailErrors.value,
      [id]: error instanceof Error ? error.message : '暂时无法读取药品资料，请重试。',
    }
  } finally {
    detailLoading.value = { ...detailLoading.value, [id]: false }
  }
}

function removeMedicine(id: string) {
  selectedMedicines.value = selectedMedicines.value.filter(item => item.id !== id)
  const nextDetails = { ...detailById.value }
  const nextErrors = { ...detailErrors.value }
  const nextLoading = { ...detailLoading.value }
  delete nextDetails[id]
  delete nextErrors[id]
  delete nextLoading[id]
  detailById.value = nextDetails
  detailErrors.value = nextErrors
  detailLoading.value = nextLoading
  if (!selectedMedicines.value.length) answers.value = []
}

function medicineMeta(medicine: MedicineSelection) {
  return [medicine.brand_names?.[0], medicine.strength, medicine.dosage_form, medicine.route]
    .filter((item): item is string => Boolean(item?.trim()))
    .join('，') || '已审核药品资料'
}

function medicineSections(medicine: PublishedMedicineKnowledge): MedicineSection[] {
  const listSection = (key: string, label: string, value?: string[] | null): MedicineSection | null => {
    const lines = (value || []).map(item => item.trim()).filter(Boolean)
    return lines.length ? { key, label, lines } : null
  }
  const textSection = (key: string, label: string, value?: string | null): MedicineSection | null => {
    const line = value?.trim()
    return line ? { key, label, lines: [line] } : null
  }
  const interactionRules = medicine.interactions?.map(rule => `${rule.related_generic_name}（${rule.level}）：${rule.description}【${rule.source_title}】`) || []

  return [
    listSection('uses', '常见用途', medicine.common_uses),
    textSection('pediatric', '儿童用药说明', medicine.pediatric_guidance),
    textSection('contraindications', '禁忌', medicine.contraindications),
    textSection('precautions', '注意事项', medicine.precautions),
    textSection('storage', '储存要求', medicine.storage),
    ...(interactionRules.length ? [{ key: 'interaction-rules', label: '已登记的相互作用', lines: interactionRules }] : []),
    textSection('interactions', '药物相互作用说明', medicine.interaction_notes),
  ].filter((section): section is MedicineSection => Boolean(section))
}

function sectionKey(medicineId: string, key: string) {
  return `${medicineId}:${key}`
}

function isSectionOpen(medicineId: string, key: string) {
  return Boolean(openSections.value[sectionKey(medicineId, key)])
}

function toggleSection(medicineId: string, key: string) {
  const id = sectionKey(medicineId, key)
  openSections.value = { ...openSections.value, [id]: !openSections.value[id] }
}

function copySource(url: string) {
  uni.setClipboardData({ data: url, fail: () => uni.showToast({ title: '复制失败，请稍后重试', icon: 'none' }) })
}

function askSuggested(question: string) {
  questionText.value = question
  void askQuestion()
}

async function askQuestion() {
  const question = questionText.value.trim()
  if (!question || asking.value || !selectedMedicines.value.length) return
  if (!requireLogin()) return
  asking.value = true
  questionError.value = ''
  try {
    const reply = await askMedicineQuestion(selectedMedicines.value.map(item => item.id), question)
    answers.value = [...answers.value, { question, reply }]
    questionText.value = ''
  } catch (error) {
    questionError.value = error instanceof Error ? error.message : '暂时无法回答这个问题，请稍后重试。'
  } finally {
    asking.value = false
  }
}

onShow(() => {
  signedIn.value = Boolean(uni.getStorageSync(PATIENT_TOKEN_KEY))
})
</script>

<style scoped>
.page { min-height: 100vh; box-sizing: border-box; padding: 24rpx 24rpx calc(40rpx + env(safe-area-inset-bottom)); background: #fff; color: #202621; }
.intro { display: flex; flex-direction: column; gap: 10rpx; margin-bottom: 18rpx; padding: 25rpx 24rpx; border: 1rpx solid #d5dad6; border-left: 6rpx solid #477f6b; border-radius: 8rpx; background: #fff; }
.eyebrow { color: #477f6b; font-size: 21rpx; font-weight: 700; }
.title { color: #202621; font-size: 38rpx; font-weight: 800; }
.intro-copy, .hint, .section-subtitle, .medicine-meta, .source-note { color: #4d5751; font-size: 24rpx; line-height: 1.55; }
.state-card, .panel { margin-bottom: 16rpx; padding: 22rpx; border: 1rpx solid #d5dad6; border-radius: 8rpx; background: #fff; }
.state-card { color: #4d5751; font-size: 26rpx; line-height: 1.6; }
.login-link, .text-button { display: inline-block; margin-top: 10rpx; color: #477f6b; font-size: 25rpx; }
.login-link { display: inline-flex; align-items: center; gap: 6rpx; }
.care-chevron { width: 22rpx; height: 22rpx; flex: none; display: block; }
.panel-title { display: block; color: #202621; font-size: 30rpx; font-weight: 750; }
.search-row, .question-row { display: flex; align-items: stretch; gap: 12rpx; margin-top: 16rpx; }
.search-actions { display: flex; align-items: center; gap: 14rpx; margin-top: 14rpx; }
.search-actions .hint { flex: 1; margin-top: 0; }
.photo-button { flex: none; }
.recognition-message { margin-top: 8rpx; }
.search-input, .question-input { flex: 1; min-width: 0; height: 72rpx; box-sizing: border-box; padding: 0 17rpx; border: 1rpx solid #cfd8d2; border-radius: 6rpx; background: #fff; color: #202621; font-size: 25rpx; }
.primary-button, .outline-button { height: 72rpx; margin: 0; padding: 0 20rpx; border-radius: 6rpx; font-size: 25rpx; line-height: 70rpx; }
.primary-button { border: 1rpx solid #477f6b; background: #477f6b; color: #fff; }
.outline-button { border: 1rpx solid #477f6b; background: #fff; color: #477f6b; }
.search-button, .send-button { flex: none; }
.hint { display: block; margin-top: 12rpx; }
.error-text { display: block; margin-top: 12rpx; color: #a83d35; font-size: 24rpx; line-height: 1.5; }
.search-results { margin-top: 18rpx; border-top: 1rpx solid #e6e9e6; }
.result-heading { display: block; margin: 14rpx 0 4rpx; color: #4d5751; font-size: 23rpx; font-weight: 700; }
.result-row, .medicine-heading, .section-heading { display: flex; align-items: center; justify-content: space-between; gap: 16rpx; }
.result-row { padding: 14rpx 0; border-bottom: 1rpx solid #e6e9e6; }
.result-copy, .medicine-heading-copy { min-width: 0; display: flex; flex-direction: column; gap: 5rpx; }
.medicine-name { display: block; color: #202621; font-size: 29rpx; font-weight: 750; line-height: 1.4; }
.medicine-meta { display: block; }
.select-button { flex: none; min-width: 132rpx; }
.empty-copy { display: block; padding: 14rpx 0 2rpx; color: #69746d; font-size: 24rpx; line-height: 1.55; }
.selected-section { margin-top: 24rpx; }
.section-heading { margin: 0 0 14rpx; }
.section-subtitle { display: block; margin-top: 5rpx; }
.selection-count { color: #477f6b; font-size: 24rpx; font-weight: 750; }
.medicine-card { padding: 20rpx; }
.remove-button { flex: none; margin: 0; padding: 0 12rpx; border: 1rpx solid #d5dad6; border-radius: 5rpx; background: #fff; color: #4d5751; font-size: 22rpx; line-height: 48rpx; }
.inline-state { display: flex; align-items: center; gap: 10rpx; margin-top: 17rpx; color: #4d5751; font-size: 24rpx; }
.directions-block { margin-top: 18rpx; padding: 17rpx; border-left: 5rpx solid #477f6b; background: #f5f7f5; }
.directions-label, .source-label { display: block; color: #477f6b; font-size: 23rpx; font-weight: 750; }
.source-label-row { display: flex; flex-wrap: wrap; gap: 6rpx 12rpx; }
.directions-copy { display: block; margin-top: 8rpx; color: #202621; font-size: 27rpx; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.detail-list { margin-top: 15rpx; border-top: 1rpx solid #e6e9e6; }
.detail-item { border-bottom: 1rpx solid #e6e9e6; }
.detail-toggle { display: flex; align-items: center; justify-content: space-between; width: 100%; margin: 0; padding: 15rpx 0; border: 0; background: #fff; color: #202621; font-size: 25rpx; text-align: left; }
.detail-toggle::after { border: 0; }
.toggle-icon { width: 28rpx; height: 28rpx; flex: none; display: block; }
.detail-content { display: flex; flex-direction: column; gap: 8rpx; padding: 0 0 17rpx; color: #4d5751; font-size: 24rpx; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.source-block { margin-top: 16rpx; padding-top: 14rpx; border-top: 1rpx solid #e6e9e6; }
.source-note { display: block; margin-top: 6rpx; }
.ask-panel { margin-top: 22rpx; }
.suggestions { display: flex; flex-wrap: wrap; gap: 9rpx; margin-top: 16rpx; }
.suggestion { margin: 0; padding: 9rpx 13rpx; border: 1rpx solid #d5dad6; border-radius: 5rpx; background: #fff; color: #477f6b; font-size: 22rpx; line-height: 1.4; }
.suggestion::after { border: 0; }
.suggestion[disabled] { color: #919a93; }
.safety-note { display: block; margin-top: 14rpx; color: #69746d; font-size: 22rpx; line-height: 1.5; }
.answer-list { margin-top: 22rpx; }
.answer-heading { margin-bottom: 12rpx; }
.answer-card { padding: 20rpx; }
.patient-question { display: block; color: #202621; font-size: 26rpx; font-weight: 700; line-height: 1.55; }
.answer-status { display: inline-block; margin-top: 12rpx; padding: 5rpx 10rpx; border-radius: 4rpx; font-size: 21rpx; }
.answered { background: #e8f2ec; color: #477f6b; }
.insufficient { background: #f8f0e5; color: #8a5a1e; }
.answer-copy { display: block; margin-top: 12rpx; color: #202621; font-size: 26rpx; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.answer-sources { margin-top: 16rpx; padding-top: 13rpx; border-top: 1rpx solid #e6e9e6; }
.answer-source { display: flex; flex-direction: column; gap: 5rpx; margin-top: 10rpx; color: #4d5751; font-size: 23rpx; line-height: 1.5; }
.answer-source-heading { display: flex; flex-wrap: wrap; gap: 4rpx 10rpx; }
</style>
