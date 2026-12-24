<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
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
const verified = computed(
  () => checked.value.length === checklist.length && codeFormat.test(code.value.trim().toUpperCase()),
)
const time = (ms: number) =>
  new Date(ms).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false })
const source = (row: DispenseOrder) => (row.source === 'OUTPATIENT' ? '门诊' : '在线问诊')
let timer: ReturnType<typeof setInterval>

function inspect(row?: DispenseOrder) {
  selected.value = row
  checked.value = []
  code.value = notice.value = error.value = ''
}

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
    <div class="bar">
      <div>
        <span>云脑医疗药房工作站</span
        ><button v-if="online" :disabled="busy" @click="logout">退出登录</button>
      </div>
    </div>
    <form v-if="!online" class="login" @submit.prevent="login">
      <h1>药房登录</h1>
      <label
        >工作站凭据<input
          type="password"
          v-model="password"
          required
          autocomplete="off"
          placeholder="输入药房专用凭据"
      /></label>
      <p v-if="error" role="alert">{{ error }}</p>
      <el-button native-type="submit" type="primary" :loading="busy">登录</el-button>
    </form>
    <div v-else class="desk">
      <header>
        <h1>待发药队列</h1>
        <span>共 {{ total }} 笔</span>
        <el-button :loading="busy" :disabled="!!selected" @click="refresh()">刷新队列</el-button>
      </header>
      <p v-if="notice" role="status">{{ notice }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <form v-if="selected" class="review" @submit.prevent="dispense">
        <header>
          <h2>发药核对</h2>
          <span>{{ selected.order_no }}</span>
          <el-button :disabled="busy" native-type="button" @click="refresh()">返回队列</el-button>
        </header>
        <article v-for="item in selected.items" :key="item.drug_id">
          <strong>{{ item.drug_name || '药品编号 ' + item.drug_id }}</strong>
          <span>{{ item.spec || '规格未提供' }}</span><b>{{ item.boxes }} 盒</b>
          <span
            >{{ item.dosage || '用量未提供' }}　{{ item.frequency || '频次未提供' }}　{{
              item.duration || '疗程未提供'
            }}</span
          >
        </article>
        <fieldset :disabled="busy">
          <legend>发药前逐项核对</legend>
          <label v-for="text in checklist" :key="text"
            ><input v-model="checked" type="checkbox" :value="text" />{{ text }}</label
          >
          <p>核对仅适用于本次窗口发药，资料不全请先联系开方医生。</p>
          <div class="pickup">
            <label
              >取药码<input
                class="pickup-code"
                v-model="code"
                required
                autocomplete="off"
                maxlength="11"
                placeholder="PICK-XXXXXX"
            /></label>
            <el-button
              type="primary"
              native-type="submit"
              :loading="busy"
              :disabled="!selected.items.length || !verified"
              >确认发药</el-button
            >
          </div>
        </fieldset>
      </form>
      <template v-else>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>缴费时间</th>
                <th>订单编号</th>
                <th>来源</th>
                <th>药品</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in queue" :key="row.order_no">
                <td>{{ time(row.paid_at_ms) }}</td>
                <td>{{ row.order_no }}</td>
                <td>{{ source(row) }}</td>
                <td>
                  <div v-for="item in row.items" :key="item.drug_id">
                    {{ item.drug_name || '药品编号 ' + item.drug_id }}　{{ item.boxes }} 盒
                  </div>
                </td>
                <td>
                  <el-button size="small" type="primary" :disabled="busy" @click="inspect(row)"
                    >核对药品</el-button
                  >
                </td>
              </tr>
              <tr v-if="!queue.length">
                <td class="empty" colspan="5">
                  {{ busy ? '正在读取队列' : error ? '请重新刷新' : '暂无待发药订单' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <footer>
          <el-button :disabled="page <= 1 || busy" @click="refresh(page - 1)">上一页</el-button>
          第 {{ page }} 页
          <el-button :disabled="page * pageSize >= total || busy" @click="refresh(page + 1)"
            >下一页</el-button
          >
        </footer>
      </template>
    </div>
  </main>
</template>

<style>
body {
  margin: 0;
  background: #fff;
}
</style>
<style scoped>
.pharmacy {
  --el-color-primary: #167346;
  --el-border-radius-base: 2px;
  font:
    14px/1.6 'Microsoft Yahei',
    'PingFang SC',
    sans-serif;
  color: #242724;
  overflow-wrap: anywhere;
}
.bar {
  background: #287c39;
  color: white;
}
.bar > div,
.desk {
  max-width: 1380px;
  padding: 0 4%;
  margin: auto;
}
.bar > div,
header,
footer,
article,
.pickup {
  display: flex;
  gap: 14px;
  align-items: center;
  flex-wrap: wrap;
}
.bar > div {
  height: 38px;
  justify-content: space-between;
}
.bar button {
  cursor: pointer;
  font: inherit;
  border: none;
  background: none;
  color: white;
}
.login {
  max-width: 360px;
  background: #f6f9f7;
  padding: 20px;
  margin: 12vh auto;
  border: 1px solid #d7e2d9;
}
h1 {
  font-size: 22px;
}
h2 {
  font-size: 17px;
}
header .el-button {
  margin-left: auto;
}
input {
  font: inherit;
}
input:not([type='checkbox']) {
  display: block;
  padding: 8px;
  border: 1px solid #c8d2cc;
  box-sizing: border-box;
  width: 100%;
}
input[type='password'] {
  margin: 8px 0 14px;
}
[role='alert'] {
  color: #ae3d1a;
}
[role='status'] {
  color: #167346;
}
.review {
  border: 1px solid #d7e2d9;
  padding: 0 14px 12px;
}
article {
  border-top: 1px solid #d7e2d9;
  padding: 10px 0;
}
fieldset {
  border: 0;
  border-top: 1px solid #d7e2d9;
  padding: 12px 0;
  min-width: 0;
}
legend {
  padding: 4px 8px 4px 0;
  font-weight: 600;
}
fieldset > label {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  margin: 0 18px 6px 0;
}
.pickup {
  align-items: end;
}
.pickup-code {
  text-transform: uppercase;
}
.table-wrap {
  overflow: auto;
}
table {
  border-collapse: collapse;
  width: 100%;
  min-width: 760px;
  text-align: left;
}
th {
  background: #edf4ef;
}
td,
th {
  border: 1px solid #cddbd0;
  padding: 10px 12px;
}
td:last-child,
th:last-child {
  width: 100px;
  text-align: center;
}
td.empty {
  height: 120px;
  color: #69736c;
}
footer {
  justify-content: flex-end;
  margin-top: 16px;
}
</style>
