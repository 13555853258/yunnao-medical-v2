import { demoConnections, destinations, doorCenter, heightBetween, roomById, zones } from './layout'
import type { Position, Room } from './layout'

type Connection = 'elevator' | 'stairs'
type EdgeKind = 'walk' | Connection
export type TravelMode = 'auto' | Connection
interface Node extends Position { id: string }
interface Edge { to: Node; kind: EdgeKind; distance: number; weight: number }

const graph = new Map<string, Edge[]>()
const nodes = new Map<string, Node>()
function connect(a: Node, b: Node, kind: EdgeKind = 'walk') {
  const distance = Math.hypot(a.x - b.x, a.z - b.z, heightBetween(a.floor, b.floor))
  const transferCost = kind === 'elevator' ? 13 : 9
  const weight = distance + (a.floor === b.floor ? 0 : transferCost)
  for (const [from, to] of [[a, b], [b, a]]) {
    nodes.set(from.id, from)
    if (!graph.has(from.id)) graph.set(from.id, [])
    graph.get(from.id)!.push({ to, kind, distance, weight })
  }
}

// Each chain follows a walkable centreline. Numbers are IFC door IDs.
// Shared coordinates join paths, including both directions through the lift lobby.
function path(floor: number, ...points: (string | number | [number, number])[]) {
  let previous: Node | undefined
  for (const point of points) {
    let node: Node
    if (typeof point === 'string') node = roomById.get(point)!
    else if (typeof point === 'number') node = { id: 'door-' + point, ...doorCenter(floor, point) }
    else node = { id: floor + ':' + point.join(','), floor, x: point[0], z: point[1] }
    if (previous) connect(previous, node)
    previous = node
  }
}

path(1, 'lobby', [8.69, 9], [4, 9], [4, 4.6], 873178, [4, .93])
path(1, [4, 9], [4, 10.43], 866227, [0, 10.43], [0, 2.7], [-6.38, 2.7], 866343, 'blood')
path(1, [4, -4.8], [8.69, -4.8], 'lift1')
path(1, [4, .93], [4, -4.8], [4, -8.79], 874330, [-1.5, -8.79], 'pharmacy')
path(1, [4, -8.79], [4, -11.43], 874766, [-10.24, -11.43], 874214, [-10.24, -6], 'service')
path(1, [8.69, -4.8], [13.8, -4.8], 'stairs1')
path(2, 'lift2', [8.69, -4.8], [14.8, -4.8], [14.8, -7.04], 'stairs2')
path(2, [14.8, -7.04], [14.8, -8.23], 883254, [24, -8.23], 'wait')
path(2, [24, -8.23], [27, -8.23], 'report')
path(2, [27, -8.23], [31.9, -8.23], [31.9, -4.55], [34, -4.55], [34, -2.61], [36.6, -2.61], 883041, [38.4, -2.85], 'ultrasound')
path(2, [34, -2.61], [34, -1.4], 882979, 'ct')
path(3, 'lift3', [8.69, -4.8], [14.8, -4.8], [14.8, -7.04], 'stairs3')
path(3, [14.8, -4.8], [16.2, -2], [25.79, -2], [25.79, .19], 'clinic3')
connect(roomById.get('lift1')!, roomById.get('lift2')!, 'elevator')
connect(roomById.get('lift2')!, roomById.get('lift3')!, 'elevator')
// Follow the two opposed runs of #801661 and switch the displayed section at its landing.
const lowerLanding = { id: 'lower', x: 7.75, z: -8.48, floor: 1 }
const upperLanding = { id: 'upper', x: 7.75, z: -7.04, floor: 2 }
connect(roomById.get('stairs1')!, lowerLanding, 'stairs')
connect(lowerLanding, upperLanding, 'stairs')
connect(upperLanding, roomById.get('stairs2')!, 'stairs')
const middleLanding = { id: 'middle-landing', x: 7.75, z: -8.48, floor: 2 }
const thirdLanding = { id: 'third-landing', x: 7.75, z: -7.04, floor: 3 }
connect(roomById.get('stairs2')!, { id: 'stairs2-turn', floor: 2, x: 13.8, z: -8.48 }, 'stairs')
connect({ id: 'stairs2-turn', floor: 2, x: 13.8, z: -8.48 }, middleLanding, 'stairs')
connect(middleLanding, thirdLanding, 'stairs')
connect(thirdLanding, roomById.get('stairs3')!, 'stairs')

// Each demo connection was checked against the wall, window and column footprints.
for (const { room, entry, points } of demoConnections) {
  let previous = nodes.get(entry)!
  points.slice(0, -1).forEach(([x, z], index) => {
    const waypoint = { id: `${room.id}-${index}`, floor: room.floor, x, z }
    connect(previous, waypoint)
    previous = waypoint
  })
  connect(previous, room)
}

function shortestPath(start: Room, end: Room, mode: TravelMode): Edge[] | null {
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

export interface RouteStep {
  kind: EdgeKind
  from: number
  to: number
  name: string
  distance: number
  endIndex: number
}

export interface Route {
  steps: RouteStep[]
  points: Position[]
  walking: number
}

export function planRoute(start: Room, stops: Room[], mode: TravelMode): Route | null {
  const route: Route = { steps: [], points: [start], walking: 0 }
  let origin = start
  for (const stop of stops) {
    const edges = shortestPath(origin, stop, mode)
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
    origin = stop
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
