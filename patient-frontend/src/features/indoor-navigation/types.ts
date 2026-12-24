import type { Position } from './layout'
export type TravelMode = 'auto' | 'elevator' | 'stairs'
export interface RouteStep {
  kind: 'walk' | 'elevator' | 'stairs'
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
  distance_m?: number
  estimated_time_s?: number
  navigation_cost_version?: string | null
}

