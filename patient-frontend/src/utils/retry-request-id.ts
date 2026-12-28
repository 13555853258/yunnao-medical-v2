import { newBookingRequestId } from '@/api/gateway-inpatient'

export interface RetryableRequestId {
  idFor(fingerprint: string): string
  reset(): void
}

export function createRetryableRequestId(): RetryableRequestId {
  let requestId = ''
  let submittedFingerprint = ''
  return {
    idFor(fingerprint: string) {
      if (!requestId || submittedFingerprint !== fingerprint) {
        requestId = newBookingRequestId()
        submittedFingerprint = fingerprint
      }
      return requestId
    },
    reset() {
      requestId = ''
      submittedFingerprint = ''
    },
  }
}
