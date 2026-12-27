import { expect, it } from 'vitest'
import { stageBeatEffects } from '../../src/folia/beatEffects'
import { getDrumHits, getVocalEnvelope, setSnapshot } from '../../src/folia/analysisSnapshot'
import { effectProfile, effectProfiles } from '../../src/shared/effectProfiles'
import type { FoliaFeatures } from '../../src/core/foliaAnalysis'

const beats = { beatTimes: [1, 2, 3], downbeats: [2] }
const drums: FoliaFeatures = { beatTimes: [], drums: [{ kind: 'kick', time: 1, strength: 1 }] }
const vocals = { beatTimes: [], vocals: { start: 1, levels: [0.5, 1] } }
const full = { ...drums, ...vocals, ...beats }
const nebbia = [
  { id: 'nebbia.aquaBeat', source: 'beats', parts: ['jelly', 'weed', 'bubble', 'spot'].map(key => ({ key })) },
  { id: 'nebbia.drizzleRide', source: 'stems', parts: [{ key: 'rain' }, { key: 'bump' }] },
  { id: 'nebbia.snowRide', source: 'stems', parts: [{ key: 'snow' }, { key: 'bump' }] }
] as const

it('publishes all Nebbia part keys with the tuned default, restricted to the visible scene', () => {
  const aquarium = stageBeatEffects(nebbia, full, {}, id => id !== 'nebbia.snowRide')
  expect(aquarium.strengths).toEqual({
    'nebbia.aquaBeat': 1, 'nebbia.aquaBeat:jelly': 1, 'nebbia.aquaBeat:weed': 1,
    'nebbia.aquaBeat:bubble': 1, 'nebbia.aquaBeat:spot': 1, 'nebbia.drizzleRide': 1,
    'nebbia.drizzleRide:rain': 1, 'nebbia.drizzleRide:bump': 1
  })
  expect(stageBeatEffects(nebbia, full, {}, id => id === 'nebbia.snowRide').strengths).toEqual({
    'nebbia.snowRide': 1, 'nebbia.snowRide:snow': 1, 'nebbia.snowRide:bump': 1
  })
  expect(stageBeatEffects(nebbia, undefined)).toEqual({ strengths: {}, clockStrength: 0, active: false })
  expect(stageBeatEffects(nebbia, { beatTimes: [] }).active).toBe(false)
  expect(stageBeatEffects(nebbia, beats).strengths).not.toHaveProperty(['nebbia.drizzleRide'])
})

it.each([drums, vocals, { ...drums, ...vocals }])('keeps stem effects active without any beat list', features => {
  const frame = stageBeatEffects(nebbia, features)
  expect(frame.active).toBe(true)
  expect(frame.clockStrength).toBe(0)
  expect(frame.strengths['nebbia.drizzleRide:rain']).toBe(1)
  expect(frame.strengths['nebbia.snowRide:bump']).toBe(1)
  expect(frame.strengths['nebbia.aquaBeat']).toBeUndefined()
})

it('does not restore retired gear or background pulses, even from an older profile', () => {
  const effects = [
    { id: 'pendolo.gearBeats', source: 'beats', retired: true },
    { id: 'latent.pulse', source: 'beats', retired: true },
    { id: 'pendolo.drumhead', source: 'drums' }
  ] as const
  const settings = { 'pendolo.gearBeats': { on: true, strength: 2 } }
  expect(stageBeatEffects(effects, beats, settings).active).toBe(false)
  expect(stageBeatEffects(effects, full, settings).strengths).toEqual({ 'pendolo.drumhead': 1 })
})

it('keeps independent Hanabi settings across profile round trips and distinguishes zero from off', () => {
  const effects = [
    { id: 'hanabi.beatBursts', source: 'beats' }, { id: 'hanabi.beatPulse', source: 'beats' }
  ] as const
  const beatEffects = {
    'hanabi.beatBursts': { on: false, strength: 0.25 }, 'hanabi.beatPulse': { on: true, strength: 1.75 }
  }
  const restored = effectProfiles(JSON.parse(JSON.stringify({ hanabi: { beatEffects } }))).hanabi.beatEffects
  expect(restored).toEqual(beatEffects)
  expect(stageBeatEffects(effects, beats, restored)).toEqual({
    strengths: { 'hanabi.beatPulse': 1.75 }, clockStrength: 1.75, active: true
  })
  beatEffects['hanabi.beatBursts'] = { on: true, strength: 0 }
  const zero = stageBeatEffects(effects, beats, beatEffects)
  expect(zero.strengths['hanabi.beatBursts']).toBe(0)
  expect(zero.clockStrength).toBe(1.75)
})

it('normalizes strength bounds and per-style names without populating old profiles', () => {
  expect(effectProfile('nebbia', { scale: 1 })).toEqual({ scale: 1 })
  const profile = effectProfile('nebbia', { beatEffects: {
    'machi.neonPulse': { on: true }, ignored: {}, 'nebbia.snowRide': [],
    'nebbia.aquaBeat': { on: 'false', strength: 9, parts: { jelly: -2, weed: 1.4, spot: 9, bubble: '3', 'bad:key': 1 } }
  } })
  expect(profile?.beatEffects).toEqual({
    'nebbia.aquaBeat': { on: true, strength: 2, parts: { jelly: 0, weed: 1.4, spot: 2, bubble: 1 } }
  })
  expect(stageBeatEffects(nebbia, beats, profile?.beatEffects).strengths['nebbia.aquaBeat:jelly']).toBe(0)
})

it('keeps downbeats aligned and retires drum and voice snapshots immediately on a new session', () => {
  const { key, events } = setSnapshot(full)
  expect(events.map(e => e.kind)).toEqual(['beat', 'downbeat', 'beat'])
  expect(getDrumHits(key)?.strengths[0]).toBe(1)
  expect(getVocalEnvelope(key)?.db[11]).toBe(0)
  const next = setSnapshot(vocals)
  expect(getDrumHits(key)).toBeNull()
  expect(getVocalEnvelope(key)).toBeNull()
  expect(getVocalEnvelope(next.key)?.from).toBe(10)
  setSnapshot()
  expect(getVocalEnvelope(next.key)).toBeNull()
})
