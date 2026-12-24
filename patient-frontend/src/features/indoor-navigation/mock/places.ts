import type { Room } from '../layout'

// Static model fixtures; live labels and selectable locations come from the API.
export function modelPlaces(floors: { id: number }[], lifts: Record<number, number[][]>): Omit<Room, 'zone'>[] {
  return [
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
    { id: 'lift' + floor, floor, name: '电梯厅', code: floor + '05', aliases: ['电梯'], x: lifts[floor].find(([x,z]) => x > 8 && x < 9 && z < 0)![0], z: -4.05, bounds: [7.6, -4.5, 12.8, 3.2] },
    { id: 'stairs' + floor, floor, name: '楼梯间', code: floor + '06', aliases: ['楼梯'], x: 13.8, z: floor === 1 ? -8.48 : -7.04, bounds: [7, -9.2, 14.5, -6.3] },
  ]),
]

}
