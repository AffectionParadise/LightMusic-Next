import { describe, expect, it } from 'vitest'
import { miniQueueOrder, miniQueueSearch } from '../../src/renderer/src/features/mini/miniQueueSearch'
import type { State } from '../../src/shared/model'

const rows = Array.from({ length: 1200 }, (_, i) => ({
  key: 'occurrence-' + i,
  id: i === 27 || i === 1199 ? 'repeat' : 'track-' + i
}))
const tracks = Object.fromEntries(rows.map(({ id }, i) => [
  id,
  { id, title: id === 'repeat' ? 'Same Title' : '编号 ' + i, artist: '夏天', album: 'Collection 1' }
])) as State['tracks']
const key = (i: number) => rows[i].key

describe('mini queue search', () => {
  it('preserves the two occurrences and the upcoming order when filtering or jumping by displayed number', () => {
    const order = miniQueueOrder(rows, key(90), ['stale', key(1199), key(90), key(1199)])
    const search = miniQueueSearch(order, tracks)
    expect(search('   ')).toHaveLength(1200)
    expect(search(' 夏天   ＳＡＭＥ collection ')).toEqual([rows[1199], rows[27]])
    expect(search('@artist:夏天 @album:"Collection 1" title')).toEqual([rows[1199], rows[27]])
    expect(search('#2')).toEqual([rows[1199]])
    expect(search('#2 @album:other')).toEqual([])
    expect(order.row(rows[27].key)).toBe(29)
    expect(search('#30')).toEqual([rows[27]])
    expect(search('')).toBe(order.entries)
    expect(rows[0].id).toBe('track-0')
  })

  it('refreshes search fields without changing the source queue or matching across row boundaries', () => {
    const order = miniQueueOrder(rows, '', [])
    const search = miniQueueSearch(order, tracks)
    const updated = miniQueueSearch(order, {
      ...tracks,
      repeat: { ...tracks.repeat, title: 'Revised', artist: 'Winter', album: 'Two' }
    })
    expect(search('same')).toHaveLength(2)
    expect(updated('same')).toHaveLength(0)
    expect(updated('冬天')).toEqual([])
    expect(updated('Winter Two')).toEqual([rows[27], rows[1199]])
    expect(updated('Winter 编号')).toEqual([])
    const next = miniQueueOrder(rows, key(27), [key(1199)])
    expect(miniQueueSearch(next, tracks)('same').map(row => row.key)).toEqual([key(27), key(1199)])
  })

  it('handles missing metadata, empty queues and invalid or mutating command input without executing actions', () => {
    const search = miniQueueSearch(miniQueueOrder(rows, 'stale'), {})
    expect(search('')).toEqual(rows)
    for (const query of ['#0', '#1201', '#1', 'artist', '@artist:', '--next', 'same --rm', '"unclosed'])
      expect(search(query)).toEqual([])
    expect(miniQueueSearch(miniQueueOrder([], 'missing'), tracks)('')).toEqual([])
    expect(miniQueueSearch(miniQueueOrder(rows, ''), tracks)('same --rm')).toEqual([])
  })
})
