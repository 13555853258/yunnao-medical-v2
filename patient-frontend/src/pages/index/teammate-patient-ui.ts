import { computed, ref } from 'vue'
import { onShow } from '@dcloudio/uni-app'
import {
  confirmTriageAppointment,
  createRegistration,
  getDepartments,
  getDoctorDetail,
  getDoctorSchedule,
  getDoctors,
  sendTriageMessage,
  triageDisplayText,
} from '@/api/patient'
import type { ScheduleAvailability, TriageReply, TriageSlot } from '@/api/patient'
import type { Department, Doctor, Registration } from '@/types/api'
import { USE_UNIFIED_GATEWAY } from '@/utils/patient-api-config'
import { API_BASE_URL, showError } from '@/utils/request'
import { useAuthStore } from '@/stores/auth'
import { doctorAvatarUrl } from '@/utils/doctor-avatar'
import { DEMO_REGISTRATION_FEE_CNY } from '@/api/gateway-doctors'
import {
  listGatewayTriageFeedbackCandidates, saveGatewayTriageFeedback,
} from '@/api/gateway-triage'
import type { TriageFeedbackCandidate } from '@/api/gateway-triage'

interface TeammateDoctor extends Doctor {
  hospital: string
  dept: string
  intro: string
  fee?: number
  triageSlotId?: number
  triageDate?: string
  triageTimeSlot?: '上午' | '下午'
  triageSlots?: TriageSlot[]
}

interface DepartmentGroup {
  id: number
  name: string
  doctors: TeammateDoctor[]
}

interface ScheduleAvailabilityWithTriage extends ScheduleAvailability {
  triageSlotId?: number
}

interface TeammateSlot extends ScheduleAvailabilityWithTriage {
  period: '上午' | '下午'
  left: number
}

const quickServices = [
  { name: '检查导航', desc: '检查进度与排队导航', tone: 'mint', icon: '/static/icons/portal/route.svg' },
  { name: '预约挂号', desc: '选择医生与时段', tone: 'blue', icon: '/static/teammate/icons/line-icon-005.svg', aliases: ['门诊排班'] },
  { name: '就诊报到', desc: '到院快速签到', tone: 'orange', icon: '/static/teammate/icons/line-icon-006.svg' },
  { name: '我的处方', desc: '查看处方与用药', tone: 'purple', icon: '/static/icons/portal/prescription.svg' },
  { name: '报告查询', desc: USE_UNIFIED_GATEWAY ? '查看检查结果' : '检验检查结果', tone: 'cyan', icon: '/static/teammate/icons/line-icon-008.svg', aliases: ['检查报告'] },
  { name: '预约记录', desc: '查看预约详情', tone: 'pink', icon: '/static/teammate/icons/line-icon-009.svg', aliases: ['挂号记录'] },
  { name: '危急值提醒', desc: '查看检验预警', tone: 'danger', icon: '/static/icons/portal/alert.svg' },
  ...(USE_UNIFIED_GATEWAY ? [{ name: '门诊缴费', desc: '药费与检查费订单', tone: 'purple', icon: '/static/teammate/icons/line-icon-007.svg', aliases: ['缴费取药', '自助缴费', '检查缴费', '取药', '支付', '退款'] }] : []),
  { name: '就医帮助', desc: '查看常见就医流程', tone: 'mint', icon: '/static/icons/portal/help.svg', aliases: USE_UNIFIED_GATEWAY ? [] : ['自助缴费', '取药'] },
  { name: '智能随访', desc: '查看随访计划', tone: 'cyan', icon: '/static/icons/portal/followup.svg', aliases: ['AI智能随访'] },
  { name: '用药助手', desc: '查药品资料并咨询用药问题', tone: 'purple', icon: '/static/icons/portal/medicine.svg', aliases: ['药品识别', '用药问答'] },
  { name: '院内导航', desc: '查找科室和路线', tone: 'mint', icon: '/static/icons/portal/compass.svg' },
]

