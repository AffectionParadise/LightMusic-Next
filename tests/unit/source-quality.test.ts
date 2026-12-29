import { expect, it } from 'vitest'
import { inspectSourceQuality } from '../../src/core/sourceQuality'
import type { AudioLevel } from '../../src/shared/quality'

it('keeps only the delivered tiers and checks lower requests even after a high tier succeeds', async () => {
  const calls: AudioLevel[] = []
  const result = await inspectSourceQuality('NC', new AbortController().signal, async (level) => {
    calls.push(level)
    if (level === 'hires') return 'FLAC · Hi-Res'
    if (level === 999000 || level === 'atmosphere') throw Error('missing')
    return 'MP3 · ≈128 kbps'
  })
  expect(calls).toEqual(['master', 'atmosphere', 'hires', 999000, 320000, 128000])
  expect(result?.level).toBe('hires')
  expect(result?.verified.map((o) => [o.tier, o.level])).toEqual([
    ['hires', 'hires'],
    [128000, 128000]
  ])
})
it('remembers the request that actually delivered each rendition', async () => {
  const result = await inspectSourceQuality('KW', new AbortController().signal, async (level) =>
    level === 'hires' ? 'MP3 · ≈320 kbps' : 'MP3 · ≈128 kbps'
  )
  expect(result?.verified.map((o) => [o.tier, o.level])).toEqual([
    [320000, 'hires'],
    [128000, 128000]
  ])
})
it('does not turn an unknown format into the requested tier', async () => {
  const result = await inspectSourceQuality('LZ', new AbortController().signal, async () => 'M4A')
  expect(result?.verified).toEqual([])
  expect(result?.label).toBe('M4A')
})
it('checks the intermediate 192 kbps rendition on Soda', async () => {
  const result = await inspectSourceQuality('QS', new AbortController().signal, async (level) => {
    if (level === 192000) return 'AAC · ≈192 kbps'
    throw Error('unavailable')
  })
  expect(result?.verified.map((o) => o.tier)).toEqual([192000])
})
it('retains the stronger Soda rendition even if a lower request matches its nominal tier', async () => {
  for (const slower of [128000, 192000]) {
    const result = await inspectSourceQuality('QS', new AbortController().signal, async (level) => {
      if (level !== 128000 && level !== 192000) throw Error('missing')
      if (level === slower) await Promise.resolve()
      return level === 128000 ? 'M4A · ≈65 kbps' : 'M4A · ≈130 kbps'
    })
    expect(result?.verified).toEqual([{ tier: 128000, level: 192000, label: 'M4A · ≈130 kbps' }])
  }
})

it('stops probing when the source menu closes', async () => {
  const controller = new AbortController()
  let calls = 0
  const result = await inspectSourceQuality('QQ', controller.signal, async () => {
    calls++
    controller.abort()
    throw controller.signal.reason
  })
  expect(calls).toBe(1)
  expect(result).toBeUndefined()
})
