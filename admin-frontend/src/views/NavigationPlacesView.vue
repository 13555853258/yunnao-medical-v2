<template>
  <section class="place-library">
    <header>
      <div><h1>地点资料</h1><p>维护地图卡片中的地点用途介绍。服务时间请在医院知识库中维护并关联地点。</p></div>
      <el-button :loading="loading" @click="load">刷新</el-button>
    </header>
    <el-alert v-if="error" :title="error" type="error" :closable="false" />
    <div class="filters">
      <el-input v-model="query" placeholder="搜索地点名称或编号" clearable />
      <el-select v-model="floor" aria-label="筛选楼层"><el-option label="全部楼层" :value="0" /><el-option v-for="item in floors" :key="item" :label="item + '楼'" :value="item" /></el-select>
      <span>{{ filtered.length }} 个地点</span>
    </div>
    <el-table v-loading="loading" :data="filtered" row-key="id" max-height="640" empty-text="暂无地点资料">
      <el-table-column prop="name" label="地点" min-width="160" />
      <el-table-column label="楼层" width="80"><template #default="{ row }">{{ row.floor }}楼</template></el-table-column>
      <el-table-column label="类别" width="110"><template #default="{ row }">{{ kind(row.id) }}</template></el-table-column>
      <el-table-column prop="description" label="地点介绍" min-width="340" show-overflow-tooltip />
      <el-table-column label="操作" width="90"><template #default="{ row }"><el-button link type="primary" @click="edit(row)">编辑</el-button></template></el-table-column>
    </el-table>
    <el-dialog v-model="editing" title="编辑地点介绍" width="min(620px, 94vw)" :close-on-click-modal="!saving">
      <template v-if="selected">
        <p class="place-name">{{ selected.name }} · {{ selected.floor }}楼</p>
        <p class="place-hint">{{ kind(selected.id) }}。修改介绍不会改变地图位置或导航权限。</p>
        <el-alert v-if="editError" :title="editError" type="error" :closable="false" />
        <el-input v-model="description" aria-label="地点介绍" type="textarea" :rows="5" maxlength="1000" show-word-limit :disabled="saving" />
      </template>
      <template #footer><el-button :disabled="saving" @click="editing = false">取消</el-button><el-button type="primary" :loading="saving" @click="save">保存介绍</el-button></template>
    </el-dialog>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { listNavigationPlaces, saveNavigationPlace, type NavigationPlace } from '@/api/navigation-places'

const places = ref<NavigationPlace[]>([])
const query = ref(''), floor = ref(0), loading = ref(false), error = ref('')
const editing = ref(false), saving = ref(false), editError = ref(''), description = ref('')
const selected = ref<NavigationPlace>()
const floors = computed(() => [...new Set(places.value.map(place => place.floor))].sort((a, b) => a - b))
const filtered = computed(() => places.value.filter(place => (!floor.value || place.floor === floor.value)
  && (place.name.toLowerCase().includes(query.value.trim().toLowerCase()) || place.id.toLowerCase().includes(query.value.trim().toLowerCase()))))
const kind = (id: string) => id.startsWith('model:') ? '地图标注' : id.startsWith('area:') ? '功能区' : '导航目录'
const message = (cause: unknown) => cause instanceof Error ? cause.message : '操作失败，请重试'
async function load() {
  loading.value = true; error.value = ''
  try { places.value = (await listNavigationPlaces()).items }
  catch (cause) { error.value = message(cause) }
  finally { loading.value = false }
}
function edit(place: NavigationPlace) {
  selected.value = place; description.value = place.description; editError.value = ''; editing.value = true
}
async function save() {
  if (!selected.value || saving.value) return
  saving.value = true; editError.value = ''
  try {
    await saveNavigationPlace({ id: selected.value.id, version: selected.value.version, description: description.value.trim() })
    editing.value = false
    await load()
  } catch (cause) { editError.value = message(cause) }
  finally { saving.value = false }
}
onMounted(load)
</script>
<style scoped>
.place-library{padding:24px;border:1px solid #d9e5dd;border-radius:8px;background:#fff;color:#202621}
header{display:flex;align-items:center;justify-content:space-between;gap:16px}h1{margin:0;font-size:23px}p{margin:8px 0;color:#596960;line-height:1.7;font-size:14px}
.filters{display:flex;align-items:center;flex-wrap:wrap;gap:12px;margin:20px 0}.filters .el-input{max-width:340px}.filters .el-select{width:140px}.filters span{color:#596960;font-size:13px}
.place-name{font-size:17px;font-weight:600;color:#202621}.place-hint{margin-bottom:16px}.el-alert{margin:12px 0}
@media(max-width:600px){.place-library{padding:16px}header{align-items:flex-start}.filters .el-input{max-width:none;width:100%}}
</style>
