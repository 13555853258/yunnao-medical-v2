import { gateway } from './online'

const root = '/ai-triage/doctor'
const encounterPath = (id) => root + '/encounters/' + encodeURIComponent(id) + '/exams'
const examPath = (id) => root + '/exam-orders/' + encodeURIComponent(id)
export const examLabels = {
  UNPAID: '待缴费',
  PAID: '待受理',
  ACCEPTED: '检验中',
  PERFORMED: '已采样',
  PUBLISHED: '待阅报告',
  REVIEWED: '已阅报告',
  CANCELLED: '已撤销',
}

export const catalog = () => gateway(root + '/exam-catalog')
export const orders = (id, offset = 0) => gateway(encounterPath(id) + '?limit=100&offset=' + offset)
export const inbox = (limit, offset) =>
  gateway(root + '/exam-orders?status=PUBLISHED&limit=' + limit + '&offset=' + offset)
export const requestExam = (id, data, requestId) =>
  gateway(encounterPath(id), { method: 'POST', data, requestId })
export const cancelExam = (id) => gateway(examPath(id) + '/cancel', { method: 'POST' })
export const reviewExam = (id) => gateway(examPath(id) + '/review', { method: 'POST' })
