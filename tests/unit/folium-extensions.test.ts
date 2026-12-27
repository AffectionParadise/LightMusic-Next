import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { StyleDirector } from '../../src/main/playback/styleDirector'
import { atTempo, directorDefaults, estimateTempo, memoryLimit, remember, StyleBag, validDirector } from '../../src/shared/foliaDirector'
import { stageModes, validFoliaDisplay } from '../../src/shared/foliaPresentation'
import { empty, type Track } from '../../src/shared/model'
import { effectProfile } from '../../src/shared/effectProfiles'
import { commandSchema } from '../../src/main/commands'
import { restorePreferences } from '../../src/main/preferences/preferences'
import updated from '../../third-party/folia/mods/lizi-sources.json'
import community from '../../third-party/folia/mods/community/sources.json'
import extensions from '../../third-party/folia/mods/extensions/sources.json'

const registry = new URL('../../third-party/folia/visualizers.mjs', import.meta.url)
const { clients, notices, tools }: {
  clients: Map<string, { entry: string; version: string; stage: string }>
  notices: Map<string, string | Buffer>
  tools: Map<string, { role: string }>
} = await import(registry.href)
const versions = { ...updated, ...Object.fromEntries(Object.entries(community).filter(([id]) =>
  ['zichao', 'cinerama', 'room', 'visualizer-kinetic', 'wenflash', 'letterpress', 'visualizer-jump'].includes(id))) }
const manifest = (entry: string) => JSON.parse(readFileSync(entry.replace(/client\.mjs$/, 'mod.json'), 'utf8'))

