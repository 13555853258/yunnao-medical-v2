import { onUnmounted, ref, type Ref } from 'vue'
import { canCheckIn, getGatewayBooking, newBookingRequestId, updateGatewayBooking } from '@/api/gateway-triage'
import { appointmentDetailUrl, examJourneyUrl, getAppointmentQueue, type VisitAppointment } from '@/api/patient-visit-guidance'
import { outpatientCheckInWindow } from '@/utils/check-in-hours'
import { PATIENT_TOKEN_KEY } from '@/utils/patient-api-config'
import { showError } from '@/utils/request'

export function useHomeCheckIn(appointment: Ref<VisitAppointment | undefined>) {
  const checkingIn = ref(false)
  let active = true
  let pending: { token: string; appointmentId: string; requestId: string } | undefined
  onUnmounted(() => { active = false })

  async function checkInAndNavigate() {
    const item = appointment.value
    const token = String(uni.getStorageSync(PATIENT_TOKEN_KEY) || '')
    if (!item || !token || checkingIn.value) return
    const appointmentId = item.appointment_id
    const current = () => active && uni.getStorageSync(PATIENT_TOKEN_KEY) === token
      && appointment.value?.appointment_id === appointmentId
    const window = outpatientCheckInWindow(item.date, item.time_slot, undefined, appointmentId)
    if (!window.allowed) {
      showError(new Error(window.message))
      return
    }
    checkingIn.value = true
    let checkedIn = false
    const openDetails = () => uni.navigateTo({ url: appointmentDetailUrl(appointmentId) })
    try {
      const confirmed = await new Promise<boolean>(resolve => uni.showModal({
        title: '是否导航到诊室？',
        content: '请确认您已到院。确认后将为您报到并开始模拟导航。',
        confirmText: '确认导航',
        success: result => resolve(result.confirm),
        fail: () => resolve(false),
      }))
      if (!confirmed || !current()) return
      let booking = await getGatewayBooking(appointmentId)
      if (!current()) return
      if (booking.checkedInAtMs == null) {
        if (!canCheckIn(booking)) {
          const latestWindow = outpatientCheckInWindow(booking.registrationDate, booking.rawTimeSlot ?? booking.timeSlot, undefined, appointmentId)
          throw new Error(latestWindow.allowed ? '该预约当前不可报到，请刷新。' : latestWindow.message)
        }
        if (pending?.token !== token || pending.appointmentId !== appointmentId) {
          pending = { token, appointmentId, requestId: newBookingRequestId() }
        }
        try {
          booking = await updateGatewayBooking(appointmentId, 'check-in', pending.requestId)
        } catch (error) {
          if (!current()) return
          booking = await getGatewayBooking(appointmentId)
          if (booking.checkedInAtMs == null) throw error
        }
      }
      if (!current()) return
      if (booking.checkedInAtMs == null) throw new Error('报到尚未确认，请稍后重试。')
      checkedIn = true
      pending = undefined
      const queue = await getAppointmentQueue(appointmentId)
      if (!current()) return
      if (!queue.location_id) throw new Error('报到成功，暂未配置诊室导航，请查看候诊信息。')
      uni.navigateTo({
        url: `${examJourneyUrl(queue.location_id)}&appointmentId=${encodeURIComponent(appointmentId)}`,
        fail: () => {
          if (!current()) return
          showError(new Error('报到成功，暂时无法打开导航。'))
          openDetails()
        },
      })
    } catch (error) {
      if (!current()) return
      if (checkedIn) openDetails()
      showError(error)
    } finally {
      checkingIn.value = false
    }
  }

  return { checkingIn, checkInAndNavigate }
}
