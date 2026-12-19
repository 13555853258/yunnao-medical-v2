<template>
  <div class="patient-summary-page" v-loading="loading">
    <header class="page-intro patient-heading">
      <div>
        <span>门诊业务</span>
        <h1>患者接诊</h1>
        <p>先选择候诊患者，再核对信息或主诉，最后点击“书写病历”进入诊疗。</p>
      </div>
    </header>

    <el-alert v-if="errorMessage" type="error" :closable="false" class="summary-alert">
      {{ errorMessage }}
      <el-button link type="primary" @click="loadData">重试</el-button>
    </el-alert>

    <section v-if="registration" class="reception-layout">
      <aside class="reception-queue" aria-label="候诊队列">
        <header>
          <div class="queue-title"><span class="heading-mark"></span><h2>选择患者</h2><small>{{ queuePatients.length }} 位</small></div>
          <el-input v-model="queueKeyword" placeholder="搜索患者姓名或就诊卡号" clearable class="queue-search" />
        </header>
        <div class="queue-list">
          <button v-for="patient in queuePatients" :key="patient.id" type="button" :class="['queue-item', { active: patient.id === registration.id }]" @click="openPatient(patient.id)">
            <span class="queue-initial">{{ patient.patientName?.slice(-1) || '患' }}</span>
            <span><strong>{{ patient.patientName }}</strong><small>{{ patient.patientGender }} · {{ patient.patientAge }} 岁 · {{ patient.status }}</small><em>{{ queueComplaint(patient) }}</em></span>
          </button>
          <p v-if="queuePatients.length === 0" class="queue-empty">暂无匹配患者</p>
        </div>
      </aside>
      <div class="reception-detail">
        <section class="selected-patient-bar">
          <div class="queue-initial">{{ registration.patientName?.slice(-1) || '患' }}</div>
          <div><small class="current-patient-label">当前患者</small><strong>{{ registration.patientName }}</strong><span>{{ registration.patientGender }} / {{ registration.patientAge }}岁 · {{ registration.departmentName }} · 预约 {{ registration.registrationDate }} {{ registration.timeSlot }}</span></div>
          <el-tag :type="statusTagType(registration.status)">{{ registration.status }}</el-tag>
          <el-button type="primary" size="small" @click="openConsultation">书写病历 →</el-button>
        </section>

        <el-tabs v-model="activeSummaryTab" class="summary-tabs">
          <el-tab-pane label="患者基本信息" name="basic">
            <article class="summary-card basic-card">
              <dl class="patient-fields">
                <div><dt>患者姓名</dt><dd>{{ registration.patientName || '-' }}</dd></div>
                <div><dt>性别</dt><dd>{{ registration.patientGender || '-' }}</dd></div>
                <div><dt>年龄</dt><dd>{{ registration.patientAge ? `${registration.patientAge} 岁` : '-' }}</dd></div>
                <div><dt>联系电话</dt><dd>{{ registration.patientPhone || '-' }}</dd></div>
                <div><dt>就诊科室</dt><dd>{{ registration.departmentName || '-' }}</dd></div>
                <div><dt>预约日期</dt><dd>{{ registration.registrationDate || '-' }} {{ registration.timeSlot || '' }}</dd></div>
                <div><dt>预约编号</dt><dd>YN{{ String(registration.id).padStart(6, '0') }}</dd></div>
                <div><dt>过敏史</dt><dd :class="{ warning: hasAllergy }">{{ registration.patientAllergyHistory || '无已知过敏史' }}</dd></div>
              </dl>
            </article>
          </el-tab-pane>
          <el-tab-pane label="主诉与病史" name="complaint">
            <article class="summary-card complaint-card">
              <div class="complaint-content">
                <p v-if="record?.chiefComplaint">{{ record.chiefComplaint }}</p>
                <p v-else class="empty-copy">暂未填写主诉。进入看诊工作区后，可以在病历记录中补充。</p>
              </div>
              <div class="history-block"><strong>现病史</strong><p>{{ record?.presentIllness || '暂未记录' }}</p></div>
              <div class="history-block"><strong>既往史</strong><p>{{ record?.pastHistory || '暂未记录' }}</p></div>
              <div class="history-block"><strong>家族史</strong><p>{{ record?.familyHistory || '暂未记录' }}</p></div>
              <div class="history-block"><strong>既往就诊 / 检查摘要</strong><p>{{ record?.priorSummary || '暂未记录' }}</p></div>
            </article>
          </el-tab-pane>
        </el-tabs>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getMedicalRecordByReg, getRegistrationDetail } from '../../api/doctor'
