import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, realpathSync, writeFileSync, readFileSync, rmSync, mkdirSync, linkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { empty } from '../../src/shared/model'
import catalog from '../../src/shared/catalog.json'
import { emptyFolder } from '../../src/shared/localLibrary'
import { portableIds } from '../../src/shared/portable'
import { commandSchema } from '../../src/main/commands'
import {
  displayCode,
  decodeDisplay,
  portableFile,
  transferPlan,
  selectedPatch
} from '../../src/main/preferences/portable'
import { exportDisplay } from '../../src/main/preferences/displayTransfer'
import { ignoreImpact, ignoreSource, writeIgnore } from '../../src/services/library/ignoreEditor'
import { editIgnore } from '../../src/main/library/editIgnore'
import type { Library } from '../../src/main/library/library'
import { ask } from '../../src/main/decision'

vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))
let root: string
beforeEach(() => {
  // Match the catalog's resolved root even when TEMP uses a short name or a symlink.
  root = realpathSync.native(mkdtempSync(join(tmpdir(), 'lightmusic-portable-')))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})
it('keeps display codes local and backward-compatible, with optional built-in theme', () => {
  const p = empty().prefs
  const code = displayCode({ ...p, fontSize: 38, proxy: 'https://example.com', device: 'secret' }, false)
  const json = decodeDisplay(code)
  expect(JSON.parse(json).settings).not.toHaveProperty('theme')
  expect(JSON.parse(decodeDisplay(displayCode(p, true))).settings.theme).toBe(p.theme)
  expect(json).not.toContain('secret')
  expect(transferPlan(json, p).after).toEqual({ fontSize: 38 })
  expect(transferPlan(exportDisplay({ ...p, fontSize: 42 }), p).after).toEqual({ fontSize: 42 })
  expect(() => decodeDisplay('LM1.xyz')).toThrow()
  expect(() =>
    decodeDisplay('LM1.' + gzipSync(' '.repeat(4 * 1024 * 1024 + 1)).toString('base64url'))
  ).toThrow()
})
it('previews only portable fields and validates selected groups at application time', () => {
  const p = empty().prefs
  const packet = JSON.parse(
    portableFile(
      { ...p, fontSize: 42, seekStep: 26, historyDays: 1, proxy: 'https://secret', keyFull: 'F12' },
      portableIds
    )
  )
  for (const key of [
    'proxy',
    'historyDays',
    'device',
    'nativeDevice',
    'output',
    'cacheLimit',
    'autoDownloadUpdates'
  ])
    expect(packet.settings).not.toHaveProperty(key)
  expect(packet.settings.persistentBack).toBe(p.persistentBack)
  packet.settings.unknown = 1
  const plan = transferPlan(JSON.stringify(packet), p)
  expect(plan.preview.skipped).toBe(1)
  expect(selectedPatch(plan, plan.preview.token, ['lyrics'], p)).toEqual({ fontSize: 42 })
  expect(selectedPatch(plan, plan.preview.token, ['playback'], p)).toEqual({ seekStep: 26 })
  expect(selectedPatch(plan, plan.preview.token, ['shortcuts'], p)).toEqual({ keyFull: 'F12' })
  expect(() => selectedPatch(plan, plan.preview.token, ['lyrics'], { ...p, fontSize: 32 })).toThrow()
  expect(() => selectedPatch(plan, 'invalid', ['playback'], p)).toThrow()
  packet.settings.seekStep = -1
  expect(() => transferPlan(JSON.stringify(packet), p)).toThrow()
  expect(
    commandSchema.safeParse({ type: 'transferPrefs', action: 'export', groups: ['passwords'] }).success
  ).toBe(false)
})
it('maps Folia visual codes and JSON without carrying active content or external resources', () => {
  const p = empty().prefs
  const mode = catalog.styles.find((s) => s.id !== 'normal')!.id
  const code =
    'folia-theme://' +
    Buffer.from(
      JSON.stringify({
        vm: mode,
        vo: 0.65,
        lfn: 1.2,
        stp: 'always',
        stph: false,
        sst: !p.translation,
        ubl: ['https://example.org/private'],
        t: { name: 'foreign' }
      })
    ).toString('base64')
  const plan = transferPlan(decodeDisplay(code), p)
  expect(plan.preview).toMatchObject({ source: 'folia', skipped: 2 })
  expect(plan.after).toMatchObject({
    style: mode,
    cardMode: 'always',
    cardOnHome: false,
    translation: !p.translation,
    foliaProfiles: { [mode]: { scale: 1.2, opacity: 0.65 } }
  })
  expect(JSON.stringify(plan)).not.toContain('https:')
  const appearance = JSON.stringify({
    visualizerMode: mode,
    lyricsFontScale: 1.2,
    visualizerOpacity: 0.65,
    stageTrackPillMode: 'always',
    stageTrackPillOnHome: false,
    showSubtitleTranslation: !p.translation
  })
  expect(transferPlan(decodeDisplay(appearance), p).after).toEqual(plan.after)
  expect(() => decodeDisplay('folia-theme://:bad')).toThrow()
  expect(() => transferPlan('{"theme":{"name":"foreign"}}', p)).toThrow()
  const old = JSON.parse(exportDisplay(p))
  old.settings.cardMode = 'always'
  expect(transferPlan(JSON.stringify(old), p).after).toEqual({})
})
it('converts relative Folia card positions and accepts the same duration range as the player', () => {
  const p = empty().prefs
  const plan = (stpt: number, stpp: object) => {
    const code =
      'folia-theme://' +
      Buffer.from(JSON.stringify({ stp: 'always', stpt, stpp, stpo: true })).toString('base64')
    return transferPlan(decodeDisplay(code), p)
  }
  const good = plan(60, { x: 0.335, y: 1 })
  expect(good.after).toEqual({ cardMode: 'always', cardSeconds: 60, cardX: 34, cardY: 100 })
  expect(good.preview.skipped).toBe(1)
  const invalid = plan(61, { x: -1, y: 0.5 })
  expect(invalid.after).toEqual({ cardMode: 'always' })
  expect(invalid.preview.skipped).toBe(3)
})
it('reads only mapped keys from their declared Folia settings v1 group', () => {
  const p = empty().prefs
  const file = {
    format: 'folia-settings',
    version: 1,
    settings: {
      player: { player_bottom_bar_offset: 16, hide_player_progress_bar: true },
      lyrics: { lyrics_keep_provider_word_timing: false },
      playback: { folia_shuffle_round_no_repeat: !p.shuffleRoundNoRepeat, folia_crossfade_max_sec: 300 },
      storage: { proxy: 'https://example.org', cacheLimit: 1, historyDays: 1, player_bottom_bar_offset: 30 }
    },
    appearance: { stageTrackPillMode: 'auto', stageTrackPillTimeoutSec: 9 }
  }
  const plan = transferPlan(JSON.stringify(file), p)
  expect(plan.preview.skipped).toBe(5)
  expect(selectedPatch(plan, plan.preview.token, ['appearance'], p)).toEqual({
    barLift: 16,
    hideAudioProgress: true,
    cardMode: 'timed',
    cardSeconds: 9
  })
  expect(selectedPatch(plan, plan.preview.token, ['playback'], p)).toEqual({
    shuffleRoundNoRepeat: !p.shuffleRoundNoRepeat
  })
  expect(() => transferPlan(JSON.stringify({ ...file, version: 2 }), p)).toThrow()
})
it('limits new subfolder rules to the directory approved in the current library', async () => {
  const selected = { id: '1'.repeat(64), file: 'draft/.foliaignore' }
  const lib = { s: empty(), scans: {} } as unknown as Library
  mkdirSync(join(root, 'draft'))
  const open = { type: 'catalogFile' as const, action: 'read' as const, ...selected }
  expect((await editIgnore(lib, root, open, () => true)).error).toBeTruthy()
  expect((await editIgnore(lib, root, open, () => true, selected)).version).toBe('new')
  expect(
    (await editIgnore(lib, root, { ...open, id: '2'.repeat(64) }, () => true, selected)).error
  ).toBeTruthy()
  expect(
    commandSchema.safeParse({ type: 'catalogFile', action: 'choose', id: selected.id, file: selected.file })
      .success
  ).toBe(false)
})
it('respects nested negations and in-app overrides, then refuses stale or unsafe disk rules', async () => {
  mkdirSync(join(root, 'nested'))
  writeFileSync(join(root, 'nested', '.foliaignore'), '!keep.wav')
  const tracks = ['nested/keep.wav', 'nested/skip.wav', 'app.wav', 'other.mp3'].map((id) => ({
    id,
    path: join(root, id)
  }))
  expect(
    await ignoreImpact(root, '.foliaignore', '*.wav', { ...emptyFolder(), rules: '!app.wav' }, tracks)
  ).toEqual({ added: ['nested/skip.wav'], restored: [] })
  const source = await ignoreSource(root, '.foliaignore')
  await writeIgnore(root, '.foliaignore', '*.wav', source.version, () => true)
  const loaded = await ignoreSource(root, '.foliaignore')
  expect(loaded.text).toBe('*.wav')
  await writeIgnore(root, '.foliaignore', '*.mp3', loaded.version, () => true)
  expect(readFileSync(join(root, '.foliaignore'), 'utf8')).toBe('*.mp3')
  await expect(writeIgnore(root, '.foliaignore', '*.m4a', loaded.version, () => true)).rejects.toThrow()
  await expect(writeIgnore(root, '../.foliaignore', '*.wav', 'new', () => true)).rejects.toThrow()
  linkSync(join(root, '.foliaignore'), join(root, 'other'))
  await expect(ignoreSource(root, '.foliaignore')).rejects.toThrow()
  expect(readFileSync(join(root, 'other'), 'utf8')).toBe('*.mp3')
})
it('confirms separately before saving and removing only newly affected local entries', async () => {
  const s = empty()
  const local = { id: 'local', ids: ['A'], title: 'Local', kind: 'local' as const }
  const other = { id: 'p', ids: ['A'], title: 'Favourites', kind: 'collection' as const }
  s.lists = [local, other]
  const lib = {
    s,
    folderSettings: {},
    scans: {},
    data: { A: { id: 'A', path: join(root, 'A.wav'), title: 'A' } }
  } as unknown as Library
  const command = {
    type: 'catalogFile' as const,
    id: 'a'.repeat(64),
    file: '.foliaignore',
    version: 'new',
    text: '*.wav'
  }
  const plan = await editIgnore(lib, root, { ...command, action: 'preview' }, () => true)
  expect(plan.impact).toEqual({ count: 1, restored: 0, songs: ['A'], lists: ['Favourites'] })
  vi.mocked(ask).mockResolvedValueOnce('cancel')
  await editIgnore(lib, root, { ...command, action: 'remove' }, () => true)
  expect((await ignoreSource(root, '.foliaignore')).version).toBe('new')
  expect(local.ids).toEqual(['A'])
  expect(await editIgnore(lib, root, { ...command, action: 'remove' }, () => true)).toEqual({ saved: true })
  expect(local.ids).toEqual([])
  expect(other.ids).toEqual(['A'])
})
