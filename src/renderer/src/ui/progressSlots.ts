// The bar accepts compiled React views only. Importing a Folia preset or
// connecting an iframe never grants access to a renderer document or IPC.
import type { ComponentType } from 'react'
import type { SongSection } from '../../../shared/songSections'

export type ProgressView = {
  time: number
  total: number
  seek: (seconds: number) => void
  en: boolean
  parts: SongSection[]
  focus?: SongSection
  disabled: boolean
}
type Entry = {
  id: string
  slot: 'progress.leading' | 'progress.trailing' | 'progress.layer'
  order?: number
  hideWhenCollapsed?: boolean
  available?: (view: ProgressView) => boolean
  View: ComponentType<ProgressView>
}

export function progressSlots() {
  const listeners = new Set<() => void>()
  let entries: readonly Entry[] = []
  function publish(next: Entry[]) {
    entries = Object.freeze(next)
    for (const notify of listeners) notify()
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    snapshot: () => entries,
    register(def: Entry) {
      if (!def.id || entries.some(item => item.id === def.id) ||
        (def.order != null && !Number.isFinite(def.order))) throw new Error('Invalid progress entry')
      const entry = Object.freeze({ ...def })
      publish([...entries, entry].sort((a, b) => (a.order ?? 500) - (b.order ?? 500)))
      return () => {
        if (entries.includes(entry)) publish(entries.filter(item => item !== entry))
      }
    }
  }
}
