import { mkdtemp, readdir, rm, truncate, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { AudioCache, MiB, readAhead } from '../../src/main/playback/mediaBuffer'
import { defaults, type Local } from '../../src/shared/model'

const song: Local = { id: 'a', title: 'Song', artist: 'A', album: '', duration: 4, source: 'NC', format: 'NC', remote: { id: 42 } }
const prefs = { ...defaults, diskCache: false }
const content = Uint8Array.from({ length: 97 }, (_, i) => i)
function body(length = content.length, headers: Record<string, string> = {}) {
  return new Response(content, { headers: { 'Content-Length': String(length), ...headers } })
}

it('reuses only the same source, recording, quality and resolver policy without touching disk', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-replay-'))
  try {
    const cache = new AudioCache(dir)
    const key = cache.key(song, prefs, true)
    expect(key).toBeTruthy()
    expect(cache.key(song, prefs)).toBe('')
    expect(cache.key(song, { ...prefs, memoryReplay: false }, true)).toBe('')
    expect(cache.key(song, { ...prefs, diskCache: true }, true)).not.toBe(key)
    const r = body()
    const writer = await cache.begin(key, r, 'HQ', 'KW')
    expect(await cache.hit(key, null)).toBeUndefined()
    await new Response(readAhead(r.body!, MiB, writer)).arrayBuffer()
    expect(await readdir(dir)).toEqual([])
    for (const other of [
      cache.key({ ...song, id: 'b' }, prefs, true),
      cache.key({ ...song, source: 'KW' }, prefs, true),
      cache.key(song, { ...prefs, playQuality: 128000 }, true),
      cache.key(song, { ...prefs, javaResolvers: !prefs.javaResolvers }, true)
    ]) expect(await cache.hit(other, null)).toBeUndefined()
    const hit = await cache.hit(key, 'bytes=-8')
    expect(hit).toMatchObject({ label: 'HQ', via: 'KW' })
    expect(hit?.response.headers.get('Content-Range')).toBe('bytes 89-96/97')
    expect(new Uint8Array(await hit!.response.arrayBuffer())).toEqual(content.slice(-8))
    const stream = await cache.hit(key, null)
    const data = await stream!.response.body!.getReader().read()
    data.value![0] = 255
    expect(new Uint8Array(await (await cache.hit(key, null))!.response.arrayBuffer())).toEqual(content)
    expect(cache.clearMemory()).toBe(content.length)
    expect(await cache.hit(key, null)).toBeUndefined()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('drops partial, restricted, no-store, oversized and invalidated responses', async () => {
  const cache = new AudioCache('')
  const key = cache.key(song, prefs, true)
  for (const patch of [{ restricted: true }, { noDownload: true }, { video: true }, { format: 'M3U8' }, { path: 'local' }])
    expect(cache.key({ ...song, ...patch }, prefs, true)).toBe('')
  for (const r of [body(100, { 'Cache-Control': 'no-store' }), body(100, { 'Content-Range': 'bytes 3-99/100' }), body(65 * MiB)])
    expect(await cache.begin(key, r, '')).toBeUndefined()
  for (const state of ['cancel', 'short', 'overflow', 'clear', 'limit']) {
    const writer = await cache.begin(key, body(state === 'short' ? 100 : state === 'overflow' ? 50 : 97), 'HQ')
    expect(writer).toBeDefined()
    await writer!.write(content)
    if (state === 'clear') cache.clearMemory()
    if (state === 'limit') cache.setLimit(0)
    await writer!.finish(state !== 'cancel')
    expect(await cache.hit(key, null)).toBeUndefined()
  }
})

it('evicts by least recent replay, including pending writes in the limit', async () => {
  const cache = new AudioCache('')
  cache.setLimit(1)
  const bytes = Buffer.alloc(MiB / 2)
  const save = async (key: string) => {
    const writer = await cache.begin(key, body(bytes.length), 'SQ')
    await writer!.write(bytes)
    await writer!.finish(true)
  }
  await save('ram:a')
  await save('ram:b')
  await (await cache.hit('ram:a', null))?.response.body?.cancel()
  await save('ram:c')
  expect(await cache.hit('ram:b', null)).toBeUndefined()
  expect(cache.memoryBytes()).toBe(MiB)
  cache.setLimit(0)
  expect(cache.memoryBytes()).toBe(0)
})

it('can finish a replay entry while the decoder pauses, but never publishes a cancelled prefix', async () => {
  const cache = new AudioCache('')
  const key = cache.key(song, prefs, true)
  const chunks = [Buffer.alloc(2048, 1), Buffer.alloc(2048, 2), Buffer.alloc(2048, 3)]
  const full = Buffer.concat(chunks)
  const writer = await cache.begin(key, body(full.length), 'HQ')
  const input = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk)
      controller.close()
    }
  })
  const stream = readAhead(input, 128, writer)
  await expect(cache.mixInput(key, AbortSignal.timeout(3000))).resolves.toEqual({ bytes: full })
  expect(cache.memoryBytes()).toBe(full.length)
  cache.clearMemory()
  expect(Buffer.from(await new Response(stream).arrayBuffer())).toEqual(full)
  expect(await cache.hit(key, null)).toBeUndefined()

  const partial = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(chunks[0]) } })
  const next = await cache.begin(key, body(full.length), 'HQ')
  const reader = readAhead(partial, 128, next).getReader()
  await reader.read()
  await reader.cancel()
  expect(await cache.hit(key, null)).toBeUndefined()
})

