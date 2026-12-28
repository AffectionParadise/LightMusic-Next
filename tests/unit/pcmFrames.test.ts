import { expect, it } from 'vitest'
import { readPcmFrames } from '../../src/main/playback/pcmFrames'

it.each([1, 2])('preserves short reads, odd byte offsets and channel order with %i channels', async channels => {
  const frames = 1024 * 1024 + 2
  const data = Buffer.alloc(frames * channels * 2 + 44)
  for (const i of [0, frames - 3, frames - 2, frames - 1]) {
    data.writeInt16LE((1024 * 1024 - i) % 32768, 44 + i * channels * 2)
    if (channels === 2) data.writeInt16LE(71, 46 + i * 4)
  }
  let calls = 0
  const result = await readPcmFrames(async (dest, offset, size, position) => {
    const take = ++calls === 1 ? 3 : size
    return { bytesRead: data.copy(dest, offset, position, position + take) }
  }, 44, frames, channels, new AbortController().signal)
  expect(calls).toBe(3)
  expect(result?.length).toBe(frames * 2)
  expect(Array.from(result!.slice(-6))).toEqual(channels === 1 ? [1, 1, 0, 0, -1, -1] : [1, 71, 0, 71, -1, 71])
})

it('rejects invalid byte ranges or channel counts before reading', async () => {
  const signal = new AbortController().signal
  for (const [from, frames, channels] of [[-1, 2, 2], [0, 1.5, 1], [0, 2, 3], [Number.MAX_SAFE_INTEGER, 2, 1]]) {
    expect(await readPcmFrames(async () => { throw Error('不应发起读取') }, from, frames, channels, signal)).toBeUndefined()
  }
})

it('does not publish a short or cancelled PCM block', async () => {
  const stop = new AbortController()
  expect(await readPcmFrames(async () => ({ bytesRead: 0 }), 44, 2, 1, stop.signal)).toBeUndefined()
  await expect(readPcmFrames(async (_bytes, _offset, size) => {
    stop.abort()
    return { bytesRead: size }
  }, 44, 2, 2, stop.signal)).rejects.toThrow()
})

it('bounds disk submissions for 480 seconds without duplicating the target array', async () => {
  const frames = 480 * 44100
  const buffers = new Set<ArrayBufferLike>()
  let reads = 0
  const result = await readPcmFrames(async (dest, offset, length, position) => {
    buffers.add(dest.buffer)
    expect(position).toBe(44 + offset)
    reads++
    return { bytesRead: length }
  }, 44, frames, 2, new AbortController().signal)
  expect(reads).toBeLessThanOrEqual(21)
  expect(buffers.size).toBe(1)
  expect(buffers.has(result!.buffer)).toBe(true)
})
