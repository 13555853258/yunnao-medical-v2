const samplePatients = [
  { name: '许知夏', gender: '女', age: 36, phone: '13800001001', allergy: '无已知过敏史' },
  { name: '程嘉树', gender: '男', age: 52, phone: '13800001002', allergy: '青霉素过敏' },
  { name: '唐婉清', gender: '女', age: 47, phone: '13800001003', allergy: '无已知过敏史' },
  { name: '叶明远', gender: '男', age: 29, phone: '13800001004', allergy: '头孢类药物慎用' },
  { name: '宋予安', gender: '女', age: 43, phone: '13800001005', allergy: '无已知过敏史' },
  { name: '季承泽', gender: '男', age: 58, phone: '13800001006', allergy: '阿司匹林不耐受' },
  { name: '顾南乔', gender: '女', age: 51, phone: '13800001007', allergy: '无已知过敏史' },
  { name: '秦之恒', gender: '男', age: 67, phone: '13800001008', allergy: '磺胺类药物过敏' },
  { name: '梁书昀', gender: '女', age: 39, phone: '13800001009', allergy: '无已知过敏史' },
  { name: '顾允初', gender: '男', age: 46, phone: '13800001010', allergy: '无已知过敏史' }
]

const seededNameIndex = {
  高思晗: 0,
  韩杰: 1,
  赵清: 2,
  郑行: 3,
  南栀: 4,
  杨海: 5,
  严明: 6,
  李素: 7,
  吴山: 8,
  姜序: 9
}

const pad = value => String(value).padStart(2, '0')

