import { test, expect } from 'vitest'
import { readBehavior } from '../../src/core/behavior'
import { browsePaused, discoverSource, launchPage, listMemoryKey, maxEntries, readMemory, rememberSearch, viewId } from '../../src/core/browseMemory'
import { update } from '../../src/main/preferences/preferences'
import { empty } from '../../src/shared/model'
import { sourceSections } from '../../src/shared/sourceSections'

test('旧版隐藏来源不覆盖有效默认值、推荐页和分类记忆', () => {
  const s = empty()
  update(s.prefs, { defaultSource: 'WM', fixedSource: 'WM' })
  expect(s.prefs).toMatchObject({ defaultSource: 'ALL', fixedSource: '' })
  update(s.prefs, { defaultSource: 'QQ', fixedSource: 'KG', rememberSources: true })
  update(s.prefs, { defaultSource: 'WM', fixedSource: 'WM' })
  expect(s.prefs).toMatchObject({ defaultSource: 'QQ', fixedSource: 'KG' })
  expect(discoverSource('WM', 'WM')).toBe('NC')
  expect(discoverSource('WM', 'KG')).toBe('KG')
  expect(discoverSource('ALL', 'WM')).toBe('ALL')
  expect(discoverSource('QQ', 'KG')).toBe('QQ')
  rememberSearch(s, 'music', 'NC', '旧歌')
  rememberSearch(s, 'music', 'WM', '原件')
  expect(s.sourceMemory.music).toBe('NC')
})

test('按旧版编号导入偏好时跳过隐藏来源，保留同批的有效分类', () => {
  const { prefs } = empty()
  prefs.defaultSource = 'KG'
  const { sourceMemory } = readBehavior({
    behavior: { defaultSource: 19, 'source.MUSIC': 19, 'source.ARTIST': 2 }
  }, prefs)
  expect(prefs.defaultSource).toBe('KG')
  expect(sourceMemory).toEqual({ artist: 'QQ' })
})

test('startup follows the selected strategy and falls back when its target vanishes', () => {
  const s = empty()
  s.navigation = { page: 'liked', favorite: 'album' }
  expect(launchPage(s)).toMatchObject({ page: 'liked', favorite: 'album' })
  s.navigation = { page: 'discover', favorite: 'song', section: sourceSections('KG')[0].kind }
  update(s.prefs, { rememberSources: false })
  expect(launchPage(s).section).toBeUndefined()
  s.navigation = { page: 'liked', favorite: 'album' }
  update(s.prefs, { rememberTabs: false })
  expect(launchPage(s).favorite).toBe('song')
  update(s.prefs, { rememberLibraryPage: false, fixedPage: 'liked', fixedSection: 'mv' })
  expect(launchPage(s)).toMatchObject({ page: 'liked', favorite: 'mv' })
  update(s.prefs, { fixedPage: 'discover', fixedSource: 'QQ', fixedSection: sourceSections('KG')[0].kind })
  expect(launchPage(s).section).toBeUndefined()
  update(s.prefs, { recommendTabEnabled: false })
  expect(launchPage(s).page).toBe('local')
  update(s.prefs, { fixedPage: 'removed' })
  expect(launchPage(s).page).toBe('local')
  update(s.prefs, { fixedPage: 'a'.repeat(161), fixedSource: 'unknown', fixedSection: 'bad\nsection' })
  expect(s.prefs.fixedPage).toBe('removed')
  expect(s.prefs.fixedSource).toBe('QQ')
  expect(s.prefs.fixedSection).not.toContain('\n')
})

test('drafts and details are opt-in, and either privacy mode suspends recording', () => {
  const { prefs } = empty()
  expect([prefs.rememberSearchText, prefs.rememberDetails, prefs.rememberFilterText]).toEqual([false, false, false])
  expect(browsePaused({ prefs })).toBe(false)
  expect(browsePaused({ prefs, privateSession: true })).toBe(true)
  expect(browsePaused({ prefs: { ...prefs, historyPrivate: true } })).toBe(true)
  expect(browsePaused({ prefs: { ...prefs, privateBrowsing: false }, privateSession: true })).toBe(false)
  expect(listMemoryKey('liked')).toMatch(/^favorites\./)
  expect(listMemoryKey('local')).toMatch(/^local\./)
  expect(listMemoryKey('secret')).not.toContain('secret')
  expect(viewId('A')).not.toEqual(viewId('B'))
})

test('malformed, expired and oversized browsing records are discarded independently', () => {
  const now = Date.now()
  const good = { kind: 'tab', key: 'local.view', value: 'albums', at: now }
  const raw = JSON.stringify([null, {}, { ...good, kind: 'constructor' }, { ...good, value: 3 },
    { ...good, at: now + 120000 }, { ...good, at: now - 90 * 86400000 },
    { ...good, value: 'x'.repeat(1025) }, good])
  expect([...readMemory(raw, now).values()]).toEqual([good])
  expect(readMemory('{broken').size).toBe(0)
  const many = Array.from({ length: maxEntries + 1 }, (_, i) => ({ ...good, key: String(i) }))
  const saved = readMemory(JSON.stringify(many), now)
  expect(saved.size).toBe(maxEntries)
  expect(saved.has('tab:0')).toBe(false)
})