it('uses a single large replay buffer for both ends of one song without widening the two-song limit', async () => {
  const cache = new AudioCache('')
  const key = cache.key(song, { ...prefs, playQuality: 999000 }, true)
  const signal = AbortSignal.timeout(3000)
  const bytes = 43536928
  const writer = await cache.begin(key, body(bytes), 'FLAC')
  const pending = cache.mixInput(key, signal, true)
  await writer!.write(writer!.memory!)
  await writer!.finish(true)
  const input = await pending
  expect(input && 'bytes' in input && input.bytes === writer!.memory).toBe(true)
  expect(await cache.mixInput(key, signal)).toBeUndefined()
  expect(cache.memoryBytes()).toBe(bytes)
  expect(cache.clearMemory()).toBe(bytes)
})

it('feeds a stalled decoder and the disk cache from one bounded mix input, cancelling both on a partial read', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-repeat-'))
  try {
    const cache = new AudioCache(dir)
    const chunks = [Buffer.alloc(4096, 1), Buffer.alloc(4096, 2), Buffer.alloc(4096, 3)]
    const data = Buffer.concat(chunks)
    for (const complete of [true, false]) {
      const key = cache.key({ ...song, id: String(complete) }, { ...prefs, diskCache: true })
      const writer = await cache.begin(key, body(data.length), 'FLAC')
      const input = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(chunks[0])
          if (!complete) return
          controller.enqueue(chunks[1])
          controller.enqueue(chunks[2])
          controller.close()
        }
      })
      const memory = Buffer.alloc(data.length)
      let offset = 0
      const finish = vi.fn(async (_ok: boolean) => {})
      const stream = readAhead(input, 16, writer, undefined, {
        memory, finish,
        async write(chunk) {
          memory.set(chunk, offset)
          offset += chunk.length
        }
      })
      if (complete) {
        // 磁盘缓存和分析完成前解码器不读取。
        await vi.waitFor(() => expect(finish).toHaveBeenCalledWith(true))
        expect(memory).toEqual(data)
        expect((await cache.completeFile(key, AbortSignal.timeout(3000)))?.size).toBe(data.length)
        expect(Buffer.from(await new Response(stream).arrayBuffer())).toEqual(data)
      } else {
        const reader = stream.getReader()
        await reader.read()
        await reader.cancel()
        expect(finish).toHaveBeenCalledWith(false)
        expect(await cache.hit(key, null)).toBeUndefined()
      }
      expect(finish).toHaveBeenCalledTimes(1)
    }
    expect(await readdir(dir)).toHaveLength(1)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

