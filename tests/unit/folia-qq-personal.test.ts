import { expect, it } from 'vitest'
import { account } from '../../src/services/sources/qq/account'
import { appendPage } from '../../src/renderer/src/features/accounts/pages'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'
import type { PersonalItem } from '../../src/shared/sourceAccounts'

const user = { id: '12345', name: 'test' }
const song = { mid: 'abc001', id: 42, name: 'Test', singer: [{ name: 'Host' }], interval: 99 }
function fixture(...responses: unknown[]) {
  const calls: { method: string; param: Record<string, unknown> }[] = []
  const c: AccountClient = {
    csrf: async () => '12345',
    signal: new AbortController().signal,
    async fetch(_, init) {
      calls.push(JSON.parse(String(init.body)).req)
      const data = responses.shift()
      if (data instanceof Error) throw data
      return Response.json({ code: 0, req: { code: 0, data } })
    }
  }
  return { c, calls }
}

it('separates Radar personal FM, default 99 and scene-based 99, never passing unknown pools', async () => {
  const radio = { tracks: [song] }
  const cfg = { ConfigList: [{ Name: 'Relax', Id: 'general', Ext: { pool_id: '321' } }] }
  const { c, calls } = fixture({ VecSongs: [{ Track: song }], HasMore: true }, cfg, radio, cfg, radio,
    Error('no config'), radio, Error('expired'))
  const fm = await account.feed(c, user, 'radar', 2)
  expect(fm.more).toBe(true)
  expect(fm.items).toHaveLength(1)
  expect(calls[0]).toMatchObject({ method: 'GetRadarSong', param: { Page: 2 } })
  const byMode = (id: string) => account.feed(c, user, 'fm', 1, id)
  expect((await byMode('321')).variants).toEqual([{ name: 'Relax', id: '321' }])
  expect(calls[2].param).toEqual({ id: 99, num: 5, ext: { scene_id: '321' } })
  for (const id of ['55', '321']) {
    expect((await byMode(id)).selectedVariant).toBeUndefined()
    expect(calls.at(-1)?.param).toEqual({ id: 99, firstplay: 1, num: 15 })
  }
  await expect(byMode('321')).rejects.toThrow('expired')
  await expect(account.feed(c, user, 'radar', 101)).rejects.toThrow('limit')
})

it('keeps daily 30 separate and validates real calendar days against the current returned list', async () => {
  const history = { items: [28, 29, 29, 30].map(day => ({ year: 2024, month: 2, day })) }
  const { c, calls } = fixture({ songlist: [song] }, history, { songlist: [song] }, history)
  expect((await account.feed(c, user, 'daily', 1)).items).toHaveLength(1)
  expect(calls[0].param.dirid).toBe(202)
  const data = await account.feed(c, user, 'dailyHistory', 1, '2024-02-29')
  expect(data.variants?.map(v => v.id)).toEqual(['2024-02-28', '2024-02-29'])
  expect(data.group).toBe('2024-02-29')
  expect(calls[2].param.spec).toMatchObject({ year: 2024, month: 2, day: 29, bSet: true })
  await expect(account.feed(c, user, 'dailyHistory', 1, '2024-02-30')).rejects.toThrow('changed')
  expect(calls).toHaveLength(4)
})

it.each([['week', 2], ['yearRank', 4]] as const)('maps QQ %s to its own range with exact play counts', async (feed, type) => {
  const { c, calls } = fixture({ rank: [{ track: song, listenCnt: 13 }, { track: song, listenCnt: -1 }] }, { rank: null })
  const data = await account.feed(c, user, feed, 1)
  expect(data.items).toHaveLength(1)
  expect(data.plays?.get(song.mid)).toBe(13)
  expect(calls[0].param).toMatchObject({ type, uin: '', version: 'v2' })
  expect((await account.feed(c, user, feed, 1)).items).toEqual([])
})

it('paginates Weiyun by source position and skips unmatched files without exposing filenames', async () => {
  const { c, calls } = fixture({ info_list: [{ matched: 2, song_info: song }, {}], has_more: 1 },
    { info_list: [{ filename: 'private.wav', song_info: song }] })
  const first = await account.feed(c, user, 'cloud', 1)
  expect(first).toMatchObject({ missing: 2, items: [], more: true })
  expect(appendPage(undefined, { items: [], more: true, missing: 2 }, 1, 'cloud').more).toBe(true)
  const second = await account.feed(c, user, 'cloud', 2)
  expect(second.items).toHaveLength(1)
  expect(JSON.stringify(second)).not.toContain('private.wav')
  expect(calls[1].param).toMatchObject({ page_no: 2, uin: 12345 })
  await expect(account.feed(c, { ...user, id: 'QQ:unknown' }, 'cloud', 1)).rejects.toThrow('unavailable')
})

it('does not discard identical track sequences on two daily recommendation dates', () => {
  const page = (group: string) => ({ items: [{ key: 'k', identity: 'a', group } as PersonalItem], more: true })
  const a = appendPage(undefined, page('2024-02-28'), 1, 'dailyHistory')
  const b = appendPage(a, page('2024-02-29'), 2, 'dailyHistory')
  expect(b.items).toHaveLength(2)
  expect(appendPage(b, page('2024-02-29'), 3, 'dailyHistory').stopped).toBe(true)
})

it('resolves a verified MID, sends dislike once and requires read-back', async () => {
  const { c, calls } = fixture({ track_info: song }, { Retcode: 0 }, { Retcode: 0, Songs: [{ ID: 42 }] },
    { track_info: song }, { Retcode: 0 }, { Retcode: 0, Songs: [] }, { track_info: song })
  await account.dislike!(c, 'fm', song.mid)
  expect(calls[1]).toMatchObject({ method: 'AddDislike', param: { Songs: [{ ID: '42' }] } })
  await expect(account.dislike!(c, 'daily', song.mid)).rejects.toThrow('uncertain')
  await expect(account.dislike!(c, 'daily', 'other')).rejects.toThrow()
  expect(calls.filter(row => row.method === 'AddDislike')).toHaveLength(2)
})
