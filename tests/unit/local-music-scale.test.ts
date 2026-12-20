import { it, expect } from 'vitest'
import { musicCounts, musicGroups } from '../../src/core/musicGroups'
import { musicIndex, rowKeys, visibleRows, type MusicRow } from '../../src/core/localMusic'
import { defaultRule, smartRows } from '../../src/core/musicRules'

for (const n of [10000, 50000, 100000]) {
  it('keeps track identity across a ' + n + ' row local library', () => {
    const rows: MusicRow[] = Array.from({ length: n }, (_, i) => ({
      i,
      t: {
        id: String(i),
        title: '晴天 ' + i,
        artist: '歌手 ' + (i % 500),
        album: '专辑 ' + Math.floor(i / 10),
        albumArtist: '同一人',
        format: 'FLAC',
        filename: i + '.flac',
        duration: 238,
        addedAt: i + 1,
        lossless: true
      }
    }))
    const start = performance.now()
    const index = musicIndex(rows)
    const counts = musicCounts(rows)
    const built = performance.now()
    const updated = musicIndex(rows, index)
    expect(updated).toBe(index)
    const reused = performance.now()
    const result = smartRows(
      rows,
      index.text,
      {
        ...defaultRule,
        name: 'test',
        query: '歌手 晴天',
        conditions: { quality: 'lossless' },
        limit: 50,
        order: 'added'
      },
      new Set(),
      new Set()
    )
    const queried = performance.now()
    const groups = musicGroups(rows, 'albums')
    const grouped = performance.now()
    const keys = rowKeys(rows)
    const selected = visibleRows(keys, [keys[n - 1], keys[0]])
    const end = performance.now()
    console.log(
      'local records',
      n,
      'index + counts / reuse / filtered sort / group / selection ms',
      [built - start, reused - built, queried - reused, grouped - queried, end - grouped].map(Math.round)
    )
    expect(counts).toMatchObject({ artists: 500, albums: n / 10 })
    expect(groups.length).toBe(n / 10)
    expect(result.length).toBe(50)
    expect(result[0].t.id).toBe(String(n - 1))
    expect(selected).toEqual([n - 1, 0])
  })
}
