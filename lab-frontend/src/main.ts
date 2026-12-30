import { createApp } from 'vue'
import ElementPlus from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import 'element-plus/dist/index.css'

async function start() {
  if (import.meta.env.VITE_LAB_API_MODE === 'unified') {
    const { default: UnifiedLab } = await import('./views/UnifiedLab.vue')
    createApp(UnifiedLab).use(ElementPlus, { locale: zhCn }).mount('#app')
    return
  }
  const [{ createPinia }, { default: App }, { default: router }] = await Promise.all([
    import('pinia'),
    import('./App.vue'),
    import('./router'),
  ])
  await import('./styles.css')
  await import('./lab.css')
  createApp(App).use(createPinia()).use(router).use(ElementPlus).mount('#app')
}
void start()
