import { afterEach, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { commandSchema } from '../../src/main/commands'
import { answerDecision, connectDecisions, disconnectDecisions } from '../../src/main/decision'
import { deleteArchivedTheme } from '../../src/main/preferences/deleteTheme'
import { picture } from '../../src/shared/appearance'
import { empty } from '../../src/shared/model'
import catalog from '../../src/shared/catalog.json'

const id = '12345678-abcd-0000-0000-123456789abc'
const image = id + '.png'
const command = { type: 'deleteTheme', id }
let profile: string
function fixture() {
  profile = mkdtempSync(join(tmpdir(), 'lm-theme-remove-'))
  const s = empty()
  s.themes = [{ ...catalog.themes[0], id, image }]
  s.themeArchive = [id]
  s.themeStars = [id, 'day', id]
  s.themeRecent = ['day', id]
  s.prefs.songThemes = { a: id, b: 'day', c: '#aabbcc', d: '-' }
  const file = join(profile, 'themes', image)
  const save = vi.fn()
  const refresh = vi.fn()
  const run = () => deleteArchivedTheme(s, profile, id, save, refresh)
  connectDecisions(({ token }) => answerDecision(token, 'confirm'))
  return { s, file, run, save, refresh }
}
afterEach(() => {
  disconnectDecisions()
  if (profile) rmSync(profile, { recursive: true, force: true })
})

it('accepts legacy IDs but rejects paths, malformed IDs and extra command fields', () => {
  expect(commandSchema.parse(command)).toEqual(command)
  for (const bad of [{ id: '' }, { id: 'default' }, { id: '../a' }, { id: 42 }, { image }, { confirm: true }])
    expect(commandSchema.safeParse({ ...command, ...bad }).success).toBe(false)
})

it('does not prompt for built-in, unarchived, ambiguous or missing themes', async () => {
  const { s, run, save, refresh } = fixture()
  const prompt = vi.fn()
  connectDecisions(({ token }) => { prompt(); answerDecision(token, 'confirm') })
  s.themeArchive = []
  await run()
  s.themeArchive = [id, 'default']
  s.themes.push(s.themes[0], catalog.themes[0])
  await run()
  await deleteArchivedTheme(s, profile, 'default', save, refresh)
  s.themes = []
  await run()
  expect(prompt).not.toHaveBeenCalled()
  expect(save).not.toHaveBeenCalled()
})

it('rechecks the same archived object after confirmation', async () => {
  const { s, run, save } = fixture()
  connectDecisions(({ token }) => {
    s.themes = [{ ...s.themes[0], zh: '另一主题' }]
    answerDecision(token, 'confirm')
  })
  await run()
  expect(save).not.toHaveBeenCalled()
  expect(s.themes[0].zh).toBe('另一主题')
})

it('rolls back all records and leaves the file intact on save failure', async () => {
  const { s, file, run, save } = fixture()
  mkdirSync(join(profile, 'themes'))
  writeFileSync(file, 'test')
  s.prefs.theme = id
  const before = structuredClone(s)
  save.mockImplementation(() => { throw Error('disk full') })
  expect(await run()).toContain('保存失败')
  expect(s).toEqual(before)
  expect(existsSync(file)).toBe(true)
})

it.each(['archived copy', 'scene', 'preset', 'wallpaper'])('keeps the image referenced by a %s', async (ref) => {
  const { s, file, run } = fixture()
  mkdirSync(join(profile, 'themes'))
  writeFileSync(file, 'test')
  if (ref === 'scene') s.scenes.home = { ...picture, image }
  if (ref === 'preset') s.designs = [{ name: 'test', value: { ...picture, image } }]
  if (ref === 'wallpaper') s.wallpaper = image
  if (ref === 'archived copy') {
    s.themes.push({ ...s.themes[0], id: 'other' })
    s.themeArchive.push('other')
  }
  await run()
  expect(s.themes.some((t) => t.id === id)).toBe(false)
  expect(existsSync(file)).toBe(true)
})

it('keeps unrelated records and tolerates an already missing image', async () => {
  const { s, run } = fixture()
  s.prefs.theme = id
  expect(await run()).toContain('已永久删除')
  expect(s.prefs.theme).toBe('default')
  expect(s.prefs.songThemes).toEqual({ b: 'day', c: '#aabbcc', d: '-' })
  expect(s.themeArchive).toEqual([])
  expect(s.themeStars).toEqual(['day'])
  expect(s.themeRecent).toEqual(['day'])
})

it('does not follow a linked theme directory or delete paths from a modified profile', async () => {
  const { s, run } = fixture()
  const other = join(profile, 'other')
  mkdirSync(other)
  writeFileSync(join(other, image), 'kept')
  writeFileSync(join(profile, image), 'kept')
  symlinkSync(other, join(profile, 'themes'), 'junction')
  const theme = s.themes[0]
  expect(await run()).toContain('清理失败')
  expect(existsSync(join(other, image))).toBe(true)
  s.themes = [{ ...theme, image: '../' + image }]
  s.themeArchive = [id]
  await run()
  expect(existsSync(join(profile, image))).toBe(true)
})

it('removes both song palettes and their shared binding after confirmation', async () => {
  const { s, run, save } = fixture()
  const colors = { name: 'Test', accent: '#4477aa', spectrum: '#4477aa' }
  s.themes[0].image = ''
  s.themes[0].folia = {
    light: { ...colors, mode: 'LIGHT', background: '#ffffff', textPrimary: '#000000', lyricHighlight: '#111111' },
    dark: { ...colors, mode: 'DARK', background: '#000000', textPrimary: '#ffffff', lyricHighlight: '#dddddd',
      wordColors: [{ word: 'private-fragment', color: '#ffffff' }] }
  }
  await run()
  expect(save).toHaveBeenCalledOnce()
  expect(s.themes).toEqual([])
  expect(s.prefs.songThemes).toEqual({ b: 'day', c: '#aabbcc', d: '-' })
  expect(s.themeArchive).not.toContain(id)
  expect(s.themeStars).not.toContain(id)
  expect(s.themeRecent).not.toContain(id)
})
