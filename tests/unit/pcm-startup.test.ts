import { afterEach, expect, it, vi } from 'vitest'
import { conversionPool, pcmStartup } from '../../src/renderer/src/audio/pcmStartup'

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

it('两台共享转码上限，排队中被替换的曲目不会再启动，解码失败也归还空位', async () => {
  const jobs = conversionPool()
  const slots = new Map<string, { resolve: (ok: boolean) => void; reject: (error: Error) => void }>()
  const convert = vi.fn((id: string) => new Promise<boolean>((resolve, reject) => {
    slots.set(id, { resolve, reject })
  }))
  const main = pcmStartup(convert, jobs)
  const next = pcmStartup(convert, jobs)
  const old = main.open('old', 1, false)
  const warm = next.open('warm', 1, false)
  const skipped = Array.from({ length: 30 }, (_, i) => {
    main.reset()
    return main.open('skip' + i, i + 2, false)
  })
  main.reset()
  const current = main.open('current', 32, false)
  await Promise.resolve()
  expect(convert).toHaveBeenCalledTimes(2)
  await Promise.all(skipped)
  expect(jobs.waiting.size).toBe(1)
  slots.get('old')!.reject(Error('decode'))
  await old
  await Promise.resolve()
  expect([...slots.keys()]).toEqual(['old', 'warm', 'current'])
  slots.get('current')!.resolve(true)
  slots.get('warm')!.resolve(true)
  expect(await current).toBe('light://pcm/current?session=32&read=1')
  expect(await warm).toBe('light://pcm/warm?session=1&read=1')
  expect(jobs.jobs.size).toBe(0)
})

it('接管备用台的转码文件后不重复转换，未发声时只重开一次', async () => {
  vi.useFakeTimers()
  const convert = vi.fn(async () => true)
  const pcm = pcmStartup(convert)
  pcm.reset(true)
  const retry = pcm.open('active', 2, false)
  await vi.advanceTimersByTimeAsync(120)
  expect(await retry).toBe('light://pcm/active?session=2&read=2')
  expect(await pcm.open('active', 2, false)).toBe('read-error')
  expect(convert).not.toHaveBeenCalled()
})
