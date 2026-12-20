import { afterEach, expect, it, vi } from 'vitest'
import { rowsFor } from '../../src/renderer/src/features/player/queueRows'
import type { State } from '../../src/shared/model'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function input(size: number) {
  return {
    queue: Array.from({ length: size }, (_, i) => ({ key: 'q' + i, id: i === 0 ? 'missing' : 'ok' })),
    tracks: { missing: { duration: 0, missing: true }, ok: { duration: 2, plays: 0 } },
    prefs: { showSongPlays: true }
  } as unknown as State
}

it('renders the first viewport before reading 100k tracks and resumes cancelled statistics safely', () => {
  const jobs = new Map<number, IdleRequestCallback>()
  let id = 0
  vi.stubGlobal('requestIdleCallback', (cb: IdleRequestCallback) => {
    jobs.set(++id, cb)
    return id
  })
  vi.stubGlobal('cancelIdleCallback', (n: number) => jobs.delete(n))
  function advance() {
    const [n, job] = [...jobs][0]
    jobs.delete(n)
    job({ timeRemaining: () => 1, didTimeout: false })
  }
  const state = input(100000)
  let reads = 0
  state.tracks = new Proxy(state.tracks, {
    get(target, key: string) {
      reads++
      return target[key]
    }
  })
  const rows = rowsFor(state)
  expect(reads).toBe(0)
  expect(rows.read()).toBeUndefined()
  expect(rows.byKey.get('q1')?.i).toBe(1)
  expect(reads).toBe(1)
  expect(rows.totals(['q0', 'q1'])).toEqual([2, 1])
  const notify = vi.fn()
  const off = rows.subscribe(notify)
  const another = rows.subscribe(notify.bind(null))
  expect(jobs.size).toBe(1)
  let clock = 1
  vi.spyOn(performance, 'now').mockImplementation(() => ++clock)
  advance()
  expect(reads).toBeLessThan(1000)
  off()
  expect(jobs.size).toBe(1)
  another()
  expect(jobs.size).toBe(0)
  expect(notify).not.toHaveBeenCalled()
  const done = rows.subscribe(notify)
  expect(rows.byKey.get('q99999')?.i).toBe(99999)
  for (let i = 0; jobs.size && i < 300; i++) advance()
  expect(notify).toHaveBeenCalledTimes(1)
  expect(rows.read()).toMatchObject({ dup: 99998, missing: ['q0'], hasPlays: true })
  expect(rowsFor(state)).toBe(rows)
  expect(rows.totals(rows.all)).toEqual([199998, 1])
  expect(rows.totals(rows.all.slice(4))).toEqual([199992, 0])
  expect(rows.totals(['q8', 'q0', 'q9'])).toEqual([4, 1])
  expect(rows.totals([])).toEqual([0, 0])
  expect(rows.read()!.seconds.length).toBeLessThan(1000)
  expect(rows.byKey.get('q99', 0)?.i).toBe(99)
  expect(rows.byKey.get('q99999', 99999)?.i).toBe(99999)
  for (const offset of [1, 127, 128, 129, 256, 99999]) {
    expect(rows.totals(rows.all.slice(offset))).toEqual([2 * (100000 - offset), 0])
  }
  expect(rows.byKey.has('deleted')).toBe(false)
  done()
})

it('updates small queues synchronously and invalidates statistics after edits or preference changes', () => {
  const state = input(3)
  const rows = rowsFor(state)
  expect(rows.read()?.hasPlays).toBe(true)
  state.prefs.showSongPlays = false
  expect(rowsFor(state).read()?.hasPlays).toBe(false)
  expect(rowsFor(state).all).toBe(rows.all)
  state.tracks = { ...state.tracks, ok: { ...state.tracks.ok, video: true, duration: 7 } }
  expect(rowsFor(state).read()?.hasPlays).toBe(true)
  state.queue = state.queue.slice(1)
  const edited = rowsFor(state)
  expect(edited.read()).toMatchObject({ dup: 1, missing: [] })
  expect(edited.totals(edited.all)).toEqual([14, 0])
  expect(rows.totals(rows.all)).toEqual([4, 1])
})
