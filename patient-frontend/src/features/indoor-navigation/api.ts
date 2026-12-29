import { gatewayRequest } from '@/utils/gateway-request'
import type { Route, TravelMode } from './types'
export interface NavigationLocation { id: string; name: string; floor: number; x: number; z: number; aliases?: string[]; corrections?: string[] }
export interface NavigationDirectory { locations: NavigationLocation[]; navigation_cost_version: string | null }
export interface PlaceDescription { id: string; name: string; floor: number; description: string; version: number }
export const getPlaceDescriptions = () => gatewayRequest<{ items: PlaceDescription[] }>('/v1/ai-triage/navigation/place-descriptions')
export const getNavigationLocations = () => gatewayRequest<NavigationDirectory>('/v1/ai-triage/navigation/locations')
export function getNavigationPath(from: string, to: string, version?: string | null, mode: TravelMode = 'auto') {
  const path = '/v1/ai-triage/navigation/path?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to)
    + '&travel_mode=' + mode + (version ? '&navigation_cost_version=' + encodeURIComponent(version) : '')
  return gatewayRequest<Route>(path)
}
