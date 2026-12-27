<template>
  <el-dialog
    :model-value="modelValue"
    title="创建医嘱套餐模板"
    width="860px"
    :close-on-click-modal="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <div class="ca-dialog-tip">
      模板发布后状态为 PUBLISHED，可包含 1–50 条医嘱（ORDER / MEDICATION_ORDER）或通用临床申请（CLINICAL_REQUEST，仅检验/影像）。
      展开套餐时服务端会在单个事务中创建套餐父记录与全部子记录，子记录状态为 SUBMITTED。
    </div>
    <div v-if="error" class="ca-dialog-error" role="alert">{{ error }}</div>
    <el-form class="ca-dialog-form" label-position="top" @submit.prevent="submit">
      <el-form-item label="套餐名称（必填）" required>
        <el-input v-model="form.name" maxlength="128" placeholder="例如 社区获得性肺炎套餐" :disabled="submitting" />
      </el-form-item>
      <div v-for="(item, index) in form.items" :key="index" class="os-item">
        <div class="os-item-head">
          <strong>第 {{ index + 1 }} 条</strong>
          <el-button v-if="form.items.length > 1" size="small" type="danger" link :disabled="submitting" @click="removeItem(index)">删除该条目</el-button>
        </div>
        <div class="sp-grid">
          <el-form-item label="条目类型（必填）" required>
            <el-select v-model="item.resource_type" style="width: 100%" :disabled="submitting">
              <el-option v-for="option in ORDER_SET_ITEM_TYPES" :key="option.value" :label="option.label" :value="option.value" />
            </el-select>
          </el-form-item>
          <el-form-item label="优先级（必填）" required>
            <el-select v-model="item.priority" style="width: 100%" :disabled="submitting">
              <el-option
                v-for="option in INPATIENT_PRIORITY_OPTIONS"
                :key="option"
                :label="PRIORITY_LABELS[option] || option"
                :value="option"
              />
            </el-select>
          </el-form-item>

          <template v-if="item.resource_type === 'ORDER'">
            <el-form-item label="医嘱类型（必填）" required>
              <el-select v-model="item.order_kind" style="width: 100%" :disabled="submitting">
                <el-option label="长期医嘱" value="LONG_TERM" />
                <el-option label="临时医嘱" value="TEMPORARY" />
              </el-select>
            </el-form-item>
            <el-form-item label="医嘱内容（必填）" required>
              <el-input v-model="item.content" maxlength="2000" placeholder="例如 监测血压 q4h" :disabled="submitting" />
            </el-form-item>
          </template>

          <template v-else-if="item.resource_type === 'MEDICATION_ORDER'">
            <el-form-item label="药品名称（必填，需在药房目录中）" required>
              <el-input v-model="item.drug_name" maxlength="128" placeholder="例如 阿莫西林胶囊" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="单次剂量（必填，含正数）" required>
              <el-input v-model="item.dose" maxlength="64" placeholder="例如 0.5 g" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="给药途径（必填）" required>
              <el-select v-model="item.route" filterable allow-create default-first-option style="width: 100%" :disabled="submitting">
                <el-option v-for="route in ROUTE_OPTIONS" :key="route" :label="route" :value="route" />
              </el-select>
            </el-form-item>
            <el-form-item label="频次（必填）" required>
              <el-input v-model="item.frequency" maxlength="64" placeholder="例如 tid" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="盒数（1–1000）" required>
              <el-input-number v-model="item.boxes" :min="1" :max="1000" style="width: 100%" :disabled="submitting" />
            </el-form-item>
          </template>

          <template v-else-if="item.resource_type === 'CLINICAL_REQUEST'">
            <el-form-item label="申请类别（必填）" required>
              <el-select v-model="item.request_kind" style="width: 100%" :disabled="submitting">
                <el-option v-for="kind in GENERAL_CLINICAL_REQUEST_KINDS" :key="kind.value" :label="kind.label" :value="kind.value" />
              </el-select>
            </el-form-item>
            <el-form-item label="申请项目（可选，逗号或换行分隔）">
              <el-input v-model="item.items" maxlength="500" placeholder="例如 血常规、C 反应蛋白" :disabled="submitting" />
            </el-form-item>
            <el-form-item label="申请内容摘要（必填）" required class="sp-grid-full">
              <el-input v-model="item.summary" maxlength="2000" :disabled="submitting" />
            </el-form-item>
          </template>
        </div>
      </div>
      <el-button plain size="small" :disabled="submitting || form.items.length >= 50" @click="addItem">添加套餐条目</el-button>
    </el-form>
    <template #footer>
      <el-button :disabled="submitting" @click="$emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">发布套餐模板</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createDoctorOrderSetTemplate } from '@/api/inpatient'
