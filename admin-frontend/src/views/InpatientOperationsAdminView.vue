<template>
  <div class="ipa-page">
    <div class="ipa-page-head">
      <div>
        <span class="ipa-eyebrow">INPATIENT OPERATIONS &amp; COMPLIANCE</span>
        <h1>住院运营与合规审计</h1>
        <p>维护病区标准与迁移、病房排班、患者合并双人审批，并查询住院审计与病案修订历史。管理令牌仅保存在本页面内存，刷新或切换页面即清除。</p>
      </div>
      <el-tag :type="hasToken ? 'success' : 'warning'" effect="plain">{{ hasToken ? '已填写管理令牌' : '尚未填写管理令牌' }}</el-tag>
    </div>

    <InpatientAdminToken v-model="adminToken" />

    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="病区标准与迁移" name="standard" lazy>
        <InpatientStandardTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="病房排班" name="shift" lazy>
        <InpatientShiftTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="患者合并" name="merge" lazy>
        <InpatientMergeTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="审计与病案修订" name="compliance" lazy>
        <InpatientComplianceTab :token="tokenValue" />
      </el-tab-pane>
    </el-tabs>

    <section class="ipa-card" style="margin-top: 16px">
      <div class="ipa-card-title">尚未纳入本页面的受控操作</div>
      <ul style="margin: 6px 0 0; padding-left: 20px; color: #66736b; font-size: 13px; line-height: 1.8">
        <li>住院价格发布（<code>POST /v1/inpatient/admin/prices</code>）要求先通过双人审批生成 <code>approval_id</code>，审批单需由业务网关的受控工作人员通道（STAFF 身份）创建与决定，当前管理端无法代为生成。</li>
        <li>住院组织授权、医生-病区/患者授权与归档索引重建仍在「住院授权」页面（<code>/inpatient-admin</code>）。</li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import InpatientAdminToken from './inpatient-admin/InpatientAdminToken.vue'
import InpatientStandardTab from './inpatient-admin/InpatientStandardTab.vue'
import InpatientShiftTab from './inpatient-admin/InpatientShiftTab.vue'
import InpatientMergeTab from './inpatient-admin/InpatientMergeTab.vue'
import InpatientComplianceTab from './inpatient-admin/InpatientComplianceTab.vue'
import './inpatient-admin/inpatient-admin.css'

const adminToken = ref('')
const activeTab = ref('standard')
const tokenValue = computed(() => adminToken.value.trim())
const hasToken = computed(() => tokenValue.value.length > 0)
</script>