it('keeps the delivered quality on a short-lived fallback and retries on an explicit quality choice', async () => {
  const cache = new AudioCache('')
  const key = cache.key(song, { ...prefs, playQuality: 999000 }, true)
  const prime = async () => {
    const writer = await cache.begin(key, body(), 'MP3 · 192 kbps', undefined, true)
    await writer!.write(content)
    await writer!.finish(true)
  }
  await prime()
  const replay = await cache.hit(key, null)
  expect(replay?.label).toBe('MP3 · 192 kbps')
  await replay?.response.body?.cancel()
  expect(await cache.hit(key, null, false)).toBeUndefined()
  await prime()
  cache.forgetDowngrades()
  expect(await cache.hit(key, null)).toBeUndefined()
  await prime()
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 601000)
  try {
    expect(await cache.hit(key, null)).toBeUndefined()
  } finally {
    clock.mockRestore()
  }
})

it.each(['ram:', 'disk:'])('waits for fresh repeat analysis after %s fallback quality expires', async prefix => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-expired-'))
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
  const abort = new AbortController()
  try {
    const cache = new AudioCache(dir)
    const key = prefix + 'repeat'
    const first = await cache.begin(key, body(), 'MP3 · 128 kbps', undefined, true)
    await first!.write(content)
    await first!.finish(true)
    clock.mockReturnValue(601000)
    const pending = cache.mixInput(key, abort.signal, true)
    // 分析早于 Chromium 请求下一版本开始。
    await new Promise(resolve => setImmediate(resolve))
    expect(await cache.hit(key, null)).toBeUndefined()
    const fresh = await cache.begin(key, body(), 'MP3 · 320 kbps')
    await fresh!.write(content.slice().reverse())
    await fresh!.finish(true)
    const input = await pending
    if (prefix === 'ram:') expect(input).toEqual({ bytes: Buffer.from(content.slice().reverse()) })
    else expect(input).toEqual(await cache.completeFile(key, abort.signal))
    expect(cache.metrics().hits).toBe(0)
  } finally {
    abort.abort()
    clock.mockRestore()
    await rm(dir, { recursive: true, force: true })
  }
})

it.each(['truncate', 'rewrite'])('rejects a disk cache %s and resumes analysis on the replacement', async kind => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-invalid-'))
  const abort = new AbortController()
  try {
    const cache = new AudioCache(dir)
    const seed = async () => {
      const writer = await cache.begin('track', body(), 'MP3')
      await writer!.write(content)
      await writer!.finish(true)
      return (await cache.completeFile('track', abort.signal))!
    }
    const original = await seed()
    if (kind === 'truncate') await truncate(original.path, 5)
    else {
      await writeFile(original.path, content.slice().reverse())
      await utimes(original.path, 1000, 1000)
    }
    const analysis = cache.mixInput('track', abort.signal, true)
    expect(await cache.hit('track', 'bytes=0-')).toBeUndefined()
    const replacement = await seed()
    expect(replacement.path).not.toBe(original.path)
    expect(await analysis).toEqual(replacement)
    expect(cache.metrics().hits).toBe(0)
  } finally {
    abort.abort()
    await rm(dir, { recursive: true, force: true })
  }
})

it.each([false, true])('重放范围按本地文件的字节和响应头交付，磁盘模式为 %s', async (diskCache) => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-ranges-'))
  try {
    const cache = new AudioCache(dir)
    const key = cache.key(song, { ...prefs, diskCache }, true)
    const writer = await cache.begin(key, body(), 'HQ')
    await writer!.write(content)
    await writer!.finish(true)
    for (const range of ['bytes=-', 'bytes=-0', 'bytes=97-', 'bytes=4-2', 'bytes=0-1,7-8'])
      expect(await cache.hit(key, range)).toBeUndefined()
    for (const range of ['bytes=90-', 'bytes=-7', 'bytes=90-99']) {
      const hit = await cache.hit(key, range)
      expect(hit?.response.status).toBe(206)
      expect(hit?.response.headers.get('content-length')).toBe('7')
      expect(hit?.response.headers.get('content-range')).toBe('bytes 90-96/97')
      expect(new Uint8Array(await hit!.response.arrayBuffer())).toEqual(content.slice(90))
    }
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
})