import { useRegistrationStore } from '../../stores'
import {
  getSampleTodayRegistrations,
  getSampleMedicalRecord,
  getSampleRegistration,
  isLocalSampleDataEnabled,
  normalizeRegistration
} from '../../data/doctorSampleData'

const route = useRoute()
const router = useRouter()
const regStore = useRegistrationStore()
const regId = computed(() => Number(route.params.regId))
const registration = ref(null)
const record = ref(null)
const isSampleData = ref(false)
const loading = ref(false)
const errorMessage = ref('')
const activeSummaryTab = ref('basic')
const hasAllergy = computed(() => {
  const allergy = registration.value?.patientAllergyHistory?.trim()
  return allergy && !['无', '无过敏史', '无已知过敏史'].includes(allergy)
})
const queueKeyword = ref('')
const queueFallback = ref([])
const queuePatients = computed(() => {
  const source = regStore.registrations.length ? regStore.registrations : queueFallback.value
  const keyword = queueKeyword.value.trim()
  return source.filter(item => !keyword || item.patientName?.includes(keyword) || String(item.id).includes(keyword))
})
const queueComplaint = patient => ({
  唐婉清: '活动后胸闷，偶有心悸。',
  许知夏: '近一周偶有头晕和心悸。',
  程嘉树: '血压波动，伴轻微头痛。'
}[patient.patientName] || patient.chiefComplaint || '主诉待补充')

const statusTagType = status => ({ 待就诊: 'warning', 就诊中: 'primary', 已就诊: 'success', 已取消: 'danger' }[status] || 'info')

async function loadData() {
  loading.value = true
  errorMessage.value = ''
  try {
    let detail
    try {
      detail = await getRegistrationDetail(regId.value, { quiet: true })
    } catch {
      detail = null
    }
    registration.value = detail?.data ? normalizeRegistration(detail.data) : null
    if (!registration.value && isLocalSampleDataEnabled) registration.value = getSampleRegistration(regId.value)
    if (!registration.value) throw new Error('挂号记录不存在或暂时无法查看')

    isSampleData.value = Boolean(registration.value.sampleData)
    if (isSampleData.value) {
      record.value = getSampleMedicalRecord(regId.value)
    } else {
      try {
        const medicalRecord = await getMedicalRecordByReg(regId.value, { quiet: true })
        record.value = medicalRecord.data || null
      } catch {
        record.value = null
      }
    }
  } catch (error) {
    errorMessage.value = error.message || '患者信息加载失败，请重试。'
  } finally {
    loading.value = false
  }
}

function openConsultation() {
  router.push({ name: 'Consultation', params: { regId: regId.value } })
}

async function loadQueueAndPatient() {
  await regStore.loadTodayRegistrations({ background: true }).catch(() => {})
  if (!regStore.registrations.length && isLocalSampleDataEnabled) queueFallback.value = getSampleTodayRegistrations()
  activeSummaryTab.value = 'basic'
  await loadData()
}

onMounted(loadQueueAndPatient)
watch(() => route.params.regId, loadQueueAndPatient)

function openPatient(id) {
  router.push({ name: 'PatientSummary', params: { regId: id } })
}
</script>

