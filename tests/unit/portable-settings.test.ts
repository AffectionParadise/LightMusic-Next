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
it('applies the decoded wall and broadcast fields only after selecting the appearance group', () => {
  const prefs = empty().prefs
  const code = 'folia-theme://' + Buffer.from(JSON.stringify({
    stpo:true, lwse:true, lwsc:true, lwss:'hatch', lwbl:true, lwbb:true, lwsd:'auto-reverse', lbco:true
  })).toString('base64')
  const plan = transferPlan(decodeDisplay(code), prefs)
  const expected = {
    cardInObs:true, wallStack:true, wallClear:true, wallStyle:'hatch', wallLyrics:true,
    wallBlur:true, wallDirection:'auto-reverse', wallBadge:true
  }
  expect(plan.preview.skipped).toBe(0)
  expect(plan.preview.groups.map(g => [g.id, g.changes.length])).toEqual([['appearance',8]])
  expect(selectedPatch(plan, plan.preview.token, ['lyrics'], prefs)).toEqual({})
  expect(selectedPatch(plan, plan.preview.token, ['appearance'], prefs)).toEqual(expected)
  expect(() => selectedPatch(plan, plan.preview.token, ['appearance'], { ...prefs, wallBadge:true })).toThrow('Preferences changed')
})

it('previews each combination of generation and switching as one atomic theme choice', () => {
  for (const current of ['off','manual','auto']) {
    for (const switching of [true,false,undefined]) for (const generating of [true,false,undefined]) {
      const prefs = { ...empty().prefs, songThemeMode:current }
      const plan = transferPlan(JSON.stringify({
        songThemeAutoSwitchEnabled:switching, songThemeAutoGenerateEnabled:generating,
        themeGenerationSource:'cover', showSubtitleTranslation:prefs.translation
      }), prefs)
      const expected = generating ? 'auto' : switching === false || (switching === undefined && current === 'off')
        ? 'off' : generating === false || current !== 'auto' ? 'manual' : 'auto'
      const actual = selectedPatch(plan, plan.preview.token, ['appearance'], prefs)
      expect(plan.preview.groups.flatMap(group => group.changes)).toEqual(current === expected ? [] :
        [{ key:'songThemeMode', from:current, to:expected }])
      expect(actual).toEqual(current === expected ? {} : { songThemeMode:expected })
      expect(selectedPatch(plan, plan.preview.token, [], prefs)).toEqual({})
    }
  }
  const ai = transferPlan(JSON.stringify({
    songThemeAutoSwitchEnabled:false, songThemeAutoGenerateEnabled:true, themeGenerationSource:'ai'
  }), empty().prefs)
  expect(ai.preview.skipped).toBe(2)
  expect(ai.after).toEqual({})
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
  expect(good.after).toEqual({ cardMode: 'always', cardSeconds: 60, cardX: 34, cardY: 100, cardInObs: true })
  expect(good.preview.skipped).toBe(0)
  const invalid = plan(61, { x: -1, y: 0.5 })
  expect(invalid.after).toEqual({ cardMode: 'always', cardInObs: true })
  expect(invalid.preview.skipped).toBe(2)
})
it('reads wall settings only in a v1 home bundle and rejects incompatible scale and color values', () => {
  const prefs = empty().prefs
  const plan = (home: object) => transferPlan(JSON.stringify({
    format:'folia-settings',version:1,settings:{ home, player:{ library_suite:'grid' } }
  }),prefs)
  const valid = plan({
    grid3d_card_style:'card', library_suite:'bravais', library_wall_look:'partial',
    library_wall_windows_per_block:4, gridview_min_card_scale:0.7, gridview_min_card_opacity:0.4,
    gridview_square_cards:true, gridview_full_bleed_cover:true, lattice_vignette:true,
    lattice_auto_focus_on_song_change:false, lattice_poster_tint_enabled:true,
    lattice_poster_tint_use_custom_color:true, lattice_poster_tint_color:'#fe0088', lattice_poster_tint_intensity:0.33
  })
  expect(valid.preview.skipped).toBe(1)
  expect(selectedPatch(valid,valid.preview.token,['appearance'],prefs)).toEqual({
    wallCard:true,wallSuite:'bravais',wallLook:'partial',wallWindows:4,wallMinSize:70,wallMinOpacity:40,
    wallSquare:true,wallBleed:true,wallVignette:true,wallFollow:false,
    wallTint:'custom',wallColor:'#fe0088',wallTintAmount:33
  })
  const invalid = plan({ gridview_min_card_scale:0.2, library_suite:'unregistered',
    lattice_poster_tint_color:'url(x)', lattice_poster_tint_intensity:5, library_wall_windows_per_block:10 })
  expect(invalid.after).toEqual({})
  expect(invalid.preview.skipped).toBe(6)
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
