import { afterEach, expect, it, vi } from 'vitest'
import { commandSchema } from '../../src/main/commands'
import { reserveSpace } from '../../src/main/downloads/transferPolicy'
import { motionPlan } from '../../src/shared/graphics'
import { memorySwitches, visiblePage, type MemoryKind } from '../../src/core/browseMemory'
import { empty } from '../../src/shared/model'
import { audioLevels, choosePlaybackQuality, preferredAudio } from '../../src/shared/quality'

it.each(audioLevels)(
  'uses the explicitly selected playback tier %s without changing the download tier',
  (tier) => {
    for (const preferLossless of [true, false]) {
      const before = { ...empty().prefs, preferLossless }
      const changed = { ...before, ...choosePlaybackQuality(tier, preferLossless) }
      expect(preferredAudio(changed)).toBe(tier)
      expect(changed.downloadQuality).toBe(before.downloadQuality)
      expect(changed.preferLossless).toBe(preferLossless && audioLevels.indexOf(tier) >= 3)
    }
  }
)

const destinations = {
  annualTabEnabled: 'annual',
  recommendTabEnabled: 'discover',
  rankTabEnabled: 'discover:rank',
  playlistTabEnabled: 'discover:hot',
  albumTabEnabled: 'discover:newAlbum',
  artistTabEnabled: 'discover:singers',
  radioTabEnabled: 'discover:hotRadio',
  mvTabEnabled: 'discover:mvTop',
  userTabEnabled: 'find-user'
}
it('keeps backdrop motion and settings scrolling independently configurable', () => {
  for (const reduceBackground of [true, false]) {
    for (const reduceSettingsScroll of [true, false]) {
      const prefs = { ...empty().prefs, reduce: false, reduceBackground, reduceSettingsScroll }
      expect(motionPlan(prefs, false)).toMatchObject({
        backdrop: reduceBackground,
        settings: reduceSettingsScroll
      })
    }
  }
})
it('rejects an unsatisfiable disk reserve even for an empty download', async () => {
  await expect(reserveSpace(process.cwd(), 0, 0)).resolves.toBeUndefined()
  await expect(reserveSpace(process.cwd(), 0, Number.MAX_SAFE_INTEGER)).rejects.toMatchObject({
    code: 'ENOSPC'
  })
})
it.each(Object.entries(destinations))(
  '%s controls the corresponding navigation target only',
  (key, page) => {
    const all = { ...empty().prefs, ...Object.fromEntries(Object.keys(destinations).map((k) => [k, true])) }
    for (const target of Object.values(destinations)) {
      expect(visiblePage(target, all)).toBe(true)
      expect(visiblePage(target, { ...all, [key]: false })).toBe(page !== target)
    }
  }
)

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})
it('respects individual memory switches on reload, including clearing and private sessions', async () => {
  const data = new Map<string, string>()
  let win: EventTarget
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k)
  })
  const s = empty()
  const enabled = {
    ...s.prefs,
    searchLimit: 10,
    privateBrowsing: true,
    ...Object.fromEntries(Object.values(memorySwitches).map((k) => [k, true]))
  }
  const kinds = Object.keys(memorySwitches) as MemoryKind[]
  async function load() {
    vi.resetModules()
    win = new EventTarget()
    vi.stubGlobal('window', win)
    vi.stubGlobal('document', new EventTarget())
    const memory = await import('../../src/renderer/src/ui/browseMemory')
    memory.configureMemory({ ...s, prefs: enabled })
    return memory
  }
  const save = () => win.dispatchEvent(new Event('pagehide'))
  let memory = await load()
  for (const kind of kinds) memory.remember(kind, 'sample', kind)
  save()
  memory = await load()
  for (const kind of kinds) expect(memory.recall(kind, 'sample')).toBe(kind)
  memory.configureMemory({ ...s, prefs: enabled, privateSession: true })
  for (const kind of kinds) {
    expect(memory.recall(kind, 'sample')).toBeUndefined()
    memory.remember(kind, 'sample', 'private')
  }
  save()
  memory = await load()
  for (const kind of kinds) {
    const key = memorySwitches[kind]
    expect(memory.recall(kind, 'sample'), key).toBe(kind)
    memory.configureMemory({ ...s, prefs: { ...enabled, [key]: false } })
    memory.remember(kind, 'sample', 'disabled')
    save()
    memory = await load()
    expect(memory.recall(kind, 'sample'), key).toBeUndefined()
  }
  memory.remember('search', 'test', 'draft')
  memory.configureMemory({ ...s, prefs: { ...enabled, searchLimit: 0 } })
  save()
  memory = await load()
  expect(memory.recall('search', 'test')).toBeUndefined()
})
it('limits relative volume commands to a direction and optional mini wheel mode', () => {
  for (const direction of [-1, 1]) {
    expect(commandSchema.safeParse({ type: 'volumeStep', direction }).success).toBe(true)
    expect(commandSchema.safeParse({ type: 'volumeStep', direction, miniWheel: true }).success).toBe(true)
  }
  for (const direction of [-2, 0, 1.5, 20, '1', true, undefined]) {
    expect(commandSchema.safeParse({ type: 'volumeStep', direction }).success).toBe(false)
  }
  expect(commandSchema.safeParse({ type: 'volumeStep', direction: 1, patch: { volume: 1 } }).success).toBe(
    false
  )
})
