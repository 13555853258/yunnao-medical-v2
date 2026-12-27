import { ref } from 'vue'
import { listDoctorRecords } from '@/api/inpatient'

const PAGE_SIZE = 100
const MAX_PAGES = 5

/**
 * 专科流程列表加载器。
 * 临床申请按 resource_type=CLINICAL_REQUEST 存储多个子类型（会诊/手术/输血等），
 * 后端列表接口不支持按 request_kind 过滤，因此逐页拉取后在本地按子类型筛选。
 */
export function useSpecialtyRecords({ encounter, resourceType, predicate }) {
  const records = ref([])
  const loading = ref(false)
  const error = ref('')
  let seq = 0

  async function load() {
    const run = ++seq
    loading.value = true
    error.value = ''
    try {
      const collected = []
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const params = {
          resource_type: resourceType,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE
        }
        if (encounter?.encounter_no) params.encounter_no = encounter.encounter_no
        const data = await listDoctorRecords(params)
        if (run !== seq) return
        const batch = Array.isArray(data?.records) ? data.records : []
        batch.forEach((record) => {
          if (!predicate || predicate(record)) collected.push(record)
        })
        if (batch.length < PAGE_SIZE) break
      }
      records.value = collected
    } catch (failure) {
      if (run !== seq) return
      records.value = []
      error.value = failure?.message || '加载专科临床记录失败'
    } finally {
      if (run === seq) loading.value = false
    }
  }

  return { records, loading, error, load }
}
