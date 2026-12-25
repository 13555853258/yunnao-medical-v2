<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  ElAlert,
  ElButton,
  ElCheckbox,
  ElCheckboxGroup,
  ElInput,
  ElTable,
  ElTableColumn,
  ElTag,
  ElMessageBox,
} from 'element-plus'
import { ArrowLeft, Lock, Refresh, Right } from '@element-plus/icons-vue'
import clinicAtrium from '@/assets/clinic-atrium.png'
import { fetchQueue, confirmPickup, codeFormat, CredentialError, type DispenseOrder } from '@/api/pickup'

const password = ref('')
let token = ''
const online = ref(false)
const queue = ref<DispenseOrder[]>([])
const selected = ref<DispenseOrder>()
const code = ref('')
const checklist = [
  '药品名称与规格相符',
  '各项盒数已清点',
  '已核对用法并完成交代',
  '订单编号与患者出示的订单一致',
]
const checked = ref<string[]>([])
const page = ref(1)
const pageSize = 20
const total = ref(0)
const busy = ref(false)
const notice = ref('')
const error = ref('')
const today = new Date().toLocaleDateString('zh-CN', { dateStyle: 'full', timeZone: 'Asia/Shanghai' })
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const verified = computed(
  () => checked.value.length === checklist.length && codeFormat.test(code.value.trim().toUpperCase()),
)
const time = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
const source = (row: { source?: string }) => (row.source === 'OUTPATIENT' ? '门诊' : '在线问诊')
let timer: ReturnType<typeof setInterval>

function inspect(row?: DispenseOrder) {
  selected.value = row
  checked.value = []
  code.value = notice.value = error.value = ''
}
const inspectRow = (row: unknown) => inspect(row as DispenseOrder)

function logout() {
  inspect()
  token = password.value = ''
  queue.value = []
  total.value = 0
  page.value = 1
  online.value = false
}

async function run(task: () => Promise<void>) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    await task()
  } catch (e) {
    if (e instanceof CredentialError) logout()
    error.value =
      e instanceof Error && /[一-龥]/.test(e.message) ? e.message : '无法连接药房服务，请稍后刷新。'
  } finally {
    busy.value = false
  }
}

async function load(target: number): Promise<void> {
  const { items, total: count } = await fetchQueue(token, pageSize, (target - 1) * pageSize)
  if (target > 1 && !items.length) return await load(1)
  queue.value = items
  total.value = count
  page.value = target
}

function login() {
  if (!password.value.trim()) return
  run(async () => {
    token = password.value.trim()
    await load(1)
    online.value = true
    password.value = ''
  })
}

function refresh(target = page.value) {
  if (busy.value) return
  inspect()
  run(() => load(target))
}

function dispense() {
  const row = selected.value
  if (!row || !verified.value || !row.items.length) return
  const entered = code.value
  run(async () => {
    const accepted = await ElMessageBox.confirm(
      '已核对订单 ' + row.order_no + ' 的全部药品？核销成功后不可退款，请勿重复发药。',
      '确认发药',
      { confirmButtonText: '核销取药码', cancelButtonText: '返回核对' },
    ).then(
      () => true,
      () => false,
    )
    if (!accepted) return
    try {
      await confirmPickup(token, row.order_no, entered)
    } catch (failure) {
      inspect()
      queue.value = []
      if (failure instanceof CredentialError) throw failure
      throw Error(
        (failure instanceof Error && /[一-龥]/.test(failure.message)
          ? failure.message
          : '核销结果未知。') + ' 暂停发药，刷新队列并核实原订单。',
      )
    }
    inspect()
    queue.value = []
    notice.value = '订单 ' + row.order_no + ' 已核销。'
    await load(page.value)
  })
}
onMounted(() => {
  timer = setInterval(() => {
    if (online.value && !busy.value && !selected.value && !error.value) run(() => load(page.value))
  }, 15000)
})
onUnmounted(() => {
  clearInterval(timer)
  logout()
})
</script>

