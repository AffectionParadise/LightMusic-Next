import { afterEach, describe, expect, it, vi } from 'vitest'
import { account } from '../../src/services/sources/qs/account'
import { SourceAccounts } from '../../src/main/integrations/sourceAccounts'

const user = { id: '7171717171717171717', name: 'Example' }
const code = { data: { token: 'ticket+A/=', qrcode: 'iVBORw0KGgoAAA=', expire_time: 120 } }
const limited = { data: { error_code: 7, description: '操作频繁，请稍后再试', status: 'confirmed' } }
const profile = { status_code: 0, my_info: { id: user.id, nickname: user.name } }
const list = { id: '7272727272727272727', title: 'Example list' }
const track = {
  id: '7373737373737373737',
  name: 'Track',
  duration: 97500,
  artists: [{ simple_display_name: 'Artist' }]
}
const resource = { id: '333', type: 'track', entity: { track_wrapper: { track } } }
const page = {
  status_code: 0,
  has_more: true,
  next_cursor: 'a+/=',
  playlist: list,
  media_resources: [resource]
}
function create(...results: unknown[]) {
  const controller = new AbortController()
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => {
    if (!results.length) throw Error('unexpected request')
    const data = results.shift()
    return data instanceof Response ? data : Response.json(data)
  })
  const client = { fetch, signal: controller.signal, csrf: async () => '' }
  const open = vi.fn(() => ({ client, finish: vi.fn(), dispose: () => controller.abort() }))
  const service = new SourceAccounts({
    installed: (s) => s === 'QS',
    provider: () => account,
    open,
    local: () => [],
    accept: vi.fn()
  })
  services.push(service)
  const act = (op: string, revision = 1) => service.handle({ source: 'QS', op, revision })
  return { client, fetch, open, act }
}
const services: SourceAccounts[] = []
afterEach(() => {
  for (const service of services.splice(0)) service.dispose()
  vi.useRealTimers()
})
describe('Soda account', () => {
  it('keeps a single check across automatic and manual polls, verifies the profile before showing feeds', async () => {
    vi.useFakeTimers()
    const { act, fetch } = create(
      code,
      { data: { status: 'scanned' } },
      { data: { status: 'confirmed' } },
      profile
    )
    await act('login', 0)
    expect(await act('check')).toMatchObject({ error: 'pending', scanned: true })
    expect(await act('check')).toMatchObject({ error: 'pending', scanned: true })
    expect(fetch).toHaveBeenCalledTimes(2)
    const [url, init] = fetch.mock.calls[1]
    expect(new URL(url).pathname).toBe('/passport/web/check_qrconnect/')
    expect(new URL(url).searchParams.has('token')).toBe(false)
    expect(Object.fromEntries(new URLSearchParams(String(init.body)))).toMatchObject({
      token: code.data.token,
      next: 'https://api.qishui.com',
      is_new_login: '1'
    })
    vi.advanceTimersByTime(4500)
    const active = await act('check')
    expect(active.accounts[0]).toMatchObject({
      phase: 'active',
      feeds: ['daily', 'familiar', 'likes', 'playlists', 'collection'],
      sync: false
    })
    expect(JSON.stringify(active)).not.toContain(user.id)
    expect(fetch.mock.calls[3][0]).toBe('https://api.qishui.com/luna/pc/me?aid=386088')
  })
  it('stops on confirmed plus error 7 with a frequency message, discards the QR and never auto-retries', async () => {
    vi.useFakeTimers()
    const { act, fetch, open, client } = create(code, limited)
    await act('login', 0)
    const failed = await act('check')
    expect(failed).toMatchObject({ accounts: [{ phase: 'guest', revision: 2 }], error: 'qrLimited' })
    expect(client.signal.aborted).toBe(true)
    expect(JSON.stringify(failed)).not.toContain('操作频繁')
    vi.advanceTimersByTime(59000)
    expect((await act('login', 2)).error).toBe('qrLimited')
    expect(open).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(2000)
    expect(fetch).toHaveBeenCalledTimes(2)
    await act('login', 2)
    expect(open).toHaveBeenCalledTimes(2)
  })
  it('also limits code issuance on HTTP 429 or a provider limit, and rejects a missing session', async () => {
    for (const result of [new Response(null, { status: 429 }), limited]) {
      const { act, fetch } = create(result)
      expect((await act('login', 0)).error).toBe('qrLimited')
      expect((await act('login', 2)).error).toBe('qrLimited')
      expect(fetch).toHaveBeenCalledTimes(1)
    }
    const { act } = create(code, { data: { status: 'confirmed' } }, { status_code: 1000016 })
    await act('login', 0)
    expect(await act('check')).toMatchObject({ error: 'expired', accounts: [{ phase: 'expired' }] })
  })

  it('ends the challenge on 1049 without attributing a cause or forwarding upstream text', async () => {
    const { act, fetch } = create(code, { data: { error_code: 1049, description: 'private detail' } })
    await act('login', 0)
    const result = await act('check')
    expect(result).toMatchObject({ error: 'qrNotCompleted', accounts: [{ phase: 'guest' }] })
    expect(JSON.stringify(result)).not.toContain('private detail')
    await act('check')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('stops polling on terminal passport errors after a scan and never exposes details', async () => {
    vi.useFakeTimers()
    const { act, fetch } = create(
      code,
      { data: { status: 'scanned' } },
      {
        message: 'error',
        data: { error_code: 999, description: 'private detail' }
      }
    )
    await act('login', 0)
    expect((await act('check')).scanned).toBe(true)
    vi.advanceTimersByTime(4500)
    const failed = await act('check')
    expect(failed).toMatchObject({ error: 'qrFailed', accounts: [{ phase: 'guest' }] })
    expect(JSON.stringify(failed)).not.toContain('private detail')
    await act('check')
    expect(fetch).toHaveBeenCalledTimes(3)
  })
  it('opens only the typed liked playlist, preserves cursor identity and reads mixed entries', async () => {
    const owner = { id: user.id }
    const { client } = create(
      { status_code: 0, playlist_list: [{ base_info: { ...list, type: 1 }, owner }] },
      page,
      { ...page, has_more: false },
      {
        status_code: 0,
        mixed_collections: [
          { item_type: 'track', track },
          { item_type: 'artist', artist: { id: '7', name: 'Music' } },
          { item_type: 'album', album: { id: '8', title: 'Collection' } }
        ]
      },
      { status_code: 0, playlists: [{ ...list, type: 1, owner: { id: '42' } }] }
    )
    expect(await account.feed(client, user, 'likes', 1)).toMatchObject({
      more: true,
      items: [{ song: { title: 'Track' } }]
    })
    expect(await account.feed(client, user, 'likes', 2)).toMatchObject({ more: false })
    expect(await account.feed(client, user, 'collection', 1)).toMatchObject({
      items: [
        { song: { title: 'Track' } },
        { title: 'Music', entity: { kind: 'artistId', id: '7' } },
        { title: 'Collection', entity: { kind: 'albumId', id: '8' } }
      ],
      missing: 0
    })
    await expect(account.feed(client, user, 'likes', 1)).rejects.toThrow('changed')
  })
  it('uses authenticated route-specific queries, preserving long IDs and excluding non-playlists', async () => {
    const created = { status_info: { now: 0 }, playlists: [{ ...list, owner: { id: user.id } }] }
    const { client, fetch } = create(
      created,
      {
        status_code: 0,
        mixed_collections: [
          { item_type: 'playlist', playlist: list },
          { item_type: 'album', playlist: list }
        ]
      },
      { status_code: 0, total_num: 0 },
      { ...created, playlists: [{ ...list, owner: { id: '42' } }] }
    )
    expect((await account.feed(client, user, 'playlists', 1)).items).toEqual([
      { title: list.title, playlist: list.id }
    ])
    expect(await account.feed(client, user, 'collection', 1)).toMatchObject({
      items: [{ playlist: list.id }],
      missing: 1,
      more: false
    })
    expect(new URL(fetch.mock.calls[0][0]).searchParams.get('app_name')).toBe('luna_pc')
    expect(new URL(fetch.mock.calls[1][0]).search).toBe('?aid=386088')
    expect((await account.feed(client, user, 'playlists', 1)).items).toEqual([])
    await expect(account.feed(client, user, 'playlists', 1)).rejects.toThrow('changed')
    await expect(account.feed(client, user, 'playlists', 2)).rejects.toThrow('changed')
  })
  it('locates likes on a later directory page and never passes its cursor to the track list', async () => {
    const first = { status_code: 0, playlists: [{ id: '8', type: 2 }], has_more: true, next_cursor: 'a+/=' }
    const heart = { ...list, type: '1', owner: { id: user.id } }
    const { client, fetch } = create(first, { status_code: 0, playlists: [heart] }, page, first, first)
    expect((await account.feed(client, user, 'likes', 1)).items).toHaveLength(1)
    expect(new URL(fetch.mock.calls[1][0]).searchParams.get('cursor')).toBe('a+/=')
    expect(new URL(fetch.mock.calls[2][0]).searchParams.get('cursor')).toBe('')
    await expect(account.feed(client, user, 'likes', 1)).rejects.toThrow('unavailable')
    expect(fetch).toHaveBeenCalledTimes(5)
  })
  it('keeps familiar recommendations distinct from fresh picks', async () => {
    const { client, fetch } = create({ status_code: 0, items: [{ card: { track } }] })
    expect((await account.feed(client, user, 'familiar', 1)).items).toHaveLength(1)
    expect(JSON.parse(String(fetch.mock.calls[0][1].body)).preference_mode).toBe('familiar')
  })
  it('follows explicit directory cursors without counting later pages as missing', async () => {
    const response = { status_code: 0, playlists: [list], total_num: 2, next_cursor: 'long+/=', has_more: true }
    const { client, fetch } = create(response, {
      ...response, playlists: [{ ...list, id: '999' }]
    }, { status_info: { status_code: 1000016 }, playlists: [] }, {
      status_code: 0, status_info: { error_code: 42 }, playlists: []
    })
    const read = (page: number) => account.feed(client, user, 'playlists', page)
    expect(await read(1)).toMatchObject({ missing: 0, more: true })
    await expect(account.feed(client, user, 'collection', 2)).rejects.toThrow('changed')
    expect(await read(2)).toMatchObject({ missing: 0, more: false })
    expect(new URL(fetch.mock.calls[1][0]).searchParams.get('cursor')).toBe('long+/=')
    await expect(read(3)).rejects.toThrow('changed')
    await expect(read(1)).rejects.toThrow('expired')
    await expect(read(1)).rejects.toThrow('unavailable')
  })
  it('normalizes nested feed items, honors has_more and changes first-request flags', async () => {
    const { client, fetch } = create(
      { status_code: 0, items: [{ card: { track } }], has_more: true },
      {
        status_code: 0,
        items: [],
        data: { cards: [{ media: { track_id: '5', track_name: 'Other', duration_ms: 3000 } }] },
        has_more: '0'
      }
    )
    expect(await account.feed(client, user, 'daily', 1)).toMatchObject({
      items: [{ song: { title: 'Track', artist: 'Artist' } }],
      more: true
    })
    expect(await account.feed(client, user, 'daily', 2)).toMatchObject({
      items: [{ song: { title: 'Other', duration: 3 } }],
      more: false
    })
    expect(fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)).is_first_request)).toEqual([
      true,
      false
    ])
    await expect(account.feed(client, user, 'daily', 3)).rejects.toThrow('changed')
  })
  it('reads wrapper IDs instead of resource IDs, keeps legitimate repeats and stops a cursor cycle', async () => {
    const { client, fetch } = create(
      { ...page, media_resources: [resource, { type: 'video' }, resource] },
      { ...page, next_cursor: 'b' },
      page
    )
    const first = await account.feed(client, user, 'playlist', 1, list.id)
    expect(first).toMatchObject({
      items: [{ song: { remote: { id: track.id } } }, { song: { title: 'Track' } }],
      missing: 1,
      more: true
    })
    await expect(account.feed(client, user, 'playlist', 2, '9')).rejects.toThrow('changed')
    await expect(account.feed(create().client, user, 'playlist', 2, list.id)).rejects.toThrow('changed')
    await expect(account.feed(client, { ...user, id: '3' }, 'playlist', 2, list.id)).rejects.toThrow(
      'changed'
    )
    expect((await account.feed(client, user, 'playlist', 2, list.id)).more).toBe(true)
    expect((await account.feed(client, user, 'playlist', 3, list.id)).more).toBe(false)
    expect(fetch.mock.calls.map(([u]) => new URL(u).searchParams.get('cursor'))).toEqual(['', 'a+/=', 'b'])
    await expect(account.feed(client, user, 'playlist', 4, list.id)).rejects.toThrow('changed')
  })
  it('retains the cursor after a transient error, but discards it on page one refresh', async () => {
    const { client } = create(page, { status_code: 2 }, page, page, { ...page, playlist: { id: '8' } })
    const detail = (n: number) => account.feed(client, user, 'playlist', n, list.id)
    await detail(1)
    await expect(detail(2)).rejects.toThrow('unavailable')
    expect((await detail(2)).more).toBe(false)
    await detail(1)
    await expect(detail(1)).rejects.toThrow('changed')
    await expect(detail(2)).rejects.toThrow('changed')
  })
})
