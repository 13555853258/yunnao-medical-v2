<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import CameraScan from './CameraScan.vue'
import { normalizeCode, redeem, verifyTerminal } from './pickup'

const token = ref('')
const credential = ref('')
const input = ref('')
const field = ref()
const receipt = ref()
const scanning = ref(false)
const busy = ref(false)
const error = ref('')
const seconds = ref(0)
const success = ref(false)
const total = computed(() => receipt.value?.items.reduce((sum, item) => sum + item.boxes, 0))
const done = computed(() => receipt.value?.status === 'PICKED_UP')
let timer
let controller

function reset() {
  clearInterval(timer)
  controller?.abort()
  controller = undefined
  busy.value = success.value = scanning.value = false
  receipt.value = undefined
  error.value = input.value = ''
  seconds.value = 0
  nextTick(() => field.value?.focus())
}

function expire(time) {
  clearInterval(timer)
  seconds.value = time
  timer = setInterval(() => {
    if (--seconds.value <= 0) reset()
  }, 1000)
}

async function enable() {
  const key = credential.value.trim()
  if (!key || busy.value) return
  busy.value = true
  error.value = credential.value = ''
  const req = new AbortController()
  controller = req
  const timeout = setTimeout(() => req.abort(), 10000)
  try {
    await verifyTerminal(key, req.signal)
    if (req !== controller) return
    token.value = key
    reset()
  } catch (e) {
    if (req === controller) error.value = e.lock ? e.message : '无法启用终端，请检查网关配置后重试。'
  } finally {
    clearTimeout(timeout)
    if (req === controller) busy.value = false
  }
}

function lock() {
  token.value = credential.value = ''
  reset()
}

function manual(message = '') {
  scanning.value = false
  error.value = message
  nextTick(() => field.value?.focus())
}

function camera() {
  error.value = input.value = ''
  scanning.value = true
  expire(60)
}

function scan(code) {
  input.value = code
  return submit(false)
}

async function submit(confirm) {
  if (busy.value || !!receipt.value !== confirm || done.value) return
  const code = normalizeCode(input.value)
  if (!code) {
    error.value = '请填写取药码末六位，或输入完整取药码。'
    return
  }
  clearInterval(timer)
  input.value = code
  scanning.value = false
  error.value = ''
  busy.value = true
  controller = new AbortController()
  const req = controller
  const timeout = setTimeout(() => req.abort(), 10000)
  try {
    const result = await redeem(code, token.value, confirm, req.signal)
    if (req !== controller) return
    receipt.value = result
    success.value = confirm
    expire(done.value ? 12 : 60)
  } catch (e) {
    if (req !== controller) return
    if (e.lock) lock()
    else reset()
    error.value = e instanceof TypeError || e.name === 'AbortError'
      ? (confirm ? '取药结果尚未确认，请重新扫码核对状态。' : '无法连接取药服务，请检查网络后重试。')
      : e.message
  } finally {
    clearTimeout(timeout)
    if (req === controller) busy.value = false
  }
}

function hide() {
  if (document.hidden && !busy.value) reset()
}
onMounted(() => document.addEventListener('visibilitychange', hide))
onUnmounted(() => {
  document.removeEventListener('visibilitychange', hide)
  clearInterval(timer)
  controller?.abort()
})
</script>

