import type { BrowseKind } from './catalogue'

export interface XmOption {
  term: string
  label: string
  en?: string
  kind?: BrowseKind
}
export interface XmGroup {
  label: string
  en: string
  options: XmOption[]
  selected?: string
}
export interface XmSchedule {
  id: string
  name: string
  start: string
  end: string
  hosts: string[]
}
export interface XmDetails {
  groups?: XmGroup[]
  latestByAlbum?: boolean
  missingUpdates?: number
  tags?: string[]
  comments?: number
  partial?: { page: number; count?: number; sort: number; previous?: string; next?: string }
  feedCount?: number
  hostOrder?: boolean
  station?: { name: string; now: string; current: string; days: XmSchedule[][] }
  subjects?: { id: string; cover?: string; title: string; category: string; count?: number }[]
}
export const fmId = /^fm_([1-9]\d{0,12})$/
export function isXmLive(t?: { source?: string; resourceId?: string; remote?: { id?: unknown } } | null) {
  return t?.source === 'XM' && fmId.test(String(t.resourceId ?? t.remote?.id))
}
