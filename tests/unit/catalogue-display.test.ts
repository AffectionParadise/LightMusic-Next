import { expect, it } from 'vitest'
import { sourceFields } from '../../src/core/searchHit'
import { kwArtists, ncVideo, tiles } from '../../src/services/catalogue/catalogue'
import { collectionInfo, withAlbum } from '../../src/services/catalogue/collectionInfo'
import { qqVideoRow } from '../../src/services/catalogue/qqArtist'
import { displayText } from '../../src/services/media/displayText'
import { remoteTrack } from '../../src/services/media/remote'
import { decode } from '../../src/services/sources/kg/search'
import { miguTrack } from '../../src/services/sources/mg/songs'

it('cleans catalogue labels without decoding IDs, arbitrary escapes, or destroying meaningful punctuation', () => {
  const raw = ' <em>A</em>&amp;#x26;B&nbsp;\n &#39;C&#39;\u200b '
  expect(displayText(raw)).toBe("A&B 'C'")
  expect(displayText('1 < 2 > 0 / A\\u0042 / AC/DC')).toBe('1 < 2 > 0 / A\\u0042 / AC/DC')
  expect(displayText('&#xD800; &#1114112; &unknown;')).toBe('&#xD800; &#1114112; &unknown;')
  expect(displayText({ name: 'invalid' })).toBe('')
  const [song] = remoteTrack('KW', 'x\\u0026y', raw, '乐团&amp;朋友', 'A\\u0026B')
  expect(song.remote).toMatchObject({ id: 'x\\u0026y', name: song.title, artist: '乐团&朋友', albumName: 'A&B' })
  const [item] = tiles('QI', 'playlist', [{}], () => ['9', raw, '作者\r\n昵称', '']).items
  expect(item).toMatchObject({ name: song.title, by: '作者 昵称' })
  expect(collectionInfo('QI', '9', { name: raw, by: '作者\r\n昵称' }).item).toMatchObject(item)
})

it('keeps Kuwo collaborators in order in album headers with only a lead ID', () => {
  const { credits } = kwArtists({ artist: '甲\\\\u0026乙&amp;丙&nbsp;乐团', artistid: 11 })
  const result = withAlbum({ items: [], songs: [] }, 'KW', '7', { name: 'A&amp;B', by: credits, owner: 11 })
  expect(result.album?.item).toMatchObject({ name: 'A&B', by: '甲 / 乙 / 丙 乐团' })
  expect(result.album?.ownerId).toBeUndefined()
  expect(result.album?.artists).toEqual([{ name: '甲', id: '11' }, { name: '乙' }, { name: '丙 乐团' }])
})

it('matches each album artist to the source-specific ID and ignores ambiguous owner IDs', () => {
  const album = (source: string, by: unknown, owner?: unknown) =>
    withAlbum({ items: [], songs: [] }, source, '7', { name: '专辑', by, owner }).album
  expect(album('QQ', [{ name: 'A&amp;B', mid: 'A1', id: 12 }, { name: 'AC/DC', mid: 'B2' }])?.artists)
    .toEqual([{ name: 'A&B', id: 'A1' }, { name: 'AC/DC', id: 'B2' }])
  expect(album('QI', [{ name: '甲', artistCode: 'Q1' }])?.artists).toEqual([{ name: '甲', id: 'Q1' }])
  expect(album('KG', '甲、乙', 1)?.artists).toEqual([{ name: '甲' }, { name: '乙' }])
  expect(album('MG', '甲 / 乙', '12|34')?.artists).toEqual([{ name: '甲', id: '12' }, { name: '乙', id: '34' }])
  expect(album('NC', [{ name: '甲', id: 'invalid' }])?.artists).toEqual([{ name: '甲' }])
})

it('uses all NetEase MV credits and handles the singular artist shape on profile pages', () => {
  const row = { id: 5, name: '现场', artistName: '甲', artist: { name: '甲', id: 1 } }
  const [video] = ncVideo({ ...row, artists: [row.artist, { name: '乙&amp;乐团', id: 2 }] })
  expect(video.artist).toBe('甲 / 乙&乐团')
  expect(sourceFields(video).credits).toEqual([{ name: '甲', id: '1' }, { name: '乙&乐团', id: '2' }])
  expect(sourceFields(ncVideo(row)[0]).credits).toEqual([{ name: '甲', id: '1' }])
})

it('never routes unstructured QQ MV singers to a shared placeholder MID', () => {
  const row = { vid: 'V1', title: '现场', singer_name: '甲/乙', singerMID: 'placeholder', singer_list: [] }
  const [duet] = qqVideoRow(row)
  expect(duet.artist).toBe('甲 / 乙')
  expect(sourceFields(duet).credits).toEqual([{ name: '甲' }, { name: '乙' }])
  const [group] = qqVideoRow({ ...row, singers: [{ name: 'AC/DC', mid: 'M1' }] })
  expect(sourceFields(group).credits).toEqual([{ name: 'AC/DC', id: 'M1' }])
})

it('aligns Kugou search credits with the label and discards aggregate Migu duet IDs', () => {
  const [track] = decode({ data: { lists: [{
    ID: 3, SongName: '合&amp;唱', SingerName: '<em>甲</em>/乙', SingerId: [1, 2], FileHash: 'abc'
  }] } })
  expect(track).toMatchObject({ title: '合&唱', artist: '甲 / 乙', remote: { name: '合&唱', artist: '甲 / 乙' } })
  expect(sourceFields(track).credits).toEqual([{ name: '甲', id: '1' }, { name: '乙', id: '2' }])
  const [mg] = miguTrack({ copyrightId: 'c1', songName: '合唱', singers: [{ name: '甲、乙', id: '123' }] })
  expect(sourceFields(mg).credits).toEqual([{ name: '甲' }, { name: '乙' }])
})
