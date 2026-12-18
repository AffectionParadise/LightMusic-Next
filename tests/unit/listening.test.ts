import { expect, it } from 'vitest'
import { ListeningLog } from '../../src/core/listening'
import { libraryPage, javaPage } from '../../src/core/libraryPage'
import type { Track } from '../../src/shared/model'

const track: Track = { id: '1', title: '星光', artist: '青山', album: '', duration: 300, format: 'WAV' }
const time = new Date(2026, 0, 3, 12).getTime()
function play(log: ListeningLog, at: number, ms: number, song = track) {
  log.start(1, song, true)
  log.tick(1, 0, 1, at)
  log.tick(1, ms / 1000, 1, at + ms)
}
it('does not invent durations for legacy histories, disabled history, videos or stale sessions', () => {
  const log = new ListeningLog()
  log.load(undefined)
  log.tick(1, 0, 1, time)
  log.tick(1, 1, 1, time + 1000)
  for (const [enabled, video] of [
    [false, false],
    [true, true]
  ]) {
    log.start(1, { ...track, video }, enabled)
    log.tick(1, 0, 1, time)
    log.tick(1, 1, 1, time + 1000)
  }
  log.start(2, track, true)
  log.tick(1, 0, 1, time)
  log.tick(1, 1, 1, time + 1000)
  expect(log.report(2026)).toMatchObject({ ms: 0, days: 0, streak: 0, tracks: [], artists: [] })
})
it('measures played time at variable speed and excludes jumps, stalls, sleep and paused time', () => {
  const log = new ListeningLog()
  log.start(3, track, true)
  log.tick(3, 0, 2, time)
  log.tick(3, 2, 2, time + 1000)
  log.tick(3, 200, 2, time + 1500)
  log.tick(3, 200, 2, time + 2500)
  log.tick(3, 12, 1, time + 2800)
  log.tick(3, 13, 1, time + 10000)
  log.resetClock()
  log.tick(3, 13, 0.5, time + 11000)
  log.tick(3, 13.5, 0.5, time + 12000)
  expect(log.report(2026).ms).toBe(2000)
})
it('splits local New Year and daypart boundaries, including leap days', () => {
  const log = new ListeningLog()
  play(log, new Date(2026, 0, 1).getTime() - 250, 1000)
  play(log, new Date(2026, 0, 1, 6).getTime() - 100, 300)
  expect(log.report(2025).periods).toEqual([0, 0, 0, 250])
  expect(log.report(2026).periods).toEqual([850, 200, 0, 0])
  expect(log.report(2026).buckets[0].ms).toBe(1050)
  for (const day of [28, 29, 30, 32]) play(log, new Date(2024, 1, day, 12).getTime(), 1000)
  expect(log.report(2024)).toMatchObject({ days: 4, streak: 3 })
})
it('ranks distinct track IDs and credited artists independently of play counts and overall duration', () => {
  const log = new ListeningLog()
  play(log, time, 1000)
  play(log, time, 400)
  play(log, time, 1200, { ...track, id: '2', artist: '海' })
  play(log, time, 200, { ...track, id: '3' })
  play(log, time, 300, { ...track, id: '4', artist: '' })
  const r = log.report(2026)
  expect(r.tracks.map((t) => t.ms)).toEqual([1400, 1200, 300, 200])
  expect(r.artists[0]).toEqual({ name: '青山', ms: 1600, count: 2 })
  expect(r.artists).toHaveLength(2)
  expect(r.buckets[0].lead?.id).toBe('1')
  expect(r.days).toBe(1)
  expect(r.ms).toBe(3100)
})
it('round-trips only aggregate metadata, rejects invalid slots, relinks and erases removed history', () => {
  const log = new ListeningLog()
  const local = { ...track, path: 'private.flac', cover: 'https://example.org/cover' }
  play(log, time, 1000, local)
  const saved = JSON.stringify(log)
  expect(saved).not.toMatch(/private|example|session|position/)
  log.load([
    null,
    {},
    { ...track, id: 'bad', slots: { '-1': 330, x: 100, 80123: -10, 80200: 1e15 } },
    ...JSON.parse(saved)
  ])
  expect(log.report(2026).ms).toBe(1000)
  log.relink('1', '2')
  expect(log.report(2026).tracks[0].id).toBe('2')
  play(log, time, 200)
  log.clear(new Set(['1']))
  log.tick(1, 1, 1, time + 1000)
  expect(log.report(2026).ms).toBe(1000)
  log.clear()
  expect(log.hasData).toBe(false)
})
it('keeps a bounded ranking while counting all tracks and maintaining month totals', () => {
  const log = new ListeningLog()
  for (let i = 0; i < 21; i++) play(log, time, 100 + i, { ...track, id: String(i), artist: String(i) })
  const r = log.report(2026)
  expect(r.count).toBe(21)
  expect(r.artistCount).toBe(21)
  expect(r.tracks).toHaveLength(10)
  expect(r.artists).toHaveLength(10)
  expect(r.tracks[0].ms).toBe(120)
  expect(r.periods.reduce((a, b) => a + b, 0)).toBe(r.ms)
})
it('keeps leap-day indexes, weekday totals and the earliest tied streak across month boundaries', () => {
  const log = new ListeningLog()
  for (const d of [28, 29, 30]) play(log, new Date(2024, 1, d, 19).getTime(), 500)
  play(log, new Date(2024, 1, 29, 7).getTime(), 250)
  for (const d of [6, 7, 8]) play(log, new Date(2024, 2, d, 19).getTime(), 500)
  const r = log.report(2024)
  expect(r.daily).toHaveLength(366)
  expect(r.streakStart).toBe(58)
  expect(r.daily[59]).toBe(750)
  expect(r.weekdays[4]).toBe(1250)
  expect(r.daily.reduce((a, b) => a + b, 0)).toBe(r.ms)
  expect(r.weekdays.reduce((a, b) => a + b, 0)).toBe(r.ms)
  expect(log.report(2025).daily).toHaveLength(365)
  expect(log.report(2025).streakStart).toBe(-1)
})
it('restores the report without changing Java tab indices', () => {
  expect(libraryPage({ page: 'annual' }, [])?.page).toBe('annual')
  expect(javaPage({ tabIndex: 10 }, [])?.page).toBe('downloads')
  expect(javaPage({ tabIndex: 11 }, [])?.page).toBe('queue')
})

it('counts consecutive local dates through daylight saving transitions without inventing an extra day', () => {
  const log = new ListeningLog()
  for (const [month, date] of [
    [2, 7],
    [9, 31]
  ]) {
    for (let day = 0; day < 3; day++) {
      play(log, new Date(2026, month, date + day, 23, 30).getTime(), 800)
    }
  }
  const summary = log.report(2026)
  expect(summary).toMatchObject({ days: 6, streak: 3, ms: 4800, periods: [0, 0, 0, 4800] })
})

it('retains short clock jitter but resets it on stalls and requests one checkpoint per minute', () => {
  const log = new ListeningLog()
  log.start(1, track, true)
  log.tick(1, 0, 1, time)
  log.tick(1, 0.04, 1, time + 50)
  log.tick(1, 0.08, 1, time + 80)
  expect(log.report(2026).ms).toBe(80)
  log.tick(1, 0.08, 1, time + 500)
  log.tick(1, 0.12, 1, time + 520)
  expect(log.report(2026).ms).toBe(100)
  const checkpoints = []
  for (let step = 1; step <= 121; step++) {
    if (log.tick(1, 0.12 + step, 1, time + 520 + step * 1000)) checkpoints.push(step)
  }
  expect(checkpoints).toEqual([60, 120])
})
