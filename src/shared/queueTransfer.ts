import type { State, Track } from './model'
import type { Entry, QueueView } from './queue'

export type Base = Pick<State, 'queue' | 'queueView' | 'tracks' | 'lists' | 'lines'>
export type Delta = Omit<State, keyof Base> & {
  sequence: number
  lines?: State['lines']
  queueBase: number
  catalogBase: number
  cursor: number
  lists?: State['lists']
  changes?: [string, Track | null][]
  queueView?: Omit<QueueView, 'upcoming'>
  // 数字表示已核实连续后缀的起始索引，0 表示整队，queue.length 表示空后缀。
  upcoming?: Uint32Array | number
  indices?: Uint32Array
  inserted?: Entry[]
  restorePrevious?: boolean
}
export type CatalogBase = Omit<State, 'tracks' | 'queue' | 'lists'> & {
  catalogPages: Uint8Array[]
  queuePages: Uint8Array[]
  listPages: (Omit<State['lists'][number], 'ids'> & { pages: Uint8Array[] })[]
  suffixStart?: number
}
export type QueueUpdate = State | CatalogBase | Delta
