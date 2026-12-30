<template>
  <div>
    <div class="ca-toolbar">
      <el-button :loading="waitLoading || cleanLoading || historyLoading" @click="refreshAll">刷新床位数据</el-button>
      <span class="ca-meta">床位占用与释放由入院、转床、出院流程自动完成。</span>
    </div>

    <el-tabs v-model="activeInner" @tab-change="onInnerTabChange">
      <el-tab-pane label="床位等待队列" name="waitlist">
        <div class="ca-toolbar">
          <el-select v-model="waitWard" clearable placeholder="全部病区" style="width: 190px" @change="searchWaitlist">
            <el-option v-for="ward in wards" :key="ward.ward_id" :label="ward.name" :value="ward.ward_id" />
          </el-select>
          <el-select v-model="waitStatus" clearable placeholder="全部状态" style="width: 150px" @change="searchWaitlist">
            <el-option v-for="(label, value) in WAITLIST_STATUS_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
          <el-button :loading="waitLoading" @click="loadWaitlist">刷新</el-button>
        </div>
        <div v-if="waitError" class="ca-error" role="alert">{{ waitError }}</div>
        <el-table v-loading="waitLoading" :data="waitEntries" empty-text="暂无等待床位记录">
          <el-table-column label="等待编号" min-width="170">
            <template #default="{ row }"><span class="ca-mono">{{ row.waitlist_id }}</span></template>
          </el-table-column>
          <el-table-column label="预入院号 / 患者" min-width="180">
            <template #default="{ row }">
              <div class="ca-mono">{{ row.pre_admission_no }}</div>
              <div class="ca-meta">患者编号 {{ row.patient_id }}</div>
            </template>
          </el-table-column>
          <el-table-column label="病区" min-width="120">
            <template #default="{ row }">{{ wardName(row.ward_id) }}</template>
          </el-table-column>
          <el-table-column label="优先级" width="90">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="PRIORITY_TONES[row.priority] || 'info'">
                {{ labelOf(PRIORITY_LABELS, row.priority) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="100">
            <template #default="{ row }">{{ labelOf(WAITLIST_STATUS_LABELS, row.status) }}</template>
          </el-table-column>
          <el-table-column label="入队 / 过期" min-width="180">
            <template #default="{ row }">
              <div>{{ formatDateTime(row.enqueued_at_ms) }}</div>
              <div class="ca-meta">过期 {{ formatDateTime(row.expires_at_ms) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="结束时间" min-width="140">
            <template #default="{ row }">{{ row.ended_at_ms ? formatDateTime(row.ended_at_ms) : '—' }}</template>
          </el-table-column>
        </el-table>
        <CaPager v-model:page="waitPage" v-model:limit="waitLimit" :count="waitEntries.length" :loading="waitLoading" may-have-more />
      </el-tab-pane>

      <el-tab-pane label="床位清洁任务" name="cleaning">
        <div class="ca-toolbar">
          <el-select v-model="cleanWard" clearable placeholder="全部病区" style="width: 190px" @change="searchCleaning">
            <el-option v-for="ward in wards" :key="ward.ward_id" :label="ward.name" :value="ward.ward_id" />
          </el-select>
          <el-select v-model="cleanStatus" clearable placeholder="全部状态" style="width: 150px" @change="searchCleaning">
            <el-option v-for="(label, value) in CLEANING_STATUS_LABELS" :key="value" :label="label" :value="value" />
          </el-select>
          <el-button :loading="cleanLoading" @click="loadCleaningTasks">刷新</el-button>
          <CaHelpTip class="ca-help-toolbar-end" label="床位清洁任务说明" text="出院确认后原床位进入“待清洁”并自动生成清洁任务；完成清洁后床位恢复可用。" />
        </div>
        <div v-if="cleanError" class="ca-error" role="alert">{{ cleanError }}</div>
        <el-table v-loading="cleanLoading" :data="cleanTasks" empty-text="暂无床位清洁任务">
          <el-table-column label="任务 / 床位" min-width="180">
            <template #default="{ row }">
              <div class="ca-mono">{{ row.task_id }}</div>
              <div class="ca-meta">{{ bedName(row.bed_id) }} · {{ wardName(row.ward_id) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="来源 / 关联住院号" min-width="190">
            <template #default="{ row }">
              <div>{{ row.reason || '—' }}</div>
              <div class="ca-meta">关联住院号 <span class="ca-mono">{{ row.encounter_no || '—' }}</span></div>
            </template>
          </el-table-column>
          <el-table-column label="优先级 / 状态" min-width="140">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="CLEANING_STATUS_TONES[row.status] || 'info'">
                {{ labelOf(CLEANING_STATUS_LABELS, row.status) }}
              </el-tag>
              <div class="ca-meta" style="margin-top: 3px">{{ labelOf(PRIORITY_LABELS, row.priority) }} · v{{ row.version }}</div>
            </template>
          </el-table-column>
          <el-table-column label="申请 / 期限" min-width="180">
            <template #default="{ row }">
              <div>{{ formatDateTime(row.requested_at_ms) }}</div>
              <div class="ca-meta">期限 {{ formatDateTime(row.due_at_ms) }}</div>
            </template>
          </el-table-column>
          <el-table-column label="完成" min-width="160">
            <template #default="{ row }">
              <template v-if="row.status === 'COMPLETED'">
                <div>{{ formatDateTime(row.completed_at_ms) }}</div>
                <div class="ca-meta ca-mono">{{ row.completed_by || '—' }}</div>
              </template>
              <span v-else class="ca-meta">—</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120" fixed="right">
            <template #default="{ row }">
              <el-button
                v-if="['PENDING', 'IN_PROGRESS'].includes(row.status)"
                size="small"
                type="primary"
                @click="openComplete(row)"
              >完成清洁</el-button>
              <span v-else class="ca-meta">{{ labelOf(CLEANING_STATUS_LABELS, row.status) }}</span>
            </template>
          </el-table-column>
        </el-table>
        <CaPager v-model:page="cleanPage" v-model:limit="cleanLimit" :count="cleanTasks.length" :loading="cleanLoading" may-have-more />
      </el-tab-pane>

      <el-tab-pane label="床位占用历史" name="occupancy">
        <div class="ca-toolbar">
          <el-select v-model="historyBedId" clearable filterable placeholder="选择床位" style="width: 210px">
            <el-option v-for="bed in beds" :key="bed.bed_id" :label="`${wardName(bed.ward_id)} · ${bed.room_no} 房 ${bed.bed_no} 床`" :value="bed.bed_id" />
          </el-select>
          <el-input v-model="historyEncounterNo" placeholder="或输入住院号" clearable style="width: 210px" @keyup.enter="searchHistory" />
          <el-button type="primary" :loading="historyLoading" @click="searchHistory">查询历史</el-button>
        </div>
        <div v-if="historyError" class="ca-error" role="alert">{{ historyError }}</div>
        <el-table v-loading="historyLoading" :data="occupancies" :empty-text="historySearched ? '暂无占用历史' : '请选择床位或输入住院号后查询'">
          <el-table-column label="床位" min-width="150">
            <template #default="{ row }">{{ bedName(row.bed_id) }}</template>
          </el-table-column>
          <el-table-column label="住院号" min-width="160">
            <template #default="{ row }"><span class="ca-mono">{{ row.encounter_no }}</span></template>
          </el-table-column>
          <el-table-column label="开始时间" min-width="160">
            <template #default="{ row }">{{ formatDateTime(row.started_at_ms) }}</template>
          </el-table-column>
          <el-table-column label="结束时间" min-width="160">
            <template #default="{ row }">{{ row.ended_at_ms ? formatDateTime(row.ended_at_ms) : '占用中' }}</template>
          </el-table-column>
          <el-table-column label="原因 / 操作者" min-width="190">
            <template #default="{ row }">
              <div>{{ row.reason || '—' }}</div>
              <div class="ca-meta ca-mono">{{ row.actor_id || '—' }}</div>
            </template>
          </el-table-column>
        </el-table>
        <CaPager v-if="historySearched" v-model:page="historyPage" v-model:limit="historyLimit" :count="occupancies.length" :loading="historyLoading" may-have-more />
      </el-tab-pane>
    </el-tabs>

    <el-dialog v-model="completeVisible" title="完成床位清洁" width="480px" :close-on-click-modal="false">
      <div class="ca-dialog-help-row">
        <span class="ca-meta">床位：{{ completeTarget ? bedName(completeTarget.bed_id) : '—' }}</span>
        <CaHelpTip label="完成床位清洁说明" text="确认后任务变为“已完成”，床位恢复可用。请先确认清洁工作已实际完成。" />
      </div>
      <div v-if="completeError" class="ca-dialog-error" role="alert">{{ completeError }}</div>
      <el-form class="ca-dialog-form" label-position="top">
        <el-form-item label="完成说明（必填）" required>
          <el-input v-model="completeForm.reason" maxlength="500" :disabled="completing" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="completing" @click="completeVisible = false">取消</el-button>
        <el-button type="primary" :loading="completing" @click="submitComplete">确认完成</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue'
import {
  CLEANING_STATUS_LABELS,
  CLEANING_STATUS_TONES,
  PRIORITY_LABELS,
  PRIORITY_TONES,
  WAITLIST_STATUS_LABELS,
  formatDateTime,
  labelOf
} from '@/utils/caseAssistant'
import CaPager from './CaPager.vue'
import CaHelpTip from './CaHelpTip.vue'
import { useBedOperations } from '../useBedOperations'

const props = defineProps({
  wards: { type: Array, default: () => [] },
  beds: { type: Array, default: () => [] }
})
const emit = defineEmits(['refresh-facility'])

const activeInner = ref('waitlist')
const {
  waitStatus, waitWard, waitPage, waitLimit, waitEntries, waitLoading, waitError, loadWaitlist, searchWaitlist,
  cleanStatus, cleanWard, cleanPage, cleanLimit, cleanTasks, cleanLoading, cleanError, loadCleaningTasks, searchCleaning,
  completeVisible, completing, completeError, completeTarget, completeForm, openComplete, submitComplete,
  historyBedId, historyEncounterNo, historyLimit, historyPage, occupancies, historyLoading,
  historyError, historySearched, searchHistory, refreshAll
} = useBedOperations({ onCleaningCompleted: () => emit('refresh-facility') })

function wardName(wardId) {
  const ward = props.wards.find((item) => item.ward_id === wardId)
  return ward ? ward.name : (wardId || '—')
}

function bedName(bedId) {
  const bed = props.beds.find((item) => item.bed_id === bedId)
  return bed ? `${wardName(bed.ward_id)} · ${bed.room_no} 房 ${bed.bed_no} 床` : (bedId || '—')
}

function onInnerTabChange(name) {
  if (name === 'waitlist') loadWaitlist()
  if (name === 'cleaning') loadCleaningTasks()
}

watch(
  () => props.wards,
  () => {
    loadWaitlist()
    loadCleaningTasks()
  },
  { immediate: true }
)
</script>
