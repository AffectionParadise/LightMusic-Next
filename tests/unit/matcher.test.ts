import { it, expect } from 'vitest'
import { matchSources } from '../../src/core/match'
it('keeps the same recording and ranks the matching album first', () => {
  const track = {
    id: 'a',
    source: 'KG',
    title: '夜色',
    artist: '夏',
    album: '夜',
    duration: 210,
    format: 'MP3'
  }
  const other = { ...track, source: 'NC' }
  const candidates = [
    { ...other, id: 'b', album: '精选' },
    other,
    { ...other, title: '夜色 (Live)' },
    { ...other, title: '夜色 (伴奏)' },
    { ...other, duration: 350 },
    { ...other, artist: '白' },
    { ...other, duration: 0, album: '' },
    track
  ]
  expect(matchSources(track, candidates).map((t) => t.id)).toEqual(['a', 'b'])
  expect(matchSources({ ...track, artist: '' }, candidates)).toEqual([])
})
