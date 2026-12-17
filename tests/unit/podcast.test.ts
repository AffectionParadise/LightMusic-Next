import { it, expect, vi, afterEach } from 'vitest'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage } from 'node:http'
import { Readable } from 'node:stream'
import * as lx from '../../src/services/integrations/lx'
import { Podcasts } from '../../src/services/catalogue/podcast'

afterEach(() => vi.restoreAllMocks())
const rss = '<rss><channel><title>Radio</title><item><guid>id1</guid><title>Episode</title><enclosure type="audio/mpeg" url="https://cdn.example.org/audio?signature=private"/></item></channel></rss>'
function response(body: string, type: string, length = body.length) {
  return Object.assign(Readable.from([Buffer.from(body)]), {
    headers: { 'content-type': type, 'content-length': String(length) },
    statusCode: 200,
    complete: true
  }) as unknown as IncomingMessage
}
it('persists public subscriptions only and protects episodes on failure, retry and unsubscribe', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const request = vi.spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(response('short', 'audio/mpeg', 500))
      .mockResolvedValueOnce(response('audio', 'audio/mpeg'))
    const service = new Podcasts(root)
    const render = () => {}
    const add = vi.fn(async (_path: string, _name: string, _artist: string) => {})
    await service.run('add', 'https://site.example.org/feed', render, add)
    const { feeds, episodes } = service.view()
    expect(episodes).toHaveLength(1)
    expect(JSON.stringify(service.view())).not.toContain('signature')
    expect(await readFile(join(root, 'subscriptions.json'), 'utf8')).not.toContain('private')
    const second = new Podcasts(root)
    await second.init()
    expect(second.view().feeds).toEqual(feeds)
    const id = episodes[0].id
    await expect(service.run('get', id, render, add)).rejects.toThrow()
    expect(await readdir(join(root, 'podcasts'))).toEqual([])
    expect(add).not.toHaveBeenCalled()
    await service.run('get', id, render, add)
    await service.run('get', id, render, add)
    expect(request).toHaveBeenCalledTimes(3)
    expect(add.mock.calls[0].slice(1)).toEqual(['Episode', 'Radio'])
    await service.run('remove', feeds[0].id, render, add)
    expect(service.view().feeds).toHaveLength(0)
    expect(await readFile(add.mock.calls[0][0], 'utf8')).toBe('audio')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