<template>
  <main class="pharmacy">
    <header class="bar">
      <div class="bar-inner">
        <span class="bar-date">{{ today }}</span>
        <button v-if="online" type="button" :disabled="busy" @click="logout">退出登录</button>
      </div>
    </header>

    <section v-if="!online" class="login-view" aria-label="药房登录">
      <div class="login-inner">
        <div class="login-visual">
          <img :src="clinicAtrium" alt="医院门诊大厅" />
        </div>
        <form class="login-card" @submit.prevent="login">
          <div class="login-content">
            <div class="login-head">
              <span class="brand-mark">
                <svg class="hospital-mark" viewBox="0 0 48 48" aria-hidden="true">
                  <circle cx="24" cy="24" r="21" fill="#f5fbf5" stroke="#83b68b" stroke-width="2" />
                  <path d="M19 11h10v8h8v10h-8v8H19v-8h-8V19h8z" fill="#287c39" />
                </svg>
              </span>
              <div>
                <h1>药房工作站登录</h1>
                <p>云脑医疗药房工作站</p>
              </div>
            </div>
            <p class="login-desc">请输入药房专用凭据，进入待发药队列。</p>
            <label class="field-label" for="pharmacy-credential">工作站凭据</label>
            <el-input
              id="pharmacy-credential"
              v-model="password"
              type="password"
              size="large"
              :prefix-icon="Lock"
              required
              autocomplete="off"
              placeholder="输入药房专用凭据"
            />
            <el-alert
              v-if="error"
              class="login-error"
              :title="error"
              type="error"
              :closable="false"
              show-icon
            />
            <el-button
              class="login-submit"
              type="primary"
              size="large"
              native-type="submit"
              :icon="Right"
              :loading="busy"
              >登录</el-button
            >
            <p class="login-note">凭据仅用于本次会话，不会保存到本机。</p>
          </div>
        </form>
      </div>
    </section>

    <template v-else>
      <header class="brand-bar">
        <div class="brand-bar-inner">
          <div class="brand-identity">
            <svg class="hospital-mark" viewBox="0 0 48 48" aria-hidden="true">
              <circle cx="24" cy="24" r="21" fill="#f5fbf5" stroke="#83b68b" stroke-width="2" />
              <path d="M19 11h10v8h8v10h-8v8H19v-8h-8V19h8z" fill="#287c39" />
            </svg>
            <div class="brand-copy">
              <strong>云脑医疗</strong>
              <small>药房工作站</small>
            </div>
          </div>
          <div class="brand-photo" aria-hidden="true">
            <img :src="clinicAtrium" alt="" />
          </div>
        </div>
      </header>

      <section class="desk">
      <form v-if="selected" class="review" @submit.prevent="dispense">
        <div class="toolbar">
          <div class="toolbar-heading">
            <h1>发药核对</h1>
            <span class="toolbar-count">订单编号 {{ selected.order_no }}</span>
          </div>
          <el-button :icon="ArrowLeft" :disabled="busy" native-type="button" @click="refresh()"
            >返回队列</el-button
          >
        </div>
        <el-alert
          v-if="notice"
          class="status-alert"
          :title="notice"
          type="success"
          :closable="false"
          show-icon
        />
        <el-alert
          v-if="error"
          class="status-alert"
          :title="error"
          type="error"
          :closable="false"
          show-icon
        />
        <div class="review-card">
          <el-table :data="selected.items" row-key="drug_id" border class="items-table">
            <el-table-column label="药品名称" min-width="200">
              <template #default="{ row }">
                <strong>{{ row.drug_name || '药品编号 ' + row.drug_id }}</strong>
              </template>
            </el-table-column>
            <el-table-column label="规格" min-width="150">
              <template #default="{ row }">{{ row.spec || '规格未提供' }}</template>
            </el-table-column>
            <el-table-column label="数量" width="90" align="center">
              <template #default="{ row }"><strong>{{ row.boxes }} 盒</strong></template>
            </el-table-column>
            <el-table-column label="用法用量" min-width="240">
              <template #default="{ row }">
                {{ row.dosage || '用量未提供' }}，{{ row.frequency || '频次未提供' }}，{{
                  row.duration || '疗程未提供'
                }}
              </template>
            </el-table-column>
          </el-table>
          <fieldset class="checklist">
            <legend>发药前逐项核对</legend>
            <el-checkbox-group v-model="checked" :disabled="busy" class="checklist-group">
              <el-checkbox v-for="text in checklist" :key="text" :value="text">{{ text }}</el-checkbox>
            </el-checkbox-group>
            <p class="checklist-note">核对仅适用于本次窗口发药，资料不全请先联系开方医生。</p>
            <div class="pickup">
              <div class="pickup-field">
                <label for="pickup-code">取药码</label>
                <el-input
                  id="pickup-code"
                  class="pickup-code"
                  v-model="code"
                  required
                  autocomplete="off"
                  maxlength="11"
                  placeholder="PICK-XXXXXX"
                />
              </div>
              <el-button
                type="primary"
                native-type="submit"
                :loading="busy"
                :disabled="!selected.items.length || !verified"
                >确认发药</el-button
              >
            </div>
          </fieldset>
        </div>
      </form>

      <template v-else>
        <div class="toolbar">
          <div class="toolbar-heading">
            <h1>待发药队列</h1>
            <span class="toolbar-count">共 {{ total }} 笔</span>
          </div>
          <el-button :icon="Refresh" :loading="busy" @click="refresh()">刷新队列</el-button>
        </div>
        <el-alert
          v-if="notice"
          class="status-alert"
          :title="notice"
          type="success"
          :closable="false"
          show-icon
        />
        <el-alert
          v-if="error"
          class="status-alert"
          :title="error"
          type="error"
          :closable="false"
          show-icon
        />
        <el-table
          :data="queue"
          row-key="order_no"
          border
          class="queue-table"
        >
          <el-table-column label="缴费时间" width="180">
            <template #default="{ row }">{{ time(row.paid_at_ms) }}</template>
          </el-table-column>
          <el-table-column label="订单编号" min-width="180">
            <template #default="{ row }"><span class="order-no">{{ row.order_no }}</span></template>
          </el-table-column>
          <el-table-column label="来源" width="100">
            <template #default="{ row }">
              <el-tag size="small" effect="plain" :type="row.source === 'OUTPATIENT' ? 'success' : 'primary'">
                {{ source(row) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="药品" min-width="260">
            <template #default="{ row }">
              <div class="drug-lines">
                <span v-for="item in row.items" :key="item.drug_id">
                  {{ item.drug_name || '药品编号 ' + item.drug_id }}　{{ item.boxes }} 盒
                </span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="120" align="center">
            <template #default="{ row }">
              <el-button size="small" type="primary" :disabled="busy" @click="inspectRow(row)"
                >核对药品</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <el-empty
              :image-size="72"
              :description="busy ? '正在读取队列' : error ? '请重新刷新' : '暂无待发药订单'"
            />
          </template>
        </el-table>
        <footer class="pager">
          <span>第 {{ page }} 页，共 {{ pageCount }} 页</span>
          <div class="pager-actions">
            <el-button :disabled="page <= 1 || busy" @click="refresh(page - 1)">上一页</el-button>
            <el-button :disabled="page * pageSize >= total || busy" @click="refresh(page + 1)"
              >下一页</el-button
            >
          </div>
        </footer>
      </template>
      </section>
    </template>
  </main>
</template>

<style src="./pharmacy-desk/PharmacyDesk.base.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.layout.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.login.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.brand.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.queue.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.review.css"></style>
<style scoped src="./pharmacy-desk/PharmacyDesk.responsive.css"></style>
