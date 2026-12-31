import { Readable } from 'node:stream'
import { it, expect } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { bufferBudget, MiB, AudioCache, filePlaybackBody, readAhead } from '../../src/main/playback/mediaBuffer'
import { backup, decode } from '../../src/core/legacy'
import { deflateSync } from 'node:zlib'
import { batchWindow } from '../../src/core/batches'
import { readBehavior } from '../../src/core/behavior'
import {
  needsReading,
  japaneseLine,
  reading,
  inferJapanese,
  parseReadings,
  allowHanReadings
} from '../../src/core/japanese'
import { useOverlapCue, transitionDuration, transitionGains } from '../../src/core/transition'
import { defaults } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

it('keeps five-second cues during queue confirmation without promoting short or late fades', () => {
  expect(useOverlapCue('crossfade', 5)).toBe(true)
  expect(useOverlapCue('crossfade', 5, 4.78, 4.98)).toBe(true)
  expect(useOverlapCue('crossfade', 8, 5.3, 5.4)).toBe(true)
  expect(useOverlapCue('crossfade', 4.99)).toBe(false)
  expect(useOverlapCue('crossfade', 5, 4.78, 4.81)).toBe(false)
  expect(useOverlapCue('crossfade', 6, 4.1, 5.5)).toBe(false)
  expect(useOverlapCue('crossfade', 5, 0, 5)).toBe(false)
  expect(useOverlapCue('gapless', 5)).toBe(false)
  expect(useOverlapCue('crossfade', transitionDuration('crossfade', 5, 16, 9, 1))).toBe(false)
})

it('uses the actual AutoMix overlap clock from two seconds up, including shortened fallback fades', () => {
  expect(useOverlapCue('automix', 0)).toBe(false)
  expect(useOverlapCue('automix', 0.2)).toBe(false)
  expect(useOverlapCue('automix', 5, 1.99, 5)).toBe(false)
  expect(useOverlapCue('automix', 2)).toBe(true)
  expect(useOverlapCue('automix', 5, 3.2, 4.1)).toBe(true)
  expect(useOverlapCue('automix', 4.99)).toBe(true)
  expect(useOverlapCue('automix', 7)).toBe(true)
})

