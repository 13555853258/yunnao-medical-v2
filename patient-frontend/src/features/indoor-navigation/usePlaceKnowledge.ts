import { computed, onUnmounted, ref, watch, type Ref } from 'vue'
import type { Room } from './layout'
import { getPlaceDescriptions, type PlaceDescription } from './api'
import { placeDescription, placeKnowledge } from './place-description'
import { searchKnowledge, type KnowledgeArticle } from '@/api/gateway-knowledge'

export function usePlaceKnowledge(selected: Ref<Room | undefined>) {
  const placeDescriptions = ref<PlaceDescription[]>([])
  const selectedDescription = computed(() => placeDescriptions.value.find(place => place.id === selected.value?.id)?.description.trim()
    || (selected.value ? placeDescription(selected.value.name) : ''))
  const knowledge = ref<KnowledgeArticle[]>([])
  const knowledgeLoading = ref(false)
  const knowledgeUnavailable = ref(false)
  let knowledgeLoaded = false
  let descriptionsLoaded = false
  const articles = new Map<string, KnowledgeArticle[]>()
  let disposed = false
  const selectedKnowledge = computed(() => selected.value ? placeKnowledge(selected.value, knowledge.value) : [])
  async function loadDescriptions() {
    if (descriptionsLoaded) return
    const result = await getPlaceDescriptions()
    if (!disposed) {
      placeDescriptions.value = result.items
      descriptionsLoaded = true
    }
  }
  async function loadArticles(category: 'SERVICE_HOURS' | 'LOCATION') {
    if (articles.has(category)) return
    const result = await searchKnowledge('', category)
    if (!disposed) articles.set(category, result.items)
  }
  watch(selected, async room => {
    if (!room || knowledgeLoaded || knowledgeLoading.value) return
    knowledgeLoading.value = true
    try {
      const results = await Promise.allSettled([
        loadDescriptions(), loadArticles('SERVICE_HOURS'), loadArticles('LOCATION'),
      ])
      if (!disposed) {
        knowledge.value = [...articles.values()].flat()
        knowledgeLoaded = results.every(result => result.status === 'fulfilled')
        knowledgeUnavailable.value = !knowledgeLoaded
      }
    } catch {
      if (!disposed) knowledgeUnavailable.value = true
    } finally {
      if (!disposed) knowledgeLoading.value = false
    }
  })
  onUnmounted(() => { disposed = true })
  return { selectedDescription, selectedKnowledge, knowledgeLoading, knowledgeUnavailable }
}
