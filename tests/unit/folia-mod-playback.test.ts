import { expect, it } from 'vitest'
import { modPlayback } from '../../src/folia/modPlayback'
import { setSnapshot } from '../../src/folia/analysisSnapshot'
import type { FoliaFeatures } from '../../src/core/foliaAnalysis'

const mode = 'mod:test'
const song = { mode, seed: 'local-id', songTitle: 'First', duration: 60 }
const sample: FoliaFeatures = {
  beatTimes: [0.5, 1, 1.5], downbeats: [1.02],
  drums: [{ time: 1.1, strength: 0.5, kind: 'snare' }], vocals: { start: 0.2, levels: [0.4] }
}
it('projects current-session Folium 2.5 measurements, aligns vocal time, and freezes every array', async () => {
  const host = modPlayback(() => 1.5)
  const { playback, analysis } = host.service(mode)
  const snap = setSnapshot(sample)
  host.update(song, sample, snap)
  const displayed = playback.getState()
  expect(displayed).toMatchObject({ song: { title: 'First', id: null }, state: 'playing', position: 1.5 })
  expect(JSON.stringify(displayed)).not.toContain('local-id')
  const beats = await analysis.getBeats(displayed.song)
  expect(beats).toEqual({ key: snap.key, times: sample.beatTimes, strengths: [1, 1, 1], kinds: [0, 1, 0], downbeats: [1] })
  expect(Object.isFrozen(beats)).toBe(true)
  expect(Object.isFrozen(beats?.times)).toBe(true)
  expect(await analysis.getDrums()).toEqual({ key: snap.key, times: [1.1], kinds: [1], strengths: [0.5] })
  expect(await analysis.getVocalEnvelope()).toEqual({ key: snap.key, fps: 10, levels: [0, 0, 0.4] })
  expect(await analysis.getBeats({ ref: null })).toBeNull()
  host.update({ ...song, seed: 'next' }, sample, setSnapshot(sample))
  expect(await analysis.getBeats(displayed.song)).toBeNull()
  expect(await analysis.getDrums(displayed.song)).toBeNull()
  expect(await host.service('other').analysis.getBeats()).toBeNull()
  host.update()
  expect(await analysis.getBeats()).toBeNull()
  expect(playback.getState()).toMatchObject({ song: null, state: 'stopped', position: 0 })
})
it('distinguishes zero hits from missing analysis and isolates listeners during changes', async () => {
  const host = modPlayback(() => 0)
  const { analysis, events } = host.service(mode)
  const calls: unknown[] = []
  events.on('playback.stateChanged', () => { throw Error() })
  const off = events.on('playback.stateChanged', value => { calls.push(value) })
  const empty = { beatTimes: [], drums: [] }
  host.update(song, empty, setSnapshot(empty))
  expect(await analysis.getDrums()).toMatchObject({ times: [], kinds: [], strengths: [] })
  host.update({ ...song, paused: true })
  host.update({ ...song, paused: true })
  expect(await analysis.getDrums()).toBeNull()
  off()
  host.update()
  expect(calls).toEqual([{ state: 'playing' }, { state: 'paused' }])
})
