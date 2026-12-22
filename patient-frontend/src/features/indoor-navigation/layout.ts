import doorSurvey from './west-riverside.json'
import model from './hospital-floors.json'
import roomAnchors from './room-anchors.json'
import roomConnections from './room-connections.json'

// Solihin, W. West Riverside Hospital IFC Models, OpenIFC Model Repository,
// University of Auckland. https://openifcmodel.cs.auckland.ac.nz/
// CC BY 3.0 https://creativecommons.org/licenses/by/3.0/
// Geometry is cut from the three supplied Blender exports. The earlier survey
// supplies labelled IFC door anchors for the existing routes on 1F and 2F.
export interface Position {
  floor: number
  x: number
  z: number
}

export interface Room extends Position {
  id: string
  name: string
  code: string
  aliases: string[]
  bounds: [number, number, number, number]
  zone: ZoneId
  outline?: number[]
  navigable?: false
}

export const zones = {
  service: { name: '公共服务区', color: '#bde6d6', ink: '#235d4c' },
  emergency: { name: '急诊诊疗区', color: '#f2c5bd', ink: '#873f37' },
  medicine: { name: '内科诊疗区', color: '#bbdfef', ink: '#285d77' },
  surgery: { name: '外科诊疗区', color: '#d5c9ee', ink: '#56417d' },
  pediatrics: { name: '儿科诊疗区', color: '#f9dea7', ink: '#75521d' },
  specialty: { name: '专科门诊区', color: '#f0cbe1', ink: '#833960' },
  imaging: { name: '医学影像区', color: '#bbdfef', ink: '#285d77' },
  lab: { name: '医学检验区', color: '#d5c9ee', ink: '#56417d' },
  endoscopy: { name: '消化内镜区', color: '#f9dea7', ink: '#75521d' },
  functional: { name: '功能检查区', color: '#d8e6ba', ink: '#4d6029' },
  medicalWard: { name: '内科住院区', color: '#bbdfef', ink: '#285d77' },
  surgicalWard: { name: '外科住院区', color: '#d5c9ee', ink: '#56417d' },
}
type ZoneId = keyof typeof zones

interface Section {
  bounds: number[]
  stairs: number[][]
  walls: number[][]
  columns: number[][]
  doors: number[][]
  windows: number[][]
}

const floorGeometry: Record<number, { detail: Section; full: Section; lifts: number[][] }> = model
export const sections: Record<number, Section> = { 1: model[1].detail, 2: model[2].detail, 3: model[3].detail }
export const sectionAt = (floor: number, full = false) => full ? floorGeometry[floor].full : sections[floor]
export const floors = [
  { id: 1, name: '门诊服务层' },
  { id: 2, name: '检查检验层' },
  { id: 3, name: '住院护理层' },
]
const elevations: Record<number, number> = { 1: 0, 2: 6, 3: 11 }
export const heightBetween = (a: number, b: number) => elevations[b] - elevations[a]
export const storeyHeight = heightBetween(1, 2)

const coreRooms: Omit<Room, 'zone'>[] = [
  { id: 'lobby', floor: 1, name: '门诊大厅', code: '101', aliases: ['入口'], x: 11, z: 9, bounds: [4, 5, 17, 12] },
  { id: 'blood', floor: 1, name: '采血处', code: '102', aliases: ['抽血', '采血'], x: -7, z: 5.3, bounds: [-8.76, 4.14, -5.77, 7.65] },
  { id: 'pharmacy', floor: 1, name: '药房', code: '103', aliases: ['取药'], x: -1.5, z: -6, bounds: [-5.35, -9.45, 2.2, -3.95] },
  { id: 'service', floor: 1, name: '挂号收费', code: '104', aliases: ['挂号', '缴费'], x: -8, z: -6, bounds: [-11.42, -9.45, -5.35, -1.8] },
  { id: 'wait', floor: 2, name: '影像等候区', code: '201', aliases: ['候诊'], x: 24, z: -7, bounds: [19, -9, 29, -4] },
  { id: 'ct', floor: 2, name: 'CT检查', code: '202', aliases: ['CT'], x: 40, z: -.6, bounds: [38.4, -2.5, 42, 1] },
  { id: 'report', floor: 2, name: '报告领取', code: '203', aliases: ['取报告'], x: 27, z: -12, bounds: [22, -15.7, 32, -10] },
  { id: 'ultrasound', floor: 2, name: '超声检查', code: '204', aliases: ['B超'], x: 39, z: -4, bounds: [37.3, -6, 41, -2.6] },
  { id: 'clinic3', floor: 3, name: '住院诊疗室', code: '301', aliases: ['三层诊室', '诊室'], x: 25.79, z: 2.6, bounds: [24, .35, 26.4, 4.2] },
  ...floors.flatMap(({ id: floor }): Omit<Room, 'zone'>[] => [
    { id: 'lift' + floor, floor, name: '电梯厅', code: floor + '05', aliases: ['电梯'], x: floorGeometry[floor].lifts.find(([x,z]) => x > 8 && x < 9 && z < 0)![0], z: -4.05, bounds: [7.6, -4.5, 12.8, 3.2] },
    { id: 'stairs' + floor, floor, name: '楼梯间', code: floor + '06', aliases: ['楼梯'], x: 13.8, z: floor === 1 ? -8.48 : -7.04, bounds: [7, -9.2, 14.5, -6.3] },
  ]),
]

