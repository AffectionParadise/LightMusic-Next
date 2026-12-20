import { expect, it } from 'vitest'
import { islandBounds, cardBounds, taskbarRoom } from '../../src/core/island'
import { empty } from '../../src/shared/model'
import { islandSnapshot } from '../../src/shared/island'
import { commandSchema } from '../../src/main/commands'

const display = {
  bounds: { x: -1440, y: -100, width: 1440, height: 900 },
  workArea: { x: -1440, y: -100, width: 1440, height: 852 }
}

it('places an island above the bar unless the reserved area can hold an explicit overlay', () => {
  expect(commandSchema.safeParse({ type: 'island' }).success).toBe(true)
  expect(taskbarRoom(display)).toBe(48)
  expect(islandBounds(display, false)).toEqual({ x: -1428, y: 700, width: 348, height: 40 })
  expect(islandBounds(display, true, -100)).toEqual({ x: -348, y: 756, width: 348, height: 40 })
  const hidden = { ...display, workArea: display.bounds }
  expect(islandBounds(hidden, true)).toEqual(islandBounds(hidden, false))
  const thin = { ...display, workArea: { ...display.workArea, height: 870 } }
  expect(islandBounds(thin, true)).toEqual(islandBounds(thin, false))
})

it('reserves the same strip position while an auto-hidden taskbar slides in or out', () => {
  for (const inset of [0, 2, 48, 2, 0]) {
    const workArea = { ...display.bounds, height: display.bounds.height - inset }
    const d = { ...display, workArea }
    expect(islandBounds(d, true, -800, 48)).toEqual({ x: -800, y: 708, width: 348, height: 40 })
    expect(islandBounds(d, false, -800, 48).y).toBe(700)
    expect(islandBounds(d, true, -800, 64).y).toBe(692)
  }
  expect(islandBounds(display, true, -800).y).toBe(756)
})

it('fits both card orientations to the work area and opens below an island near the top', () => {
  const strip = islandBounds(display, false, -348)
  expect(cardBounds(display.workArea, strip, false)).toEqual({ x: -636, y: 448, width: 636, height: 242 })
  expect(cardBounds(display.workArea, { ...strip, y: -60 }, true)).toMatchObject({ y: -10, height: 532 })
  const small = { x: 0, y: 0, width: 500, height: 480 }
  const low = { ...strip, x: 10, y: 430 }
  expect(cardBounds(small, low, true)).toMatchObject({ y: 0, height: 420 })
  expect(cardBounds(small, low, false)).toMatchObject({ x: 0, width: 500 })
})

it('exposes only current display data, with no stale lyric or favorite when there is no song', () => {
  const s = empty()
  s.lines = [{ text: 'lyric', time: 0, words: [] }]
  s.queue = [{ id: 'record', key: 'selected' }]
  s.tracks.record = {
    id: 'record',
    title: 'Test',
    artist: 'Singer',
    album: '',
    duration: 60,
    format: 'WAV',
    filename: 'private.wav',
    resourceId: 'private-id'
  }
  s.lists = [{ id: 'liked', title: 'Private', ids: ['record'], kind: 'collection' }]
  expect(islandSnapshot(s)).toMatchObject({ liked: false, lines: [] })
  s.current = 'selected'
  s.prefs.reduceOverlays = true
  const view = islandSnapshot(s)
  expect(view.prefs.reduceOverlays).toBe(true)
  expect(view).toMatchObject({ track: { title: 'Test' }, liked: true, lines: s.lines })
  expect(JSON.stringify(view)).not.toMatch(/private|record|selected/i)
  s.tracks.record.video = true
  s.prefs.separateVideoVolume = true
  s.prefs.videoVolume = 0.2
  expect(islandSnapshot(s)).toMatchObject({ lines: [], volume: 0.2 })
})

it('derives FM status from the selected queue entry and keeps provider identifiers private', () => {
  const s = empty()
  s.queue = [{ key: 'selected', id: 'station' }, { key: 'next', id: 'episode' }]
  s.tracks.station = {
    id: 'station', title: 'Radio', artist: '', album: '', duration: 0, format: '', filename: '',
    source: 'XM', resourceId: 'fm_1234'
  }
  s.tracks.episode = { ...s.tracks.station, id: 'episode', resourceId: '1234' }
  expect(islandSnapshot(s).liveFm).toBe(false)
  s.current = 'selected'
  const live = islandSnapshot(s)
  expect(live.liveFm).toBe(true)
  expect(JSON.stringify(live)).not.toMatch(/fm_1234|resourceId|selected|station/)
  s.current = 'next'
  expect(islandSnapshot(s).liveFm).toBe(false)
  s.current = 'selected'
  s.tracks.station.source = 'NC'
  expect(islandSnapshot(s).liveFm).toBe(false)
})
