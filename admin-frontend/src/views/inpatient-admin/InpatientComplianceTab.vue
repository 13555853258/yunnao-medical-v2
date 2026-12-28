<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">住院审计查询</div>
      <div class="ipa-hint">按时间区间、动作、资源类型或资源编号检索住院域审计事件；不填写时间区间时查询截至当前的全部历史审计事件；只填写开始时间时默认查询至当前时间。</div>
      <div class="ipa-toolbar">
        <el-date-picker v-model="auditFilters.from" type="datetime" placeholder="开始时间（可选）" style="width: 190px" :disabled="auditLoading" />
        <el-date-picker v-model="auditFilters.to" type="datetime" placeholder="结束时间（可选）" style="width: 190px" :disabled="auditLoading" />
        <el-input v-model="auditFilters.action" clearable placeholder="动作，例如 INPATIENT_RECORD_CREATE" style="width: 230px" @keyup.enter="reloadAudit" />
        <el-input v-model="auditFilters.resource_type" clearable placeholder="资源类型，例如 encounter" style="width: 190px" @keyup.enter="reloadAudit" />
        <el-input v-model="auditFilters.resource_id" clearable placeholder="资源编号" style="width: 180px" @keyup.enter="reloadAudit" />
        <el-button type="primary" plain :loading="auditLoading" :disabled="!token" @click="reloadAudit">查询审计</el-button>
      </div>
      <div v-if="auditError" class="ipa-error" role="alert">{{ auditError }}</div>
      <el-table v-loading="auditLoading" :data="events" empty-text="暂无审计事件">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="ipa-detail">
              <div class="ipa-meta">审计编号 <span class="ipa-mono">{{ row.audit_id }}</span> · 请求编号 <span class="ipa-mono">{{ row.request_id || '—' }}</span></div>
              <pre class="ipa-json">{{ prettyJson(row.details_json) }}</pre>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="时间" min-width="170">
          <template #default="{ row }">{{ formatTime(row.created_at_ms) }}</template>
        </el-table-column>
        <el-table-column label="操作人" min-width="130">
          <template #default="{ row }"><span class="ipa-mono">{{ row.actor_id || '—' }}</span></template>
        </el-table-column>
        <el-table-column label="动作 / 资源" min-width="240">
          <template #default="{ row }">
            <div>{{ row.action || '—' }}</div>
            <div class="ipa-meta">{{ row.resource_type || '—' }} · <span class="ipa-mono">{{ row.resource_id || '—' }}</span></div>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="auditPage"
        :limit="limit"
        :count="events.length"
        :loading="auditLoading"
        :has-next="auditHasNext"
        @update:page="changeAuditPage"
      />
    </section>

    <section class="ipa-card">
      <div class="ipa-card-title">病案修订历史</div>
      <div class="ipa-hint">按病案号查询病案字段修订版本，展示来源、操作人、修订原因、变更字段及修订前后 JSON。</div>
      <div class="ipa-toolbar">
        <el-input v-model="revisionCaseNo" clearable placeholder="病案号（必填），例如 CASE_0001" style="width: 260px" @keyup.enter="reloadRevisions" />
        <el-button type="primary" plain :loading="revisionLoading" :disabled="!token" @click="reloadRevisions">查询修订历史</el-button>
      </div>
      <div v-if="revisionError" class="ipa-error" role="alert">{{ revisionError }}</div>
      <el-table v-loading="revisionLoading" :data="revisions" empty-text="暂无病案修订记录">
        <el-table-column type="expand">
          <template #default="{ row }">
            <div class="ipa-detail">
              <div class="ipa-meta">修订编号 <span class="ipa-mono">{{ row.revision_id }}</span> · 请求编号 <span class="ipa-mono">{{ row.request_id || '—' }}</span></div>
              <div class="ipa-grid" style="margin-top: 8px">
                <div>
                  <div class="ipa-meta">修订前</div>
                  <pre class="ipa-json">{{ prettyJson(row.before_json) }}</pre>
                </div>
                <div>
                  <div class="ipa-meta">修订后</div>
                  <pre class="ipa-json">{{ prettyJson(row.after_json) }}</pre>
                </div>
              </div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="版本 / 来源" min-width="140">
          <template #default="{ row }">
            <div>v{{ row.version }} · {{ row.source_type || '—' }}</div>
            <div class="ipa-meta">操作人 {{ row.actor_id || '—' }} · {{ formatTime(row.created_at_ms) }}</div>
          </template>
        </el-table-column>
        <el-table-column label="修订原因" min-width="240">
          <template #default="{ row }">
            <div class="ipa-pre">{{ row.reason || '—' }}</div>
            <div class="ipa-meta">
              变更字段：<span v-for="field in row.changed_fields || []" :key="field" class="el-tag el-tag--small el-tag--plain" style="margin-right: 4px">{{ field }}</span>
              <span v-if="!(row.changed_fields || []).length">—</span>
            </div>
          </template>
        </el-table-column>
      </el-table>
      <AdminListPager
        :page="revisionPage"
        :limit="limit"
        :count="revisions.length"
        :loading="revisionLoading"
        :has-next="revisionHasNext"
        @update:page="changeRevisionPage"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import {
  listCaseRevisions,
  listInpatientAudit,
  type CaseRevisionDTO,
  type InpatientAuditEventDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'
import { formatTime, hasTokenValue, prettyJson, slicePage, toMs } from './shared'

const props = defineProps<{ token: string }>()
const limit = 20
const PAGE_SIZE = limit + 1

// 审计
const events = ref<InpatientAuditEventDTO[]>([])
const auditLoading = ref(false)
const auditError = ref('')
const auditPage = ref(1)
const auditHasNext = ref(false)
const auditFilters = reactive({
  from: null as Date | null,
  to: null as Date | null,
  action: '',
  resource_type: '',
  resource_id: ''
})
const appliedAudit = reactive({
  from_ms: 0,
  to_ms: 0,
  action: '',
  resource_type: '',
  resource_id: ''
})
let auditLoadSeq = 0

function captureAuditFilters() {
  return {
    from_ms: toMs(auditFilters.from),
    to_ms: toMs(auditFilters.to),
    action: auditFilters.action.trim(),
    resource_type: auditFilters.resource_type.trim(),
    resource_id: auditFilters.resource_id.trim()
  }
}

async function loadAudit() {
  if (!hasTokenValue(props.token)) return
  auditError.value = ''
  const snapshot = { ...appliedAudit }
  const fromMs = snapshot.from_ms > 0 ? snapshot.from_ms : 0
  const toMs = snapshot.to_ms > 0 ? snapshot.to_ms : Date.now()
  if (toMs <= 0 || (fromMs > 0 && toMs <= fromMs)) {
    auditLoadSeq += 1
    auditLoading.value = false
    events.value = []
    auditHasNext.value = false
    auditError.value = '结束时间必须晚于开始时间（未填写结束时间时默认查询至当前时间）'
    return
  }
  if (snapshot.to_ms <= 0) appliedAudit.to_ms = toMs
  const token = props.token
  const seq = ++auditLoadSeq
  auditLoading.value = true
  try {
    const params: Record<string, string | number | undefined> = {
      from_ms: fromMs,
      to_ms: toMs,
      action: snapshot.action || undefined,
      resource_type: snapshot.resource_type || undefined,
      resource_id: snapshot.resource_id || undefined,
      limit: PAGE_SIZE,
      offset: (auditPage.value - 1) * limit
    }
    const data = await listInpatientAudit(token, params)
    if (seq !== auditLoadSeq || token !== props.token) return
    const pageData = slicePage(data?.events, limit)
    events.value = pageData.items
    auditHasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== auditLoadSeq || token !== props.token) return
    events.value = []
    auditHasNext.value = false
    auditError.value = failure instanceof Error ? failure.message : '查询住院审计失败'
  } finally {
    if (seq === auditLoadSeq) auditLoading.value = false
  }
}