function dateOffset(days) {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  date.setDate(date.getDate() + days)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function timeOffset(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString()
}

function registration(id, patientIndex, dayOffset, timeSlot, status, minutesAgo) {
  const patient = samplePatients[patientIndex]
  const createTime = timeOffset(minutesAgo)
  return {
    id,
    patientId: 990000 + id,
    patientName: patient.name,
    patientGender: patient.gender,
    patientAge: patient.age,
    patientPhone: patient.phone,
    patientAllergyHistory: patient.allergy,
    doctorId: 1,
    doctorName: '张建国',
    departmentId: 1,
    departmentName: '心血管内科',
    registrationDate: dateOffset(dayOffset),
    timeSlot,
    status,
    createTime,
    updateTime: createTime,
    sampleData: true
  }
}

const todayRegistrations = [
  registration(990001, 0, 0, '上午', '就诊中', 48),
  registration(990002, 1, 0, '上午', '待就诊', 32),
  registration(990003, 2, 0, '下午', '待就诊', 20),
  registration(990004, 3, 0, '下午', '已就诊', 110)
]

const futureRegistrations = [
  registration(990005, 4, 1, '上午', '待就诊', 8),
  registration(990006, 5, 3, '下午', '待就诊', 28)
]

const historicalRegistrations = [
  registration(990007, 6, -2, '上午', '已就诊', 2 * 24 * 60),
  registration(990008, 7, -5, '下午', '已就诊', 5 * 24 * 60),
  registration(990009, 0, -10, '上午', '已取消', 10 * 24 * 60)
]

const allRegistrations = [...todayRegistrations, ...futureRegistrations, ...historicalRegistrations]
const registrationById = new Map(allRegistrations.map(item => [item.id, item]))

const medicalRecords = new Map([
  [990001, {
    id: 990001,
    registrationId: 990001,
    chiefComplaint: '间断头晕、头胀3天，测得血压偏高。',
    presentIllness: '近3天出现间断头晕和头胀，休息后稍缓解，无胸痛、气促或肢体麻木。',
    pastHistory: '有高血压病史，近期自行测量血压次数较少。',
    physicalExamination: '血压 148/92 mmHg，心率 78 次/分，神志清楚，双肺呼吸音清。',
    diagnosis: '血压升高，需结合后续检查评估。',
    treatment: '记录家庭血压，按医嘱规律用药，预约复诊评估。',
    familyHistory: '父亲有高血压病史，母亲无特殊家族史。',
    priorSummary: '2026-09-18 门诊复查：血压控制欠佳，建议规律监测。'
  }],
  [990004, {
    id: 990004,
    registrationId: 990004,
    chiefComplaint: '活动后心悸约1周。',
    presentIllness: '活动后偶有心悸，休息数分钟后缓解，无晕厥及明显胸痛。',
    pastHistory: '否认冠心病及心律失常病史。',
    physicalExamination: '血压 126/80 mmHg，心率 82 次/分，心律齐。',
    diagnosis: '心悸待查。',
    treatment: '建议完善心电图检查，减少浓茶和咖啡摄入，按时复诊。',
    familyHistory: '否认明确心律失常家族史。',
    priorSummary: '2026-11-02 体检：心电图窦性心律，未见明显异常。'
  }],
  [990007, {
    id: 990007,
    registrationId: 990007,
    chiefComplaint: '近两周偶有胸闷。',
    presentIllness: '胸闷多在快步行走后出现，休息后缓解，无持续胸痛。',
    pastHistory: '有血脂偏高史，既往未规律复查。',
    physicalExamination: '血压 132/84 mmHg，心率 76 次/分，心肺听诊未见明显异常。',
    diagnosis: '胸闷待查。',
    treatment: '完善心电图及血脂检查，避免剧烈运动，按预约复诊。',
    familyHistory: '母亲有高血压病史。',
    priorSummary: '2026-06-02 门诊检查：血脂偏高，建议规律复查。'
  }]
])

const examinations = new Map([
  [990001, [
    { id: 991001, itemName: '心电图', type: '检查', status: '已完成', result: '窦性心律，未见明显急性缺血性改变。', createTime: timeOffset(35) },
    { id: 991002, itemName: '血脂四项', type: '检验', status: '已完成', result: '总胆固醇轻度升高，建议结合临床随诊。', createTime: timeOffset(28) }
  ]],
  [990004, [
    { id: 991003, itemName: '心电图', type: '检查', status: '已完成', result: '窦性心律，心率 82 次/分。', createTime: timeOffset(110) }
  ]],
  [990007, [
    { id: 991004, itemName: '血脂四项', type: '检验', status: '已完成', result: '低密度脂蛋白胆固醇略高，建议门诊随访。', createTime: timeOffset(2 * 24 * 60) }
  ]]
])

const prescriptions = new Map([
  [990001, [{
    id: 992001,
    status: '已发药',
    totalAmount: '42.80',
    drugs: JSON.stringify([
      { medicineName: '氨氯地平片', specification: '5mg*14片', quantity: 1, unit: '盒', dosage: '遵医嘱口服，每日一次' },
      { medicineName: '缬沙坦胶囊', specification: '80mg*7粒', quantity: 1, unit: '盒', dosage: '遵医嘱口服，每日一次' }
    ]),
    createTime: timeOffset(40),
    dispenseTime: timeOffset(24)
  }]],
  [990007, [{
    id: 992002,
    status: '已发药',
    totalAmount: '28.50',
    drugs: JSON.stringify([
      { medicineName: '阿托伐他汀钙片', specification: '10mg*7片', quantity: 1, unit: '盒', dosage: '遵医嘱口服，每晚一次' }
    ]),
    createTime: timeOffset(2 * 24 * 60),
    dispenseTime: timeOffset(2 * 24 * 60 - 25)
  }]]
])

const scheduleSlots = Array.from({ length: 6 }, (_, index) => {
  const dayOffset = index + 1
  const afternoon = index % 2 === 1
  return {
    slotId: 993001 + index,
    doctorId: 1,
    doctorName: '张建国',
    title: '主任医师',
    departmentId: 1,
    departmentName: '心血管内科',
    date: dateOffset(dayOffset),
    timeSlot: afternoon ? '下午' : '上午',
    capacity: afternoon ? 12 : 16,
    remaining: afternoon ? 8 : 11,
    enabled: true,
    sampleData: true
  }
})

export const sampleExaminationCatalog = [
  { id: 994001, name: '血常规', type: '检验', price: 35, description: '白细胞、红细胞、血红蛋白、血小板等基础血液指标' },
  { id: 994002, name: '尿常规', type: '检验', price: 25, description: '尿蛋白、尿糖、尿酮体、尿潜血等指标' },
  { id: 994003, name: '心电图', type: '检查', price: 45, description: '用于心律失常、胸闷胸痛筛查' },
  { id: 994004, name: '胸部X线', type: '检查', price: 90, description: '用于肺部感染、胸痛等影像学筛查' },
  { id: 994005, name: '腹部彩超', type: '检查', price: 120, description: '用于肝胆胰脾肾等腹部器官筛查' },
  { id: 994006, name: '肝功能', type: '检验', price: 86, description: '转氨酶、胆红素、白蛋白等肝脏功能指标' }
  ,{ id: 994007, name: '肾功能', type: '检验', price: 72, description: '肌酐、尿素氮、尿酸等肾脏功能指标' }
  ,{ id: 994008, name: '心肌酶谱', type: '检验', price: 95, description: '肌酸激酶及相关心肌损伤指标' }
  ,{ id: 994009, name: '肌钙蛋白I', type: '检验', price: 110, description: '急性心肌损伤辅助评估' }
  ,{ id: 994010, name: '动态心电图', type: '检查', price: 180, description: '24小时连续心电活动监测' }
  ,{ id: 994011, name: '心脏彩超', type: '检查', price: 160, description: '评估心脏结构和收缩功能' }
  ,{ id: 994012, name: '胸部CT', type: '检查', price: 280, description: '胸部疾病影像学检查' }
]

export const sampleMedicineCatalog = [
  { id: 995001, name: '氨氯地平片', specification: '5mg*14片', unit: '盒', price: 18.5, stock: 80, categoryName: '心脑血管' },
  { id: 995002, name: '缬沙坦胶囊', specification: '80mg*7粒', unit: '盒', price: 24.3, stock: 65, categoryName: '心脑血管' },
  { id: 995003, name: '阿托伐他汀钙片', specification: '10mg*7片', unit: '盒', price: 28.5, stock: 42, categoryName: '心脑血管' },
  { id: 995004, name: '布洛芬缓释胶囊', specification: '0.3g*20粒', unit: '盒', price: 28.5, stock: 95, categoryName: '解热镇痛' },
  { id: 995005, name: '奥美拉唑肠溶胶囊', specification: '20mg*14粒', unit: '盒', price: 32.8, stock: 65, categoryName: '消化系统' },
  { id: 995006, name: '氯雷他定片', specification: '10mg*12片', unit: '盒', price: 19.9, stock: 40, categoryName: '抗过敏' }
  ,{ id: 995007, name: '美托洛尔缓释片', specification: '47.5mg*7片', unit: '盒', price: 26.8, stock: 52, categoryName: '心脑血管' }
  ,{ id: 995008, name: '依那普利片', specification: '10mg*16片', unit: '盒', price: 15.6, stock: 48, categoryName: '心脑血管' }
  ,{ id: 995009, name: '二甲双胍片', specification: '0.5g*20片', unit: '盒', price: 13.9, stock: 76, categoryName: '糖尿病用药' }
  ,{ id: 995010, name: '硝酸甘油片', specification: '0.5mg*100片', unit: '瓶', price: 19.8, stock: 31, categoryName: '急救用药' }
  ,{ id: 995011, name: '氯吡格雷片', specification: '75mg*7片', unit: '盒', price: 42.5, stock: 36, categoryName: '心脑血管' }
  ,{ id: 995012, name: '呋塞米片', specification: '20mg*100片', unit: '瓶', price: 9.8, stock: 60, categoryName: '心脑血管' }
]

export const isLocalSampleDataEnabled = import.meta.env.DEV

export function normalizeRegistration(registrationData) {
  if (!isLocalSampleDataEnabled) return registrationData
  if (!registrationData || typeof registrationData !== 'object') return registrationData
  const patientName = String(registrationData.patientName || '')
  const placeholderMatch = patientName.match(/^演示患者\s*0*(\d+)$/)
  const index = placeholderMatch
    ? (Number(placeholderMatch[1]) - 1) % samplePatients.length
    : seededNameIndex[patientName]
  if (index === undefined) return registrationData
  const patient = samplePatients[index < 0 ? 0 : index]
  return {
    ...registrationData,
    patientName: patient.name,
    patientGender: patient.gender,
    patientAge: patient.age,
    patientPhone: patient.phone,
    patientAllergyHistory: patient.allergy,
    sampleData: true
  }
}

export function normalizeRegistrations(registrations = []) {
  return registrations.map(normalizeRegistration)
}

export function getSampleTodayRegistrations() {
  return todayRegistrations.map(item => ({ ...item }))
}

export function getSampleHistoryRegistrations(dateGroup) {
  const records = dateGroup === 'HISTORY' ? historicalRegistrations : futureRegistrations
  return records.map(item => ({ ...item }))
}

export function getSampleRegistration(registrationId) {
  const item = registrationById.get(Number(registrationId))
  return item ? { ...item } : null
}

export function getSampleMedicalRecord(registrationId) {
  const item = medicalRecords.get(Number(registrationId))
  if (item) return { ...item }
  const knownRegistration = registrationById.get(Number(registrationId))
  if (knownRegistration && ['待就诊', '已取消'].includes(knownRegistration.status)) return null
  return {
    id: Number(registrationId),
    registrationId: Number(registrationId),
    chiefComplaint: '近一周偶有头晕和心悸，无持续胸痛。',
    presentIllness: '症状间断出现，休息后可缓解，无晕厥、气促或肢体麻木。',
    pastHistory: '既往有血压偏高记录，具体用药情况以复诊核对为准。',
    physicalExamination: '血压 136/84 mmHg，心率 80 次/分，心律齐。',
    diagnosis: '头晕、心悸待查。',
    treatment: '建议记录症状和家庭血压，按预约复诊并结合检查结果评估。'
  }
}

export function getSampleExaminations(registrationId) {
  const id = Number(registrationId)
  const items = examinations.get(id)
  if (items) return items.map(item => ({ ...item }))
  if (registrationById.has(id)) return []
  return [{
    id: id + 1000,
    itemName: '心电图',
    type: '检查',
    status: '已完成',
    result: '窦性心律，未见明显急性异常。',
    createTime: timeOffset(45)
  }]
}

export function getSamplePrescriptions(registrationId) {
  const id = Number(registrationId)
  const items = prescriptions.get(id)
  if (items) return items.map(item => ({ ...item }))
  if (registrationById.has(id)) return []
  return [{
    id: id + 2000,
    status: '已发药',
    totalAmount: '28.50',
    drugs: JSON.stringify([
      { medicineName: '氨氯地平片', specification: '5mg*14片', quantity: 1, unit: '盒', dosage: '遵医嘱使用' }
    ]),
    createTime: timeOffset(50),
    dispenseTime: timeOffset(30)
  }]
}

export function getSampleScheduleSlots() {
  return scheduleSlots.map(item => ({ ...item }))
}
