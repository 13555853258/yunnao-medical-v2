<template>
  <div class="cap-flow">
    <section
      v-for="(group, groupIndex) in groups"
      :key="group.key"
      class="cap-stage"
      :class="{ 'cap-stage-human': !hasActions(group) }"
      :data-stage="group.key"
    >
      <div class="cap-rail">
        <span class="cap-step">{{ group.step }}</span>
        <span v-if="groupIndex < groups.length - 1" class="cap-connector" aria-hidden="true"></span>
      </div>
      <div class="cap-stage-body">
        <div class="cap-stage-head">
          <h4 class="cap-stage-title">{{ group.title }}</h4>
          <p class="cap-stage-hint">{{ group.hint }}</p>
        </div>
        <div v-if="hasActions(group)" class="action-grid">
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
        <div v-else class="cap-human-node">
          <strong>由你完成</strong>
          <span class="cap-human-hint">{{ group.hint }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
defineProps({
  groups: { type: Array, default: () => [] }
})

defineEmits(['use'])

function hasActions(group) {
  return Array.isArray(group?.actions) && group.actions.length > 0
}
</script>

<style scoped>
.cap-flow { display: flex; flex-direction: column; }
.cap-stage { display: grid; grid-template-columns: 84px minmax(0, 1fr); gap: 12px; }
.cap-rail { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }
.cap-step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 64px;
  padding: 3px 10px;
  border-radius: 999px;
  background: #e8f4ec;
  color: #167346;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.5;
  white-space: nowrap;
}
.cap-stage-human .cap-step { background: #fff6e5; color: #83530f; }
.cap-connector { flex: 1 1 auto; width: 2px; min-height: 16px; margin-left: 18px; border-radius: 1px; background: #cfe0d3; }
.cap-stage-body { min-width: 0; padding-bottom: 18px; }
.cap-stage:last-child .cap-stage-body { padding-bottom: 0; }
.cap-stage-title { margin: 0; color: #242724; font-size: 15px; font-weight: 600; line-height: 1.5; }
.cap-stage-hint { margin: 2px 0 10px; color: #68716b; font-size: 13px; line-height: 1.6; }
.action-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.action-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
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
.action-head strong { font-size: 15px; }
.action-desc { font-size: 13px; line-height: 1.65; color: #34443a; }
.action-card.disabled .action-desc { color: #7c8b80; }
.action-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: auto; }
.action-tags .ca-warn-text { color: #9c6a10; font-size: 12px; line-height: 1.5; }
.cap-human-node {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 10px;
  padding: 10px 14px;
  border: 1px dashed #d9c7a3;
  border-radius: 4px;
  background: #fffdf8;
  color: #4f5a52;
  font-size: 13px;
  line-height: 1.6;
}
.cap-human-node strong { color: #83530f; font-size: 14px; }
@media (max-width: 640px) {
  .cap-stage { grid-template-columns: minmax(0, 1fr); gap: 6px; }
  .cap-rail { flex-direction: row; align-items: center; }
  .cap-connector { display: none; }
  .action-grid { grid-template-columns: minmax(0, 1fr); }
  .cap-stage-body { padding-bottom: 16px; }
}
</style>