function reloadAudit() {
  const captured = captureAuditFilters()
  Object.assign(appliedAudit, {
    ...captured,
    to_ms: captured.to_ms > 0 ? captured.to_ms : Date.now()
  })
  auditPage.value = 1
  loadAudit()
}

function changeAuditPage(next: number) {
  if (next < 1 || next === auditPage.value) return
  auditPage.value = next
  loadAudit()
}

// 病案修订
const revisions = ref<CaseRevisionDTO[]>([])
const revisionLoading = ref(false)
const revisionError = ref('')
const revisionPage = ref(1)
const revisionHasNext = ref(false)
const revisionCaseNo = ref('')
const appliedRevisionCaseNo = ref('')
let revisionLoadSeq = 0

async function loadRevisions() {
  if (!hasTokenValue(props.token)) return
  revisionError.value = ''
  const caseNo = appliedRevisionCaseNo.value.trim()
  if (!caseNo) {
    revisionLoadSeq += 1
    revisionLoading.value = false
    revisions.value = []
    revisionHasNext.value = false
    revisionError.value = '请填写病案号'
    return
  }
  const token = props.token
  const seq = ++revisionLoadSeq
  revisionLoading.value = true
  try {
    const data = await listCaseRevisions(token, caseNo, {
      limit: PAGE_SIZE,
      offset: (revisionPage.value - 1) * limit
    })
    if (seq !== revisionLoadSeq || token !== props.token) return
    const pageData = slicePage(data?.revisions, limit)
    revisions.value = pageData.items
    revisionHasNext.value = pageData.hasMore
  } catch (failure) {
    if (seq !== revisionLoadSeq || token !== props.token) return
    revisions.value = []
    revisionHasNext.value = false
    revisionError.value = failure instanceof Error ? failure.message : '查询病案修订历史失败'
  } finally {
    if (seq === revisionLoadSeq) revisionLoading.value = false
  }
}

function reloadRevisions() {
  const caseNo = revisionCaseNo.value.trim()
  if (!caseNo) {
    revisionLoadSeq += 1
    appliedRevisionCaseNo.value = ''
    revisionLoading.value = false
    revisionPage.value = 1
    revisionError.value = '请填写病案号'
    revisions.value = []
    revisionHasNext.value = false
    return
  }
  appliedRevisionCaseNo.value = caseNo
  revisionPage.value = 1
  loadRevisions()
}

function changeRevisionPage(next: number) {
  if (next < 1 || next === revisionPage.value) return
  revisionPage.value = next
  loadRevisions()
}

function resetAuditState() {
  auditLoadSeq += 1
  events.value = []
  auditHasNext.value = false
  auditLoading.value = false
  auditError.value = ''
  auditPage.value = 1
  Object.assign(auditFilters, { from: null, to: null, action: '', resource_type: '', resource_id: '' })
  Object.assign(appliedAudit, { from_ms: 0, to_ms: 0, action: '', resource_type: '', resource_id: '' })
}

function resetRevisionState() {
  revisionLoadSeq += 1
  revisions.value = []
  revisionHasNext.value = false
  revisionLoading.value = false
  revisionError.value = ''
  revisionPage.value = 1
  revisionCaseNo.value = ''
  appliedRevisionCaseNo.value = ''
}

function resetAll() {
  resetAuditState()
  resetRevisionState()
}

watch(
  () => props.token,
  (next, previous) => {
    if (next === previous) return
    resetAll()
    if (hasTokenValue(next)) loadAudit()
  }
)

onMounted(() => {
  if (hasTokenValue(props.token)) loadAudit()
})
</script>
