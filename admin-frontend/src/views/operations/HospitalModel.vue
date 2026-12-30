<template>
  <section class="model">
    <h2>医院运行地图 <small>{{ room?.name || floors.find(f => f.id === floor)?.name || '全院俯视' }}</small></h2>
    <div class="stage">
      <div ref="host" class="viewport" @pointerdown="start" @pointermove="move"
        @lostpointercapture="drag = undefined" @wheel.prevent="scale($event.deltaY < 0 ? 1.12 : 1 / 1.12)" />
      <div v-if="failed" class="fallback">3D 场景加载失败，请检查浏览器 WebGL 支持</div>
      <div class="map-summary">
        <span>{{ floor ? floor + 'F' : '全院' }}候检 <b>{{ knownRooms.length ? waiting : '—' }}</b> 人</span>
        <span>{{ knownRooms.length }} 个点位有数据</span>
      </div>
      <button v-for="point in points" :key="point.id" class="room-pin" :class="{ active: selected === point.id }"
        :style="{ left: point.x + 'px', top: point.y + 'px', '--pin': colors[point.level] }"
        :aria-pressed="selected === point.id" @click="selectRoom(point.id)">
        <i />{{ point.name }} <b>{{ point.count == null ? '未知' : point.count + ' 人' }}</b>
      </button>
      <div v-if="busyOnly && !points.length" class="no-busy">{{ floor ? '当前楼层' : '当前全院' }}暂无繁忙或拥堵点位</div>
      <div v-if="selectedRoom" class="room-detail" aria-live="polite">
        <button class="close" aria-label="关闭点位详情" @click="selected = ''">×</button>
        <small>{{ selectedRoom.floor }}F · 检查室</small>
        <strong>{{ selectedRoom.name }}</strong>
        <div><b>{{ selectedRoom.count ?? '—' }}</b> 人候检 <em :style="{ color: colors[selectedRoom.level] }">{{ selectedRoom.status || labels[selectedRoom.level] }}</em></div>
        <p>{{ selectedRoom.count == null ? '该点位尚无队列数据，无法判断运行负荷。' : '候检人数来自正式检查队列，每分钟刷新。' }}</p>
      </div>
      <div class="controls">
        <button title="放大" @click="scale(1.2)"><el-icon><Plus /></el-icon></button>
        <button title="缩小" @click="scale(1/1.2)"><el-icon><Minus /></el-icon></button>
        <button title="旋转" @click="angle += Math.PI / 6"><el-icon><RefreshRight /></el-icon></button>
        <button title="重置视角" @click="show(floor)"><el-icon><RefreshLeft /></el-icon></button>
      </div>
    </div>
    <div class="tools">
      <div class="floors">
        <button :class="{ chosen: !floor }" @click="show(0)">全院</button>
        <button v-for="f in floors" :key="f.id" :class="{ chosen: floor === f.id }" @click="show(f.id)">{{ f.id }}F</button>
      </div>
      <button class="filter" :class="{ chosen: busyOnly }" :aria-pressed="busyOnly" @click="busyOnly = !busyOnly">只看繁忙</button>
      <div class="legend">
        <span v-for="(label, key) in labels" :key="key"><i :style="{background: colors[key]}" />{{ label }}</span>
      </div>
    </div>
    <div class="map-hint">点击标记查看候检详情，拖动旋转，滚轮缩放；右侧列表可定位房间。</div>
  </section>
</template>
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, watch } from 'vue'
import { labels, colors, examRooms, floors, hospitalScene, type Loads } from './scene'

type Room = { id: string; name: string; floor?: number; count?: number; status: string; level: keyof typeof colors }
const props = defineProps<{ loads: Loads; rooms: Room[] }>()
const selected = defineModel<string>({ required: true })
const room = computed(() => examRooms.find(r => r.id === selected.value))
const selectedRoom = computed(() => props.rooms.find(r => r.id === selected.value))
const busyOnly = ref(false)
const knownRooms = computed(() => props.rooms.filter(r => (!floor.value || r.floor === floor.value) && r.count != null))
const waiting = computed(() => knownRooms.value.reduce((sum, r) => sum + (r.count || 0), 0))
const points = ref<(Room & { x: number; y: number })[]>([])
function selectRoom(id: string) { selected.value = selected.value === id ? '' : id }

