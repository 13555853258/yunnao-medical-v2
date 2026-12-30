<template>
  <div class="consultation-page" v-loading="pageLoading">
    <header class="business-page-heading">
      <h1>病历与处方</h1>
      <span>预约编号 <strong>YN{{ String(registration?.id ?? regId).padStart(6, '0') }}</strong></span>
    </header>
    <el-alert v-if="detailError" class="load-error" type="error" :closable="false">
      {{ detailError }}
      <el-button link type="primary" @click="loadPage">重试</el-button>
    </el-alert>

    <el-card v-if="registration" class="patient-card" shadow="never">
      <template #header>
        <div class="card-header">
          <span>患者信息</span>
          <div class="patient-card-actions">
            <router-link v-if="registration.status === '已就诊'" to="/workbench">返回工作台</router-link>
            <el-button link type="primary" @click="openPatientSummary">患者信息页</el-button>
            <el-tag :type="statusTagType(registration.status)">{{ registration.status }}</el-tag>
          </div>
        </div>
      </template>
      <el-descriptions :column="patientInfoColumns" border>
        <el-descriptions-item label="患者姓名">{{ registration.patientName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="性别">{{ registration.patientGender || '-' }}</el-descriptions-item>
        <el-descriptions-item label="年龄">{{ registration.patientAge == null ? '-' : `${registration.patientAge}岁` }}</el-descriptions-item>
        <el-descriptions-item label="联系电话">{{ registration.patientPhone || '-' }}</el-descriptions-item>
        <el-descriptions-item label="挂号日期">{{ registration.registrationDate || '-' }}</el-descriptions-item>
        <el-descriptions-item label="时间段">{{ registration.timeSlot || '-' }}</el-descriptions-item>
        <el-descriptions-item label="科室">{{ registration.departmentName || '-' }}</el-descriptions-item>
        <el-descriptions-item label="过敏史">
          <el-tag :type="hasAllergy ? 'danger' : registration.patientAllergyHistory ? 'success' : 'info'" effect="light">
            {{ registration.patientAllergyHistory || '未记录' }}
          </el-tag>
        </el-descriptions-item>
      </el-descriptions>
    </el-card>

    <div v-if="registration" class="record-layout">
      <section id="record" class="record-panel" tabindex="-1" aria-labelledby="record-title">
        <header class="panel-header">
          <h2 id="record-title">电子病历单</h2>
          <span>{{ registration.doctorName }}<template v-if="recordForm.id"> · 病历号 {{ recordForm.id }}</template></span>
        </header>
        <div class="panel-body">
          <el-form :model="recordForm" label-position="top" class="record-form">
            <el-form-item label="主诉" prop="chiefComplaint">
              <el-input v-model="recordForm.chiefComplaint" placeholder="患者主要症状及持续时间" maxlength="500" show-word-limit :disabled="isReadonly" />
            </el-form-item>
            <el-form-item label="现病史" prop="presentIllness">
              <el-input v-model="recordForm.presentIllness" type="textarea" :rows="3" placeholder="详细描述现病史..." :disabled="isReadonly" />
            </el-form-item>
            <el-form-item label="既往史" prop="pastHistory">
              <el-input v-model="recordForm.pastHistory" type="textarea" :rows="2" placeholder="如：无特殊既往史" :disabled="isReadonly" />
            </el-form-item>
            <el-form-item label="体格检查" prop="physicalExamination">
              <el-input v-model="recordForm.physicalExamination" type="textarea" :rows="2" placeholder="如：T:36.5℃，P:80次/分" :disabled="isReadonly" />
            </el-form-item>
            <el-form-item label="诊断结果" prop="diagnosis">
              <el-input v-model="recordForm.diagnosis" placeholder="如：上呼吸道感染" maxlength="500" show-word-limit :disabled="isReadonly" />
            </el-form-item>
            <el-form-item label="治疗意见" prop="treatment">
              <el-input v-model="recordForm.treatment" type="textarea" :rows="2" placeholder="如：多休息，多喝水" :disabled="isReadonly" />
            </el-form-item>
            <el-form-item v-if="!isReadonly">
              <el-button type="primary" @click="saveRecord" :loading="savingRecord">保存病历</el-button>
            </el-form-item>
            <el-alert v-else type="info" :closable="false" :description="readonlyMessage" style="max-width:600px" />
          </el-form>

          <!-- AI 病历生成面板 -->
          <div v-if="!isReadonly" class="ai-panel">
            <div class="ai-panel-header">
              <span class="ai-icon">🤖</span>
              <span>AI 辅助诊疗</span>
              <el-tag size="small" type="success" effect="plain">DeepSeek</el-tag>
            </div>
            <div class="ai-panel-body">
              <el-input
                v-model="aiInputText"
                type="textarea"
                :rows="3"
                placeholder="请输入患者症状描述，如：患者女，28岁，咳嗽伴有发烧三天，体温38.5℃..."
                :disabled="aiGenerating"
              />
              <div class="ai-actions">
                <el-button
                  type="primary"
                  :loading="aiGenerating"
                  :disabled="!aiInputText.trim()"
                  @click="handleAiGenerate"
                  class="ai-generate-btn"
                >
                  {{ aiGenerating ? 'AI 分析中...' : '🤖 AI 生成病历' }}
                </el-button>
              </div>
              <!-- AI 生成结果展示 -->
              <div v-if="aiGeneratedRecord" class="ai-result-card">
                <div class="ai-result-header">
                  <span>✅ AI 生成结果</span>
                  <el-button type="success" size="small" @click="applyAiRecord">应用到表单</el-button>
                </div>
                <el-descriptions :column="2" border size="small">
                  <el-descriptions-item label="主诉" :span="2">{{ aiGeneratedRecord.chiefComplaint || '-' }}</el-descriptions-item>
                  <el-descriptions-item label="现病史" :span="2">{{ aiGeneratedRecord.presentIllness || '-' }}</el-descriptions-item>
                  <el-descriptions-item label="既往史" :span="2">{{ aiGeneratedRecord.pastHistory || '-' }}</el-descriptions-item>
                  <el-descriptions-item label="体格检查" :span="2">{{ aiGeneratedRecord.physicalExamination || '-' }}</el-descriptions-item>
                  <el-descriptions-item label="诊断结果">{{ aiGeneratedRecord.diagnosis || '-' }}</el-descriptions-item>
                  <el-descriptions-item label="治疗意见">{{ aiGeneratedRecord.treatment || '-' }}</el-descriptions-item>
                </el-descriptions>
              </div>
            </div>
          </div>
        </div>
      </section>
      <div class="right-stack">
        <section id="exam" class="record-panel" tabindex="-1" aria-labelledby="exam-title">
          <header class="panel-header">
            <h2 id="exam-title">开立检查</h2><span>{{ existingExams.length }} 项</span>
            <el-button v-if="!isReadonly || isSampleData" type="primary" size="small" @click="openExamCatalog">＋ 添加检查项目</el-button>
          </header>
          <div class="exam-section">
            <el-alert
              v-if="isReadonly && existingExams.some(exam => exam.status === '待检查')"
              class="load-error" type="info" :closable="false"
              description="仍可撤销待检查的项目，检验科可在报告记录中筛选已撤销。"
            />
            <!-- 已开检查列表 -->
            <div v-if="existingExams.length > 0" class="existing-section">
              <div class="section-heading"><div class="section-title">已开检查记录</div><el-button :icon="Refresh" size="small" @click="refreshExams">刷新结果</el-button></div>
              <el-table :data="existingExams" border stripe style="width:100%;margin-bottom:20px">
                <el-table-column prop="itemName" label="项目名称" />
                <el-table-column prop="type" label="类型" width="90">
                  <template #default="{ row }">
                    <el-tag size="small" :type="row.type === '检查' ? 'primary' : 'warning'">{{ row.type }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="状态" width="100">
                  <template #default="{ row }">
                    <el-tag size="small" :type="examStatusType(row.status)">{{ row.status }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column prop="result" label="检查结果" min-width="124">
                  <template #default="{ row }">{{ row.result || '待检查' }}</template>
                </el-table-column>
                <el-table-column label="开单时间" min-width="115">
                  <template #default="{ row }">{{ formatTime(row.createTime) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="90">
                  <template #default="{ row }"><el-button v-if="row.status === '待检查'" link type="danger" @click="handleCancelExam(row)">撤销</el-button><span v-else>-</span></template>
                </el-table-column>
              </el-table>
            </div>

            <p v-else class="panel-note">尚未开立检查</p>
          </div>
        </section>
        <section id="prescription" class="record-panel" tabindex="-1" aria-labelledby="prescription-title">
          <header class="panel-header">
            <h2 id="prescription-title">电子处方</h2><span>{{ prescriptionDrugs.length }} 种待审</span>
            <el-button v-if="!isReadonly || isSampleData" type="primary" size="small" @click="openDrugCatalog">＋ 添加药品</el-button>
          </header>
          <div class="prescription-section">
            <el-alert
              v-if="isReadonly && existingPrescriptions.some(rx => rx.status === '待发药')"
              class="load-error" type="info" :closable="false"
              description="仍可撤销待发药的处方，药房可在发药记录中筛选已撤销。"
            />
            <!-- 已开处方展示 -->
            <div v-if="existingPrescriptions.length > 0" class="existing-section">
              <div v-for="(rx, idx) in existingPrescriptions" :key="idx" class="rx-block">
                <div class="rx-header">
                  <span class="section-title">处方 {{ idx + 1 }}</span>
                  <el-tag size="small" :type="rx.status === '已发药' ? 'success' : rx.status === '已撤销' ? 'info' : 'warning'">{{ rx.status }}</el-tag>
                  <span class="rx-time">开方时间：{{ formatTime(rx.createTime) }}</span>
                  <el-button class="print-btn" type="primary" plain size="small" :icon="Printer" @click="printPrescription(rx)">打印处方</el-button>
                  <el-button v-if="rx.status === '待发药'" link type="danger" @click="handleCancelPrescription(rx)">撤销</el-button>
                </div>
                <el-table :data="parseDrugs(rx.drugs)" border style="width:100%;margin-bottom:8px">
                  <el-table-column prop="medicineName" label="药品名称" />
                  <el-table-column prop="specification" label="规格" width="120" />
                  <el-table-column prop="quantity" label="数量" width="70" />
                  <el-table-column prop="unit" label="单位" width="70" />
                  <el-table-column prop="dosage" label="用法用量" min-width="140" />
                </el-table>
                <div class="rx-total">合计：¥{{ rx.totalAmount }}</div>
              </div>
            </div>

            <div v-if="canEdit">
              <!-- 已添加药品 -->
              <div v-if="prescriptionDrugs.length > 0">
                <div class="drugs-title">本次处方药品</div>
                <el-table :data="prescriptionDrugs" border style="width:100%;margin-bottom:12px">
                  <el-table-column prop="medicineName" label="药品" />
                  <el-table-column prop="specification" label="规格" />
                  <el-table-column label="数量" width="105" align="center">
                    <template #default="{ row }">
                      <el-input-number v-model="row.quantity" aria-label="药品数量" :min="1" :max="row.stock" size="small" controls-position="right" class="quantity-input" :disabled="isSampleData" />
                    </template>
                  </el-table-column>
                  <el-table-column label="用法用量" min-width="140">
                    <template #default="{ row }">
                      <el-input v-model="row.dosage" aria-label="用法用量" placeholder="如：每次1粒，每日3次" size="small" :disabled="isSampleData" />
                    </template>
                  </el-table-column>
                  <el-table-column label="小计(元)" width="90">
                    <template #default="{ row }">{{ (row.price * row.quantity).toFixed(2) }}</template>
                  </el-table-column>
                  <el-table-column label="删除" width="55">
                    <template #default="{ row, $index }">
                      <el-button type="danger" size="small" :icon="Delete" aria-label="移除药品" :disabled="isSampleData" @click="removeDrug($index)" />
                    </template>
                  </el-table-column>
                </el-table>
                <div class="total-amount">合计：<b>¥{{ totalAmount }}</b></div>
                <el-button type="primary" :disabled="isSampleData" @click="submitPrescriptionWithAiReview" :loading="aiReviewing || savingPrescription" style="margin-top:12px">
                  审核处方
                </el-button>
              </div>
              <p v-else-if="!existingPrescriptions.length" class="panel-note">尚未添加药品</p>
            </div>
            <el-alert v-if="isReadonly && !existingPrescriptions.length" type="info" :closable="false" description="该挂号未开具处方" />
          </div>
        </section>
      </div>
    </div>

    <!-- AI 处方审核弹窗 -->
    <el-dialog
      v-model="aiReviewDialogVisible" title="AI 处方审核" width="min(600px, calc(100vw - 24px))"
      :close-on-click-modal="false"
      :close-on-press-escape="!aiReviewing && !savingPrescription"
      :show-close="!aiReviewing && !savingPrescription"
    >
      <div v-if="aiReviewResult">
        <div v-if="aiReviewResult.reviewScore != null" class="review-score">
          <span>AI 审核评分：</span>
          <span class="score-value" :class="aiReviewResult.reviewScore >= 80 ? 'score-pass' : 'score-fail'">
            {{ aiReviewResult.reviewScore }} / 100
          </span>
        </div>
        <div class="review-status">
          <el-tag :type="isAiReviewPassed(aiReviewResult) ? 'success' : 'warning'" size="large">
            {{ isAiReviewPassed(aiReviewResult) ? 'AI 审核通过' : '需要医生人工复核' }}
          </el-tag>
        </div>
        <div v-if="aiReviewResult.warnings && aiReviewResult.warnings.length > 0" class="review-warnings">
          <h4>⚠️ 警告信息</h4>
          <ul>
            <li v-for="(w, idx) in aiReviewResult.warnings" :key="idx">{{ w.content || w }}</li>
          </ul>
        </div>
        <div v-if="aiReviewResult.drugInteractions && aiReviewResult.drugInteractions.length > 0" class="review-warnings review-warnings--orange">
          <h4>💊 配伍/相互作用</h4>
          <ul>
            <li v-for="(w, idx) in aiReviewResult.drugInteractions" :key="idx">{{ formatReviewIssue(w) }}</li>
          </ul>
        </div>
        <div v-if="aiReviewResult.dosageIssues && aiReviewResult.dosageIssues.length > 0" class="review-warnings">
          <h4>📏 剂量风险</h4>
          <ul>
            <li v-for="(w, idx) in aiReviewResult.dosageIssues" :key="idx">{{ formatReviewIssue(w) }}</li>
          </ul>
        </div>
        <div v-if="aiReviewResult.allergyRisks && aiReviewResult.allergyRisks.length > 0" class="review-warnings">
          <h4>🧬 过敏风险</h4>
          <ul>
            <li v-for="(w, idx) in aiReviewResult.allergyRisks" :key="idx">{{ formatReviewIssue(w) }}</li>
          </ul>
        </div>
        <div v-if="aiReviewResult.suggestions" class="review-suggestions">
          <h4>修改建议</h4>
          <p>{{ aiReviewResult.suggestions }}</p>
        </div>
        <el-checkbox
          v-if="!isAiReviewPassed(aiReviewResult)"
          v-model="manualReviewConfirmed"
          :disabled="savingPrescription"
          class="manual-review"
        >
          我已核对用药剂量、相互作用和患者过敏史，确认可以提交。
        </el-checkbox>
      </div>
      <div v-else class="review-loading">
        <el-icon class="is-loading"><Loading /></el-icon>
        <span>AI 正在审核处方中...</span>
      </div>
      <template #footer>
        <el-button :disabled="aiReviewing || savingPrescription" @click="aiReviewDialogVisible = false">返回修改处方</el-button>
        <el-button
          :type="aiReviewResult && !isAiReviewPassed(aiReviewResult) ? 'warning' : 'primary'"
          :disabled="!canSubmitReviewedPrescription"
          :loading="savingPrescription"
          @click="confirmPrescriptionAfterReview"
        >
          {{ aiReviewResult && !isAiReviewPassed(aiReviewResult) ? '复核后提交' : '确认提交处方' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="examCatalogDialogVisible" title="添加检查与检验项目" width="min(820px, calc(100vw - 24px))">
      <el-input v-model="examDialogKeyword" placeholder="搜索项目名称、编码或类型" clearable style="margin-bottom:12px" />
      <el-select v-model="examTypeFilter" placeholder="全部类型" clearable :disabled="isSampleData" @change="loadExamItems" style="width:130px;margin-bottom:12px">
        <el-option label="检查" value="检查" />
        <el-option label="检验" value="检验" />
      </el-select>
      <el-alert v-if="examCatalogFailed" type="error" :closable="false">检查目录读取失败。<el-button link @click="loadExamItems">重试</el-button></el-alert>
      <el-table v-loading="examCatalogLoading" :data="dialogExamItems" class="catalog-table" border max-height="430px" @selection-change="selectedExamItems = $event">
        <el-table-column type="selection" width="48" />
        <el-table-column prop="name" label="项目名称" min-width="180" />
        <el-table-column prop="type" label="类型" width="90">
          <template #default="{ row }">
            <el-tag size="small" :type="row.type === '检查' ? 'primary' : 'warning'">{{ row.type }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="price" label="价格(元)" width="100" />
        <el-table-column prop="description" label="说明" min-width="220" />
      </el-table>
      <template #footer><span class="dialog-selection">已选择 {{ selectedExamItems.length }} 项</span><el-button @click="examCatalogDialogVisible = false">取消</el-button><el-button type="primary" :disabled="isReadonly || examCatalogLoading || selectedExamItems.length === 0" @click="confirmExamCatalog">确认添加</el-button></template>
    </el-dialog>

    <el-dialog v-model="drugCatalogDialogVisible" title="添加处方药品" width="min(860px, calc(100vw - 24px))">
      <el-input v-model="medicineKeyword" @input="searchMedicine" placeholder="搜索药品名称" clearable style="margin-bottom:12px" />
      <el-alert v-if="medicineCatalogFailed" type="error" :closable="false">药品目录读取失败。<el-button link @click="searchMedicine">重试</el-button></el-alert>
      <el-table v-loading="medicineCatalogLoading" :data="medicineList" class="catalog-table" border max-height="430px" @selection-change="selectedDrugItems = $event">
        <el-table-column type="selection" width="48" />
        <el-table-column prop="name" label="药品通用名" min-width="180" />
        <el-table-column prop="specification" label="规格" width="140" />
        <el-table-column prop="unit" label="单位" width="70" />
        <el-table-column prop="stock" label="库存" width="80" />
        <el-table-column prop="price" label="单价(元)" width="95" />
      </el-table>
      <template #footer><span class="dialog-selection">已选择 {{ selectedDrugItems.length }} 项</span><el-button @click="drugCatalogDialogVisible = false">取消</el-button><el-button type="primary" :disabled="isReadonly || medicineCatalogLoading || selectedDrugItems.length === 0" @click="confirmDrugCatalog">确认添加</el-button></template>
    </el-dialog>
    <div class="complete-bar" v-if="canEdit">
      <div><el-icon><InfoFilled /></el-icon><span>完成前请确认病历、检查和处方均已处理完毕</span></div>
      <el-button type="primary" size="large" @click="completeConsult" :loading="completing">
        完成看诊
      </el-button>
    </div>
  </div>
</template>

<script setup>
import { Delete, Refresh, Printer, Loading } from '@element-plus/icons-vue'
import { useConsultationPage } from './consultation/useConsultationPage'

const {
  regId,
  pageLoading,
  detailError,
  registration,
  isSampleData,
  canEdit,
  isReadonly,
  readonlyMessage,
  hasAllergy,
  recordForm,
  savingRecord,
  existingExams,
  examCatalogFailed,
  examCatalogLoading,
  examTypeFilter,
  examCatalogDialogVisible,
  examDialogKeyword,
  selectedExamItems,
  dialogExamItems,
  medicineKeyword,
  medicineList,
  medicineCatalogFailed,
  medicineCatalogLoading,
  prescriptionDrugs,
  savingPrescription,
  completing,
  existingPrescriptions,
  drugCatalogDialogVisible,
  selectedDrugItems,
  aiInputText,
  aiGenerating,
  aiGeneratedRecord,
  aiReviewDialogVisible,
  aiReviewResult,
  aiReviewing,
  manualReviewConfirmed,
  totalAmount,
  canSubmitReviewedPrescription,
  statusTagType,
  formatTime,
  examStatusType,
  isAiReviewPassed,
  formatReviewIssue,
  parseDrugs,
  loadPage,
  openPatientSummary,
  saveRecord,
  openExamCatalog,
  refreshExams,
  handleCancelExam,
  confirmExamCatalog,
  loadExamItems,
  openDrugCatalog,
  searchMedicine,
  confirmDrugCatalog,
  removeDrug,
  submitPrescriptionWithAiReview,
  confirmPrescriptionAfterReview,
  handleCancelPrescription,
  printPrescription,
  handleAiGenerate,
  applyAiRecord,
  completeConsult,
  patientInfoColumns,
} = useConsultationPage()
</script>

<style scoped src="./styles/consultation.css"></style>
