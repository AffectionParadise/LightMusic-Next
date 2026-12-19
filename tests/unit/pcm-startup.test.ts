import { afterEach, expect, it, vi } from 'vitest'
import { pcmStartup } from '../../src/renderer/src/audio/pcmStartup'

afterEach(() => vi.useRealTimers())

it('shares conversion across repeated errors, output changes and a quick A/B/A switch', async () => {
  const pending = () => {
    let resolve!: (ok: boolean) => void
    const promise = new Promise<boolean>((done) => {
      resolve = done
    })
    return { promise, resolve }
  }
  const a = pending()
  const b = pending()
  const convert = vi.fn((id: string) => (id === 'A' ? a.promise : b.promise))
  const pcm = pcmStartup(convert)
  const abandoned = pcm.open('A', 1, false)
  expect(pcm.busy()).toBe(true)
  expect(await pcm.open('A', 1, false)).toBeUndefined()
  pcm.reset()
  const other = pcm.open('B', 2, false)
  pcm.reset()
  const active = pcm.open('A', 3, false)
  b.resolve(true)
  expect(await other).toBeUndefined()
  expect(pcm.busy()).toBe(true)
  a.resolve(true)
  expect(await abandoned).toBeUndefined()
  expect(await active).toBe('light://pcm/A?session=3&read=1')
  expect(convert.mock.calls).toEqual([['A'], ['B']])
  expect(pcm.reading()).toBe(true)
  expect(pcm.busy()).toBe(false)
})

it('reopens the generated file once, without restarting the decoder', async () => {
  vi.useFakeTimers()
  const convert = vi.fn(async () => true)
  const pcm = pcmStartup(convert)
  await pcm.open('A', 4, false)
  const retry = pcm.open('A', 4, false)
  expect(await pcm.open('A', 4, false)).toBeUndefined()
  await vi.advanceTimersByTimeAsync(119)
  expect(pcm.busy()).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(await retry).toBe('light://pcm/A?session=4&read=2')
  expect(await pcm.open('A', 4, false)).toBe('read-error')
  expect(convert).toHaveBeenCalledTimes(1)
})

it('discards pending reopens on disposal and never rewinds an already started PCM stream', async () => {
  vi.useFakeTimers()
  const pcm = pcmStartup(async () => true)
  await pcm.open('A', 4, false)
  const retry = pcm.open('A', 4, false)
  pcm.reset()
  await vi.advanceTimersByTimeAsync(200)
  expect(await retry).toBeUndefined()
  expect(pcm.reading()).toBe(false)
  expect(await pcm.open('B', 5, false)).toContain('read=1')
  expect(await pcm.open('B', 5, true)).toBe('read-error')
})

it('keeps conversion failures separate from errors opening the converted file', async () => {
  const pcm = pcmStartup(async () => {
    throw Error('conversion failed')
  })
  expect(await pcm.open('A', 1, false)).toBe('conversion-error')
  expect(pcm.busy() || pcm.reading()).toBe(false)
})
