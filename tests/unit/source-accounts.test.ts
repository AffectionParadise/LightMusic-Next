import { afterEach, describe, it, expect, vi } from 'vitest'
import { SourceAccounts, accountSchema } from '../../src/main/integrations/sourceAccounts'
import {
  listener,
  type ProviderAccount,
  type AccountClient
} from '../../src/services/integrations/sourceAccount'
import { account as nc } from '../../src/services/sources/nc/account'
import { account as qq } from '../../src/services/sources/qq/account'
import { account as qs } from '../../src/services/sources/qs/account'
import { remoteTrack } from '../../src/services/media/remote'
import type { Local } from '../../src/shared/model'
import { stream } from '../../src/services/online'
import type { AccountRequest } from '../../src/shared/sourceAccounts'

const song = (id: string) => remoteTrack('NC', id, 'Track ' + id, 'Artist')[0]
const services: SourceAccounts[] = []
afterEach(() => {
  services.splice(0).forEach((s) => s.dispose())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
function fixture(overrides: Partial<ProviderAccount> = {}) {
  const local = [song('42')]
  const remote = new Set(['11'])
  const like = vi.fn(async (_client: AccountClient, id: string, add: boolean) => {
    if (add) remote.add(id)
    else remote.delete(id)
  })
  const self = vi.fn(async () => ({ id: '7', name: 'test' }))
  const api: ProviderAccount = {
    feeds: ['likes'],
    self,
    feed: async () => ({ items: [{ song: song('11') }], more: false }),
    likes: async () => [...remote],
    resolve: async (_c, ids) => ids.map(song),
    like,
    ...overrides
  }
  const accept = vi.fn(async (songs: Local[], play: boolean) => {
    if (!play) local.push(...songs)
  })
  const open = vi.fn(() => {
    const signal = new AbortController()
    return {
      client: { signal: signal.signal, fetch: vi.fn(), csrf: async () => '' },
      finish: vi.fn(),
      dispose: () => signal.abort()
    }
  })
  const manager = new SourceAccounts({
    installed: (s) => s !== 'MG',
    provider: (s) => (s === 'NC' ? api : undefined),
    local: () => local,
    accept,
    open
  })
  services.push(manager)
  const act = (q: Record<string, unknown>) => manager.handle({ source: 'NC', revision: 2, ...q })
  async function login() {
    expect((await act({ op: 'login', revision: 0 })).accounts[0].phase).toBe('pending')
    const result = await act({ op: 'check', revision: 1 })
    expect(result.accounts[0]).toMatchObject({ phase: 'active', revision: 2 })
  }
  return { manager, act, login, local, remote, like, self, accept, open }
}
describe('account boundaries', () => {
  it.each([
    { op: 'status', cookie: 'fake' },
    { op: 'login', source: 'NC', revision: 0, url: 'https://invalid.test' },
    { op: 'login', source: 'XX', revision: 0 },
    { op: 'comment', action: 'reply', source: 'NC', revision: 1, song: '1', content: 'ok' },
    { op: 'comment', action: 'like', source: 'NC', revision: 1, song: '1', comment: '2', content: 'extra' },
    { op: 'comment', action: 'post', source: 'NC', revision: 1, song: '1', content: ' ' },
    { op: 'feed', source: 'NC', revision: 0, page: -1, feed: 'likes' }
  ])('rejects malformed input %#', (q) => expect(accountSchema.safeParse(q).success).toBe(false))
  it('requires confirmation and never publishes a transient login or private IDs', async () => {
    const { manager, act, login } = fixture()
    await login()
    expect(listener('NC')?.user.id).toBe('7')
    const r = await manager.handle({ op: 'status' } satisfies AccountRequest)
    expect(r.accounts.some((a) => a.source === 'MG')).toBe(false)
    expect(Object.keys(r.accounts[0])).not.toContain('id')
    expect(await act({ op: 'login', source: 'KG', revision: 0 })).toMatchObject({ error: 'unsupported' })
    expect(await act({ op: 'feed', feed: 'likes', revision: 1, page: 1 })).toMatchObject({
      error: 'changed'
    })
    const page = (await act({ op: 'feed', feed: 'likes', page: 1 })).page!
    expect(page.items[0]).toMatchObject({ kind: 'song', title: 'Track 11' })
    expect(page.items[0]).not.toHaveProperty('remote')
    expect(await act({ op: 'play', key: page.items[0].key })).not.toHaveProperty('error')
    await act({ op: 'disconnect' })
    expect(listener('NC')).toBeUndefined()
    expect((await act({ op: 'play', key: page.items[0].key })).error).toBe('changed')
  })
  it('drops pending reads after sign-out and aborts access', async () => {
    let finish!: () => void
    const gate = new Promise<void>((done) => {
      finish = done
    })
    const { act, login } = fixture({
      feed: async () => {
        await gate
        return { items: [{ song: song('12') }], more: false }
      }
    })
    await login()
    const signal = listener('NC')!.client.signal
    const old = act({ op: 'feed', feed: 'likes', page: 1 })
    await Promise.resolve()
    await act({ op: 'disconnect' })
    finish()
    expect(signal.aborted).toBe(true)
    expect(await old).toMatchObject({ error: 'changed' })
  })
  it('never applies writes after the provider account changes', async () => {
    const { login, act, self, like } = fixture()
    await login()
    self.mockResolvedValue({ id: '9', name: 'other' })
    expect(await act({ op: 'trackLike', song: '42', value: true })).toMatchObject({ error: 'expired' })
    expect(like).not.toHaveBeenCalled()
    expect(listener('NC')).toBeUndefined()
  })
  it('expires unconfirmed codes and ignores late approvals', async () => {
    vi.useFakeTimers()
    const { act, open } = fixture()
    await act({ op: 'login', revision: 0 })
    vi.advanceTimersByTime(300001)
    expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
    expect(await act({ op: 'check', revision: 1 })).toMatchObject({ error: 'changed' })
  })
  it('keeps a QR image out of account snapshots and checks the current user after approval', async () => {
    const { act, self, manager } = fixture({
      challenge: async () => ({
        image: 'one-time',
        check: vi.fn().mockResolvedValueOnce('scanned').mockResolvedValue('confirmed')
      })
    })
    expect((await act({ op: 'login', revision: 0 })).qr).toBe('one-time')
    expect(JSON.stringify(await manager.handle({ op: 'status' }))).not.toContain('one-time')
    expect(await act({ op: 'check', revision: 1 })).toMatchObject({ scanned: true })
    expect(self).not.toHaveBeenCalled()
    expect((await act({ op: 'check', revision: 1 })).accounts[0].phase).toBe('active')
  })
})
describe('additive cloud synchronization', () => {
  it('merges only a confirmed batch and re-reads likes without deleting either side', async () => {
    const { act, login, local, remote, like } = fixture()
    await login()
    local.push({ ...song('43'), source: 'QQ' })
    const plan = (await act({ op: 'preview' })).preview!
    expect(plan).toMatchObject({ push: 1, pull: 1, matched: 0 })
    expect(like).not.toHaveBeenCalled()
    expect(await act({ op: 'sync', direction: 'pull', preview: plan.key })).toMatchObject({ completed: 1 })
    expect(local.length).toBe(3)
    expect(await act({ op: 'sync', direction: 'pull', preview: plan.key })).toMatchObject({
      error: 'changed'
    })
    const next = (await act({ op: 'preview' })).preview!
    expect(next).toMatchObject({ push: 1, pull: 0, matched: 1 })
    expect(await act({ op: 'sync', direction: 'push', preview: next.key })).toMatchObject({ completed: 1 })
    expect([...remote]).toEqual(['11', '42'])
    expect(await act({ op: 'trackLike', song: '42', value: true })).toMatchObject({ liked: true })
    expect(like).toHaveBeenCalledTimes(1)
    expect(await act({ op: 'trackLike', song: '42', value: false })).toMatchObject({ liked: false })
    expect([...remote]).toEqual(['11'])
  })
  it('rechecks delayed visibility without issuing another like', async () => {
    const likes = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValue(['42'])
    const { act, login, like } = fixture({ likes })
    await login()
    expect(await act({ op: 'trackLike', song: '42', value: true })).toMatchObject({ liked: true })
    expect(likes).toHaveBeenCalledTimes(3)
    expect(like).toHaveBeenCalledTimes(1)
  })
  it('rejects stale baselines and never retries an ambiguous write', async () => {
    const { act, login, remote, like } = fixture()
    await login()
    const plan = (await act({ op: 'preview' })).preview!
    remote.clear()
    expect(await act({ op: 'sync', direction: 'push', preview: plan.key })).toMatchObject({
      error: 'changed'
    })
    like.mockRejectedValueOnce(Error('no response'))
    expect(await act({ op: 'trackLike', song: '42', value: true })).toMatchObject({ error: 'uncertain' })
    expect(like).toHaveBeenCalledTimes(1)
  })
})
function client(...results: unknown[]) {
  const fetch = vi.fn(async () => Response.json(results.shift()))
  return { signal: AbortSignal.timeout(3000), fetch, csrf: async () => '' }
}
describe('personal lists', () => {
  const user = { id: '7', name: 'me' }
  const playlist = (ids: number[], owner = 7, specialType = 0, count = ids.length) => ({
    code: 200,
    playlist: { id: 13, userId: owner, specialType, trackCount: count, trackIds: ids.map((id) => ({ id })) }
  })
  it.each([playlist([], 8), playlist([], 7, 5), playlist([], 7, 0, 2)])(
    'refuses foreign, special or incomplete playlists %#',
    async (before) => {
      const c = client(before)
      await expect(nc.member!(c, user, '13', '42', true)).rejects.toThrow()
      expect(c.fetch).toHaveBeenCalledTimes(1)
    }
  )
  it.each([true, false])(
    'checks playlist membership before and after a single mutation %s',
    async (add) => {
      const c = client(playlist(add ? [] : [42]), { code: 200 }, playlist(add ? [42] : []))
      await nc.member!(c, user, '13', '42', add)
      expect(c.fetch).toHaveBeenCalledTimes(3)
    }
  )
  it('rejects a successful response when the list did not change', async () => {
    const c = client(playlist([]), { code: 200 }, playlist([]))
    await expect(nc.member!(c, user, '13', '42', true)).rejects.toThrow('uncertain')
    expect(c.fetch).toHaveBeenCalledTimes(3)
  })
  it.each(['albums', 'artists', 'videos', 'radios'] as const)(
    're-reads %s after saving or removing an item',
    async (kind) => {
      const rows = kind === 'radios' ? 'djRadios' : 'data'
      const present = { code: 200, [rows]: [{ id: 42, name: 'original', type: 0 }], count: 1 }
      const empty = { code: 200, [rows]: [], count: 0 }
      const c = client(present, { code: 200 }, empty, empty, { code: 200 }, present)
      for (const value of [false, true]) await nc.subscribe!(c, user, { kind, id: '42' }, value)
      expect(c.fetch).toHaveBeenCalledTimes(6)
    }
  )
  it('does not offer MV actions for ordinary videos', async () => {
    const page = await nc.feed(
      client({ code: 200, data: [{ vid: '42', title: 'clip', type: 1 }] }),
      user,
      'videos',
      1
    )
    expect(page.items[0]).toMatchObject({ title: 'clip', subscription: undefined })
  })
  it('keeps account comment history scoped to the current author and cursor', async () => {
    const c = client(
      {
        code: 200,
        data: {
          comments: [
            { userId: 8, content: 'unrelated' },
            { userId: 7, content: 'mine', time: 300 }
          ],
          hasMore: true
        }
      },
      { code: 200, data: { comments: [] } }
    )
    await expect(nc.feed(c, user, 'myComments', 2)).rejects.toThrow('changed')
    expect(await nc.feed(c, user, 'myComments', 1)).toEqual({
      items: [{ title: 'mine' }],
      more: true,
      missing: 1
    })
    expect(await nc.feed(c, user, 'myComments', 2)).toMatchObject({ items: [], more: false })
  })
  it('shows recent video and cloud metadata without delivering private URLs', async () => {
    const c = client(
      { code: 200, data: { list: [{ data: { title: 'Video' } }] } },
      { code: 200, data: [{ songId: 42, fileName: 'file' }] },
      { code: 200, data: [{ songId: 42, songName: 'Song', artist: 'A', url: 'omitted' }] }
    )
    expect((await nc.feed(c, user, 'recentVideos', 1)).items).toMatchObject([{ title: 'Video' }])
    const cloud = await nc.feed(c, user, 'cloud', 1)
    expect(cloud.items).toMatchObject([{ title: 'Song', subtitle: 'A' }])
    expect(JSON.stringify(cloud)).not.toContain('omitted')
  })
  it('validates QQ profile and playlist identity separately', async () => {
    const ok = (data: unknown) => ({ code: 0, req: { code: 0, data } })
    const c = client(ok({ userinfo: { uin: 7, nick: 'me' } }), ok({ dirinfo: { uin: 8 }, songlist: [] }))
    expect(await qq.self(c)).toEqual(user)
    await expect(qq.feed(c, user, 'likes', 1)).rejects.toThrow('changed')
  })
  it('does not mistake a mixed collection for a complete list of liked tracks', async () => {
    const c = client(
      { status_code: 0, my_info: { id: '7', nickname: 'me' } },
      {
        status_code: 0,
        mixed_collections: [{ playlist: { title: 'Demo', id: '41' } }, { track: { id: '42' } }]
      }
    )
    expect(await qs.self(c)).toEqual(user)
    expect(await qs.feed(c, user, 'collection', 1)).toMatchObject({
      items: [{ title: 'Demo', playlist: '41' }],
      missing: 1
    })
    expect(qs.likes).toBeUndefined()
  })
})
describe('adapter contracts', () => {
  it('does not accept a guest, a mismatched profile or a public recommendation as proof of login', async () => {
    expect(
      await nc.self(client({ code: 200, profile: { userId: 7, nickname: 'user' }, account: { id: 8 } }))
    ).toBeUndefined()
    await expect(qq.self(client({ code: 0, req: { code: 1000 } }))).rejects.toThrow('expired')
    await expect(qs.self(client({ status_code: 1000016 }))).rejects.toThrow('expired')
  })
  it('keeps authenticated NetEase URLs off the public transport and honours download denials', async () => {
    const { login } = fixture({ revalidate: nc.revalidate })
    await login()
    const auth = listener('NC')!.client
    const adapter = vi.mocked(auth.fetch)
    adapter.mockResolvedValueOnce(
      Response.json({ code: 200, privileges: [{ id: 42, st: 0, pl: 320000, dl: 0 }] })
    )
    vi.stubGlobal('fetch', vi.fn())
    await expect(stream(song('42'), null, auth.signal, 128000, 'download')).rejects.toMatchObject({
      detail: 'audio-download'
    })
    expect(fetch).not.toHaveBeenCalled()
    expect(adapter).toHaveBeenCalledTimes(1)
  })
  it('preserves liked-song order and drops unrelated details from the authenticated response', async () => {
    const c = client({ code: 200, songs: [11, 99, 42].map((id) => ({ id, name: 'Track ' + id })) })
    const tracks = await nc.resolve!(c, ['42', '11', '17'])
    expect(tracks.map((t) => String(t.remote?.id))).toEqual(['42', '11'])
    expect(c.fetch).toHaveBeenCalledTimes(1)
  })
  it.each([false, true])('rejects a playable MV with no download grant, fallback=%s', async (fallback) => {
    const reply = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ code: 200, data: fallback ? {} : { url: 'https://a.vod.126.net/480' } })
      )
      .mockResolvedValueOnce(Response.json({ data: { brs: { 480: 'https://a.vod.126.net/480' } } }))
    vi.stubGlobal('fetch', reply)
    await expect(
      stream({ ...song('42'), video: true }, null, AbortSignal.timeout(2000), 480, 'download')
    ).rejects.toMatchObject({ detail: 'video-download' })
    expect(reply).toHaveBeenCalledTimes(fallback ? 2 : 1)
  })
  it('checks the exact thread owner before deleting a comment', async () => {
    const c = client({ code: 200, data: { ownerComment: { commentId: 2, user: { userId: 9 } } } })
    await expect(
      nc.comment!(
        c,
        { id: '7', name: 'me' },
        { op: 'comment', source: 'NC', revision: 1, song: '42', action: 'delete', comment: '2' }
      )
    ).rejects.toThrow('unsupported')
    expect(c.fetch).toHaveBeenCalledTimes(1)
  })
})