export const rooms: Room[] = coreRooms.map(room => ({
  ...room,
  zone: ['wait', 'ct', 'report', 'ultrasound'].includes(room.id) ? 'imaging'
    : room.id === 'clinic3' ? 'surgicalWard' : 'service',
}))

export function doorCenter(floor: number, id: number): Position {
  const survey: Record<number, { doors: Record<string, number[]> }> = doorSurvey
  const polygon = survey[floor].doors[id]
  const xs = polygon.filter((_, index) => index % 2 === 0)
  const zs = polygon.filter((_, index) => index % 2 === 1)
  return { floor, x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 }
}

const surveyedAnchors = roomAnchors as Record<number, {
  x: number; z: number; name: string; zone: ZoneId; outline?: number[]
}[]>
const connections: Record<number, Record<string, { entry: string; points: number[][] }>> = roomConnections

const floorRooms = new Map(floors.map(({ id: floor }) => [floor, [
  ...rooms.filter(room => room.floor === floor),
  ...surveyedAnchors[floor].map((anchor, index): Room => {
    const { x, z, outline } = anchor
    const code = `${floor}-${String(index + 1).padStart(2, '0')}`
    const xs = outline?.filter((_, i) => i % 2 === 0) ?? [x - .7, x + .7]
    const zs = outline?.filter((_, i) => i % 2 === 1) ?? [z - .7, z + .7]
    return {
      ...anchor, id: `demo-${code}`, floor, code, aliases: [],
      bounds: [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)],
      navigable: connections[floor][index] ? undefined : false,
    }
  }),
]]))
export const roomsAt = (floor: number) => floorRooms.get(floor) ?? []
export const demoConnections = floors.flatMap(({ id: floor }) => roomsAt(floor).flatMap(room => {
  if (!room.id.startsWith('demo-') || room.navigable === false) return []
  return [{ room, ...connections[floor][Number(room.code.split('-')[1]) - 1] }]
}))
export const destinations = [...rooms, ...demoConnections.map(({ room }) => room)]
export const roomById = new Map(destinations.map(room => [room.id, room]))
export const destinationsAt = (floor: number) => destinations.filter(room => room.floor === floor)

const floorZones: Record<number, [ZoneId, number, number][]> = {
  1: [['service', 10, 8], ['emergency', -14, 12], ['medicine', 32, 3], ['surgery', 31, 27],
    ['pediatrics', -23, 53], ['specialty', 37, 53]],
  2: [['service', -8, 0], ['imaging', 35, -5], ['lab', -12, 25], ['endoscopy', -19, 55], ['functional', 32, 53]],
  3: [['service', 10, -4], ['medicalWard', -18, 33], ['surgicalWard', 34, 28]],
}
export const areaLabels = (floor: number) => (floorZones[floor] ?? []).map(([id, x, z]) => ({ ...zones[id], id, x, z }))

// Render and hit-test the same footprint. A surveyed doorway without a room
// outline remains a point label, so it does not paint a fictitious room.
export function roomOutline(room: Room) {
  if (room.outline || room.id.startsWith('demo-')) return room.outline
  const [x, z, right, front] = room.bounds
  return [x, z, right, z, right, front, x, front]
}

export function roomAtPoint(floor: number, x: number, z: number) {
  const onFloor = roomsAt(floor)
  return onFloor.find(room => {
    const polygon = roomOutline(room)
    if (!polygon) return false
    const [left, back, right, front] = room.bounds
    if (x < left || x > right || z < back || z > front) return false
    let inside = false
    for (let i = 0, j = polygon.length - 2; i < polygon.length; j = i, i += 2) {
      const zi = polygon[i + 1], zj = polygon[j + 1]
      if ((zi > z) !== (zj > z) && x < (polygon[j] - polygon[i]) * (z - zi) / (zj - zi) + polygon[i]) {
        inside = !inside
      }
    }
    return inside
  }) ?? onFloor.find(room => !roomOutline(room) && Math.hypot(x - room.x, z - room.z) <= .8)
}
