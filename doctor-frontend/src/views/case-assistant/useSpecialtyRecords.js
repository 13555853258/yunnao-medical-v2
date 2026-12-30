import { ref } from 'vue'
import { listDoctorRecords } from '@/api/inpatient'

const PAGE_SIZE = 100
// 后端列表不支持按 request_kind 过滤，且可能因权限过滤出现短页，不能按“短页即末页”提前停止。
// 安全上限 100 页 / 10000 条，超出时也不再静默停留在 500 条。
const MAX_PAGES = 100
const MAX_RECORDS = PAGE_SIZE * MAX_PAGES

function recordKey(record) {
  if (!record || typeof record !== 'object') return ''
  const recordId = String(record.record_id || '').trim()
  if (recordId) return `id:${recordId}`
  const businessNo = String(record.business_no || '').trim()
  const resourceType = String(record.resource_type || '').trim()
  const encounterNo = String(record.encounter_no || '').trim()
  if (businessNo || resourceType) return `biz:${encounterNo}|${resourceType}|${businessNo}`
  return ''
}

/**
 * 专科流程列表加载器。
 * 临床申请按 resource_type=CLINICAL_REQUEST 存储多个子类型（会诊/手术/输血等），
 * 后端列表接口不支持按 request_kind 过滤，因此逐页拉取后在本地按子类型筛选。
 * 短页不一定是末页（权限过滤后可能出现短页），需继续探测下一页，直到返回空页或本页没有任何新增记录。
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
      const seen = new Set()
      for (let page = 0; page < MAX_PAGES && collected.length < MAX_RECORDS; page += 1) {
        const params = {
          resource_type: resourceType,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE
        }
        if (encounter?.encounter_no) params.encounter_no = encounter.encounter_no
        const data = await listDoctorRecords(params)
        if (run !== seq) return
        const batch = Array.isArray(data?.records) ? data.records : []
        if (batch.length === 0) break
        let added = 0
        for (const record of batch) {
          const key = recordKey(record)
          if (key) {
            if (seen.has(key)) continue
            seen.add(key)
          }
          added += 1
          if (!predicate || predicate(record)) {
            if (collected.length < MAX_RECORDS) collected.push(record)
          }
        }
        // 后端重复返回相同页（或重复记录）时在一次探测后停止，避免死循环。
        if (added === 0) break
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