const searchableServices = [
  ...quickServices,
  ...(USE_UNIFIED_GATEWAY ? [{ name: '就医动态', desc: '就诊进度与提醒', aliases: ['通知', '历史'] }] : []),
  ...(USE_UNIFIED_GATEWAY ? [{ name: '预存钱包', desc: '查看余额与收支明细', aliases: ['充值', '提现'] }] : []),
  { name: '在线就诊', desc: '在线咨询医生' },
  { name: 'AI 导诊', desc: '根据症状了解就诊方向', aliases: ['智能分诊'] },
  { name: 'AI 健康顾问', desc: '咨询就医流程和健康常识' },
  { name: '电子病历', desc: '查看既往就诊记录', aliases: ['健康档案'] },
  { name: '个人中心', desc: '管理个人资料与健康档案', aliases: ['我的'] },
]

const featureRoutes: Partial<Record<string, string>> = {
  '检查导航': '/pages/exam-journey/index?mode=exam',
  '院内导航': '/pages/exam-journey/index?mode=normal',
  '预约记录': '/pages/registrations/list',
  '就诊报到': USE_UNIFIED_GATEWAY ? '/pages/registrations/list?checkIn=1' : '/pages/registrations/list',
  '报告查询': '/pages/reports/list',
  '我的处方': '/pages/prescriptions/list',
  '门诊缴费': USE_UNIFIED_GATEWAY ? '/pages/billing/orders' : undefined,
  '就医动态': USE_UNIFIED_GATEWAY ? '/pages/timeline/index' : undefined,
  '预存钱包': USE_UNIFIED_GATEWAY ? '/pages/billing/wallet' : undefined,
  '危急值提醒': '/pages/ai/critical',
  '就医帮助': '/pages/ai/service',
  '电子病历': '/pages/medical-records/list',
  '个人中心': '/pages/profile/index',
  'AI 健康顾问': '/pages/ai/chat',
  '智能随访': '/pages/ai/followup',
  '用药助手': '/pages/medication-assistant/index',
  '在线就诊': USE_UNIFIED_GATEWAY ? '/pages/consult/index' : undefined,
}

const categoryRules = [
  { name: '内科', pattern: /内科|心内|消化|呼吸|肾内|内分泌|风湿|血液|感染|神经内/ },
  { name: '外科', pattern: /外科|普外|骨科|泌尿|神经外|胸外|肛肠|乳腺|烧伤|整形|麻醉|疼痛/ },
  { name: '神经科', pattern: /神经/ },
  { name: '妇产科', pattern: /妇|产科/ },
  { name: '儿科', pattern: /儿科|儿童/ },
  { name: '眼科', pattern: /眼科|视光/ },
  { name: '耳鼻喉科', pattern: /耳鼻喉|耳科|鼻科|咽喉/ },
  { name: '皮肤科', pattern: /皮肤/ },
  { name: '口腔科', pattern: /口腔|牙科/ },
  { name: '中医与康复', pattern: /中医|针灸|推拿|康复/ },
]

function categoryFor(name: string) {
  return categoryRules.find(category => category.pattern.test(name))?.name || '其他'
}

function formatDate(value: string) {
  return value.slice(5).replace('-', '/')
}

function formatWeek(value: string, index: number) {
  if (index === 0) return '今日'
  const weekday = new Date(value + 'T00:00:00').getDay()
  return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][weekday]
}

function doctorCard(doctor: Doctor, departmentName: string): TeammateDoctor {
  const avatar = doctor.avatar
  return {
    ...doctor,
    avatar: doctorAvatarUrl(doctor.id, avatar, API_BASE_URL),
    fee: doctor.fee ?? DEMO_REGISTRATION_FEE_CNY,
    hospital: '云脑医疗，' + departmentName,
    dept: departmentName,
    intro: doctor.introduction || doctor.specialty || '门诊医生',
  }
}

