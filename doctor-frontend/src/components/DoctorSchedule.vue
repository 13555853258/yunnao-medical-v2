<template>
  <section class="schedule" aria-labelledby="schedule-title">
    <h2 id="schedule-title">出诊排班</h2>
    <p>按日期发布可预约时段和号源。保存后，患者端手动挂号和 AI 导诊都会读取这份排班。</p>
    <div class="schedule-form">
      <el-date-picker v-model="draft.date" type="date" format="YYYY-MM-DD"
        value-format="YYYY-MM-DD" placeholder="出诊日期" aria-label="出诊日期" :disabled="isSampleData" />
      <el-select v-model="draft.timeSlot" aria-label="出诊时段" :disabled="isSampleData">
        <el-option label="上午" value="上午" />
        <el-option label="下午" value="下午" />
      </el-select>
      <el-input-number v-model="draft.capacity" :min="1" :max="100" aria-label="号源数量" :disabled="isSampleData" />
      <el-button type="primary" :loading="saving" :disabled="isSampleData || !draft.date" @click="save">保存排班</el-button>
    </div>
    <el-alert v-if="errorMessage" :title="errorMessage" type="error" :closable="false" />
    <el-table :data="slots" row-key="slotId" v-loading="loading" empty-text="暂无出诊排班">
      <el-table-column prop="date" label="出诊日期" min-width="115" />
      <el-table-column prop="timeSlot" label="时段" min-width="75" />
      <el-table-column prop="capacity" label="号源" min-width="70" />
      <el-table-column prop="remaining" label="余号" min-width="70" />
      <el-table-column label="状态" min-width="80">
        <template #default="{ row }">{{ row.enabled ? '出诊' : '停诊' }}</template>
      </el-table-column>
      <el-table-column label="操作" min-width="150">
        <template #default="{ row }">
          <el-button link :disabled="saving || isSampleData" @click="edit(row)">编辑</el-button>
          <el-button link :disabled="saving || isSampleData" @click="update(row, !row.enabled)">{{ row.enabled ? '停止预约' : '恢复预约' }}</el-button>
        </template>
      </el-table-column>
    </el-table>
  </section>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import request from '../utils/request'
import { getSampleScheduleSlots, isLocalSampleDataEnabled } from '../data/doctorSampleData'

const slots = ref([])
const draft = reactive({ date: '', timeSlot: '上午', capacity: 10, enabled: true })
const loading = ref(false)
const saving = ref(false)
const errorMessage = ref('')
const isSampleData = ref(false)

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const apiSlots = (await request.get('/api/doctor/my-schedule', { quiet: true })).data || []
    if (apiSlots.length || !isLocalSampleDataEnabled) {
      slots.value = apiSlots
      isSampleData.value = false
    } else {
      slots.value = getSampleScheduleSlots()
      isSampleData.value = true
    }
  } catch (error) {
    if (isLocalSampleDataEnabled) {
      slots.value = getSampleScheduleSlots()
      isSampleData.value = true
    } else errorMessage.value = error.message || '读取排班失败'
  } finally {
    loading.value = false
  }
}

function edit(row) {
  Object.assign(draft, { date: row.date, timeSlot: row.timeSlot, capacity: row.capacity, enabled: row.enabled })
}

async function update(row, enabled) {
  if (saving.value || isSampleData.value) return
  saving.value = true
  try {
    await request.put('/api/doctor/my-schedule', { date: row.date, timeSlot: row.timeSlot, capacity: row.capacity, enabled })
    ElMessage.success('排班已保存')
    await load()
  } catch (error) {
    errorMessage.value = error.message || '保存排班失败'
  } finally {
    saving.value = false
  }
}

function save() {
  return update(draft, draft.enabled)
}

onMounted(load)
</script>

<style scoped>
.schedule{margin-top:28px;padding:24px;border-radius:var(--yn-radius-card);background:var(--yn-paper);color:var(--yn-ink);box-shadow:var(--yn-edge)}
.schedule h2{margin:0 0 8px}.schedule p{margin:0 0 16px;color:var(--yn-muted)}
.schedule-form{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px}
.schedule-form .el-select{width:110px}
</style>
