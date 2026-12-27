import { afterEach, expect, it, vi } from 'vitest'
import { account as kg } from '../../src/services/sources/kg/account'
import { bindKugou } from '../../src/services/integrations/kgSession'
import * as records from '../../src/services/sources/kg/records'

const user = { id: '7', name: 'Guest' }
const personal = { listid: 12, name: 'List', type: 0, is_def: 0, is_del: 0, list_create_userid: 7, count: 1 }
const heart = { ...personal, listid: 23, is_def: 2 }
const catalogue = (count: number) => ({ userid: 7, info: [heart, { ...personal, count }] })
const files = (...ids: number[]) => ({
  userid: 7, listid: 12, count: ids.length, info: ids.map((mixsongid, i) => ({ mixsongid, fileid: i + 503 }))
})
function fixture(...pages: unknown[]) {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  const client = {
    signal: new AbortController().signal,
    csrf: async () => '',
    fetch: async (url: string, init: RequestInit) => {
      calls.push({ path: new URL(url).pathname, body: JSON.parse(String(init.body)) })
      const data = pages.shift()
      if (data instanceof Error) throw data
      if (!data) throw Error('unexpected call')
      return Response.json({ status: 1, error_code: 0, data })
    }
  }
  bindKugou(client, { userid: '7', name: 'Guest', mid: 'device', token: 'fixture' })
  return { client, calls }
}
afterEach(() => vi.restoreAllMocks())

it('distinguishes ordinary lists, hearts, defaults and foreign, deleted or ambiguous entries', async () => {
  const rows = [personal, heart, { ...personal, listid: 1, is_def: 1 }, { ...personal, listid: 2, type: 1 },
    { ...personal, listid: 3, list_create_userid: 9 }, { ...personal, listid: 4, musiclib_id: 42 },
    { ...personal, listid: 5 }, { ...personal, listid: 5 }, { ...personal, listid: 6, is_del: 1 }]
  const response = { userid: 7, info: rows }
  const page = await kg.feed(fixture(response).client, user, 'playlists', 1)
  expect(page.items.filter(item => 'editable' in item && item.editable)).toMatchObject([{ playlist: '12' }])
  for (const id of ['1', '2', '3', '4', '5', '6', '23', '100']) {
    const { client, calls } = fixture(response)
    await expect(kg.member!(client, user, id, '19', false)).rejects.toThrow('changed')
    expect(calls).toHaveLength(1)
  }
})

it('reads the target list to find its own row ID and verifies the remaining recordings after removal', async () => {
  const { client, calls } = fixture(catalogue(2), files(17, 19), {}, catalogue(1), files(17))
  await kg.member!(client, user, '12', '19', false)
  expect(calls).toHaveLength(5)
  expect(calls[2]).toMatchObject({ path: '/v4/delete_songs', body: { listid: 12, data: [{ fileid: 504 }] } })
  const done = fixture(catalogue(1), files(17))
  await kg.member!(done.client, user, '12', '19', false)
  expect(done.calls).toHaveLength(2)
})

it('checks the complete target before adding, including empty lists, and issues just one write', async () => {
  const hash = 'a'.repeat(32)
  vi.spyOn(records, 'audioDetails').mockImplementation(async ids => ids.map(id => ({
    base: { album_audio_id: id, audio_name: 'Sample', author_name: 'Guest', album_id: 45 }, audio_info: { hash }
  })))
  const { client, calls } = fixture(catalogue(0), files(), {}, catalogue(1), files(19))
  await kg.member!(client, user, '12', '19', true)
  expect(calls[2]).toMatchObject({ path: '/cloudlist.service/v6/add_song',
    body: { listid: 12, data: [{ hash, album_id: 45, mixsongid: 19 }] } })
  expect(calls).toHaveLength(5)
  const same = fixture(catalogue(1), files(19))
  await kg.member!(same.client, user, '12', '19', true)
  expect(same.calls).toHaveLength(2)
})

it('rejects cross-list replies, conflicting file IDs, stale counts and unverifiable results', async () => {
  const duplicate = files(19, 17)
  duplicate.info[1].fileid = duplicate.info[0].fileid
  for (const rows of [duplicate, { ...files(17, 19), listid: 23 }, files(19), files(19, 19)]) {
    const { client, calls } = fixture(catalogue(2), rows)
    await expect(kg.member!(client, user, '12', '19', false)).rejects.toThrow('changed')
    expect(calls).toHaveLength(2)
  }
  for (const after of [files(19), files(99), Error('timeout')]) {
    const { client, calls } = fixture(catalogue(2), files(17, 19), {}, catalogue(1), after)
    await expect(kg.member!(client, user, '12', '19', false)).rejects.toThrow()
    expect(calls.filter(call => call.path === '/v4/delete_songs')).toHaveLength(1)
  }
})
