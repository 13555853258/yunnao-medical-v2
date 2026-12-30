<template>
  <div class="ipa-page">
    <div class="ipa-page-head">
      <div>
        <span class="ipa-eyebrow">INPATIENT MASTER DATA</span>
        <h1>住院主数据与人员资质</h1>
        <p>维护院区、科室、护士站、床位归属与院内人员资质/临时覆盖授权。管理令牌仅保存在本页面内存，刷新或切换页面即清除。</p>
      </div>
      <el-tag :type="hasToken ? 'success' : 'warning'" effect="plain">{{ hasToken ? '已填写管理令牌' : '尚未填写管理令牌' }}</el-tag>
    </div>

    <InpatientAdminToken v-model="adminToken" />

    <el-tabs v-model="activeTab" type="border-card">
      <el-tab-pane label="院区与科室" name="org" lazy>
        <InpatientOrgTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="护士站与床位归属" name="station" lazy>
        <InpatientStationTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="人员资质与授权校验" name="staff" lazy>
        <InpatientStaffTab :token="tokenValue" />
      </el-tab-pane>
      <el-tab-pane label="临时覆盖授权" name="coverage" lazy>
        <InpatientCoverageTab :token="tokenValue" />
      </el-tab-pane>
    </el-tabs>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import InpatientAdminToken from './inpatient-admin/InpatientAdminToken.vue'
import InpatientOrgTab from './inpatient-admin/InpatientOrgTab.vue'
import InpatientStationTab from './inpatient-admin/InpatientStationTab.vue'
import InpatientStaffTab from './inpatient-admin/InpatientStaffTab.vue'
import InpatientCoverageTab from './inpatient-admin/InpatientCoverageTab.vue'
import './inpatient-admin/inpatient-admin.css'

const adminToken = ref('')
const activeTab = ref('org')
const tokenValue = computed(() => adminToken.value.trim())
const hasToken = computed(() => tokenValue.value.length > 0)
</script>
