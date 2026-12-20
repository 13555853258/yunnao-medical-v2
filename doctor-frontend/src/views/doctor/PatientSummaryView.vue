<template>
  <div class="patient-summary-page" v-loading="loading">
    <header class="business-page-heading">
      <h1>患者接诊</h1>
    </header>

    <el-alert v-if="errorMessage" type="error" :closable="false" class="summary-alert">
      {{ errorMessage }}
      <el-button link type="primary" @click="loadData">重试</el-button>
    </el-alert>

    <section class="reception-layout">
      <aside class="reception-queue" aria-label="候诊队列">
        <header>
          <div class="queue-title"><span class="heading-mark"></span><h2>候诊队列</h2><small>{{ queuePatients.length }} 位</small></div>
          <el-input v-model="queueKeyword" placeholder="搜索患者姓名或就诊卡号" clearable class="queue-search" />
        </header>
        <div class="queue-list">
          <button v-for="patient in queuePatients" :key="patient.id" type="button" :class="['queue-item', { active: patient.id === registration?.id }]" :aria-current="patient.id === registration?.id ? 'true' : undefined" @click="openPatient(patient.id)">
            <span><strong>{{ patient.patientName }}</strong><small>{{ patient.patientGender }} · {{ patient.patientAge }} 岁 · {{ patient.status }}</small><em>{{ queueComplaint(patient) }}</em></span>
          </button>
          <p v-if="queuePatients.length === 0" class="queue-empty">暂无匹配患者</p>
        </div>
      </aside>
      <div v-if="registration" class="reception-detail">
        <section class="selected-patient-bar">
          <div class="selected-patient-info"><small class="current-patient-label">当前患者</small><strong>{{ registration.patientName }}</strong><span>{{ registration.patientGender }} / {{ registration.patientAge }}岁 · {{ registration.departmentName }} · 预约 {{ registration.registrationDate }} {{ registration.timeSlot }}</span></div>
          <el-tag :type="statusTagType(registration.status)">{{ registration.status }}</el-tag>
          <el-button type="primary" size="small" :disabled="loading" @click="openConsultation">书写病历</el-button>
        </section>

        <el-tabs v-model="summaryTab" class="summary-tabs">
          <el-tab-pane label="患者基本信息" name="basic">
            <article class="summary-card">
              <dl class="patient-fields">
                <div><dt>患者姓名</dt><dd>{{ registration.patientName || '-' }}</dd></div>
                <div><dt>性别</dt><dd>{{ registration.patientGender || '-' }}</dd></div>
                <div><dt>年龄</dt><dd>{{ registration.patientAge ? `${registration.patientAge} 岁` : '-' }}</dd></div>
                <div><dt>联系电话</dt><dd>{{ registration.patientPhone || '-' }}</dd></div>
                <div><dt>就诊科室</dt><dd>{{ registration.departmentName || '-' }}</dd></div>
                <div><dt>预约日期</dt><dd>{{ registration.registrationDate || '-' }} {{ registration.timeSlot || '' }}</dd></div>
                <div><dt>预约编号</dt><dd>YN{{ String(registration.id).padStart(6, '0') }}</dd></div>
                <div><dt>过敏史</dt><dd :class="{ warning: hasAllergy }">{{ registration.patientAllergyHistory || '未记录' }}</dd></div>
              </dl>
            </article>
          </el-tab-pane>
          <el-tab-pane label="主诉与病史" name="history">
            <article class="summary-card">
              <dl class="summary-history">
                <div><dt>主诉</dt><dd>{{ record?.chiefComplaint || registration.chiefComplaint || '未记录' }}</dd></div>
                <div><dt>现病史</dt><dd>{{ record?.presentIllness || '未记录' }}</dd></div>
                <div><dt>既往史</dt><dd>{{ record?.pastHistory || '未记录' }}</dd></div>
                <div><dt>家族史</dt><dd>{{ record?.familyHistory || '未记录' }}</dd></div>
                <div><dt>生命体征与体格检查</dt><dd>{{ record?.physicalExamination || '未记录' }}</dd></div>
                <div><dt>既往就诊 / 检查摘要</dt><dd>{{ record?.priorSummary || '未记录' }}</dd></div>
              </dl>
            </article>
          </el-tab-pane>
        </el-tabs>
      </div>
      <p v-else-if="!loading && !errorMessage" class="summary-empty">{{ queuePatients.length ? '请从候诊队列选择患者' : '暂无今日接诊患者' }}</p>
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
const summaryTab = ref('basic')
const registration = ref(null)
const record = ref(null)
const loading = ref(false)
const errorMessage = ref('')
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

let detailRequest = 0

