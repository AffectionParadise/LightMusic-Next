import { mkdtempSync, rmSync, writeFileSync, truncateSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import { moviePcm } from '../../src/main/playback/movieAudio'
import * as runtime from '../../src/main/playback/mediaRuntime'

const cache = mkdtempSync(join(tmpdir(), 'lm-movie-pcm-'))
const source = join(cache, '测试.WAV')
const rate = 48000
function wave() {
  const bytes = Buffer.alloc(44 + (rate + 3) * 4)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(2, 22)
  bytes.writeUInt32LE(rate, 24)
  bytes.writeUInt32LE(rate * 4, 28)
  bytes.writeUInt16LE(4, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  for (let i = 44; i < bytes.length; i += 4) bytes.writeUInt32LE(i, i)
  return bytes
}
function extra(bytes: Buffer, id: string, at: number) {
  const chunk = Buffer.alloc(12)
  chunk.write(id)
  chunk.writeUInt32LE(4, 4)
  const out = Buffer.concat([bytes.subarray(0, at), chunk, bytes.subarray(at)])
  out.writeUInt32LE(out.length - 8, 4)
  return out
}
async function read(bytes: Buffer, start = 1.6 / rate) {
  writeFileSync(source, bytes)
  const chunks = []
  for await (const chunk of moviePcm(source, start, resolve('resources'), cache, new AbortController().signal))
    chunks.push(chunk)
  return Buffer.concat(chunks)
}
afterEach(() => { vi.restoreAllMocks() })
afterAll(() => rmSync(cache, { recursive: true, force: true, maxRetries: 3 }))

it('标准双声道文件按最近帧起读，跨块保留最后一帧并允许越过末尾', async () => {
  const fallback = vi.spyOn(runtime, 'mediaRuntime')
  const bytes = wave()
  expect((await read(bytes)).equals(bytes.subarray(44 + 8))).toBe(true)
  expect(await read(bytes, 2)).toHaveLength(0)
  expect(fallback).not.toHaveBeenCalled()
})

it('压缩、额外块、多数据块、错位及尺寸或采样参数不符均交还解码器', async () => {
  vi.spyOn(runtime, 'mediaRuntime').mockImplementation(() => { throw Error('交还解码器') })
  const bytes = wave()
  const variants = [extra(bytes, 'JUNK', 36), extra(bytes, 'data', bytes.length), bytes.subarray(0, -1)]
  for (const offset of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const copy = Buffer.from(bytes)
    copy[offset] ^= 128
    variants.push(copy)
  }
  for (const data of variants) await expect(read(data)).rejects.toThrow('交还解码器')
})

it('分块间取消或文件截断均禁止继续发布数据', async () => {
  for (const cancel of [true, false]) {
    const stop = new AbortController()
    writeFileSync(source, wave())
    const stream = moviePcm(source, 0, resolve('resources'), cache, stop.signal)
    expect((await stream.next()).value).toHaveLength(rate * 4)
    if (cancel) stop.abort()
    else truncateSync(source, 44 + rate * 4)
    await expect(stream.next()).rejects.toThrow()
  }
})

it.runIf(process.platform === 'win32')('同一组 PCM 的标准布局与带附加块的 GStreamer 结果逐字节一致', async () => {
  const bytes = wave()
  const direct = await read(bytes)
  const decoded = await read(extra(bytes, 'JUNK', 36))
  expect(direct.equals(decoded)).toBe(true)
})
