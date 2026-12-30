import { watch, type Ref } from 'vue'
import { hasContent, type Report } from '@/pages/consult/useReports'

const prefix = 'yunnao:consult:draft:'
const maxAge = 30 * 60 * 1000

export interface HandoffDraft {
  complaint: string
  doctorId?: string | number
  selected: string[]
  changing: boolean
}

interface StoredDraft {
  text: string
  ai?: boolean
  doctorId?: string | number
  media?: string[]
  pending?: { key: string; id: string }
  handoff?: HandoffDraft
  reports?: Report[]
  active?: number
  open?: boolean
}

interface DraftFields {
  ai: Ref<boolean>
  selectedId: Ref<string | number | undefined>
  handoff: Ref<HandoffDraft | undefined>
  reports: Ref<Report[]>
  reportOpen: Ref<boolean>
  activeReport: Ref<number>
  media: Ref<string[]>
  pendingRequest: Ref<{ key: string; id: string } | undefined>
  sending: () => boolean
  state: () => string | undefined
}

export function clearConsultDrafts() {
  // #ifdef H5
  try {
    for (const key of Object.keys(sessionStorage)) {
      if (key.startsWith(prefix)) sessionStorage.removeItem(key)
    }
  } catch { /* Storage is optional. */ }
  // #endif
}

// Only an opaque entry ID belongs in history. Session storage is scoped to this tab.
export function useConsultDrafts(patient: () => string | undefined, session: () => string | undefined,
  complaint: Ref<string>, reply: Ref<string>, fields?: DraftFields) {
  let savedSession = ''
  let rememberSession = (_id: string) => {}
  let discardDraft = () => {}
  // #ifdef H5
  const history = window.history
  const position = history.state?.position
  const current = () => history.state?.position === position && window.location.hash.split('?')[0] === '#/pages/consult/index'
  const saved = history.state?.consultSessionId
  if (typeof saved === 'string' && /^SES_[A-Za-z0-9_-]+$/.test(saved)) savedSession = saved
  rememberSession = id => {
    if (!id || !current()) return
    try {
      history.replaceState({ ...history.state, consultSessionId: id }, '')
    } catch { /* A history restriction must not turn a successful POST into a retry. */ }
  }

  let key = ''
  discardDraft = () => {
    try {
      if (key) sessionStorage.removeItem(key)
    } catch { /* Optional storage. */ }
  }
  watch([patient, session], ([owner, id], _, onCleanup) => {
    key = ''
    if (!owner || id === undefined || !current()) return
    const field = id ? reply : complaint
    const storageKey = (entry: string) => prefix + JSON.stringify([owner, id, entry])
    const snapshot = (): StoredDraft => {
      if (!fields) return { text: field.value }
      const shared = { pending: fields.pendingRequest.value, media: fields.media.value }
      if (!id) return { ...shared, text: field.value, ai: fields.ai.value, doctorId: fields.selectedId.value }
      const exam = fields.state() === 'S_WAIT_EXAM'
      return {
        ...shared,
        text: fields.state() === 'S1_CONSULTING' ? reply.value : '',
        handoff: fields.handoff.value,
        reports: exam ? fields.reports.value : undefined,
        active: exam ? fields.activeReport.value : undefined,
        open: exam && fields.reportOpen.value,
      }
    }
    try {
      if (id || history.state?.consultDraftId) {
        key = storageKey(id || history.state.consultDraftId)
        const draft = JSON.parse(sessionStorage.getItem(key) || 'null')
        if (draft?.expires > Date.now() && typeof draft.text === 'string') {
          if (!field.value && (!id || !fields || fields.state() === 'S1_CONSULTING')) field.value = draft.text
          if (fields && draft.state === fields.state()) {
            if (typeof draft.pending?.key === 'string' && typeof draft.pending.id === 'string') {
              fields.pendingRequest.value = draft.pending
            }
            if (Array.isArray(draft.media) && draft.media.length <= 3 && draft.media.every((item: unknown) => typeof item === 'string')) {
              fields.media.value = draft.media
            }
          }
          if (fields && !id) {
            fields.ai.value = draft.ai === true
            // Older drafts contained text only. Require a deliberate new choice.
            fields.selectedId.value = typeof draft.ai === 'boolean' ? draft.doctorId : ''
          } else if (fields) {
            fields.handoff.value = draft.handoff
            if (fields.state() === 'S_WAIT_EXAM' && Array.isArray(draft.reports) && draft.reports.length &&
              draft.reports.every((r: Report) => typeof r?.exam_name === 'string' && typeof r.reported_at === 'string' && typeof r.summary === 'string')) {
              fields.reports.value = draft.reports
              fields.activeReport.value = draft.reports[draft.active] ? draft.active : 0
              fields.reportOpen.value = !!draft.open
            }
          }
        } else discardDraft()
      }
    } catch { discardDraft() }

    function save() {
      if (!current() || patient() !== owner || session() !== id || fields?.sending()) return
      const data = snapshot()
      if (!data.text && !data.ai && data.doctorId === undefined && !data.handoff && !data.reports?.some(hasContent) && !data.media?.length) return discardDraft()
      try {
        if (!key) {
          const entry = crypto.randomUUID()
          history.replaceState({ ...history.state, consultDraftId: entry }, '')
          key = storageKey(entry)
        }
        sessionStorage.setItem(key, JSON.stringify({ ...data, state: fields?.state(), expires: Date.now() + maxAge }))
      } catch { /* Typing and sending must still work without storage. */ }
    }
    if (!key && field.value) save()
    onCleanup(watch(snapshot, save, { deep: true, flush: 'sync' }))
  }, { immediate: true })
  // #endif
  return { savedSession, rememberSession, discardDraft }
}