function mapTriageDoctor(
  slot: TriageSlot,
  departmentName: string,
  doctor?: Doctor,
  slots: TriageSlot[] = [slot],
): TeammateDoctor {
  const avatar = doctor?.avatar || ''
  return {
    ...doctor,
    id: slot.doctorId,
    name: slot.doctorName,
    avatar: doctorAvatarUrl(slot.doctorId, avatar, API_BASE_URL),
    title: slot.title || doctor?.title || '',
    fee: doctor?.fee ?? DEMO_REGISTRATION_FEE_CNY,
    departmentName: doctor?.departmentName || departmentName,
    specialty: doctor?.specialty || '',
    introduction: doctor?.introduction || '',
    hospital: '云脑医疗，' + departmentName,
    dept: departmentName,
    intro: doctor?.introduction || doctor?.specialty || '',
    triageSlotId: slot.slotId,
    triageDate: slot.date,
    triageTimeSlot: slot.timeSlot === '下午' ? '下午' : '上午',
    triageSlots: slots,
  }
}

export function useTeammatePatientUi() {
  const auth = useAuthStore()
  const view = ref('home')
  const homeSearchText = ref('')
  const searchText = ref('')
  const toast = ref('')
  const selectedCategory = ref('外科')
  const expandedDepartment = ref('')
  const departmentGroups = ref<Record<string, DepartmentGroup[]>>({})
  const loading = ref(true)
  const selectedDoctor = ref<TeammateDoctor>()
  const selectedDate = ref(0)
  const selectedTime = ref('全部时段')
  const scheduleDates = ref<string[]>([])
  const scheduleAvailability = ref<ScheduleAvailabilityWithTriage[]>([])
  const selectedSlot = ref<ScheduleAvailabilityWithTriage>()
  const showBookingConfirm = ref(false)
  const bookingDone = ref(false)
  const bookingSubmitting = ref(false)
  const bookingRecord = ref<Registration>()
  const feedbackCandidates = ref<TriageFeedbackCandidate[]>([])
  const feedbackChoice = ref<boolean | null>(null)
  const feedbackReason = ref('')
  const feedbackBusy = ref(false)
  const feedbackError = ref('')
  const feedbackExpanded = ref(false)
  const symptomText = ref('')
  const aiStep = ref('input')
  const aiBusy = ref(false)
  const aiError = ref('')
  const aiMessages = ref<{ role: 'patient' | 'agent'; text: string }[]>([])
  const aiReply = ref<TriageReply>()
  const aiResult = ref<{ dept: string; doctors: TeammateDoctor[] }>({
    dept: '',
    doctors: [],
  })
  const toastTimer = ref<ReturnType<typeof setTimeout>>()

  const categories = computed(() => Object.keys(departmentGroups.value))
  const homeServiceResults = computed(() => {
    const keyword = homeSearchText.value.trim().toLowerCase()
    if (!keyword) return []
    return searchableServices.filter(service =>
      [service.name, service.desc, ...(service.aliases || [])].some(text => text.toLowerCase().includes(keyword)),
    )
  })
  const visibleDepartments = computed(() => {
    const value = searchText.value.trim().toLowerCase()
    return (departmentGroups.value[selectedCategory.value] || []).filter(group => {
      if (!value) return true
      return group.name.toLowerCase().includes(value) || group.doctors.some(doctor => doctor.name.toLowerCase().includes(value))
    })
  })
  const dateOptions = computed(() => scheduleDates.value.map((full, index) => ({
    full,
    date: formatDate(full),
    week: formatWeek(full, index),
  })))
  const doctorSlots = computed(() => {
    const date = scheduleDates.value[selectedDate.value]
    return scheduleAvailability.value
      .filter(slot => slot.date === date)
      .map(slot => ({ ...slot, period: slot.timeSlot, left: slot.remaining }))
  })
  const filteredSlots = computed(() => doctorSlots.value.filter(slot =>
    selectedTime.value === '全部时段' || slot.period === selectedTime.value
  ))
  const aiScrollAnchor = computed(() => `ai-chat-tail-${aiStep.value}-${aiMessages.value.length}`)
  const aiSymptomSummary = computed(() => aiMessages.value
    .filter(message => message.role === 'patient')
    .map(message => message.text)
    .join('；'))

  function showToast(message: string) {
    toast.value = message
    if (toastTimer.value) clearTimeout(toastTimer.value)
    toastTimer.value = setTimeout(() => { toast.value = '' }, 1800)
  }

  async function loadPostVisitFeedback() {
    if (!USE_UNIFIED_GATEWAY || !auth.isLoggedIn()) {
      feedbackCandidates.value = []
      return
    }
    try {
      feedbackCandidates.value = await listGatewayTriageFeedbackCandidates()
      if (!feedbackCandidates.value.length) {
        feedbackChoice.value = null
        feedbackReason.value = ''
        feedbackError.value = ''
        feedbackExpanded.value = false
      }
    } catch {
      // The home page remains usable when the optional feedback list is unavailable.
    }
  }

  async function submitPostVisitFeedback() {
    const candidate = feedbackCandidates.value[0]
    if (!candidate || feedbackChoice.value === null || feedbackBusy.value) return
    feedbackBusy.value = true
    feedbackError.value = ''
    try {
      await saveGatewayTriageFeedback(candidate.recommendationId, feedbackChoice.value, feedbackReason.value.trim())
      feedbackCandidates.value = feedbackCandidates.value.filter(item => item.recommendationId !== candidate.recommendationId)
      feedbackChoice.value = null
      feedbackReason.value = ''
      showToast('感谢你的反馈')
    } catch (error) {
      feedbackError.value = error instanceof Error ? error.message : '反馈提交失败，请重试。'
    } finally {
      feedbackBusy.value = false
    }
  }

  function openPostVisitFeedback() {
    if (!feedbackCandidates.value.length) {
      showToast('完成就诊后才可以提交反馈')
      return
    }
    feedbackExpanded.value = !feedbackExpanded.value
  }

  async function loadDepartments() {
    loading.value = true
    try {
      const departments: Department[] = await getDepartments()
      const grouped: Record<string, DepartmentGroup[]> = {}
      for (const department of departments) {
        const category = categoryFor(department.name)
        if (!grouped[category]) grouped[category] = []
        grouped[category].push({ id: department.id, name: department.name, doctors: [] })
      }
      departmentGroups.value = grouped
      if (!grouped[selectedCategory.value]) selectedCategory.value = Object.keys(grouped)[0] || '其他'
    } catch (error) {
      showError(error)
    } finally {
      loading.value = false
    }
  }

  async function loadDoctors(group: DepartmentGroup) {
    if (group.doctors.length) return
    try {
      const doctors = await getDoctors(group.id)
      const categoryGroups = departmentGroups.value[selectedCategory.value] || []
      const index = categoryGroups.findIndex(item => item.id === group.id)
      if (index >= 0) {
        categoryGroups[index] = {
          ...categoryGroups[index],
          doctors: doctors.map(doctor => doctorCard(doctor, group.name)),
        }
        departmentGroups.value = { ...departmentGroups.value, [selectedCategory.value]: [...categoryGroups] }
      }
    } catch (error) {
      showError(error)
    }
  }

  function toggleDepartment(group: DepartmentGroup) {
    expandedDepartment.value = expandedDepartment.value === group.name ? '' : group.name
    if (expandedDepartment.value) void loadDoctors(group)
  }

  function selectCategory(category: string) {
    selectedCategory.value = category
    const firstGroup = departmentGroups.value[category]?.[0]
    expandedDepartment.value = firstGroup?.name || ''
    if (firstGroup) void loadDoctors(firstGroup)
  }

  function goDepartments() {
    if (USE_UNIFIED_GATEWAY) {
      if (!requiresLogin('登录后可查询科室和医生。')) uni.navigateTo({ url: '/pages/departments/list' })
      return
    }

    view.value = 'departments'
    searchText.value = ''
    const preferred = categories.value.includes('外科') ? '外科' : categories.value[0]
    selectedCategory.value = preferred || '外科'
    const firstGroup = departmentGroups.value[selectedCategory.value]?.[0]
    expandedDepartment.value = firstGroup?.name || ''
    if (firstGroup) void loadDoctors(firstGroup)
  }

  async function loadDoctorSchedule(doctor: TeammateDoctor, preferredDate?: string) {
    const schedule = await getDoctorSchedule(doctor.id)
    scheduleDates.value = schedule.dates || []
    scheduleAvailability.value = schedule.availability || []
    const dateIndex = preferredDate ? scheduleDates.value.indexOf(preferredDate) : -1
    selectedDate.value = dateIndex >= 0 ? dateIndex : 0
  }

  async function openDoctor(doctor: TeammateDoctor) {
    selectedDoctor.value = doctor
    selectedTime.value = '全部时段'
    selectedSlot.value = undefined
    view.value = 'doctor'
    try {
      const [details, schedule] = await Promise.all([
        getDoctorDetail(doctor.id),
        getDoctorSchedule(doctor.id),
      ])
      selectedDoctor.value = { ...doctor, ...doctorCard(details, details.departmentName || doctor.dept) }
      scheduleDates.value = schedule.dates || []
      scheduleAvailability.value = schedule.availability || []
      selectedDate.value = 0
    } catch (error) {
      showError(error)
    }
  }

  function dateStatus(index: number) {
    const date = scheduleDates.value[index]
    const daySlots = scheduleAvailability.value.filter(slot => slot.date === date)
    if (!daySlots.length) return '无号'
    return daySlots.some(slot => slot.remaining > 0) ? '有号' : '约满'
  }

  function openBookingConfirmation(slot: TeammateSlot) {
    if (slot.left <= 0) return
    selectedSlot.value = slot
    showBookingConfirm.value = true
  }

  function requiresLogin(message = '登录后才能提交预约。') {
    if (auth.isLoggedIn()) return false
    uni.showModal({
      title: '请先登录',
      content: message,
      confirmText: '去登录',
      success: result => { if (result.confirm) uni.navigateTo({ url: '/pages/auth/index' }) },
    })
    return true
  }

  async function confirmBooking() {
    if (bookingSubmitting.value || !selectedDoctor.value || !selectedSlot.value) return
    if (requiresLogin()) return
    bookingSubmitting.value = true
    try {
      if (selectedSlot.value.triageSlotId && aiReply.value?.sessionId) {
        const result = await confirmTriageAppointment(aiReply.value.sessionId, selectedSlot.value.triageSlotId)
        if (!result.booking) throw new Error(result.text || '未收到预约结果，请重试')
        bookingRecord.value = {
          id: result.booking.id,
          doctorId: selectedDoctor.value.id,
          doctorName: result.booking.doctorName,
          patientId: auth.patient?.id || 0,
          patientName: auth.patient?.name || '',
          departmentId: aiReply.value.department?.id || 0,
          departmentName: aiReply.value.department?.name || selectedDoctor.value.dept,
          registrationDate: result.booking.date,
          timeSlot: result.booking.timeSlot === '下午' ? '下午' : '上午',
          status: '待就诊',
          createTime: new Date().toISOString(),
        }
      } else {
        bookingRecord.value = await createRegistration({
          doctorId: selectedDoctor.value.id,
          registrationDate: selectedSlot.value.date,
          timeSlot: selectedSlot.value.timeSlot,
        })
      }
      showBookingConfirm.value = false
      bookingDone.value = true
    } catch (error) {
      showError(error)
    } finally {
      bookingSubmitting.value = false
    }
  }

  function viewBookingRecord() {
    bookingDone.value = false
    if (bookingRecord.value?.id) {
      uni.navigateTo({ url: `/pages/registrations/detail?id=${bookingRecord.value.id}` })
      return
    }
    uni.navigateTo({ url: '/pages/registrations/list' })
  }

  function backFromAi() {
    if (aiStep.value === 'result') {
      aiStep.value = 'input'
      return
    }
    view.value = 'home'
  }

  function startAiPage() {
    if (USE_UNIFIED_GATEWAY) {
      if (!requiresLogin('登录后才能使用 AI 导诊。')) uni.navigateTo({ url: '/pages/triage/index' })
      return
    }
    symptomText.value = ''
    aiStep.value = 'input'
    aiMessages.value = [{ role: 'agent', text: '你好。你哪里不舒服？可以说说症状和大概持续多久。' }]
    aiReply.value = undefined
    aiError.value = ''
    aiResult.value = { dept: '', doctors: [] }
    view.value = 'ai'
  }

  async function mapAvailableDoctors(slots: TriageSlot[], departmentId: number | undefined, departmentName: string) {
    const slotsByDoctor = new Map<number, TriageSlot[]>()
    for (const slot of slots) {
      const doctorSlots = slotsByDoctor.get(slot.doctorId) || []
      doctorSlots.push(slot)
      slotsByDoctor.set(slot.doctorId, doctorSlots)
    }

    let doctorProfiles = new Map<number, Doctor>()
    try {
      doctorProfiles = new Map((await getDoctors(departmentId)).map(doctor => [doctor.id, doctor]))
    } catch {
      // Slot data still supports booking when the doctor list request fails.
    }
    return [...slotsByDoctor.entries()].map(([doctorId, doctorSlots]) =>
      mapTriageDoctor(doctorSlots[0], departmentName, doctorProfiles.get(doctorId), doctorSlots),
    )
  }

  async function startAiGuide() {
    const symptom = symptomText.value.trim()
    if (!symptom || aiBusy.value) {
      if (!symptom) showToast('请先描述您的症状')
      return
    }
    if (requiresLogin('登录后才能使用 AI 导诊。')) return
    aiBusy.value = true
    aiError.value = ''
    try {
      const result = await sendTriageMessage(symptom, aiReply.value?.sessionId)
      aiMessages.value.push({ role: 'patient', text: symptom })
      aiMessages.value.push({ role: 'agent', text: triageDisplayText(result) })
      symptomText.value = ''
      aiReply.value = result
      if (result.state === 'BOOKED' && result.booking) {
        bookingRecord.value = {
          id: result.booking.id,
          doctorId: 0,
          doctorName: result.booking.doctorName,
          patientId: auth.patient?.id || 0,
          patientName: auth.patient?.name || '',
          departmentId: result.department?.id || 0,
          departmentName: result.department?.name || '',
          registrationDate: result.booking.date,
          timeSlot: result.booking.timeSlot === '下午' ? '下午' : '上午',
          status: '待就诊',
          createTime: new Date().toISOString(),
        }
        bookingDone.value = true
        return
      }
      const doctors = result.state === 'SELECT_SLOT'
        ? await mapAvailableDoctors(result.slots, result.department?.id, result.department?.name || '')
        : []
      aiResult.value = {
        dept: result.department?.name || '',
        doctors,
      }
      if (result.state !== 'ASKING') aiStep.value = 'result'
    } catch (error) {
      aiError.value = error instanceof Error ? error.message : '发送失败，请检查网络后重试。'
    } finally {
      aiBusy.value = false
    }
  }

  async function bookAiDoctor(doctor: TeammateDoctor) {
    selectedDoctor.value = doctor
    const doctorSlots = doctor.triageSlots || []
    const initialTriageSlot = doctorSlots.find(slot => slot.slotId === doctor.triageSlotId)
    if (!initialTriageSlot) {
      await openDoctor(doctor)
      return
    }
    scheduleDates.value = [...new Set(doctorSlots.map(slot => slot.date))]
    scheduleAvailability.value = doctorSlots.map(slot => ({
      date: slot.date,
      timeSlot: slot.timeSlot === '下午' ? '下午' : '上午',
      capacity: slot.remaining,
      remaining: slot.remaining,
      triageSlotId: slot.slotId,
    }))
    selectedDate.value = Math.max(0, scheduleDates.value.indexOf(initialTriageSlot.date))
    selectedTime.value = '全部时段'
    selectedSlot.value = scheduleAvailability.value.find(slot => slot.triageSlotId === initialTriageSlot.slotId)
    view.value = 'doctor'
  }

  function openFeature(name: string) {
    homeSearchText.value = ''
    if (name === '预约挂号' || name === '科室与医生') goDepartments()
    else if (name === 'AI 导诊') startAiPage()
    else {
      const url = featureRoutes[name]
      if (url) {
        if (USE_UNIFIED_GATEWAY && name !== '个人中心' && name !== '就医帮助' && requiresLogin('请先登录患者账号。')) return
        uni.navigateTo({ url })
      }
      else showToast(`「${name}」功能暂未接入`)
    }
  }

  function submitHomeSearch() {
    const keyword = homeSearchText.value.trim()
    if (!keyword) {
      goDepartments()
      return
    }
    const matches = homeServiceResults.value
    const exact = matches.find(service => service.name.toLowerCase() === keyword.toLowerCase())
    const service = exact || (matches.length === 1 ? matches[0] : undefined)
    if (service) {
      openFeature(service.name)
    } else if (!matches.length) {
      if (USE_UNIFIED_GATEWAY && requiresLogin('登录后可搜索医生。')) return
      uni.navigateTo({ url: `/pages/doctors/list?keyword=${encodeURIComponent(keyword)}` })
    }
  }

  function goHome() {
    homeSearchText.value = ''
    uni.pageScrollTo({ scrollTop: 0 })
  }

  function bookDoctor(doctor: TeammateDoctor) {
    void bookAiDoctor(doctor)
  }

  function back() {
    if (showBookingConfirm.value) {
      showBookingConfirm.value = false
      return
    }
    if (view.value === 'ai') {
      backFromAi()
      return
    }
    if (view.value === 'doctor') {
      view.value = 'departments'
      return
    }
    view.value = 'home'
  }

  onShow(() => {
    if (!USE_UNIFIED_GATEWAY) void loadDepartments()
    if (auth.isLoggedIn()) {
      void auth.loadProfile().catch(() => undefined)
      void loadPostVisitFeedback()
    }
  })

  return {
    view, homeSearchText, homeServiceResults, searchText, toast, selectedCategory, expandedDepartment,
    loading, selectedDoctor, selectedDate, selectedTime, selectedSlot, showBookingConfirm,
    bookingDone, bookingSubmitting, bookingRecord, feedbackCandidates, feedbackChoice, feedbackReason,
    feedbackBusy, feedbackError, feedbackExpanded, submitPostVisitFeedback, openPostVisitFeedback, loadPostVisitFeedback,
    symptomText, aiStep, aiBusy, aiError,
    aiMessages, aiReply, aiResult, aiSymptomSummary, aiScrollAnchor,
    categories, visibleDepartments, dateOptions, filteredSlots,
    coreCards: [
      { key: 'online', label: '专业医生在线服务', title: '在线就诊', desc: '在线咨询医生', link: '立即咨询', tone: 'mint' },
      { key: 'ai', label: '智能分诊与就医建议', title: 'AI 导诊', desc: '描述症状，获取就诊建议', link: '开始导诊', tone: 'peach' },
    ],
    quickServices,
    showToast, goDepartments, openFeature, openDoctor, startAiGuide, bookDoctor,
    toggleDepartment, selectCategory, dateStatus, openBookingConfirmation, confirmBooking,
    goHome, submitHomeSearch, back, startAiPage,
    viewBookingRecord,
  }
}

