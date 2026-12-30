<template>
  <div class="ipa-result" role="status">
    <strong>标准影响预览（{{ impact.standard_id }}）</strong>：在院周期 {{ impact.active_encounters }} 个 · 护理任务 {{ impact.active_nursing_tasks }} 条 ·
    活动费用 {{ impact.active_charges }} 笔 · 预估影响金额 ¥{{ (Number(impact.estimated_impact_amount_cents || 0) / 100).toFixed(2) }}
  </div>
</template>

<script setup lang="ts">
import type { WardStandardImpactDTO } from '@/api/inpatientAdmin'

defineProps<{ impact: WardStandardImpactDTO }>()
</script>