it.each(Object.entries(versions))('binds updated %s to a real manifest and renderer', (id, record) => {
  const item = clients.get(id)!
  expect(item.version).toBe(record.version)
  expect(manifest(item.entry)).toMatchObject({ id, version: record.version, client: 'client.mjs' })
  expect(stageModes).toContain('mod:' + id + ':' + item.stage)
  expect(record.sha256).toMatch(/^[a-f0-9]{64}$/)
  expect(record.commit).toMatch(/^[a-f0-9]{40}$/)
  if (id.startsWith('lizi-')) expect(record).toMatchObject({ distribution: 'unconfirmed', licenseScope: 'bridge' })
})
it.each(Object.entries(extensions))('records the source and implementation scope for %s', (id, record) => {
  expect(record.sha256).toMatch(/^[a-f0-9]{64}$/)
  expect(record.source).toMatch(/^https:\/\//)
  if (record.license === 'MIT') expect(String(notices.get('folium/' + id + '/LICENSE'))).toContain('Permission is hereby granted')
  if (id.startsWith('lyrics-motion-')) {
    expect(record.implementation).toBe('independent')
    expect(clients.get(id)).toMatchObject({ stage: record.role, version: record.version })
    expect(String(notices.get('folium/lyrics-motion/UPSTREAM-LICENSE.txt'))).toContain('Il-Kikkinu')
  } else {
    expect(tools.get(id)?.role).toBe(record.role)
    expect(clients.has(id)).toBe(false)
  }
})
it('keeps the new utilities separate from the 30 selectable stage changes', () => {
  expect(Object.keys(versions)).toHaveLength(28)
  expect(Object.keys(extensions)).toHaveLength(7)
  expect([...tools.keys()].sort()).toEqual(['antialias-ssaa-msaa', 'bpm-style-director', 'k3panel', 'lyric-style-switcher', 'random-pool-plus'])
})
it('registers every K3Panel multiplier at its neutral value and keeps the section on save', async () => {
  const panel = new URL('./mods/extensions/k3panel/client.mjs', registry)
  const { default: activate } = await import(panel.href)
  let fields: { key: string; defaultValue: number }[] = []
  activate({ registries: { tunings: { register(def: { target: string; params: typeof fields }) {
    expect(def.target).toBe('sonnet')
    fields = def.params
  } } } })
  expect(new Set(fields.map(f => f.key)).size).toBe(11)
  expect(fields.every(f => f.defaultValue === 1)).toBe(true)
  const section = Object.fromEntries(fields.map((field, i) => [field.key, i / 5]))
  expect(effectProfile('sonnet', { section })?.section).toEqual(section)
})
it.each(['custom', 'picker'])('provides a distinct motion %s schema with a working local entry', async id => {
  const path = new URL('../../src/folia/motion/motionStage.mjs', import.meta.url)
  const { motionStage } = await import(path.href)
  const stage = motionStage({}, id)
  const settings: { key: string; options?: unknown[] }[] = stage.settings
  expect(stage.id).toBe(id)
  expect(stage.mount).toBeTypeOf('function')
  expect(new Set(settings.map(f => f.key)).size).toBe(settings.length)
  if (id === 'picker') {
    expect(settings).toHaveLength(17)
    expect(settings.map(field => field.key).sort()).toEqual([
      'camera','trail','duration','exit','inherit','transition','variety','smoothing','travel',
      'zoom','beat','ambient','translation','glow','accent','flash','lit'
    ].sort())
  }
  else {
    expect(settings.find(f => f.key === 'layout')?.options).toHaveLength(39)
    expect(settings.find(f => f.key === 'poster')?.options).toHaveLength(17)
    expect(settings.find(f => f.key === 'entrance')?.options).toHaveLength(23)
  }
})
it('plays each pool member once per round and avoids the last three across a round boundary', () => {
  const bag = new StyleBag()
  const pool = ['classic','sonnet','mod:lyrics-motion-picker:picker','fume','tempera']
  const history: string[] = []
  for (let i = 0; i < 25; i++) {
    const next = bag.draw(pool, history.at(-1) ?? '', () => 0.35)
    expect(history.slice(-3)).not.toContain(next)
    history.push(next)
    if ((i + 1) % pool.length === 0) expect(new Set(history.slice(-pool.length))).toEqual(new Set(pool))
  }
  expect(bag.draw(['classic'], 'classic')).toBe('classic')
})
const song: Track = { id: 'sample', title: 'A', artist: 'B', album: '', duration: 31, format: 'WAV' }
function config() {
  const prefs = structuredClone(empty().prefs)
  prefs.foliaDisplay = { ...prefs.foliaDisplay, pool: ['classic','sonnet'], director: structuredClone(directorDefaults) }
  prefs.foliaRandom = true
  prefs.style = 'classic'
  return prefs
}
it('reuses local draws, prioritizes pins and does not record private plays', () => {
  const player = new StyleDirector()
  const p = config()
  p.foliaDisplay.director!.strategy = 'fixed'
  player.begin(p, song, 1, true)
  expect(p.foliaDisplay.director!.memory).toEqual([])
  p.style = 'classic'
  player.begin(p, song, 2, false)
  expect(p.style).toBe('sonnet')
  const d = p.foliaDisplay.director!
  expect(d.memory).toEqual([['sample','sonnet']])
  player.begin(p, song, 3, false)
  expect(p.style).toBe('sonnet')
  d.pins = [['sample','fume']]
  player.begin(p, song, 4, false)
  expect(p.style).toBe('fume')
  expect(remember(d.pins, song.id)).toEqual([])
  const full = Array.from({ length: memoryLimit }, (_, i): [string, string] => [String(i), 'classic'])
  expect(remember(full, song.id, 'sonnet')).toEqual([...full.slice(1), [song.id, 'sonnet']])
})
it('honours tempo edges, corrections, stale measurements and manual takeover', () => {
  const player = new StyleDirector()
  const p = config()
  const d = p.foliaDisplay.director!
  d.strategy = 'bpm'
  expect([29,30,89,90,120,150,360,361].map(bpm => atTempo(d.rules, bpm)))
    .toEqual([undefined,'fume','fume','classic','sonnet','tempera','tempera',undefined])
  player.begin(p, song, 10, false)
  player.measured(p, 9, 158)
  expect(p.style).toBe('classic')
  player.measured(p, 10, estimateTempo([0,0.5,1,1.5,2,2.5,3]))
  expect(p.style).toBe('sonnet')
  player.begin(p, song, 11, false)
  p.style = 'classic'
  player.measured(p, 11, 158)
  expect(p.style).toBe('classic')
  d.corrections = [['sample', 77]]
  player.begin(p, { ...song, bpm: 130 }, 12, false)
  expect(p.style).toBe('fume')
  expect(estimateTempo([0,0.5,1])).toBeUndefined()
  expect(estimateTempo([0,0.2,0.6,1.3,2.3,3.5,4.9])).toBeUndefined()
})
it('validates imported intervals, pool references, memory, and independent sampling switches', () => {
  const p = config()
  const d = p.foliaDisplay.director!
  expect(validDirector(d)).toBe(true)
  expect(validDirector({ ...d, rules: [...d.rules, d.rules[0]] })).toBe(false)
  expect(validDirector({ ...d, pins: [['song','unregistered']] })).toBe(false)
  expect(validDirector({ ...d, corrections: [['song',90],['song',91]] })).toBe(false)
  expect(validDirector({ ...d, corrections: [['song',Infinity]] })).toBe(false)
  expect(validFoliaDisplay(empty().prefs.foliaDisplay)).toBe(true)
  for (const ssaa of [false, true]) for (const msaa of [false, true]) {
    const display = { ...p.foliaDisplay, sampling: { ssaa, msaa } }
    expect(commandSchema.safeParse({ type: 'settings', patch: { foliaDisplay: display } }).success).toBe(true)
    const restored = structuredClone(empty().prefs)
    restorePreferences(restored, { foliaDisplay: display })
    expect(restored.foliaDisplay).toEqual(display)
  }
  expect(validFoliaDisplay({ ...p.foliaDisplay, sampling: { ssaa: 1, msaa: false } })).toBe(false)
})