import {
  GENERAL_CLINICAL_REQUEST_KINDS,
  GENERAL_CLINICAL_REQUEST_KIND_VALUES,
  INPATIENT_PRIORITY_OPTIONS,
  ORDER_SET_ITEM_TYPES,
  PRIORITY_LABELS,
  splitListInput
} from '@/utils/caseAssistant'

const props = defineProps({
  modelValue: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'created'])

const ROUTE_OPTIONS = ['PO', 'IV', 'IM', 'SC', 'IH', 'INHALED', 'TOPICAL', 'RECTAL', 'SL', 'OTHER', '口服', '静脉', '肌内', '皮下', '雾化', '外用']
const submitting = ref(false)
const error = ref('')
const form = reactive({ name: '', items: [] })

function blankItem() {
  return {
    resource_type: 'ORDER',
    priority: 'NORMAL',
    order_kind: 'LONG_TERM',
    content: '',
    drug_name: '',
    dose: '',
    route: 'PO',
    frequency: '',
    boxes: 1,
    request_kind: 'LAB',
    items: '',
    summary: ''
  }
}

watch(() => props.modelValue, (visible) => {
  if (!visible) return
  form.name = ''
  form.items = [blankItem()]
  error.value = ''
})

function addItem() {
  if (form.items.length >= 50) return
  form.items.push(blankItem())
}

function removeItem(index) {
  if (form.items.length <= 1) return
  form.items.splice(index, 1)
}

function buildItems() {
  const built = []
  for (let index = 0; index < form.items.length; index += 1) {
    const item = form.items[index]
    const type = item.resource_type
    let orderData = null
    if (type === 'ORDER') {
      if (!item.content.trim()) return { error: `第 ${index + 1} 条医嘱必须填写医嘱内容` }
      orderData = { order_kind: item.order_kind, content: item.content.trim(), summary: item.content.trim() }
    } else if (type === 'MEDICATION_ORDER') {
      if (!item.drug_name.trim() || !item.dose.trim() || !String(item.route || '').trim() || !item.frequency.trim()) {
        return { error: `第 ${index + 1} 条药品医嘱必须填写药品名称、剂量、给药途径和频次` }
      }
      const boxes = Number(item.boxes)
      if (!Number.isInteger(boxes) || boxes < 1 || boxes > 1000) {
        return { error: `第 ${index + 1} 条药品医嘱盒数必须为 1–1000 的整数` }
      }
      orderData = {
        drug_name: item.drug_name.trim(),
        dose: item.dose.trim(),
        route: String(item.route).trim(),
        frequency: item.frequency.trim(),
        boxes
      }
    } else if (type === 'CLINICAL_REQUEST') {
      if (!GENERAL_CLINICAL_REQUEST_KIND_VALUES.includes(item.request_kind)) {
        return { error: `第 ${index + 1} 条临床申请仅支持检验（LAB）或影像检查（IMAGING）` }
      }
      if (!item.summary.trim()) return { error: `第 ${index + 1} 条临床申请必须填写申请内容摘要` }
      orderData = {
        request_kind: item.request_kind,
        items: splitListInput(item.items),
        summary: item.summary.trim()
      }
    } else {
      return { error: `第 ${index + 1} 条类型不受支持` }
    }
    built.push({ resource_type: type, priority: item.priority, order_data: orderData })
  }
  return { items: built }
}

async function submit() {
  if (submitting.value) return null
  error.value = ''
  if (!form.name.trim()) {
    error.value = '请填写套餐名称'
    return null
  }
  if (form.items.length === 0) {
    error.value = '套餐至少需要一条医嘱或临床申请'
    return null
  }
  const built = buildItems()
  if (built.error) {
    error.value = built.error
    return null
  }
  submitting.value = true
  try {
    const result = await createDoctorOrderSetTemplate({
      name: form.name.trim(),
      items_json: JSON.stringify(built.items)
    })
    emit('update:modelValue', false)
    ElMessage.success('已发布医嘱套餐模板')
    emit('created', result?.template || result?.record || null)
    return true
  } catch (failure) {
    error.value = failure?.message || '发布医嘱套餐模板失败'
    return null
  } finally {
    submitting.value = false
  }
}
</script>

<style scoped>
.sp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 16px; }
.sp-grid-full { grid-column: 1 / -1; }
.os-item { margin-bottom: 14px; padding: 10px 12px 2px; border: 1px solid #e1e7e2; border-radius: 3px; background: #fafcfa; }
.os-item-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; color: #34443a; font-size: 13px; }
@media (max-width: 640px) { .sp-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
