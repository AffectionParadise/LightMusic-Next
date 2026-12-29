import { useRef, useState } from 'react'
import type { PersonalItem } from '../../../../shared/sourceAccounts'
import { pickRows } from '../../ui/listKeys'

// 同一录音可以多次出现，选区和锚点按本次会话行键定位，批量操作沿用列表顺序。
export function useAccountSelection(items: PersonalItem[] = []) {
  const [picked, pick] = useState(new Set<string>())
  const pivot = useRef<string>(undefined)
  function select(key?: string) {
    pivot.current = key
    pick(new Set(key ? [key] : []))
  }
  const songs = items.filter((item) => item.kind === 'song')
  const selectedSongs = songs.filter((item) => picked.has(item.key))
  function invertSongs() {
    pivot.current = undefined
    pick(new Set(songs.filter((item) => !picked.has(item.key)).map((item) => item.key)))
  }
  function restore(keys: Set<string> | undefined, focus?: string) {
    pivot.current = focus
    pick(keys ?? new Set())
  }
  function selectAll() {
    pick(new Set(songs.map((song) => song.key)))
  }
  function chooseSong(rows: PersonalItem[], index: number, shift: boolean, toggle: boolean) {
    const mark = {
      current: Math.max(
        0,
        rows.findIndex((item) => item.key === pivot.current)
      )
    }
    const previous = rows.flatMap((item, i) => (picked.has(item.key) ? [i] : []))
    const indices = pickRows(previous, index, mark, shift, toggle)
    pivot.current = rows[mark.current]?.key
    pick(new Set(indices.filter((i) => rows[i]?.kind === 'song').map((i) => rows[i].key)))
  }
  return { songs, selectedSongs, picked, select, restore, selectAll, chooseSong, invertSongs }
}