async function loadData() {
  const requestId = ++detailRequest
  const id = regId.value
  loading.value = Boolean(id)
  errorMessage.value = ''
  registration.value = null
  record.value = null
  summaryTab.value = 'basic'
  if (!id) return

  try {
    const detail = await getRegistrationDetail(id, { quiet: true }).catch(() => null)
    if (requestId !== detailRequest) return
    registration.value = detail?.data ? normalizeRegistration(detail.data) : null
    if (!registration.value && isLocalSampleDataEnabled) registration.value = getSampleRegistration(id)
    if (!registration.value) throw new Error('挂号记录不存在或暂时无法查看')

    const medicalRecord = registration.value.sampleData
      ? getSampleMedicalRecord(id)
      : (await getMedicalRecordByReg(id, { quiet: true }).catch(() => null))?.data
    if (requestId === detailRequest) record.value = medicalRecord || null
  } catch (error) {
    if (requestId === detailRequest) errorMessage.value = error.message || '患者信息加载失败，请重试。'
  } finally {
    if (requestId === detailRequest) loading.value = false
  }
}

function openConsultation() {
  router.push({ name: 'Consultation', params: { regId: registration.value.id } })
}

async function loadQueue() {
  await regStore.loadTodayRegistrations({ background: true }).catch(() => {})
  if (!regStore.registrations.length && isLocalSampleDataEnabled) queueFallback.value = getSampleTodayRegistrations()
}

onMounted(loadQueue)
watch(regId, loadData, { immediate: true })

function openPatient(id) {
  router.push({ name: 'PatientSummary', params: { regId: id } })
}
</script>

<style scoped>
.patient-summary-page { max-width: 1380px; margin: 0 auto; color: var(--yn-ink); }
.summary-alert { margin: 18px 0; }

.reception-layout { display: grid; grid-template-columns: minmax(230px, 310px) minmax(0, 1fr); align-items: start; gap: 12px; }
.reception-detail { min-width: 0; }
.reception-queue { min-width: 0; border: 1px solid var(--yn-line); background: white; }
.queue-title { display: flex; align-items: center; gap: 9px; padding: 8px 12px; border-bottom: 1px solid var(--yn-line); background: var(--yn-teal-light); }
.queue-title h2 { font-size: 16px; }
.queue-title small, .current-patient-label { color: var(--yn-muted); }
.queue-title small { margin-left: auto; }
.heading-mark { width: 3px; height: 17px; background: var(--yn-accent); }
.queue-search { padding: 8px; }
.queue-list { max-height: 550px; overflow-y: auto; }
.queue-item { width: 100%; display: flex; align-items: start; padding: 10px 12px; text-align: left; background: white; border: 0; border-bottom: 1px solid var(--yn-line); color: var(--yn-ink); cursor: pointer; }
.queue-item:hover, .queue-item.active { background: var(--yn-teal-light); }
.queue-item.active { box-shadow: inset 3px 0 var(--yn-accent); }
.queue-item :is(small, em) { display: block; margin-top: 3px; color: var(--yn-muted); font-style: normal; }
.queue-empty { padding: 12px; color: var(--yn-muted); }
.selected-patient-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  min-height: 92px;
  padding: 16px;
  border: 1px solid var(--yn-line);
  background: var(--yn-paper);
}
.selected-patient-info { flex: 1 1 240px; min-width: 0; }
.selected-patient-info > * { display: block; }
.selected-patient-bar .current-patient-label { color: var(--yn-teal-text); font-size: 12px; }
.selected-patient-bar strong { margin: 3px 0; font-size: 18px; line-height: 1.25; }
.selected-patient-info > span { color: var(--yn-muted); font-size: 13px; }
.summary-tabs { margin-top: 20px; }
.summary-tabs :deep(.el-tabs__header) { margin-bottom: 18px; }
.summary-tabs :deep(.el-tabs__item) { height: 50px; color: var(--yn-muted); font-weight: 400; }
.summary-tabs :deep(.el-tabs__item.is-active) { color: var(--yn-teal-ink); }
.summary-tabs :deep(.el-tabs__active-bar) { height: 3px; }
.summary-card { padding: 24px 28px; border: 1px solid var(--yn-line); border-top: 4px solid var(--yn-teal-ink); background: var(--yn-paper); }
.patient-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: 30px; }
.patient-fields > div { display: grid; grid-template-columns: 90px minmax(0, 1fr); align-items: center; gap: 12px; min-height: 54px; padding: 11px 0; border-bottom: 1px solid var(--yn-line); }
.patient-fields dt { color: var(--yn-muted); }
.summary-history dt { color: var(--yn-teal-ink); font-size: 16px; font-weight: 700; }
.patient-fields dd, .summary-history dd { min-width: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.summary-history > div { display: grid; gap: 7px; padding: 12px 0; border-bottom: 1px solid var(--yn-line); }
.summary-empty { padding: 16px; border: 1px solid var(--yn-line); color: var(--yn-muted); }
.warning { color: #a1362e; font-weight: 650; }
@media (max-width: 1000px) { .patient-fields { grid-template-columns: minmax(0, 1fr); } .summary-card { padding: 16px; } }
@media (max-width: 650px) { .reception-layout { grid-template-columns: 1fr; } .queue-list { max-height: 240px; } }
</style>
