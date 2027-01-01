import { it, expect, vi, afterEach } from 'vitest'
import { mkdtemp, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { IncomingMessage } from 'node:http'
import { PassThrough, Readable } from 'node:stream'
import * as lx from '../../src/services/integrations/lx'
import { podcastFailure, podcastFeed, Podcasts } from '../../src/services/catalogue/podcast'

afterEach(() => vi.restoreAllMocks())

it('播客清理按原配置迁移，预览拒绝或中断时不写回，延长期限无需重复确认', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-retention-config-'))
  try {
    const file = join(dir, 'podcast-retention')
    await writeFile(file, '7d-trash')
    const service = new Podcasts(dir)
    await service.init()
    const approve = vi.fn(async () => false)
    const save = (id: string) => service.run('cleanup', id, vi.fn(), vi.fn(), approve)
    expect(service.view().retentionDays).toBe(7)
    await save('30d-trash')
    expect(approve).not.toHaveBeenCalled()
    await save('14d-trash')
    expect(approve).toHaveBeenCalledOnce()
    expect(await readFile(file, 'utf8')).toBe('30d-trash')
    approve.mockResolvedValueOnce(true)
    await save('14d-trash')
    const reopened = new Podcasts(dir)
    await reopened.init()
    expect(reopened.view().retentionDays).toBe(14)
    await save('invalid')
    expect(service.view().retentionDays).toBe(14)
    await save('no')
    expect(await readFile(file, 'utf8')).toBe('off')
    expect(service.view().cleanup).toBe(false)
    approve.mockImplementationOnce(async () => { service.cancel(); return true })
    await expect(save('yes')).rejects.toThrow()
    expect(await readFile(file, 'utf8')).toBe('off')
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
const rss = '<rss><channel><title>Radio</title><item><guid>id1</guid><title>Episode</title><enclosure type="audio/mpeg" url="https://cdn.example.org/audio?signature=private"/></item></channel></rss>'
function response(body: string, type: string, length = body.length) {
  return Object.assign(Readable.from([Buffer.from(body)]), {
    headers: { 'content-type': type, 'content-length': String(length) },
    statusCode: 200,
    complete: true
  }) as unknown as IncomingMessage
}
const render = () => {}
const source = 'https://radio.example.org/feed'
const ignore = async () => {}

it('uses the current proxy for feeds, media and redirects, including clearing the setting', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    let proxy = 'http://127.0.0.1:3128'
    const service = new Podcasts(root, () => ({ mediaTimeout: 15, proxy }))
    const redirect = () => Object.assign(response('', 'text/plain'), {
      statusCode: 302, headers: { location: 'https://other.example.org/content' }
    })
    const request = vi.spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(redirect())
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(redirect())
      .mockResolvedValueOnce(response('audio', 'audio/mpeg'))
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
    await service.run('add', source, render, ignore)
    const first = proxy
    proxy = 'https://proxy.example.org'
    await service.run('get', service.view().episodes[0].id, render, ignore)
    const second = proxy
    proxy = ''
    await service.run('open', service.view().selected, render, ignore)
    expect(request.mock.calls.map(call => call[2])).toEqual([first, first, second, second, ''])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('reads the first 300 complete episodes of a large feed but rejects a cut-off entry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const start =
      '<rss><channel><title>Long show</title>' +
      Array.from(
        { length: 299 },
        (_, i) => '<item><enclosure url="https://radio.example.org/' + i + '.mp3"/></item>'
      ).join('')
    const last =
      '<item><title><![CDATA[</item>]]></title><enclosure url="https://radio.example.org/last.mp3"/>'
    const large = (prefix: string) =>
      Object.assign(Readable.from([Buffer.from(prefix), Buffer.alloc(4 * 1024 ** 2, 'x')]), {
        statusCode: 200,
        headers: {},
        complete: false
      }) as unknown as IncomingMessage
    vi.spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(large(start + last + '</item>'))
      .mockResolvedValueOnce(large(start + last))
      .mockResolvedValueOnce(Object.assign(response(rss, 'application/rss+xml'), { complete: false }))
    const service = new Podcasts(root)
    await service.run('add', source, render, ignore)
    const before = service.view()
    expect(before.episodes).toHaveLength(300)
    await expect(service.run('open', before.selected, render, ignore)).rejects.toThrow('Large feed')
    await expect(service.run('open', before.selected, render, ignore)).rejects.toThrow('Incomplete feed')
    expect(service.view()).toEqual(before)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('removes only a newly downloaded episode on scan failure and accepts a clean retry', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const request = vi
      .spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(response('bad', 'audio/mpeg'))
      .mockResolvedValueOnce(response('good', 'audio/mpeg'))
    const service = new Podcasts(root)
    await service.run('add', source, render, ignore)
    const { id } = service.view().episodes[0]
    const reject = async () => {
      throw Error('Invalid episode')
    }
    await expect(service.run('get', id, render, reject)).rejects.toThrow('Invalid episode')
    expect(await readdir(join(root, 'podcasts'))).toEqual([])
    await service.run('get', id, render, ignore)
    await expect(service.run('get', id, render, reject)).rejects.toThrow('Invalid episode')
    expect(await readFile(join(root, 'podcasts', id + '.mp3'), 'utf8')).toBe('good')
    expect(request).toHaveBeenCalledTimes(3)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('rolls back cancellation during scanning but preserves files replaced outside the app', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    vi.spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(response('first', 'audio/mpeg'))
      .mockResolvedValueOnce(response('second', 'audio/mpeg'))
    const service = new Podcasts(root)
    await service.run('add', source, render, ignore)
    const { id } = service.view().episodes[0]
    const cancelScan = async (_file: string, _title: string, _artist: string, signal: AbortSignal) => {
      service.cancel()
      signal.throwIfAborted()
    }
    await expect(service.run('get', id, render, cancelScan)).rejects.toMatchObject({ name: 'AbortError' })
    expect(await readdir(join(root, 'podcasts'))).toEqual([])
    await expect(
      service.run('get', id, render, async (file) => {
        await unlink(file)
        await writeFile(file, 'edited', { flag: 'wx' })
        throw Error('File changed')
      })
    ).rejects.toThrow('File changed')
    expect(await readFile(join(root, 'podcasts', id + '.mp3'), 'utf8')).toBe('edited')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('distinguishes a stalled stream from cancellation and retries without duplicate requests', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const unfinished = () => {
      const body = Object.assign(new PassThrough(), {
        statusCode: 200,
        headers: { 'content-type': 'audio/mpeg' },
        complete: false
      })
      body.write('partial')
      return body as unknown as IncomingMessage
    }
    const service = new Podcasts(root, () => ({ mediaTimeout: 0.1, proxy: '' }))
    const request = vi
      .spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(unfinished())
      .mockImplementationOnce(async () => {
        const second = unfinished()
        second.once('data', () => service.cancel())
        return second
      })
      .mockResolvedValueOnce(response('good', 'audio/mpeg'))
    const add = vi.fn(ignore)
    await service.run('add', source, render, add)
    const { id } = service.view().episodes[0]
    await expect(service.run('get', id, render, add)).rejects.toMatchObject({ name: 'TimeoutError' })
    expect(service.view()).toMatchObject({ busy: false, failed: id })
    expect(await readdir(join(root, 'podcasts'))).toEqual([])
    const pending = service.run('get', id, render, add)
    expect(service.view()).toMatchObject({ busy: true, downloading: id })
    await service.run('get', id, render, add)
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(service.view().failed).toBeUndefined()
    expect(await readdir(join(root, 'podcasts'))).toEqual([])
    expect(add).not.toHaveBeenCalled()
    await service.run('get', id, render, add)
    expect(add).toHaveBeenCalledOnce()
    expect(request).toHaveBeenCalledTimes(4)
    expect(await readdir(join(root, 'podcasts'))).toEqual([id + '.mp3'])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
it('renders Atom HTML titles as plain text and leaves literal text titles alone', () => {
  const feed = podcastFeed(
    '<feed xmlns="http://www.w3.org/2005/Atom"><title type="html">Radio &amp;amp; music</title>' +
    '<entry><title type="html"><![CDATA[Ep. 8 &#8211; <b>Birds</b><br/>and &#8220;trees&#8221;<script>ignored</script>]]></title>' +
    '<link rel="enclosure" href="/a.mp3"/></entry>' +
    '<entry><title type="text"><![CDATA[The literal &#8211;]]></title>' +
    '<link rel="enclosure" href="/b.mp3"/></entry></feed>',
    'https://radio.example.org/feed/atom/'
  )
  expect(feed.title).toBe('Radio & music')
  expect(Array.from(feed.episodes.values(), e => e.title)).toEqual(['Ep. 8 – Birds and “trees”','The literal &#8211;'])
})

it('reports an expired request separately from explicit cancellation without echoing URLs', async () => {
  const controller = new AbortController()
  vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal)
  vi.spyOn(lx, 'publicGet').mockImplementationOnce(async () => {
    controller.abort(new DOMException('private URL', 'TimeoutError'))
    throw Object.assign(new Error('wrapped request'), { name: 'AbortError' })
  })
  const service = new Podcasts(tmpdir())
  const error = await service.run('add', 'https://radio.example.org/feed', () => {}, async () => {}).catch(e => e)
  expect(podcastFailure('add', error, false)).toBe('订阅源请求超时，请稍后重试')
  expect(service.view().busy).toBe(false)
  const timeout = Object.assign(new Error('private URL'), { code: 'ETIMEDOUT' })
  expect(podcastFailure('get', timeout, true)).toMatch(/^Episode download timed out/)
  expect(podcastFailure('get', timeout, true)).not.toContain('private')
  expect(podcastFailure('open', new DOMException('cancel', 'AbortError'), false)).toBe('')
})

it('shows audio format and valid durations without exposing media addresses', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const items = ['255', '02:35', '1:02:03', '12:69', '0', '-30', ''].map((value, i) =>
      '<item><itunes:duration>' + value + '</itunes:duration><enclosure url="https://cdn.example.org/' + i + '.mp3"/></item>'
    )
    items.push('<item><media:content url="https://cdn.example.org/sample.ogg" duration="180"/></item>')
    const xml = '<rss><channel><title>Test</title>' + items.join('') + '</channel></rss>'
    vi.spyOn(lx, 'publicGet').mockResolvedValueOnce(response(xml, 'application/rss+xml'))
    const service = new Podcasts(root)
    await service.run('add', 'https://site.example.org/feed', () => {}, async () => {})
    const { episodes } = service.view()
    expect(episodes.map(item => item.duration)).toEqual([255, 155, 3723, undefined, undefined, undefined, undefined, 180])
    expect(episodes[0].format).toBe('MP3')
    expect(episodes.at(-1)?.format).toBe('OGG')
    expect(JSON.stringify(episodes)).not.toContain('cdn.example.org')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})

it('persists public subscriptions only and protects episodes on failure, retry and unsubscribe', async () => {
  const root = await mkdtemp(join(tmpdir(), 'podcast-'))
  try {
    const request = vi.spyOn(lx, 'publicGet')
      .mockResolvedValueOnce(response(rss, 'application/rss+xml'))
      .mockResolvedValueOnce(response('short', 'audio/mpeg', 500))
      .mockResolvedValueOnce(response('audio', 'audio/mpeg'))
    const service = new Podcasts(root)
    const render = () => {}
    const add = vi.fn(async (_path: string, _name: string, _artist: string, _signal: AbortSignal, _sha256?: string) => {})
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
    expect(add.mock.calls[0].slice(1)).toEqual(['Episode', 'Radio', expect.any(AbortSignal), expect.stringMatching(/^[a-f0-9]{64}$/)])
    expect(add.mock.calls[1][4]).toBeUndefined()
    await service.run('remove', feeds[0].id, render, add)
    expect(service.view().feeds).toHaveLength(0)
    expect(await readFile(add.mock.calls[0][0], 'utf8')).toBe('audio')
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
