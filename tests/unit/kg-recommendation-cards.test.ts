import { expect, it } from 'vitest'
import { bindKugou } from '../../src/services/integrations/kgSession'
import { feed } from '../../src/services/sources/kg/feeds'

async function card(id: string, list: unknown[]) {
  const c = {
    signal: new AbortController().signal,
    csrf: async () => '',
    fetch: async (url: string, init: RequestInit) => {
      const target = new URL(url)
      expect(target.pathname).toBe('/youth/v1/song/single_card_recommend')
      expect(target.searchParams.get('card_id')).toBe(id)
      expect(init.method).toBe('POST')
      return Response.json({ status: 1, error_code: 0, data: {
        song_list: list, song_count: list.length, card_info: { card_id: Number(id) }
      } })
    }
  }
  bindKugou(c, { userid: '7', name: 'Guest', mid: 'device', token: 'fixture' })
  return feed(c, { id: '7', name: 'Guest' }, 'recommended', 1, id)
}

const row = {
  ori_audio_name: 'Sample', author_name: 'Artist', audio_id: '55', mixsongid: 123,
  album_audio_id: '123', album_info: { album_name: 'Disc', album_id: 91 },
  audio_info: { hash: 'c'.repeat(32), timelength: 195000 }, nick_name: 'Listener', channel_name: 'Channel'
}

it.each(['3006', '3001', '3004', '3014', '3101', '3005'])('reads outer titles and author fields on youth card %s', async id => {
  const page = await card(id, [row, { ...row, mixsongid: 0, album_audio_id: '124',
    song_name: ' ', ori_audio_name: 'Next', author_name: undefined, authors: [{ author_id: '7', author_name: 'Guest' }] }])
  expect(page).toMatchObject({ selectedVariant: id, more: false, missing: 0, items: [
    { song: { source: 'KG', title: 'Sample', artist: 'Artist', album: 'Disc', duration: 195,
      remote: { id: '123', hash: 'c'.repeat(32) } } },
    { song: { title: 'Next', artist: 'Guest', remote: { id: '124' } } }
  ] })
})
it('keeps an empty list separate from malformed metadata, and never invents titles from private fields', async () => {
  expect(await card('3014', [])).toMatchObject({ items: [], missing: 0, selectedVariant: '3014' })
  const bad = { ...row, ori_audio_name: undefined }
  await expect(card('3005', [bad])).rejects.toThrow()
  expect(await card('3005', [bad, row])).toMatchObject({ missing: 1, items: [{ song: { title: 'Sample' } }] })
})
