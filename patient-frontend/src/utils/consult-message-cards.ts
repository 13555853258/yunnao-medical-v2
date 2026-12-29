import type { OnlinePrescription } from '@/api/gateway-prescriptions'
import { patientTranscript, type ConsultStep, type ExamAdvice, type GatewayRecordDetail } from '@/api/gateway-records'

export interface StructuredConsultCard {
  prescription?: OnlinePrescription
  examAdvice?: ExamAdvice
}

export interface ConsultTurn {
  from: string
  text: string
  images?: string[] | null
  card?: StructuredConsultCard
}

// The service stores the rendered reply in the transcript, but keeps only
// the latest structured exam advice. Never replace an unrelated doctor reply.
export function syncStepCard(
  turns: ConsultTurn[],
  step: Pick<ConsultStep, 'prescription' | 'exam_advice' | 'reply_text'>,
): ConsultTurn[] {
  const { prescription, exam_advice: examAdvice } = step
  if (!prescription && !examAdvice) return turns
  const next = turns.slice()

  function upsert(card: StructuredConsultCard, reply: string) {
    for (let i = next.length - 1; i >= 0; i--) {
      const turn = next[i]
      // A new exam request after a report starts another round, even
      // when the doctor requests exactly the same tests again.
      if (card.examAdvice && turn.from === '检查结果') break
      if (turn.from !== '接诊') continue
      const existing = card.prescription
        ? turn.card?.prescription?.prescription_id === card.prescription.prescription_id
        : !!turn.card?.examAdvice
      if (existing || (reply && turn.text === reply)) {
        next[i] = { ...turn, text: '', card }
        return
      }
    }
    next.push({ from: '接诊', text: '', card })
  }

  if (examAdvice) upsert({ examAdvice }, step.reply_text)
  if (prescription) upsert({ prescription }, step.reply_text)
  return next
}

export function buildConsultHistory(detail: GatewayRecordDetail): ConsultTurn[] {
  let turns: ConsultTurn[] = patientTranscript(detail).map(message => ({
    from: message.role === 'assistant' ? '接诊' : message.role === 'exam_upload' ? '检查结果' : '我',
    text: message.content,
    images: message.media_ids,
  }))

  const { exam_advice: exam, prescription } = detail
  if (exam) {
    // Match the service's exact reply before falling back to the upload boundary.
    const reply = [exam.preliminary_judgment, (exam.suggested_exams || []).join('、'), exam.advice].join('\n')
    let end = turns.length
    if (detail.final_state !== 'S_WAIT_EXAM') {
      for (let i = turns.length - 1; i >= 0; i--) {
        if (turns[i].from === '检查结果') {
          end = i
          break
        }
      }
    }
    turns = syncStepCard(turns.slice(0, end), { exam_advice: exam, reply_text: reply }).concat(turns.slice(end))
  }
  if (prescription) {
    const diagnosis = prescription.diagnosis || detail.diagnosis
    const advice = prescription.advice || detail.advice
    turns = syncStepCard(turns, {
      prescription: { ...prescription, diagnosis, advice, pay_status: detail.order_status || prescription.pay_status },
      reply_text: [diagnosis, advice].join('\n'),
    })
  }
  return turns
}
