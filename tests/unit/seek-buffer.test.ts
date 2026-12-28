import { expect, it, vi } from 'vitest'
import { bufferedAhead, seekBuffer } from '../../src/renderer/src/audio/seekBuffer'

const ranges = (...pairs: [number, number][]): TimeRanges => ({
  length: pairs.length,
  start: (i) => pairs[i][0],
  end: (i) => pairs[i][1]
})

it('counts only the playable data up to the first gap', () => {
  const buffered = ranges([0, 3], [17.5, 22])
  expect(bufferedAhead(buffered, 0)).toBe(3)
  expect(bufferedAhead(buffered, 3)).toBe(0)
  expect(bufferedAhead(buffered, 15)).toBe(0)
  expect(bufferedAhead(buffered, 17.5)).toBe(4.5)
  expect(bufferedAhead(buffered, 22)).toBe(0)
})

it('replaces the source on handoff and clears a reused decoder before its next event', () => {
  const element = (end: number) => Object.assign(new EventTarget(), {
    buffered: ranges([0, end]), currentTime: 1, readyState: 3, networkState: 2, NETWORK_LOADING: 2
  })
  const first = element(3)
  const next = element(7)
  const changed = vi.fn()
  const off = seekBuffer.subscribe(changed)
  try {
    seekBuffer.bind(1, first as HTMLMediaElement)
    first.buffered = ranges([0, 3])
    first.dispatchEvent(new Event('progress'))
    expect(changed).toHaveBeenCalledTimes(1)
    seekBuffer.bind(2, next as HTMLMediaElement)
    first.readyState = 0
    first.dispatchEvent(new Event('emptied'))
    expect(seekBuffer.read()?.session).toBe(2)
    expect(seekBuffer.read()?.ranges.end(0)).toBe(7)
    next.buffered = ranges([0, 8], [10, 12])
    expect(seekBuffer.sample(next as HTMLMediaElement)).toBe(7)
    expect(seekBuffer.read()?.ranges.length).toBe(2)
    next.readyState = 0
    seekBuffer.bind(3, next as HTMLMediaElement)
    expect(seekBuffer.read()).toBeUndefined()
    expect(changed).toHaveBeenCalledTimes(4)
  } finally {
    off()
    seekBuffer.bind(-1)
  }
})
