import { afterEach, describe, it, expect, vi } from 'vitest'
import { SourceAccounts, accountSchema } from '../../src/main/integrations/sourceAccounts'
import type { AccountDestination } from '../../src/main/integrations/accountTrackActions'
import {
  listener,
  type ProviderAccount,
  type AccountClient
} from '../../src/services/integrations/sourceAccount'
import { account as nc } from '../../src/services/sources/nc/account'
import { comments } from '../../src/services/catalogue/comments'
import { account as kg } from '../../src/services/sources/kg/account'
import { account as qq } from '../../src/services/sources/qq/account'
import { account as qs } from '../../src/services/sources/qs/account'
import { remoteTrack } from '../../src/services/media/remote'
import type { Local } from '../../src/shared/model'
import { stream } from '../../src/services/online'
import { link as ncLink } from '../../src/services/sources/nc/playback'
import { ncCommentPrefixes, ncCommentTarget, type NcCommentKind } from '../../src/shared/comments'
import type { AccountRequest } from '../../src/shared/sourceAccounts'

const song = (id: string) => remoteTrack('NC', id, 'Track ' + id, 'Artist')[0]
const services: SourceAccounts[] = []
afterEach(() => {
  services.splice(0).forEach((s) => s.dispose())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
function fixture(overrides: Partial<ProviderAccount> = {}, platform: 'NC' | 'QQ' = 'NC') {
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
    feed: async () => ({
      items: [{ song: { ...song('11'), album: 'Album', duration: 184 } }],
      more: false
    }),
    likes: async () => [...remote],
    resolve: async (_c, ids) => ids.map(song),
    like,
    ...overrides
  }
  const accept = vi.fn(async (songs: Local[], destination: AccountDestination) => {
    if (destination.kind === 'favorites') local.unshift(...songs)
  })
  const open = vi.fn(() => {
    const signal = new AbortController()
    return {
      client: { signal: signal.signal, fetch: vi.fn(), csrf: async () => '' },
      finish: vi.fn(),
      dispose: () => signal.abort()
    }
  })
  const dispatch = vi.fn(async (_songs: Local[], _action: string) => '')
  const entity = vi.fn()
  const manager = new SourceAccounts({
    entity,
    dispatch,
    describe: (t) => ({ ...t, resourceId: String(t.remote?.id) }),
    artwork: () => 'light://art/gallery-example',
    installed: (s) => platform === 'QQ' ? s === platform : s !== 'MG',
    provider: (s) => (s === platform ? api : undefined),
    local: () => local,
    accept,
    open
  })
  services.push(manager)
  const act = (q: Record<string, unknown>) => manager.handle({ source: platform, revision: 2, ...q })
  async function login() {
    expect((await act({ op: 'login', revision: 0 })).accounts[0].phase).toBe('pending')
    const result = await act({ op: 'check', revision: 1 })
    expect(result.accounts[0]).toMatchObject({ phase: 'active', revision: 2 })
  }
  return { manager, act, login, local, remote, like, self, accept, open, dispatch, entity }
}
describe('account boundaries', () => {
  it('uses opaque session keys for a single local video favorite, independently of cloud likes', async () => {
    const video = remoteTrack('NC', '73', 'Clip', 'Artist', 'MV', 190, true)[0]
    const { act, login, dispatch, like } = fixture({
      feeds: ['videos'],
      feed: async () => ({ items: [{ song: video }, { song: song('81') }], more: false })
    })
    await login()
    const [clip, track] = (await act({ op: 'feed', page: 1, feed: 'videos' })).page!.items
    expect(clip.videoKey).toBe(video.id)
    expect(track.videoKey).toBeUndefined()
    const toggle = (...keys: string[]) => act({ op: 'tracks', action: 'favoriteVideo', keys })
    expect((await toggle(clip.key)).error).toBeUndefined()
    expect(dispatch).toHaveBeenCalledWith([video], 'favoriteVideo')
    expect((await toggle(track.key)).error).toBe('unsupported')
    await expect(toggle(clip.key, track.key)).rejects.toThrow('Invalid account request')
    await expect(toggle(video.id)).rejects.toThrow('Invalid account request')
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(like).not.toHaveBeenCalled()
  })
  it('binds replacement feedback to a single live FM row and projects a fresh key',async()=>{
    const submit=vi.fn(async()=>song('23'))
    const {act,login}=fixture({feeds:['fm','daily'],fmFeedback:{accepts:()=>true,submit}})
    await login()
    const daily=await act({op:'feed',feed:'daily',page:1})
    expect(daily.page!.items[0].feedback).toBeUndefined()
    expect((await act({op:'dislike',key:daily.page!.items[0].key})).error).toBe('changed')
    const fm=await act({op:'feed',feed:'fm',page:1})
    const key=fm.page!.items[0].key
    const reply=await act({op:'dislike',key})
    expect(reply.page!.items[0]).toMatchObject({title:'Track 23',feedback:'fm'})
    expect(reply.page!.items[0].key).not.toBe(key)
    expect((await act({op:'dislike',key})).error).toBe('changed')
    expect(submit).toHaveBeenCalledOnce()
  })
  it('limits portrait handles to a verified session and revokes stale images', async () => {
    let avatar = 'http://p1.music.126.net/me.jpg?private=example'
    const { manager, act } = fixture({ self: async () => ({ id: '7', name: 'test', avatar }) })
    const pending = await act({ op: 'login', revision: 0 })
    expect(pending.accounts[0].avatar).toBeUndefined()
    const signedIn = await act({ op: 'check', revision: 1 })
    const handle = signedIn.accounts[0].avatar!
    expect(handle).toMatch(/^light:\/\/art\/avatar-account-[\da-f-]+$/)
    expect(JSON.stringify(signedIn)).not.toContain('music.126.net')
    const key = handle.split('/').at(-1)!
    expect(manager.avatar(key)).toBe('https://p1.music.126.net/me.jpg')
    expect((await act({ op: 'check' })).accounts[0].avatar).toBe(handle)
    avatar = 'https://p1.music.126.net/updated.jpg'
    const next = (await act({ op: 'check' })).accounts[0].avatar!
    expect(next).not.toBe(handle)
    expect(manager.avatar(key)).toBeUndefined()
    await act({ op: 'disconnect' })
    expect(manager.avatar(next.split('/').at(-1)!)).toBeUndefined()
  })
  it('keeps login usable without accepting an untrusted portrait', async () => {
    const { manager, login } = fixture({
      self: async () => ({ id: '7', name: 'test', avatar: 'https://untrusted.example/portrait.png' })
    })
    await login()
    expect((await manager.handle({ op: 'status' })).accounts[0].avatar).toBeUndefined()
  })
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
    expect(page.items[0]).toMatchObject({
      kind: 'song',
      title: 'Track 11',
      album: 'Album',
      duration: 184,
      cover: 'light://art/gallery-example'
    })
    expect(page.items[0]).not.toHaveProperty('remote')
    expect(await act({ op: 'play', key: page.items[0].key })).not.toHaveProperty('error')
    await act({ op: 'disconnect' })
    expect(listener('NC')).toBeUndefined()
    expect((await act({ op: 'play', key: page.items[0].key })).error).toBe('changed')
  })
  it('preserves occurrences and the parent beyond 1500 rows without recycling actions', async () => {
    const { act, login, accept } = fixture({
      feeds: ['playlists'],
      feed: async (_c, _u, feed) => ({
        items:
          feed === 'playlists'
            ? [{ title: 'Mix', playlist: '99' }]
            : Array.from({ length: 500 }, () => ({ song: song('11') })),
        more: true
      })
    })
    await login()
    const list = (await act({ op: 'feed', feed: 'playlists', page: 1 })).page!.items[0].key
    const get = async (page: number) =>
      (await act({ op: 'feed', feed: 'playlist', page, list })).page!.items
    const [a, b] = await get(1)
    expect(a.identity).toBeTruthy()
    expect(a.identity).toBe(b.identity)
    expect(a.key).not.toBe(b.key)
    for (let i = 2; i <= 5; i++) await get(i)
    expect((await act({ op: 'play', key: a.key })).error).toBe('changed')
    expect(accept).not.toHaveBeenCalled()
    const [replacement] = await get(1)
    expect(replacement.identity).toBe(a.identity)
    expect((await act({ op: 'play', key: replacement.key })).error).toBeUndefined()
  })
  it('binds one-shot sync to distinct songs and accounts for missing details', async () => {
    const { login, act, local, accept } = fixture({
      likes: async () => ['2', '3', '4', '5', '5', '6'],
      resolve: async () => [song('5'), song('4'), song('4')]
    })
    local.splice(0, 1, song('1'), song('2'), song('3'))
    await login()
    const p = (await act({ op: 'preview' })).preview!
    expect(p).toMatchObject({ pull: 2, push: 1, matched: 2, missing: 1, samples: ['Track 4', 'Track 5'] })
    expect(accept).not.toHaveBeenCalled()
    expect((await act({ op: 'sync', preview: p.key, direction: 'pull' })).completed).toBe(2)
    expect((await act({ op: 'sync', preview: p.key, direction: 'push' })).error).toBe('changed')
    expect(accept).toHaveBeenCalledTimes(1)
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
  const qrFixture = (api: Partial<ProviderAccount>) => fixture(api, 'QQ')
  it('刷新二维码保持仅本次登录，续期或刷新参数不能重新选择持久化', async () => {
    const { act, open } = qrFixture({
      challenge: async () => ({ image: 'one-time', check: async () => 'confirmed' })
    })
    await act({ op: 'login', revision: 0, sessionOnly: true })
    await expect(act({ op: 'refreshQr', revision: 1, sessionOnly: true })).rejects.toThrow('Invalid')
    const next = await act({ op: 'refreshQr', revision: 1 })
    expect(next.accounts[0].sessionOnly).toBe(true)
    expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
    const verified = await act({ op: 'check', revision: next.accounts[0].revision })
    expect(verified.accounts[0]).toMatchObject({ phase:'active', sessionOnly:true })
  })
  it('keeps a QR image out of account snapshots and checks the current user after approval', async () => {
    const { act, self, manager } = qrFixture({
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
  it('keeps a consumed QR pending without offering a refresh until a provider identity arrives', async () => {
    const poll = vi.fn().mockResolvedValue('confirmed')
    const self = vi.fn().mockResolvedValueOnce(undefined).mockResolvedValue({ id: '7', name: '' })
    const { act, manager } = qrFixture({ challenge: async () => ({ image: 'one-time', check: poll }), self })
    await act({ op: 'login', revision: 0 })
    const pending = await act({ op: 'check', revision: 1 })
    expect(pending.accounts[0]).toMatchObject({ phase: 'pending', revision: 1, confirmedQr: true })
    expect(listener('QQ')).toBeUndefined()
    expect(JSON.stringify(await manager.handle({ op: 'status' }))).not.toContain('one-time')
    expect((await act({ op: 'refreshQr', revision: 1 })).error).toBe('changed')
    const verified = (await act({ op: 'check', revision: 1 })).accounts[0]
    expect(verified).toMatchObject({ phase: 'active', revision: 2 })
    expect(verified.confirmedQr).toBeUndefined()
    expect(poll).toHaveBeenCalledTimes(1)
    expect(self).toHaveBeenCalledTimes(2)
  })
  it('invalidates an in-flight scan before refresh and cannot refresh a verified account', async () => {
    let approve!: () => void
    const waiting = new Promise<'confirmed'>((resolve) => { approve = () => resolve('confirmed') })
    const refresh = vi.fn(async () => ({ image: 'second', check: async () => 'confirmed' as const }))
    const { act, self, open } = qrFixture({
      challenge: async () => ({ image: 'first', refresh, check: () => waiting })
    })
    const first = await act({ op: 'login', revision: 0 })
    const revision = first.accounts[0].revision
    const poll = act({ op: 'check', revision })
    const next = await act({ op: 'refreshQr', revision })
    expect(next.qr).toBe('second')
    expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
    expect(refresh).toHaveBeenCalledTimes(1)
    approve()
    expect((await poll).error).toBe('changed')
    expect(self).not.toHaveBeenCalled()
    expect((await act({ op: 'refreshQr', revision })).error).toBe('changed')
    const verified = await act({ op: 'check', revision: next.accounts[0].revision })
    expect(verified.accounts[0].phase).toBe('active')
    const late = await act({ op: 'refreshQr', revision: verified.accounts[0].revision })
    expect(late.error).toBe('changed')
    expect(late.accounts[0].phase).toBe('active')
    expect(open).toHaveBeenCalledTimes(2)
  })
  it('keeps the cooldown after a rate-limited refresh and never registers a device on refresh', async () => {
    const challenge = vi.fn().mockResolvedValueOnce({ image: 'first', check: vi.fn() })
      .mockRejectedValueOnce(Error('qrLimited'))
    const { act, open } = qrFixture({ challenge })
    await act({ op: 'login', revision: 0 })
    await expect(act({ op: 'refreshQr', revision: 1, registerDevice: true })).rejects.toThrow('Invalid')
    const next = await act({ op: 'refreshQr', revision: 1 })
    expect(next.error).toBe('qrLimited')
    expect(next.accounts[0].loginRetryAt).toBeGreaterThan(Date.now())
    expect((await act({ op: 'login', revision: next.accounts[0].revision })).error).toBe('qrLimited')
    expect(open).toHaveBeenCalledTimes(2)
  })
  it('exposes a cancellable revision during slow QR replacement and drops the late image', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const challenge = vi.fn().mockResolvedValueOnce({ image: 'first', check: vi.fn() })
      .mockImplementationOnce(async () => {
        await gate
        return { image: 'late', check: vi.fn() }
      })
    const { act, manager, open } = qrFixture({ challenge })
    await act({ op: 'login', revision: 0 })
    const next = act({ op: 'refreshQr', revision: 1 })
    const { accounts: [row] } = await manager.handle({ op: 'status' })
    expect(row).toMatchObject({ phase: 'pending', issuingQr: true, revision: 2 })
    expect((await act({ op: 'disconnect', revision: 1 })).error).toBe('changed')
    const canceled = await act({ op: 'disconnect', revision: row.revision })
    expect(canceled.accounts[0].phase).toBe('guest')
    expect(open.mock.results[1].value.client.signal.aborted).toBe(true)
    release()
    expect((await next).error).toBe('changed')
    expect((await next).qr).toBeUndefined()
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
  it('stops on an uncertain second write and replans only the remaining songs', async () => {
    const { act, login, local, remote, like } = fixture()
    await login()
    local.push(song('43'), song('44'))
    const { preview } = await act({ op: 'preview' })
    like
      .mockImplementationOnce(async (_client, id) => {
        remote.add(id)
      })
      .mockRejectedValueOnce(Error('no reply'))
    expect(await act({ op: 'sync', direction: 'push', preview: preview!.key })).toMatchObject({
      error: 'uncertain',
      completed: 1
    })
    // 从末尾逐首写入，第一首已确认后，重试仅预览仍缺少的前两首。
    expect([...remote]).toEqual(['11', '44'])
    expect(like).toHaveBeenCalledTimes(2)
    expect((await act({ op: 'preview' })).preview).toMatchObject({
      matched: 1, push: 2, uploads: ['Track 42', 'Track 43']
    })
  })
  it('does not execute an expired sync plan', async () => {
    vi.useFakeTimers()
    const { act, login, like } = fixture()
    await login()
    const { preview } = await act({ op: 'preview' })
    vi.advanceTimersByTime(120001)
    expect(await act({ op: 'sync', direction: 'push', preview: preview!.key })).toMatchObject({
      error: 'changed'
    })
    expect(like).not.toHaveBeenCalled()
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
describe('in-app sign-in', () => {
  it('opens NetEase on its official site immediately, even for an older client', async () => {
    const challenge = vi.fn()
    const self = vi.fn<ProviderAccount['self']>().mockRejectedValueOnce(Error('expired'))
      .mockResolvedValueOnce(undefined).mockResolvedValueOnce({ id: '7', name: 'test' })
    const { act, open, manager } = fixture({ challenge, self })
    const website = await act({ op: 'login', revision: 0 })
    expect(website.accounts[0]).toMatchObject({ phase: 'pending', revision: 1, officialLogin: 'pending' })
    expect(website.qr).toBeUndefined()
    expect(open).toHaveBeenCalledWith('NC', expect.any(Function), 'official')
    expect(challenge).not.toHaveBeenCalled()
    expect(self).not.toHaveBeenCalled()
    expect((await act({ op: 'refreshQr', revision: 1 })).error).toBe('changed')
    for (let i = 0; i < 2; i++) {
      expect((await act({ op: 'check', revision: 1 })).error).toBe('pending')
      expect(listener('NC')).toBeUndefined()
    }
    const verified = await act({ op: 'check', revision: 1 })
    expect(verified.accounts[0]).toMatchObject({ phase: 'active', revision: 2 })
    expect((await manager.handle({ op: 'status' })).accounts[0].officialLogin).toBeUndefined()
    expect(open.mock.results[0].value.finish).toHaveBeenCalledTimes(1)
  })
  it('isolates QQ website verification from a cancelled QR and never reuses the old poll', async () => {
    const check = vi.fn()
    const challenge = vi.fn(async () => ({ image: 'mock', check }))
    const self = vi.fn<ProviderAccount['self']>()
      .mockRejectedValueOnce(Error('expired'))
      .mockResolvedValueOnce({ id: '71', name: 'Sample' })
    const { open, accept } = fixture()
    const manager = new SourceAccounts({
      installed: (s) => s === 'QQ',
      provider: () => ({ ...qq, self, challenge }),
      open,
      local: () => [],
      accept
    })
    services.push(manager)
    const act = (op: string, revision: number, official?: boolean) =>
      manager.handle({ source: 'QQ', op, revision, ...(official && { official }) })
    expect((await act('login', 0)).qr).toBe('mock')
    await act('disconnect', 1)
    expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
    const web = await act('login', 2, true)
    expect(web.qr).toBeUndefined()
    expect(web.accounts[0]).toMatchObject({ phase: 'pending', officialLogin: 'pending', revision: 3 })
    expect(open).toHaveBeenLastCalledWith('QQ', expect.any(Function), 'official')
    expect((await act('check', 1)).error).toBe('changed')
    expect((await act('check', 3)).error).toBe('pending')
    expect((await act('check', 3)).accounts[0]).toMatchObject({ phase: 'active', revision: 4 })
    expect(challenge).toHaveBeenCalledTimes(1)
    expect(check).not.toHaveBeenCalled()
    expect((await act('disconnect', 4)).accounts[0].phase).toBe('guest')
  })
  it('isolates a cancelled NetEase session and rejects caller-provided website URLs', async () => {
    const login = { op: 'login', official: true, revision: 0 }
    expect(accountSchema.safeParse({ ...login, source: 'QQ' }).success).toBe(true)
    expect(accountSchema.safeParse({ ...login, source: 'QQ', url: 'https://example.org' }).success).toBe(false)
    for (const source of ['KG', 'KW', 'QS', 'BI', 'MG'])
      expect(accountSchema.safeParse({ ...login, source }).success).toBe(false)
    expect(accountSchema.safeParse({ ...login, source: 'NC', url: 'https://example.org' }).success).toBe(false)
    const { act, open } = fixture()
    await act(login)
    const cancel = await act({ op: 'disconnect', revision: 1 })
    expect(cancel.accounts[0].officialLogin).toBeUndefined()
    expect(open.mock.results[0].value.client.signal.aborted).toBe(true)
    const retry = await act({ op: 'login', revision: 2 })
    expect(retry.accounts[0].officialLogin).toBe('pending')
    expect(retry.qr).toBeUndefined()
    expect((await act({ op: 'check', revision: 1 })).error).toBe('changed')
    expect(open).toHaveBeenCalledTimes(2)
  })
  it('accepts only verified NetEase owner profiles without a QR challenge', async () => {
    expect(nc.challenge).toBeUndefined()
    await expect(nc.self(client({ code: 8821 }))).rejects.toThrow('schema 8821')
    const profile = { userId: 7, nickname: 'test' }
    await expect(nc.self(client({ code: 200, profile }))).resolves.toBeUndefined()
    await expect(nc.self(client({ code: 200, account: { id: 9 }, profile }))).resolves.toBeUndefined()
    await expect(nc.self(client({ code: 200, account: { id: 7 }, profile }))).resolves.toMatchObject({ id: '7' })
  })
  it('rejects malformed QQ images and topic wildcards before opening a socket', async () => {
    const data = { qrcodeID: 'local-example', qrcode: 'data:image/png;base64,iVBORw0KGgoAAA=' }
    for (const patch of [{ qrcodeID: 'example/#' }, { qrcode: 'https://example.com/' }]) {
      const c = client({ code: 0, req: { code: 0, data: { ...data, ...patch } } })
      await expect(qq.challenge!(c)).rejects.toThrow('invalid')
    }
  })
})
describe('personal lists', () => {
  const user = { id: '7', name: 'me' }
  it('网易云喜欢按账号顺序去重，详情倒序和跨页不会改变歌序', async () => {
    const ids = Array.from({ length: 33 }, (_, i) => (i * 17) % 37 + 1)
    const likes = { code: 200, ids: [ids[0], ...ids] }
    const songs = ids.map(id => ({ id, name: '样本' + id, ar: [{ name: '歌手' }] }))
    const c = client(likes, { code: 200, songs: songs.slice(0, 30).reverse() },
      likes, { code: 200, songs: songs.slice(30).reverse() }, likes)
    const first = await nc.feed(c, user, 'likes', 1)
    const second = await nc.feed(c, user, 'likes', 2)
    const order = [...first.items, ...second.items].map(item => 'song' in item && item.song.remote?.id)
    expect(order).toEqual(ids.map(String))
    expect(await nc.likes!(c, user)).toEqual(order)
  })
  it('keeps same-name profiles distinct and exposes only safe facts until an explicit visit', async () => {
    const avatar = 'https://p1.music.126.net/public/portrait.jpg'
    const record = {
      nickname: '林间', avatarUrl: avatar, signature: '树影', followeds: '2.3万',
      follows: 0, playlistCount: 6, token: 'private-value'
    }
    const rows = [
      { ...record, userId: '2178625841' },
      { ...record, userId: '2178625842' },
      { ...record, userId: ['44'], follows: false, followeds: -1, avatarUrl: 'file:///secret' },
      { nickname: { text: 'bad' } }
    ]
    const c = client({ code: 200, follow: rows, size: 6 })
    const { act, login } = fixture({
      feeds: ['following'],
      feed: () => nc.feed(c, user, 'following', 1)
    })
    await login()
    const page = (await act({ op: 'feed', feed: 'following', page: 1 })).page!
    expect(page).toMatchObject({ more: true, missing: 1 })
    const [first, second, invalid] = page.items
    expect(first).toMatchObject({
      title: '林间', entity: 'userId', followers: 23000, following: 0, playlists: 6, description: '树影'
    })
    expect(first.cover).toMatch(/^light:\/\/art\/avatar-account-/)
    expect(first.identity).not.toBe(second.identity)
    expect(JSON.stringify(page)).not.toMatch(/private-value|217862584[12]|file:|https:|\[object Object\]/)
    expect(invalid.entity).toBeUndefined()
    expect(invalid.followers).toBeUndefined()
    expect(invalid.following).toBeUndefined()
    expect(invalid.cover).toBeUndefined()
    const visit = (key: string) => act({ op: 'link', key, target: 'entity' })
    expect((await visit(first.key)).destination).toEqual({ kind: 'userId', term: '2178625841', name: '林间' })
    expect((await visit(invalid.key)).error).toBe('unsupported')
    await act({ op: 'disconnect' })
    expect((await visit(second.key)).error).toBe('changed')
  })
  it('reads nested artwork, artist credits and valid listening dates for recent albums', async () => {
    const image = 'https://p1.music.126.net/public/album.jpg'
    const album = {
      id: 31, name: 'Album', size: '16', artists: [{ name: 'A' }, { name: 'B' }],
      cover: { url_list: ['https://example.invalid/p.jpg', image] },
      playCount: '1.2万', subscribedCount: 87, description: 'a'.repeat(500)
    }
    const c = client({ code: 200, data: { list: [
      { data: album, playTime: '1711000000' }, { data: album, playTime: 1 }
    ] } })
    const { items } = await nc.feed(c, user, 'recentAlbums', 1)
    expect(items[0]).toMatchObject({
      image, title: 'Album', subtitle: 'A / B', trackCount: 16, plays: 12000, saves: 87,
      description: 'a'.repeat(300), playedAt: 1711000000000, entity: { kind: 'albumId', id: '31' }
    })
    expect(items[1].playedAt).toBeUndefined()
  })
  it('binds saved video actions to validated MV and clip IDs and never infers a subscription from history', async () => {
    const vid = 'a'.repeat(32)
    const mv = { title: 'MV', type: 0, vid: 31, durationms: 102000, creator: [{ userName: 'A' }] }
    const clip = { title: 'Clip', type: 1, vid }
    const c = client({ code: 200, data: [mv, clip] },
      { code: 200, data: { list: [{ data: clip }] } })
    const subscribe = vi.fn(async () => {})
    const { login, act } = fixture({
      feeds: ['videos', 'recentVideos'], subscribe, feed: (_, u, feed) => nc.feed(c, u, feed, 1)
    })
    await login()
    const [first, second] = (await act({ op: 'feed', page: 1, feed: 'videos' })).page!.items
    expect(first).toMatchObject({ kind: 'song', video: true, subtitle: 'A', duration: 102, subscription: true })
    const change = (key: string) => act({ op: 'subscribe', key, value: false })
    expect((await change(second.key)).error).toBeUndefined()
    expect(subscribe).toHaveBeenCalledWith(expect.anything(), expect.anything(), { kind: 'videos', id: vid, clip: true }, false)
    const [recent] = (await act({ op: 'feed', page: 1, feed: 'recentVideos' })).page!.items
    expect(recent.video).toBe(true)
    expect(recent.subscription).toBeUndefined()
    expect((await change(recent.key)).error).toBe('changed')
    expect(subscribe).toHaveBeenCalledTimes(1)
  })
  it('reads recent voices from the nested program envelope, preserving episode and station names', async () => {
    const row = { data: { pubDJProgramData: { name: 'Episode', radio: { name: 'Station' } } } }
    const c = client({ code: 200, data: { list: [row, row, row] } })
    const result = await nc.feed(c, user, 'recentVoices', 1)
    expect(result.items).toHaveLength(3)
    expect(result.items[0]).toMatchObject({ title: 'Episode', subtitle: 'Station' })
    expect(result.missing).toBe(0)
  })
  it('uses episode and MV identifiers for playback without granting media rights', async () => {
    const c = client(
      {
        code: 200,
        data: {
          list: [
            { data: { pubDJProgramData: { id: 32, name: 'Talk', mainSong: { id: 57, duration: 14000 } } } }
          ]
        }
      },
      { code: 200, result: [{ id: 8, name: 'MV', artistName: 'Test', duration: 30000 }] }
    )
    expect((await nc.feed(c, user, 'recentVoices', 1)).items).toMatchObject([
      { song: { title: 'Talk', remote: { id: '57', programId: 32 } } }
    ])
    expect((await nc.feed(c, user, 'suggestedVideos', 1)).items).toMatchObject([
      { song: { video: true, duration: 30, remote: { id: '8' } } }
    ])
    const me = client({
      code: 0,
      req: { code: 0, data: { list: [{ vid: 'abc1234567', name: 'Video' }, { name: 'Card' }] } }
    })
    expect((await qq.feed(me, user, 'videos', 1)).items).toMatchObject([
      { song: { video: true, remote: { id: 'abc1234567' } } },
      { title: 'Card' }
    ])
  })
  it('reads dated daily songs and isolates comment and artist release cursors', async () => {
    const c = client(
      { code: 200, data: { dates: ['2026-01-02', '2026-01-01'] } },
      { code: 200, data: { songs: [{ id: 13, name: 'Past' }] } },
      { code: 200, comments: [{ time: 200, content: 'Hello', user: { nickname: 'Reader' } }], more: true },
      {
        code: 200,
        data: { newWorks: [{ song: { id: 17, name: 'Today' }, publishTime: 400 }], more: true }
      },
      { code: 200, comments: [{ time: 200, content: 'Same' }], more: true },
      { code: 200, data: { newWorks: [], more: false } }
    )
    expect(await nc.feed(c, user, 'dailyHistory', 1)).toMatchObject({
      group: '2026-01-02',
      more: true,
      items: [{ song: { title: 'Past' } }]
    })
    expect(await nc.feed(c, user, 'receivedComments', 1)).toMatchObject({
      more: true,
      items: [{ title: 'Hello', subtitle: 'Reader' }]
    })
    await expect(nc.feed(c, user, 'newSongs', 2)).rejects.toThrow('changed')
    expect(await nc.feed(c, user, 'newSongs', 1)).toMatchObject({
      more: true,
      items: [{ song: { title: 'Today' } }]
    })
    expect((await nc.feed(c, user, 'receivedComments', 2)).more).toBe(false)
    expect((await nc.feed(c, user, 'newSongs', 2)).items).toEqual([])
  })
  it('normalizes QQ friends and new releases and rejects absent lists', async () => {
    const ok = (data: object) => ({ code: 0, req: { code: 0, data } })
    const c = client(
      ok({ Friends: [{ UserName: 'Friend', EncryptUin: 'private' }], HasMore: 1 }),
      ok({ songlist: [{ id: 17, mid: 'abcdefghijklm1', title: 'Release', name: 'Release' }] }),
      ok({})
    )
    expect(await qq.feed(c, user, 'friends', 1)).toEqual({
      more: true,
      items: [{ title: 'Friend' }],
      missing: 0
    })
    expect(await qq.feed(c, user, 'newSongs', 1)).toMatchObject({ items: [{ song: { title: 'Release' } }] })
    await expect(qq.feed(c, user, 'friends', 2)).rejects.toThrow('invalid')
  })
  it('keeps NetEase playlist counts and credit but only exposes session-bound artwork', async () => {
    const cover = 'https://p1.music.126.net/public/spring.jpg'
    const response = client({
      code: 200,
      recommend: [
        {
          id: 75,
          name: 'Spring',
          creator: { nickname: 'Sea' },
          trackCount: 42,
          playcount: 12540,
          copywriter: 'Along the coast',
          picUrl: cover
        }
      ]
    })
    const feed = await nc.feed(response, user, 'recommended', 1)
    const { login, act, manager, entity } = fixture({ feeds: ['recommended'], feed: async () => feed })
    await login()
    const item = (await act({ op: 'feed', feed: 'recommended', page: 1 })).page!.items[0]
    expect(item).toMatchObject({
      kind: 'playlist',
      title: 'Spring',
      subtitle: 'Sea',
      trackCount: 42,
      plays: 12540,
      description: 'Along the coast',
      cover: 'light://art/avatar-account-' + item.key
    })
    expect(item).not.toHaveProperty('playlist')
    expect(item).not.toHaveProperty('image')
    expect(entity).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'playlist', source: 'NC', id: '75', image: cover, plays: 12540, trackCount: 42
    }))
    const key = 'avatar-account-' + item.key
    expect(manager.avatar(key)).toBe(cover)
    await act({ op: 'disconnect' })
    expect(manager.avatar(key)).toBeUndefined()
  })
  it('normalizes account directory artwork before exposing the session-bound handle', async () => {
    const response = client({ code: 200, recommend: [{ id: 75, name: 'Spring', picUrl: 'http://p1.music.126.net/public/spring.jpg?param=300y300' }] })
    const feed = await nc.feed(response, user, 'recommended', 1)
    const { manager, act, login } = fixture({ feeds: ['recommended'], feed: async () => feed })
    await login()
    const item = (await act({ op: 'feed', feed: 'recommended', page: 1 })).page!.items[0]
    expect(manager.avatar('avatar-account-' + item.key)).toBe('https://p1.music.126.net/public/spring.jpg')
  })
  it('takes only validated avatars from the provider’s own profile', async () => {
    const ncUser = await nc.self(
      client({
        code: 200,
        account: { id: 7 },
        profile: { userId: 7, nickname: 'me', avatarUrl: 'http://p1.music.126.net/avatar.jpg?param=80y80' }
      })
    )
    expect(ncUser?.avatar).toBe('https://p1.music.126.net/avatar.jpg')
    const info = {
      uin: 7,
      nick: 'me',
      headurl: 'https://thirdqq.qlogo.cn/g?b=oidb&k=test&s=100&extra=drop'
    }
    const qqUser = await qq.self(client({ code: 0, req: { code: 0, data: { userinfo: info } } }))
    expect(qqUser?.avatar).toBe('https://thirdqq.qlogo.cn/g?b=oidb&k=test&s=100')
    const thumb = 'https://p3.douyinpic.com/avatar/small.webp'
    const qsUser = await qs.self(
      client({
        status_code: 0,
        my_info: { id: '7', nickname: 'me', thumb_avatar_url: { urls: ['javascript:x', thumb] } }
      })
    )
    expect(qsUser?.avatar).toBe(thumb)
  })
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
  it('binds QQ web favorites to the verified host without requiring a numeric account', async () => {
    const ok = (data: unknown) => ({ code: 0, req: { code: 0, data } })
    const c = client(
      ok({ info: { nick: 'me', retCode: 0 } }),
      {
        code: 0,
        data: {
          creator: {
            ishost: 1,
            encrypt_uin: 'owner123',
            uin: 0,
            nick: 'me',
            headpic: 'https://pic.y.qq.com/qqmusic/avatar/demo/100'
          },
          mydiss: { num: 2, list: [{ dissid: '42', title: 'mine', song_cnt: 0, play_cnt: 1234,
            creator_info: { nick: 'me' }, desc: 'my playlist' }] }
        }
      },
      ok({ dirinfo: { id: 44, dirid: 201, encrypt_uin: 'owner123' }, songlist: [] }),
      ok({ dirinfo: { id: 44, dirid: 201, encrypt_uin: 'other' }, songlist: [] }),
      ok({ v_list: [{ id: '43', title: 'saved' }], hasmore: 1, total: 2, v_failTids: [7] }),
      ok({ v_list: [{ name: 'album' }], total: 1 }),
      ok({ v_list: [], total: 0 }),
      ok({ v_list: [], hide: true }),
      ok({ mvlist: [], total: 0 })
    )
    const me = (await qq.self(c))!
    expect(me.name).toBe('me')
    expect(me.avatar).toBe('https://pic.y.qq.com/qqmusic/avatar/demo/100')
    expect(await qq.feed(c, me, 'playlists', 1)).toMatchObject({
      items: [{ title: 'mine', playlist: '42', subtitle: 'me', trackCount: 0, plays: 1234, description: 'my playlist' }],
      missing: 1
    })
    expect((await qq.feed(c, me, 'likes', 1)).items).toEqual([])
    await expect(qq.feed(c, me, 'likes', 1)).rejects.toThrow('changed')
    expect(await qq.feed(c, me, 'collection', 1)).toEqual({
      items: [{ title: 'saved', playlist: '43' }],
      missing: 1,
      more: true
    })
    expect(await qq.feed(c, me, 'albums', 1)).toEqual({
      items: [{ title: 'album' }],
      missing: 0,
      more: false
    })
    expect((await qq.feed(c, me, 'collection', 2)).items).toEqual([])
    await expect(qq.feed(c, me, 'collection', 1)).rejects.toThrow('unavailable')
    expect((await qq.feed(c, me, 'videos', 1)).items).toEqual([])
    await expect(qq.feed(c, { ...me }, 'albums', 1)).rejects.toThrow('unavailable')
    const calls = vi.mocked(c.fetch).mock.calls as unknown as [string, RequestInit][]
    const param = (index: number) => JSON.parse(String(calls[index][1].body)).req.param
    expect(param(2)).toMatchObject({ enc_host_uin: 'owner123', dirid: 201 })
    expect(param(4)).toEqual({ uin: 'owner123', offset: 0, size: 30 })
    expect(param(5)).toEqual({ euin: 'owner123', offset: 0, size: 30 })
    expect(param(6).offset).toBe(30)
    expect(param(8).encuin).toBe('owner123')
  })
  it('does not authenticate a different QQ host or a public profile', async () => {
    for (const creator of [
      { ishost: 0, uin: 7 },
      { ishost: 1, uin: 8 }
    ]) {
      const c = client(
        { code: 0, req: { code: 0, data: { info: { uin: 7, nick: 'test' } } } },
        { code: 0, data: { creator: { ...creator, nick: 'test', encrypt_uin: 'other123' } } }
      )
      await expect(qq.self(c)).rejects.toThrow('changed')
    }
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
describe('NetEase music library permissions', () => {
  const user = { id: '7', name: 'test' }
  const thread = {
    source: 'NC',
    revision: 2,
    action: 'like',
    song: '42',
    comment: '23',
    op: 'comment'
  } as const
  it('uses the song endpoint and confirms individual membership with exact IDs', async () => {
    const c = client(
      { code: 200, ids: [] },
      { code: 200, playlistId: 8 },
      { code: 200, ids: [42] },
      { code: 200, playlistId: 8 },
      { code: 200, ids: [] }
    )
    expect(await nc.liked!(c, user, '42')).toBe(false)
    await nc.like!(c, '42', true, user)
    expect(await nc.liked!(c, user, '42')).toBe(true)
    await nc.like!(c, '42', false, user)
    expect(await nc.liked!(c, user, '42')).toBe(false)
    expect((c.fetch.mock.calls as unknown as [string][]).map(([url]) => new URL(url).pathname)).toEqual(
      ['check', '', 'check', '', 'check'].map((x) => '/weapi/song/like' + (x ? '/check' : ''))
    )
  })
  it('rechecks a mismatched single-song response against the current library', async () => {
    const c = client({ code: 200, ids: [7] }, { code: 200, ids: [42, 11] })
    expect(await nc.liked!(c, user, '42')).toBe(true)
    expect(c.fetch).toHaveBeenCalledTimes(2)
  })
  it('blocks duplicate additions if single-song status changed after preview', async () => {
    const { act, login, like } = fixture({ liked: async () => true })
    await login()
    const { preview } = await act({ op: 'preview' })
    expect(await act({ op: 'sync', preview: preview!.key, direction: 'push' })).toMatchObject({
      error: 'changed'
    })
    expect(like).not.toHaveBeenCalled()
  })
  it('confirms a push and removal using the track check when the bulk list lags', async () => {
    const liked = vi
      .fn()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
    const like = vi.fn(async () => {})
    const { act, login } = fixture({ liked, like })
    await login()
    const { preview } = await act({ op: 'preview' })
    expect(await act({ op: 'sync', preview: preview!.key, direction: 'push' })).toMatchObject({
      completed: 1
    })
    expect(await act({ op: 'trackLike', song: '42', value: false })).toMatchObject({ liked: false })
    expect(like).toHaveBeenCalledTimes(2)
    expect(like).toHaveBeenCalledWith(expect.anything(), '42', true, user)
  })
  it.each(['daily', 'fm'] as const)('ties %s feedback to a one-use recommendation key', async (feed) => {
    const dislike = vi.fn(async () => {})
    const { act, login } = fixture({ feeds: [feed, 'likes'], dislike })
    await login()
    for (const category of ['likes', feed]) {
      const key = (await act({ op: 'feed', feed: category, page: 1 })).page!.items[0].key
      expect((await act({ op: 'dislike', key })).error).toBe(category === feed ? undefined : 'changed')
      expect((await act({ op: 'dislike', key })).error).toBe('changed')
    }
    expect(dislike).toHaveBeenCalledExactlyOnceWith(expect.anything(), feed, '11')
  })
  it.each(['recentAlbums', 'recentPlaylists', 'recentRadios', 'recentVoices'] as const)(
    'reads %s without assuming the item is a song',
    async (feed) => {
      const c = client({ code: 200, data: { list: [{ data: { id: 23, name: 'Recent' } }] } })
      const result = await nc.feed(c, user, feed, 1)
      expect(result.items).toMatchObject([
        { title: 'Recent', playlist: feed === 'recentPlaylists' ? '23' : undefined }
      ])
    }
  )
  it('keeps repeated listens and timestamps aligned when a track is missing', async () => {
    const rows = [
      { playTime: 1751000000, data: { id: 32, name: 'One' } },
      { playTime: 1750000000000, data: {} },
      { playTime: 1740000000000, data: { id: 32, name: 'One' } },
      { playTime: 132, data: { id: 35, name: 'Untimed' } }
    ]
    const result = await nc.feed(client({ code: 200, data: { list: rows } }), user, 'recent', 1)
    expect(result.items.map((r) => 'song' in r && [r.song.title, r.playedAt])).toEqual([
      ['One', 1751000000000],
      ['One', 1740000000000],
      ['Untimed', undefined]
    ])
    expect(result.missing).toBe(1)
  })
  it.each(['week', 'allTime'] as const)('preserves ranking order for %s', async (feed) => {
    const c = client({
      code: 200,
      [feed === 'week' ? 'weekData' : 'allData']: [9, 3].map((id) => ({
        song: { id, name: 'Track ' + id }
      }))
    })
    expect((await nc.feed(c, user, feed, 1)).items).toMatchObject([
      { song: { title: 'Track 9' } },
      { song: { title: 'Track 3' } }
    ])
  })
  it.each(['myRadio', 'programs', 'following', 'followers'] as const)(
    'loads %s only as public display fields',
    async (feed) => {
      const field = {
        myRadio: 'djRadios',
        programs: 'programs',
        following: 'follow',
        followers: 'followeds'
      }[feed]
      const c = client({ code: 200, [field]: [{ name: 'Name', nickname: 'Name', userId: 42 }] })
      const result = await nc.feed(c, user, feed, 1)
      expect(result.items[0]).toMatchObject({ title: 'Name' })
      expect(JSON.stringify(result)).not.toContain('userId')
    }
  )
  it.each(['level', 'membership'] as const)(
    'discards %s details for a different identity',
    async (feed) => {
      const c = client({ code: 200, data: { userId: 8, level: 3, redVipLevel: 4 } })
      await expect(nc.feed(c, user, feed, 1)).rejects.toThrow('unavailable')
    }
  )
  it.each(Object.keys(ncCommentPrefixes) as NcCommentKind[])(
    'keeps the %s resource thread consistent for read and write',
    async (kind) => {
      expect(ncCommentTarget('hot.' + kind + '.42')).toEqual({ kind, id: '42' })
      const c = client({ code: 200 })
      const q = { ...thread, kind }
      expect(accountSchema.safeParse(q).success).toBe(true)
      await nc.comment!(c, user, q)
      expect(c.fetch).toHaveBeenCalledTimes(1)
    }
  )
  it('rejects unsupported thread kinds or a clip disguised as a numeric MV', () => {
    expect(ncCommentTarget('new.video.mlog_123')).toBeUndefined()
    expect(accountSchema.safeParse({ ...thread, kind: 'artist' }).success).toBe(false)
  })
})
describe('verified account sessions', () => {
  it('uses the desktop refresh endpoint without replaying a denied renewal', async () => {
    const c = client({ code: 400 })
    await expect(nc.renew!(c)).rejects.toThrow('renewDenied')
    expect(c.fetch).toHaveBeenCalledExactlyOnceWith(
      'https://interfacepc.music.163.com/eapi/login/token/refresh',
      expect.objectContaining({ redirect: 'error', signal: c.signal })
    )
    const { act, login } = fixture({
      renew: async () => {
        throw Error('renewDenied')
      }
    })
    await login()
    expect(await act({ op: 'renew' })).toMatchObject({ error: 'renewDenied' })
    expect(listener('NC')).toBeDefined()
    expect((await act({ op: 'check' })).error).toBeUndefined()
  })
  it('uses authenticated vote states on the comment list and the exact floor', async () => {
    const row = { commentId: 2, liked: true, content: 'text', user: { nickname: 'author' } }
    const c = client(
      { code: 200, data: { comments: [row] } },
      { code: 200, data: { ownerComment: row, comments: [{ ...row, commentId: 3, liked: false }] } }
    )
    const guest = vi.fn()
    vi.stubGlobal('fetch', guest)
    const page = await comments('NC', 'new.playlist.7', 1, c.signal, c)
    expect(page.threads?.[0]).toMatchObject({ likedByMe: true, id: '2' })
    const floor = await comments('NC', 'new.playlist.7.floor.2', 1, c.signal, c)
    expect(floor.threads?.[0]).toMatchObject({ likedByMe: false, id: '3' })
    expect(c.fetch).toHaveBeenCalledTimes(2)
    expect(guest).not.toHaveBeenCalled()
  })
  it('rejects another thread even when deleting a comment by the same author', async () => {
    const c = client({
      code: 200,
      data: { ownerComment: { threadId: 'A_PL_0_45', commentId: 2, user: { userId: 7 } } }
    })
    await expect(
      nc.comment!(
        c,
        { id: '7', name: 'me' },
        {
          op: 'comment',
          kind: 'playlist',
          source: 'NC',
          revision: 2,
          song: '42',
          action: 'delete',
          comment: '2'
        }
      )
    ).rejects.toThrow('unsupported')
    expect(c.fetch).toHaveBeenCalledOnce()
  })
  it.each(['daily', 'fm'] as const)(
    'rejects negative %s feedback receipts even on HTTP success',
    async (feed) => {
      const c = client({ code: 200, data: false })
      await expect(nc.dislike!(c, feed, '11')).rejects.toThrow('uncertain')
      expect(c.fetch).toHaveBeenCalledOnce()
    }
  )
  it('rechecks identity after manual renewal and closes a mismatched account', async () => {
    const renew = vi.fn(async () => {})
    const { act, login, self } = fixture({ renew })
    await login()
    self.mockResolvedValueOnce({ id: '7', name: 'test' }).mockResolvedValueOnce({ id: '8', name: 'other' })
    expect(await act({ op: 'renew' })).toMatchObject({ error: 'expired' })
    expect(renew).toHaveBeenCalledOnce()
    expect(listener('NC')).toBeUndefined()
  })
  it('revokes local access after an unconfirmed remote logout', async () => {
    const { act, login } = fixture({
      logout: async () => {
        throw Error('network')
      }
    })
    await login()
    expect((await act({ op: 'logout' })).error).toBe('uncertain')
    expect(listener('NC')).toBeUndefined()
  })
  it('checks server logout before local teardown and never mistakes the same account for a guest', async () => {
    const result = { code: 200 }
    await nc.logout!(client(result, { code: 200, profile: null, account: null }))
    await nc.logout!(client(result, { code: 301 }))
    for (const after of [result, { code: 200, account: { id: 7 }, profile: { userId: 7 } }]) {
      await expect(nc.logout!(client(result, after))).rejects.toThrow('uncertain')
    }
  })
  it('still disconnects locally if the identity check before logout fails', async () => {
    const logout = vi.fn(async () => {})
    const { act, login, self } = fixture({ logout })
    await login()
    self.mockRejectedValueOnce(Error('network'))
    const result = await act({ op: 'logout' })
    expect(result.error).toBe('uncertain')
    expect(result.accounts.find((account) => account.source === 'NC')?.phase).toBe('guest')
    expect(listener('NC')).toBeUndefined()
    expect(logout).not.toHaveBeenCalled()
  })
  it('clears the sync preview on successful renewal, without a cloud write', async () => {
    const { act, login, like } = fixture({ renew: async () => {} })
    await login()
    const plan = await act({ op: 'preview' })
    expect((await act({ op: 'renew' })).error).toBeUndefined()
    expect((await act({ op: 'sync', direction: 'push', preview: plan.preview!.key })).error).toBe('changed')
    expect(like).not.toHaveBeenCalled()
  })
  it('keeps subscription counts and owned playlist counts separate', async () => {
    const c = client({ code: 200, createdPlaylistCount: 2, subPlaylistCount: 0, mvCount: 'bad' })
    const page = await nc.feed(c, { id: '7', name: 'me' }, 'counts', 1)
    expect(page.items).toEqual([
      { title: 'created', subtitle: '2' },
      { title: 'subscribed', subtitle: '0' }
    ])
  })
  it('paginates purchases using the nested server result', async () => {
    const page = await nc.feed(
      client({ code: 200, data: { list: [{ song: { id: 42, name: 'Track' } }], hasMore: true } }),
      { id: '7', name: 'me' },
      'purchases',
      1
    )
    expect(page).toMatchObject({ more: true, items: [{ song: { title: 'Track' } }] })
  })
  it('never sends a clip identifier to the MV subscription endpoint', async () => {
    const vid = 'abcdef12'.repeat(4)
    const c = client(
      { code: 200, data: [{ vid, type: 1, title: 'Clip' }] },
      { code: 200 },
      { code: 200, data: [] }
    )
    await nc.subscribe!(c, { id: '7', name: 'me' }, { kind: 'videos', id: vid, clip: true }, false)
    expect(new URL((c.fetch.mock.calls as unknown as [string][])[1][0]).pathname).toBe(
      '/weapi/cloudvideo/video/unsub'
    )
  })
})
describe('NetEase MV download resolution', () => {
  const permission = { id: 42, st: 0, fee: 0, unauthorized: false, dl: 720, pl: 1080 }
  const response = (changes = {}) =>
    Response.json({
      code: 200,
      mp: { ...permission, ...changes },
      data: { id: 42, brs: [{ br: 480 }, { br: 720 }, { br: 1080 }] }
    })
  const media = (changes = {}) =>
    Response.json({
      code: 200,
      data: { id: 42, st: 0, code: 200, r: 720, url: 'https://a.vod.126.net/720', ...changes }
    })
  const request = () =>
    ncLink({
      song: { ...song('42'), video: true },
      id: '42',
      requested: 1080,
      quality: 1080,
      purpose: 'download',
      signal: AbortSignal.timeout(2500),
      backups: [],
      enhanced: false
    })
  it('uses the authenticated grant and accepts the permitted MP4 resolution', async () => {
    await fixture().login()
    const adapter = vi.mocked(listener('NC')!.client.fetch)
    adapter.mockResolvedValueOnce(response()).mockResolvedValueOnce(media())
    expect(await request()).toMatchObject({ url: 'https://a.vod.126.net/720' })
    expect(adapter.mock.calls.map(([url]) => new URL(url).pathname)).toEqual([
      '/weapi/v1/mv/detail',
      '/weapi/song/enhance/play/mv/url'
    ])
  })
  it.each([
    { dl: 0 },
    { st: -1 },
    { id: 41 },
    { unauthorized: true },
    { dl: '1080' },
    { fee: 1 },
    { noDownload: true },
    { dl: 1 }
  ])('rejects invalid or missing download entitlement %#', async (change) => {
    await fixture().login()
    const adapter = vi.mocked(listener('NC')!.client.fetch)
    adapter.mockResolvedValueOnce(response(change))
    await expect(request()).rejects.toThrow()
    expect(adapter).toHaveBeenCalledTimes(1)
  })
  it.each([
    { r: 1080 },
    { r: 240 },
    { id: 43 },
    { st: -1 },
    { freeTrialInfo: { start: 0 } },
    { canDownload: false }
  ])('refuses mismatched or restricted renditions %#', async (change) => {
    await fixture().login()
    const adapter = vi.mocked(listener('NC')!.client.fetch)
    adapter.mockResolvedValueOnce(response()).mockResolvedValueOnce(media(change))
    await expect(request()).rejects.toThrow()
    expect(adapter).toHaveBeenCalledTimes(2)
  })
  it('checks public MV grants even when the playback response lacks a download flag', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(media()).mockResolvedValueOnce(response())
    vi.stubGlobal('fetch', fetch)
    expect(await request()).toMatchObject({ url: 'https://a.vod.126.net/720' })
    expect(fetch).toHaveBeenCalledTimes(2)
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

describe('QQ session reads and explicit writes', () => {
  const user = { id: '7', name: 'me' }
  const ok = (data: unknown) => ({ code: 0, req: { code: 0, data } })
  const track = { id: 42, mid: 'abc001', title: 'Track', singer: [{ name: 'Artist' }], interval: 100 }
  const detail = ok({ track_info: track })
  const likes = (songlist: unknown[], total: number, extra = {}) =>
    ok({ dirinfo: { uin: 7, dirid: 201 }, songlist, total_song_num: total, ...extra })
  it('QQ 多页喜欢与批量详情使用相同的 MID，记录包装与详情顺序不影响预览', async () => {
    const rows = Array.from({ length: 34 }, (_, i) => ({
      ...track, id: 100 + i, mid: 'mix_' + (i * 19 % 37), title: '曲目' + i
    }))
    const wrapped = rows.map((item, i) => {
      if (i % 4 === 0) return { track: item }
      if (i % 4 === 1) return { song: { songInfo: item } }
      if (i % 4 === 2) return { ...item, songmid: item.mid, mid: undefined }
      return item
    })
    const pages = [likes(wrapped.slice(0, 30), 34), likes(wrapped.slice(30), 34)]
    const c = client(...pages, ...pages, ok({ tracks: wrapped.slice(0, 30).reverse() }))
    const first = await qq.feed(c, user, 'likes', 1)
    const second = await qq.feed(c, user, 'likes', 2)
    const ids = rows.map(item => item.mid)
    expect([...first.items, ...second.items].map(item => 'song' in item && item.song.remote?.id)).toEqual(ids)
    expect(await qq.likes!(c, user)).toEqual(ids)
    expect((await qq.resolve!(c, ids.slice(0, 30))).map(t => t.remote?.id)).toEqual(ids.slice(0, 30))
  })
  const key = '!comment-A.0*'
  const page = (liked: number, mine = 0) =>
    ok({
      SubCode: 0,
      CommentList: {
        Comments: [{ CmId: key, Content: 'Text', Nick: 'Listener', IsSelf: mine, IsPraised: liked }]
      }
    })
  const action = {
    source: 'QQ',
    revision: 2,
    op: 'comment',
    kind: 'song',
    song: '42',
    comment: key,
    action: 'like'
  } as const
  it('only accepts opaque comment IDs and track MIDs in QQ song operations', () => {
    expect(accountSchema.safeParse(action).success).toBe(true)
    expect(accountSchema.safeParse({ ...action, source: 'NC' }).success).toBe(false)
    expect(accountSchema.safeParse({ ...action, kind: 'playlist' }).success).toBe(false)
    for (const comment of ['x&cmd=1', '?', 'x'.repeat(257), ''])
      expect(accountSchema.safeParse({ ...action, comment }).success).toBe(false)
    const q = { op: 'trackLike', source: 'QQ', revision: 2, song: 'abc001' }
    expect(accountSchema.safeParse(q).success).toBe(true)
    expect(accountSchema.safeParse({ ...q, source: 'NC' }).success).toBe(false)
  })
  it('reads all owned pages and binds the numeric comment song to the same MID', async () => {
    const c = client(detail, likes([track], 2), likes([{ mid: 'xyz002' }], 2))
    expect(await qq.liked!(c, user, '42')).toBe(true)
    const resolved = await qq.resolve!(client(ok({ tracks: [{ ...track, mid: 'other' }, track] })), [
      'abc001'
    ])
    expect(resolved.map((t) => t.remote?.id)).toEqual(['abc001'])
  })
  it('rejects incomplete, hidden, repeated and shifting lists', async () => {
    for (const data of [
      [likes([], 1)],
      [likes([], 0, { filter_song_num: 1 })],
      [likes([{ ...track, songmid: 'wrong' }], 1)],
      [likes([{ songmid: '12345' }], 1)],
      [likes([track], 2), likes([track], 2)],
      [likes([track], 2), likes([], 1)]
    ])
      await expect(qq.likes!(client(...data), user)).rejects.toThrow()
  })
  it('uses the official song page only after matching IDs and revalidates its owner', async () => {
    const confirmFavorite = vi.fn(async () => {})
    const c = { ...client(detail, ok({ userinfo: { uin: 8, nick: 'changed' } })), confirmFavorite }
    await expect(qq.like!(c, 'abc001', true, user)).rejects.toThrow('expired')
    expect(confirmFavorite).toHaveBeenCalledWith('abc001')
    await expect(qq.like!({ ...client(detail), confirmFavorite }, 'other', true, user)).rejects.toThrow()
    expect(confirmFavorite).toHaveBeenCalledTimes(1)
  })
  it('tracks recommendation cursors within one signed-in session', async () => {
    const card = { Playlist: { basic: { tid: 31, title: 'A' } } }
    const c = client(ok({ List: [card], HasMore: true, FromLimit: 57 }), ok({ List: [] }))
    expect((await qq.feed(c, user, 'recommended', 1)).items).toEqual([{ title: 'A', playlist: '31' }])
    await expect(qq.feed(client(), user, 'recommended', 2)).rejects.toThrow('changed')
    await qq.feed(c, user, 'recommended', 2)
    expect(c.fetch.mock.calls[1]).toMatchObject([
      expect.any(String),
      expect.objectContaining({ body: expect.stringContaining('"From":57') })
    ])
  })
  it('reads playlist artwork and metrics from both QQ recommendation schemas', async () => {
    const image = 'https://y.gtimg.cn/a.jpg'
    const card = { id: '35', title: 'Home', jumptype: 10014, cover: image, cnt: 1012971 }
    const home = client(
      ok({
        v_shelf: [
          {
            id: 7,
            v_niche: [{ v_card: [card, { ...card, cover: undefined }, { ...card, id: '36', jumptype: 1 }] }]
          }
        ]
      })
    )
    const page = await qq.feed(home, user, 'home', 1)
    expect(page.items).toEqual([{ playlist: '35', title: 'Home', image, plays: 1012971 }])
    const basic = {
      tid: 77,
      title: 'Sea',
      creator: { nick: 'Summer', uin: 'private' },
      song_cnt: '46',
      play_cnt: 0,
      desc: '  Waves  ',
      cover: { big_url: image, medium_url: image + '2' }
    }
    const invalid = {
      tid: 78,
      title: 'Forest',
      song_cnt: -1,
      play_cnt: 'NaN',
      cover: { big_url: 'https://invalid.example/a' }
    }
    const mix = client(ok({ List: [basic, invalid].map((basic) => ({ Playlist: { basic } })) }))
    expect((await qq.feed(mix, user, 'recommended', 1)).items).toEqual([
      {
        playlist: '77',
        title: 'Sea',
        subtitle: 'Summer',
        trackCount: 46,
        plays: 0,
        image,
        description: 'Waves'
      },
      { playlist: '78', title: 'Forest' }
    ])
  })
  it('requires a session-bound comment, checks the pre-state and reads a vote back', async () => {
    const c = {
      ...client(page(0), detail, page(0), { code: 0, subcode: 0 }, page(1)),
      csrf: async () => '123'
    }
    const data = await comments('QQ', 'hot.song.42', 1, c.signal, c)
    expect(data.threads?.[0]).toMatchObject({ id: key, likedByMe: false })
    await qq.comment!(c, user, action)
    expect(c.fetch).toHaveBeenCalledTimes(5)
    await expect(qq.comment!(client(detail), user, action)).rejects.toThrow('changed')
  })
  it('does not delete another author’s comment or accept a mismatched response', async () => {
    const c = client(page(0), detail, page(0))
    await comments('QQ', 'hot.song.42', 1, c.signal, c)
    await expect(qq.comment!(c, user, { ...action, action: 'delete' })).rejects.toThrow('unsupported')
    expect(c.fetch).toHaveBeenCalledTimes(3)
    const refused = {
      ...client(detail, { code: 0, req: { code: 80105, data: { retCode: 0 } } }),
      csrf: async () => '123'
    }
    await expect(
      qq.comment!(refused, user, { ...action, comment: undefined, action: 'post', content: 'fixture' })
    ).rejects.toThrow()
  })
  it('sends replies and accepts deletion only on a fresh self row', async () => {
    const c = {
      ...client(
        page(0, 1),
        detail,
        page(0, 1),
        ok({ SubCode: 0, AddedCmId: 'new' }),
        detail,
        page(0, 1),
        ok({ SubCode: 0 })
      ),
      csrf: async () => '123'
    }
    await comments('QQ', 'hot.song.42', 1, c.signal, c)
    await qq.comment!(c, user, { ...action, action: 'reply', content: 'fixture' })
    await qq.comment!(c, user, { ...action, action: 'delete' })
    expect(c.fetch).toHaveBeenCalledTimes(7)
  })
})

describe('Kugou QR identity', () => {
  const ok = (data: unknown) => ({ status: 1, error_code: 0, data })
  const challenge = ok({
    qrcode: 'test',
    qrcode_img:
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  })
  const confirmed = ok({ status: 4, userid: '7', nickname: 'me', token: 'fixture' })
  const mix=(id:number)=>({mixsongid:String(id),songname:'Mix '+id,singername:'Guest',
    hash:String(id).padStart(32,'e'),time_length:45})
  it('resolves KG history from the current list, retaining provider dates and group labels',async()=>{
    const lists=[
      {date:'2026-04-09',history_name:'Recent'},
      {date:'20260230',history_name:'Invalid'},
      {date:20260107,history_name:'January'},
      {date:'2026-01-07',history_name:'Again'}
    ]
    const c=client(challenge,confirmed,ok({nickname:'me'}),ok({lists}),ok({song_list:[mix(1)]}),
      ok({lists}),ok({song_list:[]}),ok({lists}),ok({lists:[]}),ok({lists:[]}))
    expect(await (await kg.challenge!(c)).check()).toBe('confirmed')
    const user=(await kg.self(c))!
    const root=await kg.feed(c,user,'dailyHistory',1)
    expect(root.variants?.map(v=>v.id)).toEqual(['2026-04-09','2026-01-07'])
    expect(root).toMatchObject({group:'Recent',more:true})
    const past=await kg.feed(c,user,'dailyHistory',1,'2026-01-07')
    expect(past).toMatchObject({items:[],group:'January',selectedVariant:'2026-01-07',more:false})
    const [url]=c.fetch.mock.calls.at(-1) as unknown as [string,RequestInit]
    const query=new URL(url).searchParams
    expect(query.get('date')).toBe('20260107')
    expect(query.get('history_name')).toBe('January')
    await expect(kg.feed(c,user,'dailyHistory',2,'2026-01-07')).rejects.toThrow('changed')
    await expect(kg.feed(c,user,'dailyHistory',1,'2026-01-07')).rejects.toThrow('changed')
    expect(await kg.feed(c,user,'dailyHistory',1)).toEqual({items:[],more:false,variants:[]})
  })
  it.each(['3006','3001','3004','3014','3101','3005'])('reads only the requested personal card %s',async variant=>{
    const c=client(challenge,confirmed,ok({nickname:'me'}),ok({song_list:[]}),
      ok({result:{items:Array.from({length:32},(_,i)=>mix(i+1))}}))
    expect(await (await kg.challenge!(c)).check()).toBe('confirmed')
    const user=(await kg.self(c))!
    const root=await kg.feed(c,user,'recommended',1)
    expect(root.variants?.map(v=>v.id)).toContain(variant)
    expect(root.variants).toHaveLength(6)
    await expect(kg.feed(c,user,'recommended',1,'123')).rejects.toThrow('unsupported')
    await expect(kg.feed(c,user,'recommended',2,variant)).rejects.toThrow('unsupported')
    const page=await kg.feed(c,user,'recommended',1,variant)
    expect(page.items).toHaveLength(30)
    expect(page.selectedVariant).toBe(variant)
    expect(page.items[0]).toMatchObject({song:{source:'KG',title:'Mix 1',duration:45}})
    const [path,init]=c.fetch.mock.calls.at(-1) as unknown as [string,RequestInit]
    expect(new URL(path).pathname).toBe('/youth/v1/song/single_card_recommend')
    expect(new URL(path).searchParams.get('card_id')).toBe(variant)
    expect(init.method).toBe('POST')
  })
  it('uses the verified FM song hash and mix ID, ignoring repeats and empty replacements',async()=>{
    const c=client(challenge,confirmed,ok({nickname:'me'}),ok({song_list:[mix(1)]}),
      ok({song_list:[mix(1),mix(2)]}),ok({}),{status:0})
    expect(await (await kg.challenge!(c)).check()).toBe('confirmed')
    const user=(await kg.self(c))!
    const [row]=(await kg.feed(c,user,'fm',1)).items
    if(!('song' in row))throw Error('missing')
    expect(kg.fmFeedback!.accepts({...row.song,source:'NC'})).toBe(false)
    expect(kg.fmFeedback!.accepts({...row.song,remote:{id:'1'}})).toBe(false)
    const replacement=await kg.fmFeedback!.submit(c,user,row.song)
    expect(replacement?.title).toBe('Mix 2')
    const [,init]=c.fetch.mock.calls.at(-1) as unknown as [string,RequestInit]
    expect(JSON.parse(String(init.body))).toMatchObject({action:'garbage',hash:mix(1).hash,songid:'1'})
    await expect(kg.fmFeedback!.submit(c,user,row.song)).resolves.toBeUndefined()
    await expect(kg.fmFeedback!.submit(c,user,row.song)).rejects.toThrow('unavailable')
  })
  it('prefers the verified Kugou portrait over the one from the QR confirmation', async () => {
    const pic = 'https://imge.kugou.com/kugouicon/165/qr.jpg'
    const current = 'https://imge.kugou.com/kugouicon/165/me.jpg'
    const c = client(
      challenge,
      ok({ status: 4, userid: '7', nickname: 'me', token: 'fixture', pic }),
      ok({ nickname: 'me' }),
      ok({ userinfo: { userid: '7', nickname: 'me', pic: current } })
    )
    expect(await (await kg.challenge!(c)).check()).toBe('confirmed')
    expect((await kg.self(c))?.avatar).toBe(pic)
    expect((await kg.self(c))?.avatar).toBe(current)
  })
  it('binds the profile to the QR confirmation, supports pending states and clears on abort', async () => {
    const lifetime = new AbortController()
    const c = {
      ...client(
        challenge,
        ok({ status: 1 }),
        ok({ status: 2 }),
        confirmed,
        ok({ nickname: 'me' }),
        ok({
          song_list: [
            {
              mixsongid: '33',
              songname: 'Title',
              singername: 'Artist',
              hash: 'f'.repeat(32),
              time_length: 56
            }
          ]
        }),
        ok({ userid: 8, info: [] })
      ),
      signal: lifetime.signal
    }
    const qr = await kg.challenge!(c)
    expect(qr.image.startsWith('data:image/png;base64,')).toBe(true)
    expect(await qr.check()).toBe('pending')
    expect(await qr.check()).toBe('scanned')
    await expect(kg.self(c)).rejects.toThrow('expired')
    expect(await qr.check()).toBe('confirmed')
    const me = (await kg.self(c))!
    expect(me).toEqual({ id: '7', name: 'me' })
    const page = await kg.feed(c, me, 'daily', 1)
    expect(page.items[0]).toMatchObject({ song: { title: 'Title', duration: 56, source: 'KG' } })
    await expect(kg.feed(c, me, 'playlists', 1)).rejects.toThrow('changed')
    lifetime.abort()
    await expect(kg.self(c)).rejects.toThrow('expired')
  })
  it('rejects mismatched names without a profile ID and explicit foreign IDs', async () => {
    for (const data of [{ nickname: 'other' }, { nickname: 'me', userid: '8' }]) {
      const c = client(challenge, confirmed, ok(data))
      expect(await (await kg.challenge!(c)).check()).toBe('confirmed')
      await expect(kg.self(c)).rejects.toThrow('expired')
    }
    const c = client(challenge, ok({ status: 0 }))
    expect(await (await kg.challenge!(c)).check()).toBe('expired')
  })
})

it('checks account item likes without changing them or disclosing the underlying song ID', async () => {
  const { act, login, like, remote } = fixture()
  await login()
  const key = (await act({ op: 'feed', feed: 'likes', page: 1 })).page!.items[0].key
  const query = { op: 'likeStatus', key }
  const before = await act(query)
  expect(before.liked).toBe(true)
  expect(before).not.toHaveProperty('song')
  remote.clear()
  expect((await act(query)).liked).toBe(false)
  expect(like).not.toHaveBeenCalled()
  await act({ op: 'disconnect' })
  expect((await act(query)).error).toBe('changed')
})

it('resolves verified album, credit and comment targets only on demand', async () => {
  const s = song('42')
  const { login, act, manager } = fixture({
    feed: async () => ({
      items: [
        {
          song: {
            ...s,
            album: 'River',
            remote: { ...s.remote!, releaseId: '34', credits: [{ id: '18', name: 'Sea' }] }
          }
        },
        {
          title: 'Ocean',
          image: 'https://p1.music.126.net/public/example.jpg',
          target: { kind: 'albums', id: '38' }
        },
        { title: 'Not a link', entity: { kind: 'albumId', id: '../55' } }
      ],
      more: false
    })
  })
  await login()
  const [row, album, invalid] = (await act({ op: 'feed', feed: 'likes', page: 1 })).page!.items
  expect(row).toMatchObject({ artistLink: 'Sea', albumLink: true, comments: true })
  expect(album.entity).toBe('albumId')
  expect(album.cover).toMatch(/^light:\/\/art\/avatar-account-/)
  expect(album).not.toHaveProperty('target')
  expect(invalid.entity).toBeUndefined()
  const resolve = (key: string, target: string) => act({ op: 'link', key, target })
  expect((await resolve(album.key, 'entity')).destination).toEqual({
    kind: 'albumId',
    term: '38',
    name: 'Ocean'
  })
  expect((await resolve(row.key, 'artist')).destination?.term).toBe('18')
  expect((await resolve(row.key, 'album')).destination?.term).toBe('34')
  const detail = await resolve(row.key, 'comments')
  expect(detail.discussion?.resourceId).toBe('42')
  expect(detail.discussion).not.toHaveProperty('remote')
  expect((await resolve(invalid.key, 'entity')).error).toBe('unsupported')
  const art = album.cover!.split('/').at(-1)!
  expect(manager.avatar(art)).toBeTruthy()
  await act({ op: 'disconnect' })
  expect(manager.avatar(art)).toBeUndefined()
  expect((await resolve(row.key, 'artist')).error).toBe('changed')
})
it('dispatches ordered tracks atomically and rejects expired or mixed playlist keys', async () => {
  const { login, act, dispatch } = fixture({
    feed: async () => ({
      items: [{ song: song('2') }, { song: song('3') }, { title: 'List', playlist: '20' }],
      more: false
    })
  })
  await login()
  const [a, b, p] = (await act({ op: 'feed', feed: 'likes', page: 1 })).page!.items
  const keys = [b.key, a.key]
  for (const action of ['play', 'insert', 'append', 'download']) {
    expect((await act({ op: 'tracks', action, keys })).error).toBeUndefined()
    expect(dispatch).toHaveBeenLastCalledWith([song('3'), song('2')], action)
  }
  expect((await act({ op: 'tracks', action: 'play', keys: [a.key, p.key] })).error).toBe('changed')
  for (const invalid of [[], [a.key, a.key], ['1'], Array(501).fill(a.key)])
    expect(
      accountSchema.safeParse({ op: 'tracks', action: 'insert', keys: invalid, source: 'NC', revision: 2 })
        .success
    ).toBe(false)
  await act({ op: 'disconnect' })
  expect((await act({ op: 'tracks', action: 'append', keys })).error).toBe('changed')
  expect(dispatch).toHaveBeenCalledTimes(4)
})
