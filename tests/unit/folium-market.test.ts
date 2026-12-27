import { copyFileSync, mkdirSync, mkdtempDisposableSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { portableFile, selectedPatch, transferPlan } from '../../src/main/preferences/portable'
import { restorePreferences, update } from '../../src/main/preferences/preferences'
import catalog from '../../src/shared/catalog.json'
import { effectProfile } from '../../src/shared/effectProfiles'
import { nextFoliaStyle, supportsFolia } from '../../src/shared/folia'
import { stageModes } from '../../src/shared/foliaPresentation'
import { defaults } from '../../src/shared/model'
import market from '../../third-party/folia/mods/market.json'

// Use the same registry and notices that the offline renderer packages. Importing
// this module reads local manifests only, without executing third-party clients.
type Client = { entry: string; stage: string; version: string; license: string }
const registry = new URL('../../third-party/folia/visualizers.mjs', import.meta.url)
const { clients, notices }: {
  clients: Map<string, Client>
  notices: Map<string, Buffer | string>
} = await import(registry.href)
const packaged = JSON.parse(String(notices.get('folium/catalog.json')))
const additions = Object.entries(market).map(([id, source]) => ({
  id, source, mode: `mod:${id}:${source.stage}`
}))
const modes = additions.map(({ mode }) => mode)
const local = ['lightmusic-flow', 'lightmusic-poster']

it('preserves the original 14 entries and distinguishes the 44 with unconfirmed redistribution', () => {
  const reviewed = additions.filter(({ source }) => !('distribution' in source))
  expect(reviewed).toHaveLength(14)
  expect(reviewed.some(({ id }) => id.startsWith('lizi-') || id === 'signal-channel')).toBe(false)
  expect(additions).toHaveLength(58)
  expect(additions.filter(({ id }) => id.startsWith('lizi-'))).toHaveLength(43)
  expect([...clients.values()].filter(client => client.license === 'lizi-mods.txt')).toHaveLength(21 + 43)
  expect(clients.get('lizi-imessage-504')?.license).toBe('folium/lizi-imessage-504/LICENSE')
  expect(clients.get('signal-channel')?.license).toBe('folium/signal-channel/LICENSE')
  expect(additions.filter(({ source }) => source.source === 'LightMusic').map(({ id }) => id).sort()).toEqual(local)
  expect(new Set(stageModes).size).toBe(stageModes.length)
  expect(JSON.parse(String(notices.get('folium/market.json')))).toEqual(market)
  const digests = additions.flatMap(({ source }) => 'sha256' in source ? [source.sha256] : [])
  expect(new Set(digests).size).toBe(additions.length - local.length)
})

it.each(additions)('ships $id under its own bilingual menu item, version and license', ({ id, source, mode }) => {
  const [item] = catalog.styles.filter(style => style.id === mode)
  expect(item?.zh).toMatch(/\p{Script=Han}/u)
  expect(item?.en).toMatch(/[a-z]/i)
  for (const lang of ['zh', 'en'] as const) {
    const label = item[lang].trim()
    expect(item[lang]).toBe(label)
    expect(catalog.styles.filter(style => style[lang].trim().toLowerCase() === label.toLowerCase())).toEqual([item])
  }
  expect(supportsFolia(mode)).toBe(true)
  const client = clients.get(id)!
  expect(client).toMatchObject({ stage: source.stage, version: source.version })
  expect(source.version).toMatch(/^\d+\.\d+\.\d+$/)
  expect(packaged[id]).toEqual({ stage: source.stage, version: source.version, license: client.license })
  expect(notices.get(client.license)?.length).toBeGreaterThan(0)
  expect(statSync(client.entry).isFile()).toBe(true)
  if (local.includes(id)) {
    expect(source.source).toBe('LightMusic')
    expect(source).not.toHaveProperty('sha256')
    expect(client.license).toBe('lightmusic.txt')
    expect(client.entry).toBe(resolve('src/folia/motion', source.stage + '.mjs'))
    return
  }
  expect(source.source).toMatch(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+$/)
  expect(source).toMatchObject({ sha256: expect.stringMatching(/^[a-f0-9]{64}$/) })
  const lizi = id.startsWith('lizi-')
  const folder = resolve('third-party/folia/mods', lizi ? 'lizi' : 'community', id)
  const manifest = JSON.parse(readFileSync(resolve(folder, 'mod.json'), 'utf8'))
  expect(manifest).toMatchObject({ id, author: source.author, version: source.version, client: 'client.mjs' })
  if (manifest.repository) expect(manifest.repository).toBe(source.source)
  expect(client.entry).toBe(resolve(folder, manifest.client))
  if (lizi || id === 'signal-channel') {
    expect(source).toMatchObject({ distribution: 'unconfirmed', licenseScope: lizi ? 'bridge' : 'engine' })
  }
  if (lizi) {
    expect(source.source).toBe('https://github.com/furry-maimai-fork/lizi-mods')
    expect(statSync(resolve(folder, 'stage.mjs')).size).toBeGreaterThan(0)
  }
  expect(client.license).toBe(lizi ? 'lizi-mods.txt' : `folium/${id}/LICENSE`)
  const text = String(notices.get(client.license))
  if (source.license === 'MIT') {
    expect(text).toContain('Permission is hereby granted')
    expect(text).toContain(source.author)
  } else {
    expect(source.license).toBe('AGPL-3.0')
    expect(text).toContain('GNU AFFERO GENERAL PUBLIC LICENSE')
  }
})

it('rejects an extra LIZI folder before renderer registration or recursive source packaging', async () => {
  const { checkModInventory } = await import(new URL('./inventory.mjs', registry).href)
  using temp = mkdtempDisposableSync(resolve(tmpdir(), 'folium-inventory-'))
  mkdirSync(resolve(temp.path, 'community'))
  for (const file of ['market.json', 'community/sources.json'])
    copyFileSync(resolve('third-party/folia/mods', file), resolve(temp.path, file))
  mkdirSync(resolve(temp.path, 'lizi/lizi-999-unreviewed'), { recursive: true })
  expect(() => checkModInventory(temp.path)).toThrow('Unregistered Folium item: lizi/lizi-999-unreviewed')
})

it('packages integration credits and the licenses for bundled libraries', () => {
  const credits = String(notices.get('folium/MARKET-NOTICE.md'))
  expect(credits).toContain('woshi32s')
  expect(credits).toMatch(/Redistribution with\s+LightMusic has not been confirmed/)
  expect(credits).toContain('Signal Channel by KaFuuChino2006')
  expect(String(notices.get('folium/signal-channel/vendor/NOTICE.md'))).toContain('Zilux2')
  expect(JSON.parse(String(notices.get('folium/lizi-664-deep-specimen/assets/664-credits.json'))).items).toHaveLength(6)
  for (const author of ['KaFuuChino2006', 'nya-owo', 'furry-maimai-fork', 'Yekong', 'baixiao'])
    expect(credits).toContain(author)
  for (const [file, author] of [
    ['zhaixing/vendor/LICENSE-THREE.txt', '2010-2026 three.js authors'],
    ['lizi-514-heavy-type/CANNON-LICENSE.txt', '2015 cannon.js Authors'],
    ['signal-channel/vendor/LICENSE-THREE.txt', '2010-2025 three.js authors'],
    ['candy-flight/vendor/LICENSE-THREE.txt', '2010-2025 three.js authors'],
    ['visualizer-motionlab/LICENSE-yura.txt', '2026 Yura.js contributors']
  ]) {
    const license = String(notices.get('folium/' + file))
    expect(license).toContain(author)
    expect(license).toContain('Permission is hereby granted')
  }
})

// Exercise real stage controls, including explicit false, zero and select values.
function parameters(id: string) {
  if (id.startsWith('lizi-')) return { transparentBg: false, opacity: 0.75 }
  switch (id) {
    case 'cocteau-dreams': return { preset: 'soft' }
    case 'stellar-stub': return { intensity: 'still' }
    case 'visualizer-motionlab': return { uniform: false, pace: 1.25 }
    case 'molten-iron-fireworks': return { particleCount: 0 }
    case 'kotonoha': return { rows: '4', cameraMode: 'follow' }
    case 'lightmusic-flow': return { movement: 'wave', underline: false }
    case 'lightmusic-poster': return { layout: 'center', travel: 0 }
    default: return { transparentBackground: true }
  }
}

it.each(additions)('persists $id through settings and effect IPC, reload and lyric preferences transfer', ({ id, mode }) => {
  const prefs = structuredClone(defaults)
  const patch = { style: mode, foliaRandom: true, foliaDisplay: { ...prefs.foliaDisplay, pool: [mode, 'classic'] } }
  const settings = commandSchema.parse({ type: 'settings', patch })
  if (settings.type !== 'settings') throw Error('Unexpected settings command')
  update(prefs, settings.patch)

  const profile = { scale: 1.2, opacity: 0.8, params: parameters(id) }
  const command = commandSchema.parse({ type: 'effectProfile', mode, payload: JSON.stringify(profile) })
  if (command.type !== 'effectProfile') throw Error('Unexpected effect command')
  const saved = effectProfile(command.mode, JSON.parse(command.payload))
  expect(saved).toEqual(profile)
  update(prefs, { foliaProfiles: { [command.mode]: saved, classic: { scale: 1.1 } } })
  const restored = structuredClone(defaults)
  restorePreferences(restored, JSON.parse(JSON.stringify(prefs)))
  const expected = { ...patch, foliaProfiles: { [mode]: profile, classic: { scale: 1.1 } } }
  expect(restored).toMatchObject(expected)
  expect(nextFoliaStyle('classic', () => 0, restored.foliaDisplay.pool)).toBe(mode)
  expect(nextFoliaStyle(mode, () => 0, restored.foliaDisplay.pool)).toBe('classic')

  const target = structuredClone(defaults)
  const plan = transferPlan(portableFile(restored, ['lyrics']), target)
  expect(plan.preview.skipped).toBe(0)
  update(target, selectedPatch(plan, plan.preview.token, ['lyrics'], target))
  expect(target).toMatchObject(expected)
})

it('keeps the entire new random pool selectable and rejects duplicates or unknown stages', () => {
  const display = { ...defaults.foliaDisplay, pool: modes }
  const settings = (pool: string[]) => ({ type: 'settings', patch: { foliaDisplay: { ...display, pool } } })
  expect(commandSchema.safeParse(settings(modes)).success).toBe(true)
  const selected = modes.map((_, i) => nextFoliaStyle('classic', () => (i + 0.5) / modes.length, modes))
  expect(selected.sort()).toEqual([...modes].sort())
  const unknown = modes[0] + '-missing'
  for (const extra of [modes[0], unknown, 'normal']) {
    const command = settings([...modes, extra])
    expect(commandSchema.safeParse(command).success).toBe(false)
    const prefs = structuredClone(defaults)
    restorePreferences(prefs, { ...command.patch, style: unknown, foliaProfiles: { [unknown]: { scale: 1 } } })
    expect(prefs.foliaDisplay).toEqual(defaults.foliaDisplay)
    expect(prefs.style).toBe(defaults.style)
    expect(prefs.foliaProfiles).toEqual(defaults.foliaProfiles)
  }
})