it('maintains a constant gain or power across the chosen overlap', () => {
  for (let i = 0; i <= 32; i++) {
    const x = i / 32
    const [a, b] = transitionGains(x, true)
    const [c, d] = transitionGains(x, false)
    expect(a * a + b * b).toBeCloseTo(1, 10)
    expect(c + d).toBe(1)
  }
})
it('maps Java gapless, crossfade, buffering and page sizes and rejects nonsensical patches', () => {
  const p = { ...defaults }
  readBehavior(
    {
      playbackPreferences: { transition: 'CROSSFADE', fadeSeconds: 8 },
      mediaNetwork: { bufferMiB: 16, bufferSeconds: 6, diskCache: true },
      behavior: { pageSize: 15, comments: 40 }
    },
    p
  )
  update(p, {
    transition: 'bad',
    crossfadeSeconds: 13,
    bufferMiB: 0,
    bufferSeconds: 31,
    diskCache: 3,
    pageSize: 51,
    commentPageSize: 9
  })
  expect(p).toMatchObject({
    transition: 'crossfade',
    crossfadeSeconds: 8,
    bufferMiB: 16,
    bufferSeconds: 6,
    diskCache: true,
    pageSize: 15,
    commentPageSize: 40
  })
  readBehavior({ playbackPreferences: { transition: 'GAPLESS' } }, p)
  expect(p.transition).toBe('gapless')
  expect(transitionDuration('gapless', 12, 20, 30, 1)).toBe(0)
  expect(transitionDuration('crossfade', 12, 20, 4, 2)).toBe(1)
  expect(transitionDuration('crossfade', 5, 80, 100, 2)).toBe(5)
})
it('preserves portable playback, paging and buffering settings through a packed Java configuration', () => {
  const source = {
    ...defaults,
    proxy: 'http://localhost:8888',
    transition: 'crossfade',
    crossfadeSeconds: 8,
    fadeStop: true,
    pageSize: 25,
    commentPageSize: 15,
    bufferMiB: 11,
    bufferSeconds: 7,
    diskCache: true
  }
  const payload = backup([], {}, {}, [], source)
  expect(payload).not.toContain('localhost')
  const restored = decode(deflateSync(payload), true)
  expect(restored.prefs).toMatchObject({
    transition: 'crossfade',
    crossfadeSeconds: 8,
    fadeStop: true,
    pageSize: 25,
    commentPageSize: 15,
    bufferMiB: 11,
    bufferSeconds: 7,
    diskCache: true
  })
})
it('does not manufacture Japanese readings for Chinese, foreign scripts or a supplied reading', () => {
  const line = { time: 0, words: [], text: '雨の夜' }
  expect(needsReading(line)).toBe(true)
  expect(needsReading({ ...line, roman: 'supplied' })).toBe(false)
  for (const text of [
    '今天是晴天',
    '안녕하세요',
    'Living in Tokyo',
    '我爱你・東京',
    '歌詞 — 原文',
    'ー',
    '한국어カナ',
    '123'
  ])
    expect(japaneseLine(text)).toBe(false)
  for (const text of ['ﾊﾛｰ', 'こんにちは', '君の名は']) expect(japaneseLine(text)).toBe(true)
  expect(reading('きみの声 ／ 你的声音', (s) => s)).toBe('きみの声')
})
it('infers Japanese from distinct original lines while isolating other languages and subtitles', () => {
  const lines = (...texts: string[]) => texts.map((text) => ({ text, time: 0, words: [] }))
  const jp = lines('夜空を見上げて', '真夏', '東京', 'ひとり歩いた', '你是我的光')
  expect(inferJapanese(jp)).toBe(true)
  expect(jp.map((l) => needsReading(l, true))).toEqual([true, true, true, true, false])
  expect(inferJapanese(lines('明月', '千里', '故乡', '我想你', '君の名は', '君の名は'))).toBe(false)
  expect(
    inferJapanese(
      lines('春天', '海岸', '月光', '晚风').map((l) => ({ ...l, sub: '横浜へ行こう', roman: 'kana' }))
    )
  ).toBe(false)
  expect(inferJapanese(lines('我愛你', '你說的話', '愛情', '最好的時光', '好想你'))).toBe(false)
  expect(inferJapanese(lines('東京', '君の名は', 'ありがとう'))).toBe(true)
  expect(allowHanReadings(lines('星空', '明日'), 'japanese')).toBe(true)
  expect(allowHanReadings(jp, 'provided')).toBe(false)
  expect(needsReading({ ...jp[0], roman: 'existing', backing: [jp[1]] }, true)).toBe(true)
  expect(reading('明日 ／ 我爱你', (s) => s, true)).toBe('明日')
  expect(japaneseLine('作詞：松本隆', true)).toBe(false)
})
it('validates literal reading rules and rejects malformed or excessive entries', () => {
  expect(parseReadings('東京 = toukyou\n明日 = asu')?.get('明日')).toBe('asu')
  expect(parseReadings('東京=')).toBeUndefined()
  expect(parseReadings('bad=hello')).toBeUndefined()
  expect(parseReadings('東京=あ')).toBeUndefined()
  expect(parseReadings('東京=x'.repeat(1025))).toBeUndefined()
})
it('keeps duplicate positions and all entries as pages are revealed in smaller batches', () => {
  const tracks = Array.from({ length: 53 }, (_, i) => i % 12)
  let batches = 1
  const portions = []
  for (;;) {
    const b = batchWindow(15, batches, tracks.length)
    portions.push(...tracks.slice(portions.length, b.limit))
    if (!b.pending) break
    batches = b.next
  }
  expect(portions).toEqual(tracks)
})
it('bounds read ahead by the tighter budget and makes the first chunk available immediately', async () => {
  expect(bufferBudget({ bufferMiB: 4, bufferSeconds: 5 }, 8 * MiB, 20)).toBe(2 * MiB)
  expect(bufferBudget({ bufferMiB: 1, bufferSeconds: 30 }, 8 * MiB, 20)).toBe(MiB)
  expect(bufferBudget({ bufferMiB: 4, bufferSeconds: 2 }, 0, 0, 128000)).toBe(32000)
  expect(bufferBudget({ bufferMiB: 4, bufferSeconds: 0 }, 8 * MiB, 20)).toBe(4 * MiB)
  for (const size of [1, 3]) {
    let pulls = 0,
      stopped = false
    const body = new ReadableStream<Uint8Array>(
      {
        pull(controller) {
          pulls++
          controller.enqueue(new Uint8Array(65536))
        },
        cancel() {
          stopped = true
        }
      },
      { highWaterMark: 0 }
    )
    const stream = readAhead(body, bufferBudget({ bufferMiB: size, bufferSeconds: 0 }, 0, 0))
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(pulls).toBe(16 * size)
    const reader = stream.getReader()
    await reader.read()
    await reader.cancel()
    expect(stopped).toBe(true)
  }
})
it('streams a loopback HTTP response, replays accurate ranges, drops partial cache entries and clears files', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightmusic-cache-'))
  const cache = new AudioCache(dir)
  const payload = Buffer.alloc(2 * MiB)
  for (let i = 0; i < payload.length; i++) payload[i] = i % 251
  const server = createServer((_req, res) => {
    res.writeHead(206, {
      'Content-Length': payload.length,
      'Content-Type': 'audio/mpeg',
      'Content-Range': 'bytes 0-' + (payload.length - 1) + '/' + payload.length
    })
    res.end(payload)
  })
  try {
    // 系统临时端口可能在 Fetch 禁用列表中。仅在此特定故障下绑定新的回环端口。
    async function open(attempt = 0): Promise<Response> {
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const address = server.address()
      if (!address || typeof address === 'string') throw Error()
      try {
        return await fetch('http://127.0.0.1:' + address.port)
      } catch (e) {
        if (
          attempt >= 3 ||
          !(e instanceof Error) ||
          !(e.cause instanceof Error) ||
          e.cause.message !== 'bad port'
        )
          throw e
        await new Promise<void>((done) => server.close(() => done()))
        return open(attempt + 1)
      }
    }
    const response = await open()
    const url = response.url
    const writer = await cache.begin('sample', response, 'HQ')
    const output = await new Response(readAhead(response.body!, MiB, writer)).arrayBuffer()
    expect(Buffer.from(output).equals(payload)).toBe(true)
    const replay = await cache.hit('sample', 'bytes=1100-2300')
    expect(replay?.response.status).toBe(206)
    expect(Buffer.from(await replay!.response.arrayBuffer()).equals(payload.subarray(1100, 2301))).toBe(
      true
    )
    const abort = await fetch(url)
    const partial = await cache.begin('incomplete', abort, 'HQ')
    const reader = readAhead(abort.body!, 1024, partial).getReader()
    await reader.read()
    await reader.cancel()
    expect(await cache.hit('incomplete', null)).toBeUndefined()
    expect(cache.clear()).toBe(payload.length)
    expect(await readdir(dir)).toEqual([])
  } finally {
    server.close()
    server.closeAllConnections()
    await rm(dir, { recursive: true, force: true })
  }
})

it('本地与磁盘回放按需拉取，停止读取后不继续预取整份音频', async () => {
  let produced = 0
  const source = new Readable({
    highWaterMark: 65536,
    read() {
      if (produced === 64) return this.push(null)
      this.push(Buffer.alloc(65536, ++produced))
    }
  })
  const reader = filePlaybackBody(source).getReader()
  expect((await reader.read()).value?.[0]).toBe(1)
  await new Promise<void>(resolve => setImmediate(resolve))
  expect(produced).toBeLessThanOrEqual(2)
  expect((await reader.read()).value?.[0]).toBe(2)
  await reader.cancel()
  expect(source.destroyed).toBe(true)
})