<style scoped>
.patient-summary-page { max-width: 1380px; margin: 0 auto; color: var(--yn-ink); }
.patient-heading { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; padding-block: 12px 10px; }
.patient-heading > div > span { color: var(--yn-teal-text); font-size: 14px; }
.patient-heading h1 { margin: 6px 0 8px; font-size: 30px; font-weight: 400; }
.patient-heading p { margin: 0; color: var(--yn-muted); font-size: 16px; }
.summary-alert { margin: 18px 0; }
.reception-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 14px; margin-top: 8px; align-items: start; }
.reception-detail { min-width: 0; }
.selected-patient-bar { display: flex; align-items: center; gap: 12px; min-height: 70px; margin-bottom: 16px; padding: 12px 16px; border: 1px solid var(--yn-line); background: var(--yn-paper); }
.selected-patient-bar .queue-initial { flex: 0 0 40px; width: 40px; height: 40px; font-size: 18px; }
.selected-patient-bar > div:nth-child(2) { min-width: 0; flex: 1; }
.selected-patient-bar strong, .selected-patient-bar span { display: block; }
.selected-patient-bar strong { font-size: 19px; font-weight: 600; }
.selected-patient-bar span { margin-top: 4px; color: var(--yn-muted); font-size: 13px; }
.selected-patient-bar .current-patient-label { margin: 0 0 2px; color: var(--yn-teal-text); font-size: 12px; }
.reception-queue { overflow: hidden; border: 1px solid var(--yn-line); background: var(--yn-paper); }
.reception-queue > header { display: flex; align-items: center; justify-content: space-between; gap: 20px; min-height: 62px; padding: 10px 18px; border-bottom: 1px solid var(--yn-line); }
.queue-title { display: flex; align-items: center; gap: 9px; }
.reception-queue > header h2 { margin: 0; font-size: 19px; font-weight: 500; }
.reception-queue > header small { color: var(--yn-muted); font-size: 13px; }
.reception-queue .heading-mark { width: 4px; height: 21px; background: var(--yn-teal-text); }
.queue-search { width: min(340px, 48%); }
.queue-search :deep(.el-input__wrapper) { min-height: 40px; border-radius: 2px; box-shadow: inset 0 0 0 1px var(--yn-teal-border); }
.queue-list { display: flex; gap: 0; overflow-x: auto; }
.queue-item { display: flex; flex: 0 0 min(320px, 34%); align-items: flex-start; gap: 10px; min-width: 240px; padding: 14px 16px; border: 0; border-right: 1px solid var(--yn-line); background: #fff; color: var(--yn-ink); text-align: left; cursor: pointer; }
.queue-item:last-of-type { border-right: 0; }
.queue-item:hover { background: #f8faf8; }
.queue-item.active { box-shadow: inset 4px 0 var(--yn-teal-mark); background: #edf4ef; }
.queue-initial { display: grid; flex: 0 0 32px; place-items: center; width: 32px; height: 32px; background: #e9f3eb; color: var(--yn-teal-ink); font-weight: 600; }
.queue-item strong, .queue-item small, .queue-item em { display: block; }
.queue-item strong { font-size: 15px; font-weight: 600; }
.queue-item small { margin-top: 3px; color: var(--yn-muted); font-size: 12px; }
.queue-item em { margin-top: 5px; color: var(--yn-muted); font-size: 12px; font-style: normal; line-height: 1.4; }
.queue-empty { padding: 28px 12px; color: var(--yn-muted); text-align: center; font-size: 14px; }
.summary-tabs { margin-top: 18px; }
.summary-tabs :deep(.el-tabs__header) { margin-bottom: 0; border-bottom: 1px solid var(--yn-line); }
.summary-tabs :deep(.el-tabs__item) { height: 52px; color: var(--yn-muted); font-size: 16px; }
.summary-tabs :deep(.el-tabs__item.is-active) { color: var(--yn-teal-ink); }
.summary-tabs :deep(.el-tabs__active-bar) { height: 3px; background: var(--yn-teal-text); }
.summary-tabs :deep(.el-tabs__content) { padding-top: 18px; }
.summary-card { padding: 24px 28px; border: 1px solid var(--yn-line); border-top: 4px solid var(--yn-teal-ink); background: var(--yn-paper); }
.patient-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 30px; margin: 0; }
.patient-fields div { display: grid; grid-template-columns: 92px 1fr; gap: 10px; padding: 16px 0; border-bottom: 1px solid var(--yn-line); }
.patient-fields dt { color: var(--yn-muted); }
.patient-fields dd { margin: 0; color: var(--yn-ink); font-weight: 500; }
.patient-fields dd.warning { color: #b65d35; }
.complaint-content { min-height: 125px; padding: 25px 0 15px; }
.complaint-content p, .history-block p { margin: 0; color: var(--yn-ink); font-size: 17px; line-height: 1.75; }
.empty-copy { color: var(--yn-muted) !important; }
.history-block { padding: 16px 0; border-top: 1px solid var(--yn-line); }
.history-block strong { display: block; margin-bottom: 6px; color: var(--yn-teal-ink); font-size: 16px; }
@media (max-width: 820px) {
  .patient-heading { align-items: flex-start; flex-direction: column; }
  .patient-heading .el-button { margin-top: 0; }
  .reception-queue > header { align-items: stretch; flex-direction: column; gap: 10px; }
  .queue-search { width: 100%; }
  .queue-item { flex-basis: 260px; }
  .selected-patient-bar { flex-wrap: wrap; }
  .selected-patient-bar > div:nth-child(2) { flex-basis: calc(100% - 64px); }
  .summary-card { padding: 20px; }
}
@media (max-width: 520px) { .patient-fields { grid-template-columns: 1fr; } .patient-heading h1 { font-size: 26px; } }
</style>
