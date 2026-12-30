<script setup>
import { computed, onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { gateway } from '../../api/online'

const pageSize = 20
const page = ref(1)
const rows = ref([])
const hasMore = ref(false)
const canEdit = ref(false)
const loading = ref(false)
const loadError = ref('')
const selected = ref()
const stock = ref('')
const status = ref(1)
const saving = ref(false)
const saveError = ref('')
const conflict = ref(false)
const dateTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  dateStyle: 'short',
  timeStyle: 'medium',
  hour12: false,
})
const valid = computed(() => /^\d+$/.test(stock.value) && Number(stock.value) <= 2147483647)
const changed = computed(
  () =>
    selected.value &&
    (Number(stock.value) !== selected.value.stock || status.value !== selected.value.status),
)

async function load(next = page.value) {
  if (loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    // One extra row determines whether a next page exists without a count query.
    const result = await gateway(
      '/doctor/inventory?limit=' + (pageSize + 1) + '&offset=' + (next - 1) * pageSize,
    )
    canEdit.value = result.can_edit === true
    hasMore.value = result.drugs.length > pageSize
    rows.value = result.drugs.slice(0, pageSize)
    page.value = next
  } catch (e) {
    canEdit.value = false
    loadError.value = e.message
  } finally {
    loading.value = false
  }
}

function edit(row) {
  if (loading.value || !canEdit.value || saving.value) return
  selected.value = row
  stock.value = String(row.stock)
  status.value = row.status
  saveError.value = ''
  conflict.value = false
}

async function save() {
  if (!canEdit.value || !valid.value || !changed.value || conflict.value || saving.value) return
  const row = selected.value
  saving.value = true
  saveError.value = ''
  try {
    await gateway('/doctor/inventory/' + encodeURIComponent(row.drug_id) + '/stock', {
      method: 'PUT',
      data: { stock: Number(stock.value), status: status.value, data_version: row.data_version },
    })
    selected.value = undefined
    ElMessage.success('库存已更新')
    await load()
  } catch (e) {
    conflict.value = e.code === 40901 || e.code === 40401
    saveError.value = conflict.value ? '库存已变动或药品已移除，请刷新列表后重新核对。' : e.message
  } finally {
    saving.value = false
  }
}

function reloadList() {
  selected.value = undefined
  load()
}

onMounted(() => load())
</script>

<template>
  <div class="history-page">
    <header class="business-page-heading">
      <h1>药品库存</h1>
      <span v-if="!loading && !loadError">{{
        canEdit ? '可调整库存及在售状态' : '当前账号仅可查询'
      }}</span>
      <el-button :loading="loading" @click="load()">刷新列表</el-button>
    </header>
    <el-alert v-if="loadError" :title="loadError" type="error" :closable="false" />
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>药品编号</th>
            <th>药品通用名</th>
            <th>规格</th>
            <th>单价（元）</th>
            <th>库存（盒）</th>
            <th>状态</th>
            <th>更新时间</th>
            <th v-if="canEdit">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.drug_id">
            <td>{{ row.drug_id }}</td>
            <td>{{ row.name }}</td>
            <td>{{ row.spec }}</td>
            <td>{{ (row.unit_price_cents / 100).toFixed(2) }}</td>
            <td>{{ row.stock }}</td>
            <td :class="{ warning: !row.status || !row.stock }">
              {{ !row.status ? '停售' : row.stock ? '在售' : '缺货' }}
            </td>
            <td>{{ dateTime.format(row.updated_at_ms) }}</td>
            <td v-if="canEdit">
              <el-button type="primary" size="small" :disabled="loading || saving" @click="edit(row)"
                >调整库存</el-button
              >
            </td>
          </tr>
          <tr v-if="!rows.length">
            <td class="empty" :colspan="canEdit ? 8 : 7">
              {{ loading ? '正在读取库存' : loadError ? '库存读取失败' : '暂无药品' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <footer>
      <el-button size="small" :disabled="page === 1 || loading" @click="load(page - 1)"
        >上一页</el-button
      >
      <span>第 {{ page }} 页</span>
      <el-button size="small" :disabled="!hasMore || loading" @click="load(page + 1)">下一页</el-button>
    </footer>
    <el-dialog
      v-if="selected"
      :model-value="true"
      title="调整药品库存"
      width="min(460px, 94vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!saving"
      :show-close="!saving"
      @close="selected = undefined"
    >
      <form @submit.prevent="save">
        <strong>{{ selected.name }}　{{ selected.spec }}</strong>
        <p>
          当前库存 {{ selected.stock }} 盒，{{
            selected.status ? '在售' : '停售'
          }}。请输入调整后的总盒数。
        </p>
        <label
          >库存（盒）<input
            v-model.trim="stock"
            inputmode="numeric"
            maxlength="10"
            required
            :disabled="saving || conflict"
        /></label>
        <label
          >销售状态
          <select v-model="status" :disabled="saving || conflict">
            <option :value="1">在售</option>
            <option :value="0">停售</option>
          </select>
        </label>
        <p v-if="!valid" class="warning">请输入 0 至 2147483647 之间的整数。</p>
        <p v-if="saveError" class="warning" role="alert">{{ saveError }}</p>
        <footer>
          <el-button :disabled="saving" @click="selected = undefined">取消</el-button>
          <el-button v-if="conflict" type="primary" @click="reloadList">刷新列表</el-button>
          <el-button
            v-else
            type="primary"
            native-type="submit"
            :loading="saving"
            :disabled="!changed || !valid"
            >确认调整</el-button
          >
        </footer>
      </form>
    </el-dialog>
  </div>
</template>

<style scoped>
.business-page-heading {
  align-items: center;
}
.business-page-heading button {
  margin-left: auto;
}
.table-wrap {
  overflow-x: auto;
}
table {
  width: 100%;
  min-width: 860px;
  border-collapse: collapse;
  text-align: left;
}
td,
th {
  padding: 9px 12px;
  border: 1px solid #cddbd0;
}
th {
  background: #edf4ef;
  color: #365240;
  white-space: nowrap;
  font-weight: 600;
}
tbody tr:hover {
  background: var(--yn-hover);
}
.warning {
  color: #b14322;
}
.empty {
  height: 144px;
  color: var(--yn-muted);
  text-align: center;
}
footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
  margin-top: 16px;
}
form {
  display: grid;
  gap: 14px;
}
form label {
  display: grid;
  align-items: center;
  grid-template-columns: 100px 1fr;
}
input,
select {
  width: 100%;
  min-width: 0;
  height: 34px;
  border: 1px solid var(--yn-line);
  padding: 0 8px;
  font: inherit;
  color: var(--yn-ink);
  background: var(--yn-paper);
}
</style>
