<template>
  <div class="cap-groups">
    <section
      v-for="group in groups"
      :key="group.key"
      class="cap-group"
      :data-group="group.key"
    >
      <div class="cap-group-head">
        <h4 class="cap-group-title">{{ group.title }}</h4>
        <p class="cap-group-hint">{{ group.hint }}</p>
      </div>
      <div class="action-grid">
        <button
          v-for="action in group.actions"
          :key="action.key"
          type="button"
          class="action-card"
          :class="{ disabled: !action.enabled }"
          :disabled="!action.enabled"
          @click="$emit('use', action.key)"
        >
          <div class="action-head">
            <strong>{{ action.title }}</strong>
            <el-tag size="small" effect="plain" :type="action.enabled ? 'success' : 'info'">
              {{ action.enabled ? '可用' : '暂不可用' }}
            </el-tag>
          </div>
          <div class="action-desc">{{ action.description }}</div>
          <div class="action-tags">
            <el-tag size="small" effect="plain" type="info">{{ action.tag }}</el-tag>
            <span v-if="!action.enabled" class="ca-warn-text">暂不可用：{{ action.reason }}</span>
            <span v-else-if="action.notice" class="ca-warn-text cap-action-notice">{{ action.notice }}</span>
          </div>
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
defineProps({
  groups: { type: Array, default: () => [] }
})

defineEmits(['use'])
</script>

<style scoped>
.cap-groups { display: flex; flex-direction: column; gap: 14px; }
.cap-group { min-width: 0; }
.cap-group-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 10px; margin-bottom: 8px; }
.cap-group-title { margin: 0; color: #242724; font-size: 14px; font-weight: 600; line-height: 1.5; }
.cap-group-hint { margin: 0; color: #68716b; font-size: 12px; line-height: 1.5; }
.action-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.action-card {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  padding: 12px 14px;
  border: 1px solid #cfe0d3;
  border-radius: 4px;
  background: #f7fbf8;
  color: #242724;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.action-card:hover:not(:disabled) { border-color: #287c39; box-shadow: 0 2px 8px rgba(40, 124, 57, 0.12); }
.action-card.disabled { border-color: #e1e7e2; background: #f7f8f7; color: #68716b; cursor: not-allowed; }
.action-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.action-head strong { font-size: 14px; line-height: 1.45; }
.action-desc {
  display: -webkit-box;
  overflow: hidden;
  color: #34443a;
  font-size: 12.5px;
  line-height: 1.55;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}
.action-card.disabled .action-desc { color: #7c8b80; }
.action-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: auto; }
.action-tags .ca-warn-text { color: #9c6a10; font-size: 12px; line-height: 1.5; }
.action-tags .el-tag { height: 20px; padding: 0 6px; font-size: 11.5px; }
@media (max-width: 1100px) {
  .action-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 680px) {
  .cap-groups { gap: 12px; }
  .action-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
