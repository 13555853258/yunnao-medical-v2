<template>
  <div>
    <section class="ipa-card">
      <div class="ipa-card-title">住院审计查询</div>
      <div class="ipa-hint">按时间区间、动作、资源类型或资源编号检索住院域审计事件；不填写时间区间时由服务端按默认范围返回。</div>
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
      <AdminListPager :page="auditPage" :limit="limit" :count="events.length" :loading="auditLoading" @update:page="changeAuditPage" />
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
      <AdminListPager :page="revisionPage" :limit="limit" :count="revisions.length" :loading="revisionLoading" @update:page="changeRevisionPage" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import {
  listCaseRevisions,
  listInpatientAudit,
  type CaseRevisionDTO,
  type InpatientAuditEventDTO
} from '@/api/inpatientAdmin'
import AdminListPager from './AdminListPager.vue'

const props = defineProps<{ token: string }>()
const limit = 20

function formatTime(ms: number) {
  if (!ms) return '—'
  return new Date(ms).toLocaleString('zh-CN', { hour12: false })
}

function toMs(value: Date | string | number | null | undefined) {
  if (!value) return 0
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime()
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime()
}

function prettyJson(raw: string) {
  if (!raw) return '{}'
  try {
    return JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    return raw
  }
}

// 审计
const events = ref<InpatientAuditEventDTO[]>([])
const auditLoading = ref(false)
const auditError = ref('')
const auditPage = ref(1)
const auditFilters = reactive({
  from: null as Date | null,
  to: null as Date | null,
  action: '',
  resource_type: '',
  resource_id: ''
})

async function loadAudit() {
  if (!props.token) return
  auditError.value = ''
  const fromMs = toMs(auditFilters.from)
  const toMsValue = toMs(auditFilters.to)
  if (fromMs > 0 && toMsValue > 0 && toMsValue <= fromMs) {
    auditError.value = '结束时间必须晚于开始时间'
    return
  }
  auditLoading.value = true
  try {
    const params: Record<string, string | number | undefined> = {
      action: auditFilters.action.trim() || undefined,
      resource_type: auditFilters.resource_type.trim() || undefined,
      resource_id: auditFilters.resource_id.trim() || undefined,
      limit,
      offset: (auditPage.value - 1) * limit
    }
    if (fromMs > 0) params.from_ms = fromMs
    if (toMsValue > 0) params.to_ms = toMsValue
    const data = await listInpatientAudit(props.token, params)
    events.value = Array.isArray(data?.events) ? data.events : []
  } catch (failure) {
    events.value = []
    auditError.value = failure instanceof Error ? failure.message : '查询住院审计失败'
  } finally {
    auditLoading.value = false
  }
}

function reloadAudit() {
  auditPage.value = 1
  loadAudit()
}

function changeAuditPage(next: number) {
  auditPage.value = next
  loadAudit()
}

// 病案修订
const revisions = ref<CaseRevisionDTO[]>([])
const revisionLoading = ref(false)
const revisionError = ref('')
const revisionPage = ref(1)
const revisionCaseNo = ref('')

async function loadRevisions() {
  if (!props.token) return
  revisionError.value = ''
  const caseNo = revisionCaseNo.value.trim()
  if (!caseNo) {
    revisionError.value = '请填写病案号'
    return
  }
  revisionLoading.value = true
  try {
    const data = await listCaseRevisions(props.token, caseNo, {
      limit,
      offset: (revisionPage.value - 1) * limit
    })
    revisions.value = Array.isArray(data?.revisions) ? data.revisions : []
  } catch (failure) {
    revisions.value = []
    revisionError.value = failure instanceof Error ? failure.message : '查询病案修订历史失败'
  } finally {
    revisionLoading.value = false
  }
}

function reloadRevisions() {
  if (!revisionCaseNo.value.trim()) {
    revisionError.value = '请填写病案号'
    return
  }
  revisionPage.value = 1
  loadRevisions()
}

function changeRevisionPage(next: number) {
  revisionPage.value = next
  loadRevisions()
}

onMounted(() => {
  if (props.token) loadAudit()
})
</script>
