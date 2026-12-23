import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync, linkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { empty } from '../../src/shared/model'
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
  root = mkdtempSync(join(tmpdir(), 'lightmusic-portable-'))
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
