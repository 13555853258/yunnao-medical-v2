<template>
  <nav class="ca-assistant-nav" aria-label="病历助手导航">
    <div
      v-for="group in groups"
      :key="group.key"
      class="ca-assistant-nav-group"
    >
      <span class="ca-assistant-nav-label">{{ group.label }}</span>
      <div class="ca-assistant-nav-links">
        <router-link
          v-for="item in group.items"
          :key="item.key"
          :to="item.to"
          :class="{ active: activeKey === item.key }"
          :aria-current="activeKey === item.key ? 'page' : undefined"
        >{{ item.label }}</router-link>
      </div>
    </div>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { CA_ASSISTANT_NAV_GROUPS, resolveCaseAssistantActiveNav } from '@/utils/recordDisplay'

const route = useRoute()
const groups = CA_ASSISTANT_NAV_GROUPS
const activeKey = computed(() => resolveCaseAssistantActiveNav(route?.path, route?.query || {}))
</script>

<style scoped>
.ca-assistant-nav {
  display: flex;
  align-items: stretch;
  gap: 0;
  min-width: 0;
  min-height: 52px;
  overflow-x: auto;
  scrollbar-width: thin;
}
.ca-assistant-nav-group {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 10px;
  padding: 4px 18px;
  border-right: 1px solid #e1e7e2;
}
.ca-assistant-nav-group:first-child {
  padding-left: 0;
}
.ca-assistant-nav-group:last-child {
  padding-right: 0;
  border-right: 0;
}
.ca-assistant-nav-label {
  color: #7c8b80;
  font-size: 11px;
  line-height: 1.3;
  letter-spacing: 0.06em;
  white-space: nowrap;
}
.ca-assistant-nav-links {
  display: flex;
  align-items: stretch;
  gap: 2px;
  min-height: 36px;
}
.ca-assistant-nav-links a {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 10px;
  border-radius: 3px;
  color: #34443a;
  font-size: 14px;
  line-height: 1.2;
  text-decoration: none;
  white-space: nowrap;
  transition: color 0.15s ease, background-color 0.15s ease;
}
.ca-assistant-nav-links a:hover {
  color: #287c39;
  background: #f1f8f3;
}
.ca-assistant-nav-links a.active {
  color: #287c39;
  font-weight: 600;
  background: #eef7f0;
}
.ca-assistant-nav-links a.active::after {
  position: absolute;
  right: 10px;
  bottom: 0;
  left: 10px;
  height: 2px;
  background: #287c39;
  content: '';
}
.ca-assistant-nav-links a:focus-visible {
  outline: 2px solid #287c39;
  outline-offset: -2px;
}
</style>
