// Historical local routing fixtures. Never imported by the live navigation page.
import { destinations, heightBetween, roomById, zones } from '../layout'
import type { Position, Room } from '../layout'
import snapshot from './navigation-graph.json'

type Connection = 'elevator' | 'stairs'
type EdgeKind = 'walk' | Connection
import type { Route, RouteStep, TravelMode } from '../types'
interface Node extends Position { id: string }
interface Edge { to: Node; kind: EdgeKind; distance: number; weight: number }

const graph = new Map<string, Edge[]>()
const nodes = new Map<string, Node>()
// The snapshot includes forward references and shared access nodes. Register all
// nodes first, then only enabled directed edges; do not invent missing entrances.
for (const [id, floor, x, z] of snapshot.nodes as [string, number, number, number][]) {
  const room = roomById.get(id)
  const node = room && room.floor === floor && room.x === x && room.z === z ? room : { id, floor, x, z }
  nodes.set(id, node)
  graph.set(id, [])
}
for (const [from, to, kind] of snapshot.edges as [string, string, EdgeKind][]) {
  const a = nodes.get(from)!, b = nodes.get(to)!
  const distance = Math.hypot(a.x - b.x, a.z - b.z, heightBetween(a.floor, b.floor))
  const transferCost = kind === 'elevator' ? 13 : 9
  const weight = distance + (a.floor === b.floor ? 0 : transferCost)
  graph.get(from)!.push({ to: b, kind, distance, weight })
}

function shortestPath(start: Node, end: Node, mode: TravelMode): Edge[] | null {
  const pending = new Set(graph.keys())
  const costs = new Map([[start.id, 0]])
  const previous = new Map<string, { from: string; edge: Edge }>()
  while (pending.size) {
    let current = ''
    let best = Infinity
    for (const id of pending) {
      const cost = costs.get(id) ?? Infinity
      if (cost < best) {
        best = cost
        current = id
      }
    }
    if (!current) return null
    if (current === end.id) {
      const edges: Edge[] = []
      while (current !== start.id) {
        const { from, edge } = previous.get(current)!
        edges.unshift(edge)
        current = from
      }
      return edges
    }
    pending.delete(current)
    for (const edge of graph.get(current)!) {
      if (edge.kind !== 'walk' && mode !== 'auto' && edge.kind !== mode) continue
      const next = best + edge.weight
      if (next < (costs.get(edge.to.id) ?? Infinity)) {
        costs.set(edge.to.id, next)
        previous.set(edge.to.id, { from: current, edge })
      }
    }
  }
  return null
}

export function planRoute(start: Room, stops: Room[], mode: TravelMode): Route | null {
  // Model room labels may be inside a room. Published demo targets are its
  // walkable doorway/access point, not a fabricated segment to the label.
  const endpoint = (room: Room) => room.id.startsWith('demo-')
    ? nodes.get((snapshot.locations as Record<string, string>)[room.id])!
    : room
  let origin = endpoint(start)
  const route: Route = { steps: [], points: [origin], walking: 0 }
  for (const stop of stops) {
    const target = endpoint(stop)
    const edges = shortestPath(origin, target, mode)
    if (!edges) return null
    const steps: RouteStep[] = []
    let current: Node = origin
    for (const edge of edges) {
      const last = steps[steps.length - 1]
      const name = roomById.get(edge.to.id)?.name
      if (last?.kind === edge.kind) {
        last.to = edge.to.floor
        last.endIndex = route.points.length
        last.distance += edge.distance
        if (name) last.name = name
      } else {
        steps.push({ kind: edge.kind, from: current.floor, to: edge.to.floor, name: name ?? stop.name, distance: edge.distance, endIndex: route.points.length })
      }
      if (edge.kind === 'walk') route.walking += edge.distance
      route.points.push(edge.to)
      current = edge.to
    }
    route.steps.push(...steps)
    origin = target
  }
  return route
}

export function searchRooms(query: string) {
  const tokens = query.trim().toLowerCase().split(/\s+/)
  return destinations.filter(room => {
    const searchable = [room.name, room.code, zones[room.zone].name, `${room.floor}f`, `${room.floor}楼`, ...room.aliases].join(' ').toLowerCase()
    return tokens.every(token => searchable.includes(token))
  })
}

export function orderedStops(query: string): Room[] | null {
  const parts = query.split(/(?:然后|接着|再)/)
  if (parts.length < 2) return null
  const stops: Room[] = []
  for (const part of parts) {
    const text = part.toLowerCase().replace(/\s+/g, '')
    const matches = destinations.filter(room => [room.name, ...room.aliases].some(name => text.includes(name.toLowerCase())))
    if (matches.length !== 1 || stops.some(stop => stop.id === matches[0].id)) return null
    stops.push(matches[0])
  }
  return stops
}
