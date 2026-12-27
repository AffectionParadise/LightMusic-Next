import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

const profile = mkdtempDisposableSync(join(tmpdir(), 'light-folia-presentation-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
let app
try {
  writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
    version: 1, lists: [], data: {}, prefs: { autoCheckUpdates: false }
  }))
  app = await launch()
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const click = name => w.getByRole('button', { name, exact: true }).first().click()
  const prefs = () => w.evaluate(async () => (await window.light.initial()).prefs)
  const changed = (key, value) => w.waitForFunction(async ([key, value]) =>
    (await window.light.initial()).prefs.foliaDisplay[key] === value, [key, value])
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await click('设置')
  await w.locator('.pref-grid nav button').nth(1).click()
  const panel = w.locator('.folia-presentation')
  await panel.locator('> button').click()
  const options = panel.locator('.folia-presentation-fields')
  for (const id of ['common', 'latent', 'monet', 'nomand', 'sora', 'host']) {
    await options.locator('[data-value="' + id + '"]').click()
    await changed('background', id)
  }
  for (const [name, key] of [['主题关键词着色', 'keywords'], ['和声底色', 'harmonyShade'], ['显示和声', 'harmony']]) {
    await options.getByRole('checkbox', { name, exact: true }).uncheck()
    await changed(key, false)
  }
  await options.locator('[data-value=current]').click()
  await changed('rows', 'current')
  await options.locator('[data-value=next]').last().click()
  await changed('rows', 'current+next')
  await options.locator('[data-value=romanization]').last().click()
  await changed('rows', 'current+next+romanization')
  await options.getByRole('checkbox',{name:'模糊播放页标题栏背景'}).check()
  await changed('headerBlur',true)
  const hall = options.getByRole('checkbox',{name:'影厅放映'})
  await hall.check()
  await options.locator('[data-value=back]').click()
  await options.locator('[data-value=high]').click()
  await options.getByRole('checkbox',{name:'影厅开灯'}).check()
  await options.getByRole('checkbox',{name:'暂停后落幕'}).uncheck()
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.cinema?.curtainsOnPause===false)
  assert.deepEqual((await prefs()).foliaDisplay.cinema,{
    enabled:true,quality:'high',seat:'back',houseLights:true,curtainsOnPause:false,spatial:false
  })
  await hall.uncheck()
  console.log('PASS cinema settings and exit')
  await options.getByRole('button',{name:'舞台字体与字重'}).click()
  const mainFace = options.getByLabel('主词字体',{exact:true})
  await mainFace.fill('url(x)')
  await options.getByRole('alert').waitFor()
  await mainFace.fill('Face One, Noto Sans')
  await mainFace.press('Enter')
  await options.getByRole('checkbox',{name:'副轨跟随主词字体'}).uncheck()
  const subtitleFace = options.getByLabel('副轨字体',{exact:true})
  await subtitleFace.fill('Face Two')
  await subtitleFace.press('Enter')
  await w.waitForFunction(async ()=>(await window.light.initial()).prefs.foliaDisplay.fonts?.subtitleFontFamily==='Face Two')
  assert.deepEqual((await prefs()).foliaDisplay.fonts, {
    lyricsCustomFontFamily:'Face One',lyricsFontFallbackFamilies:['Noto Sans'],
    subtitleFontInheritsLyrics:false,subtitleFontFamily:'Face Two'
  })
  await options.getByRole('button',{name:'还原舞台字体'}).click()
  await changed('fonts',undefined)
  console.log('PASS header blur, font rejection, separate families and reset')
  await w.keyboard.press('Escape')
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  const buttons = w.locator('.folia-pool-actions')
  await buttons.locator('[aria-expanded]').click()
  const pool = w.locator('.folia-pool')
  const count = catalog.styles.length - 1
  assert.equal(await pool.getByRole('checkbox').count(), count)
  await pool.getByRole('checkbox', { name: '米偌', exact: true }).uncheck()
  await w.waitForFunction(async n => (await window.light.initial()).prefs.foliaDisplay.pool.length === n, count - 1)
  const before = await prefs()
  assert.ok(!before.foliaDisplay.pool.includes('miro'))
  await buttons.getByRole('button', { name: '全部参与', exact: true }).click()
  await w.waitForFunction(async () => !(await window.light.initial()).prefs.foliaDisplay.pool.length)
  const display = { ...before.foliaDisplay, pool: ['miro', 'still'] }
  await w.evaluate(foliaDisplay => window.light.send({ type: 'settings', patch: { style: 'miro', foliaDisplay } }), display)
  await buttons.getByRole('button', { name: '本曲换一个', exact: true }).click()
  await w.waitForFunction(async () => (await window.light.initial()).prefs.style === 'still')
  assert.deepEqual(errors, [])
  await app.close()
  app = await launch()
  const reopened = await app.firstWindow()
  await reopened.locator('main').waitFor()
  const after = await reopened.evaluate(async () => (await window.light.initial()).prefs)
  assert.deepEqual(after.foliaDisplay, display)
  assert.equal(after.style, 'still')
  console.log('PASS', count, 'effects, background selection, independent switches, three rows, shuffle and restart')
} finally {
  await app?.close()
  profile.remove()
}