const host = ref<HTMLElement>()
const failed = ref(false)
const angle = ref(.36), zoom = ref(1), floor = ref(0)
let scene: ReturnType<typeof hospitalScene> | undefined
let drag: number | undefined
let frame = 0
function redraw() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    scene?.draw(floor.value, angle.value, zoom.value, selected.value, props.loads, busyOnly.value)
    points.value = props.rooms.flatMap(r => {
      if (!r.floor || (floor.value && r.floor !== floor.value)) return []
      if (busyOnly.value && !['busy', 'tight'].includes(r.level)) return []
      if (r.count == null && !floor.value && selected.value !== r.id) return []
      const position = scene?.project(r.id)
      return position ? [{ ...r, ...position }] : []
    })
  })
}
function show(id: number) {
  selected.value = ''
  floor.value = id
  angle.value = .36
  zoom.value = 1
}
function scale(by: number) { zoom.value = Math.min(5, Math.max(.6, zoom.value * by)) }
function start(e: PointerEvent) {
  host.value?.setPointerCapture(e.pointerId)
  drag = e.clientX
}
function move(e: PointerEvent) {
  if (drag === undefined) return
  angle.value -= (e.clientX - drag) / 110
  drag = e.clientX
}
watch(room, r => {
  if (r) { floor.value = r.floor; zoom.value = 4 }
})
watch([selected, angle, zoom, floor, busyOnly, () => props.loads, () => props.rooms], redraw)
const observer = new ResizeObserver(redraw)
onMounted(() => {
  try {
    scene = hospitalScene(host.value!)
    observer.observe(host.value!)
    redraw()
  } catch (error) { failed.value = true; console.error(error) }
})
onBeforeUnmount(() => { observer.disconnect(); cancelAnimationFrame(frame); scene?.dispose() })
</script>
<style scoped>
.stage { position:relative; flex:1; min-height:0; border-radius:8px; overflow:hidden; background:#edf4f4 }
.viewport,.fallback { position:absolute; inset:0; touch-action:none; cursor:grab }
.viewport { filter:drop-shadow(0 7px 6px #163b4924) }
.viewport:active { cursor:grabbing }
.map-summary { position:absolute; top:12px; left:14px; display:flex; gap:14px; padding:7px 11px; background:#ffffffed; border:1px solid var(--line); border-radius:6px; color:#526b63; font-size:13px; pointer-events:none }
.map-summary b { color:#07634d; font-size:20px }
.room-pin { position:absolute; transform:translate(-50%,-110%); background:#fffffff2; box-shadow:0 2px 8px #193b3220; border:1px solid var(--pin); border-radius:5px; font-size:12px; height:29px; padding:0 7px; gap:5px; white-space:nowrap; z-index:1 }
.room-pin i { width:8px; height:8px; border-radius:50%; background:var(--pin) }
.room-pin b { color:var(--pin) }
.room-pin:hover,.room-pin.active { outline:2px solid var(--pin); color:#193b32; background:white; z-index:2 }
.room-detail { position:absolute; bottom:15px; left:15px; padding:14px 18px; width:260px; max-width:calc(100% - 60px); background:#fffffff5; border:1px solid #b8d6cb; border-left:4px solid #07634d; border-radius:7px; box-shadow:0 5px 20px #193b3215; z-index:3; font-size:14px }
.room-detail strong { display:block; font-size:20px; margin:3px 0 8px }
.room-detail b { font-size:27px; color:#07634d }
.room-detail em { font-style:normal; margin-left:12px }
.room-detail p { font-size:12px; margin:6px 0 0; color:#526b63 }
.room-detail .close { position:absolute; right:4px; top:4px; min-width:26px; height:26px; padding:0; font-size:20px }
.no-busy { position:absolute; bottom:20px; left:50%; transform:translateX(-50%); padding:8px 14px; white-space:nowrap; background:white; border-radius:5px; font-size:13px; color:#526b63 }
.map-hint { color:#526b63; font-size:12px; line-height:1.4 }
.filter { border:1px solid #b8d6cb; font-size:13px }
button:focus-visible { outline:3px solid #da901d; outline-offset:3px }
.fallback { display:grid; place-items:center; color:var(--muted) }
.tools,.floors,.controls,.legend,button { display:flex; align-items:center; gap:4px }
.tools { justify-content:space-between; flex-wrap:wrap; gap:8px }
.floors,.controls { padding:3px; border-radius:8px; background:#edf5f1 }
.controls { position:absolute; right:10px; top:10px; flex-direction:column; background:white; border:1px solid var(--line) }
button {
  background:transparent; border:0; border-radius:6px; color:#205c50; cursor:pointer;
  justify-content:center; min-width:34px; height:34px; padding:0 10px; font-size:var(--label);
}
.controls button { font-size:18px; padding:0 }
button:hover,.chosen { color:white; background:var(--green) }
.legend { gap:clamp(8px, .85vw, 18px); font-size:var(--label); color:var(--muted) }
.legend i { display:inline-block; width:10px; height:10px; border-radius:50%; margin-right:5px }
@media(max-width:1100px) { .stage { min-height:clamp(265px,52vw,480px) } }
@media(max-height:860px) { button { height:30px } }
</style>
