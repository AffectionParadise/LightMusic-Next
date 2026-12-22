import { expect, it } from 'vitest'
import { tagText, repairTags } from '../../src/services/media/tagText'
import { releaseDate, albumByline } from '../../src/shared/albumDate'
import { entityPlays, detailPlays } from '../../src/shared/playCount'
it('decodes legacy Chinese ID3 strings and preserves Latin names and manual edits', () => {
  expect(tagText('½è¿Ú')).toBe('借口')
  expect(tagText('ÖÜ½ÜÂ×')).toBe('周杰伦')
  expect(tagText(Buffer.from('中文').toString('latin1'))).toBe('中文')
  for (const name of ['Björk', 'Beyoncé', 'AC/DC', '周杰伦', 'Åsa', '½è¿']) expect(tagText(name)).toBe(name)
  const track = {
    id: 'a',
    path: 'a.mp3',
    format: 'MP3',
    duration: 180,
    tagTitle: '½è¿Ú',
    title: '手工标题',
    artist: 'ÖÜ½ÜÂ×',
    album: ''
  }
  repairTags(track)
  expect(track).toMatchObject({ title: '手工标题', tagTitle: '借口', artist: '周杰伦' })
})
it('normalizes album release dates on tiles and ignores invalid time placeholders', () => {
  for (const text of ['2026-03-25 00:00:00', '2026-03-25T00:00:00Z', '2026/3/25'])
    expect(albumByline(text)).toBe('2026-03-25')
  for (const text of ['0000-00-00 00:00:00', '00:00:00', '2026-02-30']) expect(albumByline(text)).toBe('')
  expect(albumByline('乐队 · 2026-02-12 00:00:00')).toBe('乐队 · 2026-02-12')
  expect(releaseDate('0000000000')).toBeUndefined()
})
it('uses positive album totals even when an earlier field or another endpoint reports zero', () => {
  for (const s of ['QQ', 'KG']) {
    expect(entityPlays(s, 'album', { listen_count: 0 })).toBeUndefined()
    expect(entityPlays(s, 'album', { listen_count: 0, playCount: '2.5万' })).toBe(25000)
    expect(detailPlays({ source: s, kind: 'album' }, 0, 830)).toBe(830)
  }
  expect(entityPlays('QQ', 'album', { listen_count: 348717248 })).toBe(348717248)
})
