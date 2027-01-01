import { _electron as electron } from 'playwright'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

// 仅写独立资料。操作真实控件后从主进程核对设置，关闭窗口前不重写资料文件。
const root = resolve('.scratch/runs')
mkdirSync(root, { recursive: true })
const profile = mkdtempSync(join(root, 'options-'))
const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden', LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const pages = {
  playback: ['rememberLongMedia', 'longMediaMinutes', 'resumeRewindSeconds', 'volumeStepPercent',
    'previousBehavior', 'queueInitialTab', 'highContrastCaptions'],
  desktop: ['privateControls'],
  lyrics: ['lyricCopyMode', 'lyricMouseSeek', 'lyricPreviewStart', 'deskCountdownSeconds', 'deskToolbarResponse'],
  mini: ['islandWheelVolume', 'islandFocusHideMs'],
  appearance: ['wallDensity', 'audioIdleMs', 'noticeDuration', 'tooltipDelay'],
  sources: ['failedSkipSeconds'],
  local: ['newFolderAudioOnly', 'metadataIntervalMs', 'historyRepeatMinutes'],
  downloads: ['embedDownloadCover'],
  search: ['pauseSearchHistoryInPrivate', 'pauseSuggestionsInPrivate', 'suggestionDelayMs', 'searchExcludedSources',
    'searchAssistance', 'autoLoadNetworkPages', 'discoveryRepeat'],
  shortcuts: ['commandUsage'],
  general: ['browseRetentionDays', 'homeRefreshSeconds'],
  output: ['outputPriority']
}
const seed = {
  autoCheckUpdates: false, hotSearch: false, reduce: true, language: 'zh', languageSystem: false,
  autoResume: false, deskCountdown: true, foliaAutoHide: true, rememberLongMedia: true, miniVolumeStep: 5,
  skipFailed: true, suggest: true, searchLimit: 50
}
writeFileSync(join(profile, 'library.json'), JSON.stringify({ version: 1, lists: [], data: {}, prefs: seed }))
// 任务面板的实际写入另由对应场景覆盖。此处单独改变这些值，验证跨面板的重置范围。
const presets = {
  playback: { sleepDefaultMinutes: 47, practiceDefaultBpm: 92, practiceDefaultBeats: 6 },
  search: { commentInitialOrder: 'hot' },
  local: { reportInitialPeriod: 'month', annualAutoAdvance: false },
  lyrics: { movieDefaultCodec: 'prores', movieDefaultPortrait: true, movieDefaultSize: 1080,
    movieDefaultFps: 60, movieDefaultPlacement: 'center' }
}
const original = {}
const edited = {}
const segmentLabels = {}
const errors = []
let w
const send = command => w.evaluate(c => window.light.send(c), command)
const prefs = () => w.evaluate(async () => (await window.light.initial()).prefs)
const row = key => w.locator('.pref-page [data-pref="' + key + '"]').first()
const go = async page => {
  await w.locator('.pref-grid nav [data-page="' + page + '"]').click()
  await w.locator('.pref-page[data-page="' + page + '"]').waitFor()
}
const changed = async (key, old) => {
  await w.waitForFunction(async ([key, old]) => (await window.light.initial()).prefs[key] !== old, [key, old])
  return (await prefs())[key]
}
async function toggle(key) {
  const before = (await prefs())[key]
  const box = row(key).locator('input[type=checkbox]').first()
  await box.click()
  assert.equal(await changed(key, before), !before)
  await w.waitForFunction(([key, expected]) =>
    document.querySelector('.pref-page [data-pref="' + key + '"] input[type=checkbox]')?.checked === expected, [key, !before])
  assert.equal(await box.isChecked(), !before)
}
async function edit(key) {
  const field = row(key)
  await field.waitFor()
  const value = (await prefs())[key]
  original[key] = value
  const oldLabel = await field.evaluate(el => el.querySelector('button[aria-pressed=true]')?.textContent.trim())
  const kind = await field.evaluate(el => {
    if (el.querySelector('input[type=checkbox]')) return 'check'
    if (el.querySelector('input[type=range]')) return 'range'
    if (el.querySelector('select')) return 'select'
    return 'segment'
  })
  if (key === 'searchExcludedSources') {
    const first = field.locator('input[type=checkbox]').first()
    await first.uncheck()
    assert.ok(await changed(key, value))
    await field.getByRole('button', {name: '恢复全部音源'}).click()
    await field.locator('input:checked').first().waitFor()
    await w.waitForFunction(async () => (await window.light.initial()).prefs.searchExcludedSources === '')
    await first.uncheck()
  } else if (kind === 'check') await toggle(key)
  if (kind === 'select') {
    const select = field.locator('select').first()
    assert.ok(await select.isEnabled(), key)
    const next = await select.evaluate(el => [...el.options].find(o => !o.disabled && !o.selected)?.value)
    assert.notEqual(next, undefined, key)
    await select.selectOption(next)
  }
  if (kind === 'range') {
    const range = field.locator('input[type=range]').first()
    await range.focus()
    await range.press('ArrowRight')
  }
  if (kind === 'segment') {
    const next = field.locator('.segments button[aria-pressed=false]:enabled').first()
    await next.click()
    if (key === 'browseRetentionDays') {
      const confirm = w.locator('dialog.decision[open] [data-answer="confirm"]')
      await confirm.waitFor()
      await w.keyboard.press('Escape')
      await confirm.waitFor({state: 'hidden'})
      assert.equal((await prefs())[key], value)
      await next.click()
      await confirm.click()
    }
  }
  edited[key] = await changed(key, value)
  if (kind === 'segment') {
    await w.waitForFunction(([node, old]) => {
      const b = node.querySelector('button[aria-pressed=true]')
      return !!b && b.textContent.trim() !== old
    }, [await field.elementHandle(), oldLabel])
    segmentLabels[key] = await field.locator('button[aria-pressed=true]').first().innerText()
  }
  console.log('CHANGED', key, value, edited[key])
}
async function gate(parent, child) {
  const saved = (await prefs())[child]
  await toggle(parent)
  await w.waitForFunction(key => {
    const el = document.querySelector('.pref-page [data-pref="' + key + '"]')
    return !!el?.querySelector('select:disabled, input:disabled')
  }, child)
  assert.equal((await prefs())[child], saved)
  await toggle(parent)
  assert.equal((await prefs())[child], saved)
}
async function launch(action) {
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  try {
    w = await app.firstWindow()
    w.setDefaultTimeout(10000)
    w.on('pageerror', e => errors.push(e.message))
    await w.locator('main').waitFor()
    await w.keyboard.press('Escape')
    await w.getByRole('button', { name: '设置', exact: true }).first().click()
    await w.locator('.pref-grid nav').waitFor()
    await action()
  } catch (error) {
    await w?.screenshot({ path: join(profile, 'failure.png') }).catch(() => {})
    console.error('Profile', profile)
    throw error
  } finally {
    await app.close()
  }
}
await launch(async () => {
  const s = await w.evaluate(() => window.light.initial())
  const find = w.locator('.pref-search input')
  for (const [term, label] of [
    ['长音频', '记住多长的节目'], ['播客', '记住多长的节目'], ['音量步长', '每次调节音量（百分点）'],
    ['评论分页', '评论每批条数'], ['每页数量', '搜索与推荐每批条数'], ['关键词高亮', '强调搜索结果中的关键词']
  ]) {
    await find.fill(term)
    await w.locator('.pref-results strong').filter({ hasText: label }).first().waitFor()
  }
  await find.fill('')
  await w.locator('.pref-results').waitFor({ state: 'hidden' })
  const localDefaults = Object.assign({}, ...Object.values(presets))
  for (const key of Object.keys(localDefaults)) original[key] = s.prefs[key]
  assert.equal(await send({type: 'settings', patch: localDefaults}), '')
  Object.assign(edited, localDefaults)
  if (!s.nativeOutput) {
    console.log('UNAVAILABLE outputPriority')
    delete pages.output
  } else await send({type: 'settings', patch: {output: 'exclusive', autoRate: false, depth: 'S16LE'}})
  for (const [page, keys] of Object.entries(pages)) {
    await go(page)
    if (page === 'playback') await gate('rememberLongMedia', 'longMediaMinutes')
    if (page === 'sources') {
      await gate('skipFailed', 'failedSkipSeconds')
      const source = w.locator('[data-account=NC]').first()
      await source.waitFor()
      const choice = source.locator('.login-storage input')
      if (await choice.count()) {
        await choice.uncheck()
        assert.equal(await choice.isChecked(), false)
        assert.equal(await source.getAttribute('data-phase'), 'guest')
        console.log('SESSION login choice')
      } else await source.getByText(/仅本次.*安全存储/).waitFor()
    }
    if (page === 'lyrics') await gate('deskCountdown', 'deskCountdownSeconds')
    if (page === 'search') await gate('suggest', 'pauseSuggestionsInPrivate')
    for (const key of keys) {
      console.log('EDIT', page, key)
      if (key === 'rememberLongMedia') continue
      await edit(key)
    }
    if (page === 'shortcuts') {
      await w.getByRole('button', { name: '清除命令使用记录' }).click()
      await w.locator('dialog.decision[open] [data-answer="confirm"]').click()
      await w.getByText('已清除使用记录').first().waitFor()
    }
    if (page === 'playback') {
      await edit('rememberLongMedia')
      const before = await prefs()
      await send({ type: 'volumeStep', direction: before.volume > 0.9 ? -1 : 1 })
      assert.equal(Math.round(Math.abs((await prefs()).volume - before.volume) * 100), edited.volumeStepPercent)
    }
  }
  await go('graphics')
  await w.locator('.pref-page button.link').filter({hasText: '频谱设置'}).click()
  await w.locator('.backdrop.spectrum').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('.backdrop.spectrum').waitFor({state: 'hidden'})
})
await launch(async () => {
  const after = await prefs()
  for (const [key, value] of Object.entries(edited)) assert.equal(after[key], value, 'restart ' + key)
  console.log('RESTART', Object.keys(edited).length)
  for (const [page, keys] of Object.entries(pages)) {
    await go(page)
    for (const key of keys) {
      const control = row(key)
      await control.waitFor()
      const match = await control.evaluate((el, [expected, label]) => {
        if (el.dataset.pref === 'searchExcludedSources') return !el.querySelector('input[type=checkbox]').checked
        const input = el.querySelector('input, select')
        if (input?.type === 'checkbox') return input.checked === expected
        if (input) return input.value === String(expected)
        return el.querySelector('.segments button[aria-pressed=true]')?.innerText === label
      }, [edited[key], segmentLabels[key]])
      assert.ok(match, 'visible state ' + key)
    }
  }
  // 先逐页核对回显，再重置。歌词页重置可能关闭 Folia 自动隐藏，使外观页等待时间不再可见。
  for (const [page, keys] of Object.entries(pages)) {
    await go(page)
    const reset = w.locator('.pref-page-reset')
    await reset.click()
    await w.locator('dialog.decision[open] [data-answer="confirm"]').click()
    await w.locator('.pref-page-reset[aria-disabled="true"][aria-busy="false"]').waitFor()
    const resetPrefs = await prefs()
    const affected = [...keys, ...Object.keys(presets[page] || {})]
    for (const key of affected) assert.equal(resetPrefs[key], original[key], 'reset ' + key)
    console.log('RESET', page, affected.length)
  }
})
await launch(async () => {
  const after = await prefs()
  for (const [key, value] of Object.entries(original)) assert.equal(after[key], value, 'reset restart ' + key)
})
assert.deepEqual(errors, [])
console.log('PASS', Object.keys(edited).length, 'settings, dependencies, restart, reset and second restart')
