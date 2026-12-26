import { afterEach, expect, it, vi } from 'vitest'
import { resolverReady, resolverFailed } from '../../src/services/integrations/resolverBackoff'
import { musicdlLinks } from '../../src/services/integrations/musicdl'
import { javaLinks } from '../../src/services/integrations/javaResolvers'
import { remoteTrack } from '../../src/services/media/remote'

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('keeps a resolver failure local to its host and observes Retry-After', () => {
  vi.useFakeTimers()
  resolverFailed('busy', Object.assign(Error('HTTP 429'), { retryAt: Date.now() + 121000 }))
  resolverFailed('busy', Error('HTTP 502'))
  resolverFailed('slow', new DOMException('timeout', 'TimeoutError'))
  resolverFailed('unresolved', new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } }))
  for (const error of [
    Error('HTTP 401'),
    Error('HTTP 403'),
    Error('schema'),
    new DOMException('stop', 'AbortError')
  ])
    resolverFailed('other', error)
  expect(resolverReady('other')).toBe(true)
  vi.advanceTimersByTime(59999)
  expect(resolverReady('slow')).toBe(false)
  vi.advanceTimersByTime(1)
  expect(resolverReady('slow')).toBe(true)
  expect(resolverReady('busy')).toBe(false)
  vi.advanceTimersByTime(61000)
  expect(resolverReady('busy')).toBe(true)
  expect(resolverReady('unresolved')).toBe(false)
  vi.advanceTimersByTime(479000)
  expect(resolverReady('unresolved')).toBe(true)
})

it('retries only the healthy reader until timeout and DNS cooldowns expire', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  const signal = new AbortController().signal
  const hosts: string[] = []
  vi.stubGlobal('fetch', async (input: string) => {
    const host = new URL(input).hostname
    hosts.push(host)
    if (host === 'ncm.kangqiovo.com') throw new DOMException('timeout', 'TimeoutError')
    if (host === 'music.znnu.com') throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } })
    return Response.json({ status: 404 })
  })
  const read = async () => {
    hosts.length = 0
    const t = remoteTrack('NC', '44', 'Tone', 'Test', '', 60, false)[0]
    expect((await javaLinks(t, 128000, 'play', signal).next()).done).toBe(true)
    return [...hosts]
  }
  const all = ['dm.jfjt.cc', 'ncm.kangqiovo.com', 'music.znnu.com']
  expect(await read()).toEqual(all)
  expect(await read()).toEqual(all.slice(0, 1))
  vi.advanceTimersByTime(60000)
  expect(await read()).toEqual(all.slice(0, 2))
  vi.advanceTimersByTime(540000)
  expect(await read()).toEqual(all)
})

it('cools the single QQ backup even when its total deadline fires first', async () => {
  const t = remoteTrack('QQ', 'example', 'Tone', 'Test', '', 60, false)[0]
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout')
  timeout.mockReturnValueOnce(deadline.signal)
  const calls = vi.fn(async () => {
    deadline.abort(new DOMException('timeout', 'TimeoutError'))
    throw deadline.signal.reason
  })
  vi.stubGlobal('fetch', calls)
  for (let i = 0; i < 2; i++) {
    const links = musicdlLinks(t, 128000, 'play', new AbortController().signal, true)
    expect((await links.next()).done).toBe(true)
  }
  expect(calls).toHaveBeenCalledOnce()
  expect(resolverReady('api.xunhuisi.store')).toBe(false)
})

it('does not penalize a cancelled request even when fetch rejects with a network error', async () => {
  const t = remoteTrack('QQ', 'example', 'Tone', 'Test', '', 60, false)[0]
  const stop = new AbortController()
  const calls = vi.fn(async () => {
    stop.abort()
    throw new TypeError('request cancelled')
  })
  vi.stubGlobal('fetch', calls)
  await expect(javaLinks(t, 128000, 'play', stop.signal).next()).rejects.toMatchObject({
    name: 'AbortError'
  })
  expect(resolverReady('api.vkeys.cn')).toBe(true)
  expect(calls).toHaveBeenCalledOnce()
})
