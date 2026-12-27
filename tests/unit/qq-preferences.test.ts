import { expect, it, vi } from 'vitest'
import { accountSchema, SourceAccounts } from '../../src/main/integrations/sourceAccounts'
import type { AccountClient } from '../../src/services/integrations/sourceAccount'
import { musicPreferences } from '../../src/services/sources/qq/preferences'

const choice = { ProfileKey: '10008', CurrentScore: 24, IsBlack: true, ProfileName: 'Explore' }
const ratio = { ProfileKey: '123', CurrentScore: 99, IsBlack: false, ProfileName: 'Test } " \\ {' }
const original = [choice, ratio]
const change = { key: '10008', from: 24, score: 75 }
const page = (rows: unknown) => '<script>window.__ssrFirstPageData__=' +
  JSON.stringify({ code: 0, data: { ProfileScore: rows, Songs: ['private'] } }) +
  '; throw Error("not executed")</script>'
const request = { source: 'QQ', revision: 2, op: 'musicPreferences' }

function fixture(...pages: (string | Error)[]) {
  const before = vi.fn()
  const posts: unknown[] = []
  const client: AccountClient = {
    csrf: async () => '1234', signal: new AbortController().signal,
    async fetch(url, init) {
      if (init.method === 'POST') {
        expect(url).toBe('https://u.y.qq.com/cgi-bin/musicu.fcg')
        posts.push(JSON.parse(String(init.body)))
        return Response.json({ code: 0, req: { code: 0, data: { Msg: 'OK' } } })
      }
      expect(url).toBe('https://i.y.qq.com/n2/m/client/preferences_set_v2/index.html')
      expect(init).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' })
      const next = pages.shift()
      if (next instanceof Error) throw next
      return new Response(next)
    }
  }
  return { client, posts, before }
}

it('limits IPC to QQ, a live revision and unique integer changes', () => {
  expect(accountSchema.safeParse(request).success).toBe(true)
  expect(accountSchema.safeParse({ ...request, source: 'NC' }).success).toBe(false)
  for (const changes of [[], [change, change], [{ ...change, black: false }], [{ ...change, from: -1 }],
    [{ ...change, score: 0 }], [{ ...change, score: 100 }], [{ ...change, score: 50.5 }],
    Array.from({ length: 33 }, (_, i) => ({ ...change, key: String(i) }))])
    expect(accountSchema.safeParse({ ...request, changes }).success).toBe(false)
})

it('parses only the score table, withholds flags and disables incomplete drafts', async () => {
  const incomplete = page([ratio, { ...choice, IsBlack: undefined }])
  const { client, before, posts } = fixture(incomplete, incomplete)
  expect(await musicPreferences(client, undefined, before)).toEqual({
    writable: false, profiles: [
      { key: '123', name: ratio.ProfileName, score: 99 },
      { key: '10008', name: 'Explore', score: 24 }
    ]
  })
  await expect(musicPreferences(client, [change], before)).rejects.toThrow('unavailable')
  expect(posts).toEqual([])
  expect(before).not.toHaveBeenCalled()
})

it('rejects ambiguous, malformed, oversized and empty inputs without a write', async () => {
  for (const text of ['<html>', page(original) + page(original), page([]), page([ratio, ratio]),
    page([{ ...choice, ProfileKey: 'a' }]), page([{ ...choice, CurrentScore: 101 }]),
    page([{ ...choice, CurrentScore: null }]), page(original).slice(0, 50),
    page(original).replace('private', 'x'.repeat(524288)), 'x'.repeat(1048577)]) {
    const { client, before } = fixture(text)
    await expect(musicPreferences(client, [change], before)).rejects.toThrow()
    expect(before).not.toHaveBeenCalled()
  }
})

it('preserves fresh unknown rows and flags in order, sends one RPC, verifies independent of order', async () => {
  const { client, posts, before } = fixture(page(original), page([ratio, { ...choice, CurrentScore: 75 }]))
  expect((await musicPreferences(client, [change], before)).profiles[1].score).toBe(75)
  expect(before).toHaveBeenCalledOnce()
  expect(posts).toEqual([expect.objectContaining({
    comm: expect.objectContaining({ g_tk: 1234 }),
    req: { module: 'music.recommend.UserProfileSettingSvr', method: 'SetUserProfile', param: {
      Profiles: [
        { ProfileKey: '10008', Score: 75, IsSetBlack: 1, IsAdjust: 0 },
        { ProfileKey: '123', Score: 99, IsSetBlack: 0, IsAdjust: 0 }
      ]
    } }
  })])
})

it('rejects stale values and invalid choices and avoids already applied writes', async () => {
  const { client, before, posts } = fixture(...Array<string>(4).fill(page(original)))
  for (const patch of [{ from: 56 }, { key: '999' }, { score: 34 }])
    await expect(musicPreferences(client, [{ ...change, ...patch }], before)).rejects.toThrow()
  await musicPreferences(client, [{ key: '123', from: 12, score: 99 }], before)
  expect(posts).toEqual([])
  expect(before).not.toHaveBeenCalled()
})

it('maps drift or a failed readback to uncertain through the active session, never repeats writes', async () => {
  const after = [page(original), page([{ ...choice, CurrentScore: 75 }, { ...ratio, IsBlack: true }]),
    page([{ ...choice, CurrentScore: 75 }]), Error('timeout')]
  const { client, posts } = fixture(...after.flatMap(next => [page(original), next]))
  const manager = new SourceAccounts({
    entity: vi.fn(), dispatch: vi.fn(), describe: vi.fn(), artwork: vi.fn(), local: () => [], accept: vi.fn(),
    installed: s => s === 'QQ',
    provider: s => s !== 'QQ' ? undefined : {
      feeds: ['daily'], self: async () => ({ id: '7', name: 'Guest' }), feed: vi.fn(), musicPreferences
    },
    open: () => ({ client, finish: vi.fn(), dispose: vi.fn() })
  })
  try {
    await manager.handle({ ...request, revision: 0, op: 'login' })
    await manager.handle({ ...request, revision: 1, op: 'check' })
    expect((await manager.handle({ ...request, revision: 1, changes: [change] })).error).toBe('changed')
    for (const [i] of after.entries()) {
      expect((await manager.handle({ ...request, changes: [change] })).error).toBe('uncertain')
      expect(posts).toHaveLength(i + 1)
    }
  } finally {
    manager.dispose()
  }
})