<template>
  <header>
    <div class="brand">
      <svg class="brand-logo" viewBox="0 0 48 48" aria-hidden="true">
        <path fill="currentColor" opacity=".22" d="M24 4C13.6 4 5 12.6 5 23c0 8.7 5.7 16.1 13.5 18.8L24 44l5.5-2.2C37.3 39.1 43 31.7 43 23 43 12.6 34.4 4 24 4Z"/>
        <path fill="currentColor" d="M21 12h6v9h9v6h-9v9h-6v-9h-9v-6h9z"/>
      </svg>
      云脑医疗
    </div>
    <span class="terminal">自助取药机</span>
    <button v-if="token" class="lock" :disabled="busy" @click="lock">锁定终端</button>
  </header>

  <main>
    <template v-if="!token">
      <form class="activate" @submit.prevent="enable">
        <h1>启用取药终端</h1>
        <p>请由药房工作人员输入本机的专用凭据。</p>
        <label for="credential">终端凭据</label>
        <input id="credential" v-model="credential" type="password" autocomplete="off" autofocus required :disabled="busy" />
        <button class="primary" :disabled="!credential.trim() || busy">{{ busy ? '验证中…' : '启用终端' }}</button>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </form>
    </template>
    <template v-else>
      <ol class="steps">
        <li :class="{ active: !receipt }"><b>1</b>出示取药码</li>
        <li :class="{ active: receipt && !done }"><b>2</b>核对药品</li>
        <li :class="{ active: done }"><b>3</b>完成取药</li>
      </ol>
      <section v-if="done" class="result">
        <span class="check" aria-hidden="true">
          <svg viewBox="0 0 32 32"><path d="m8 17 6 6 11-13" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </span>
        <h1>{{ success ? '模拟取药完成' : '此订单已取药' }}</h1>
        <p>{{ success ? '请核对药品数量，离开前带好随身物品。' : '取药码已核销，无法再次取药。' }}</p>
        <button class="primary" @click="reset">返回首页（{{ seconds }} 秒）</button>
      </section>
      <section v-else-if="receipt">
        <h1>请核对药品和数量</h1>
        <p>取药码尾号 {{ input.slice(-4) }}　共 {{ receipt.items.length }} 种药品，{{ total }} 盒</p>
        <table>
          <thead><tr><th>药品名称</th><th>规格</th><th>盒数</th></tr></thead>
          <tbody><tr v-for="(item, i) in receipt.items" :key="i">
            <td>{{ item.drug_name || '历史处方药品' }}</td><td>{{ item.spec || '未记录' }}</td><td>{{ item.boxes }}</td>
          </tr></tbody>
        </table>
        <p class="warning">确认后取药码将失效，已取药订单不可退款。</p>
        <div class="actions">
          <button :disabled="busy" @click="reset">取消（{{ seconds }} 秒）</button>
          <button class="primary" :disabled="busy" @click="submit(true)">{{ busy ? '正在核销…' : '确认模拟取药' }}</button>
        </div>
      </section>
      <section v-else>
        <h1>请出示取药码</h1>
        <p>在患者端打开「缴费取药」，选择待取药的订单。</p>
        <div class="choices">
          <div class="scan">
            <CameraScan v-if="scanning" @scan="scan" @failed="manual" />
            <template v-else>
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <path d="M5 32V5h27m56 0h27v27M5 88v27h27m56 0h27V88" fill="none" stroke="currentColor" stroke-width="4"/>
                <path fill-rule="evenodd" fill="currentColor" d="M20 20h33v33H20zm7 7v19h19V27zm5 5h9v9h-9zM67 20h33v33H67zm7 7v19h19V27zm5 5h9v9h-9zM20 67h33v33H20zm7 7v19h19V74zm5 5h9v9h-9zM67 67h12v12H67zm21 0h12v12H88zM67 88h12v12H67zm21 0h12v12H88z"/>
              </svg>
            </template>
            <button :disabled="busy" @click="scanning ? manual() : camera()">{{ scanning ? '关闭摄像头' : '开启摄像头扫码' }}</button>
          </div>
          <form @submit.prevent="submit(false)">
            <label for="pickup">输入取药码</label>
            <input id="pickup" ref="field" v-model="input" placeholder="PICK-XXXXXX" autocomplete="off"
                   maxlength="32" autocapitalize="characters" spellcheck="false" :disabled="busy" @input="expire(60)" />
            <p>可输入末六位，或使用扫码枪扫描后按回车。</p>
            <button class="primary" :disabled="!input.trim() || busy">{{ busy ? '正在核对…' : '查询药品' }}</button>
          </form>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
      </section>
    </template>
  </main>
  <footer>演示终端仅模拟取药，如有疑问请联系药房工作人员。</footer>
</template>
