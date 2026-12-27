import '../helpers/test-output.mjs'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folium-tools-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const options = { args: [resolve('.'), '--mute-audio'], env }
const ids = ['a','b','c','d','e','f'].map(c => c.repeat(64))
const duration = 75
const wave = guideWave(duration)
const pool = ['classic', 'sonnet', 'mod:lyrics-motion-picker:picker', 'mod:lyrics-motion-custom:custom']
const data = Object.fromEntries(ids.map((id, index) => {
  const path = join(profile.path, id + '.wav')
  if (index === 5) {
    const pulse = guideWave(duration)
    for (let i = 44; i < pulse.length; i += 2) {
      const t = ((i - 44) / 2) % 22050
      pulse.writeInt16LE(t < 1800 ? Math.round(12000 * Math.sin(t * 0.1) * Math.exp(-t / 480)) : 0,i)
    }
    writeFileSync(path,pulse)
  } else writeFileSync(path, wave)
  writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]LightMusic ' + index + '\n[00:05.00]秋日回声\n[00:10.00]海面微光\n[00:30.00]Copper sky')
  return [id, { id, path, title: 'LightMusic ' + index, artist: 'Test', format: 'WAV', duration,
    bpm: [72, 100, 125, 160, 83][index], qualityChecked: true }]
}))
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: 'Test', ids }],
  prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, hotSearch: false,
    suggest: false, output: 'browser', followSystemMotion: false, followOS: false, style: 'classic' }
}))
const app = await electron.launch(options)
const page = await app.firstWindow()
const errors = []
page.on('pageerror', e => errors.push(e.message))
page.setDefaultTimeout(12000)
const state = () => page.evaluate(() => window.light.initial())
const prefs = async () => (await state()).prefs
const send = cmd => page.evaluate(c => window.light.send(c), cmd)
const patch = async value => send({ type: 'settings', patch: value })
const style = async () => (await prefs()).style
const play = async index => {
  await send({ type: 'play', ids: [ids[index]] })
  await page.waitForFunction(async id => {
    const s = await window.light.initial()
    return s.queue.find(item => item.key === s.current)?.id === id && s.playing
  }, ids[index])
  return style()
}
const button = name => page.getByRole('button', { name, exact: true }).first()
const display = async change => patch({ foliaDisplay: { ...(await prefs()).foliaDisplay, ...change } })
const director = async change => display({ director: { ...(await prefs()).foliaDisplay.director, ...change } })
try {
  await page.waitForSelector('main')
  await play(0)
  await button('歌词选项').click()
  await page.getByRole('menuitem', { name: '歌词样式' }).click()
  const panel = page.locator('.folia-director')
  const strategy = panel.getByRole('button', { name: /^样式切换/ })
  const range = panel.getByRole('button', { name: /^选择随机范围/ })
  const mark = (target, pseudo) => target.evaluate((el, pseudo) => {
    const style = getComputedStyle(el, pseudo)
    return style.content !== 'none' && style.maskImage !== 'none'
  }, pseudo)
  for (const control of [strategy, range]) {
    assert.equal(await control.getAttribute('aria-expanded'), 'false')
    assert.ok(await mark(control, '::after'))
  }
  for (const name of ['本曲换一个', '全部参与']) {
    assert.equal(await mark(button(name), '::after'), false)
    assert.equal(await mark(button(name), '::before'), false)
  }
  await strategy.press('Enter')
  assert.equal(await strategy.getAttribute('aria-expanded'), 'true')
  const select = async (name, key) => {
    await panel.locator('.segment-setting').getByText(name, { exact: true }).click()
    await page.waitForFunction(async value => (await window.light.initial()).prefs.foliaDisplay.director?.strategy === value, key)
  }
  await select('BPM 导演', 'bpm')
  await panel.locator('.folia-bpm-rule').first().getByText('拆分').click()
  await page.waitForFunction(() => document.querySelectorAll('.folia-bpm-rule').length === 5)
  await panel.locator('.folia-bpm-rule').first().getByText('合并').click()
  await page.waitForFunction(() => document.querySelectorAll('.folia-bpm-rule').length === 4)
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1))
  await panel.locator('.folia-bpm-rule').nth(1).getByText('删除').click()
  await page.waitForFunction(() => document.querySelectorAll('.folia-bpm-rule').length === 3)
  assert.deepEqual((await prefs()).foliaDisplay.director.rules.map(rule => rule.min),[30,120,150])
  await panel.getByText('新增空缺区间').click()
  await page.waitForFunction(() => document.querySelectorAll('.folia-bpm-rule').length === 4)
  assert.deepEqual((await prefs()).foliaDisplay.director.rules[1],{ min:90,max:120,mode:'classic' })
  assert.equal(await panel.locator('.folia-strategy-actions > output').innerText().then(text => text.trim()),'商籁')
  await panel.getByText('×2').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.foliaDisplay.director.corrections[0]?.[1] === 144)
  await panel.getByText('÷2').click()
  await page.waitForFunction(async () => (await window.light.initial()).prefs.foliaDisplay.director.corrections[0]?.[1] === 72)
  await panel.getByRole('button', { name: '使用校正值', pressed: true }).click()
  await panel.getByRole('button', { name: '使用校正值', pressed: false }).waitFor()
  assert.deepEqual((await prefs()).foliaDisplay.director.corrections, [])
  await select('固定随机', 'fixed')
  const pinStyle = panel.getByRole('button', { name: '为本曲固定当前样式' })
  assert.equal(await pinStyle.getAttribute('aria-pressed'), 'false')
  await pinStyle.press('Space')
  await panel.getByRole('button', { name: '为本曲固定当前样式', pressed: true }).waitFor()
  assert.ok(await mark(pinStyle, '::before'))
  assert.equal(await mark(pinStyle, '::after'), false)
  assert.equal(await pinStyle.getAttribute('data-tip'), '取消本曲固定')
  assert.deepEqual((await prefs()).foliaDisplay.director.pins, [[ids[0], 'classic']])
  await pinStyle.click()
  await panel.getByRole('button', { name: '为本曲固定当前样式', pressed: false }).waitFor()
  assert.deepEqual((await prefs()).foliaDisplay.director.pins, [])
  await select('随机池＋', 'bag')
  await range.press('Space')
  assert.equal(await range.getAttribute('aria-expanded'), 'true')
  assert.equal(await strategy.getAttribute('aria-expanded'), 'false')
  await button('仅模组').click()
  await page.waitForFunction(async () => {
    const pool = (await window.light.initial()).prefs.foliaDisplay.pool
    return pool.length > 0 && pool.every(key => key.startsWith('mod:'))
  })
  await button('仅内建').click()
  await page.waitForFunction(async () => {
    const pool = (await window.light.initial()).prefs.foliaDisplay.pool
    return pool.length > 0 && pool.every(key => !key.startsWith('mod:'))
  })
  await button('清空范围').click()
  await page.waitForFunction(async () => !!(await window.light.initial()).prefs.foliaDisplay.director.emptyPool)
  assert.equal(await button('本曲换一个').isDisabled(),true)
  await button('全部参与').click()
  await range.click()
  assert.equal(await range.getAttribute('aria-expanded'), 'false')
  await panel.locator('.folia-pool').waitFor({ state: 'detached' })
  await page.locator('[data-edit=sonnet]').click()
  const sheet = page.frameLocator('.fx-parameters iframe[data-ready]')
  await sheet.getByText('商籁深度精调（K3Panel）', { exact: true }).waitFor()
  const camera = sheet.getByText('相机幅度', { exact: true })
  await camera.waitFor()
  const card = camera.locator('xpath=ancestor::*[.//input[@type="range"]][1]')
  const control = card.locator('input[type=range]').first()
  assert.equal(await control.inputValue(), '1')
  await control.press('ArrowRight')
  await button('仅保存').click()
  await page.locator('.styles').waitFor()
  assert.ok((await prefs()).foliaProfiles.sonnet.section.cameraScale > 1)
  console.log('PASS k3panel · slider saved')
  await page.keyboard.press('Escape')
  await page.locator('.styles').waitFor({ state: 'hidden' })
  await button('设置').click()
  await button('动画与性能').click()
  for (const [key, text] of [['foliaSSAA', '文字和贴图'], ['foliaMSAA', 'WebGL']]) {
    const row = page.locator('[data-pref="' + key + '"]')
    await row.locator('.setting-info').click()
    await row.locator('.setting-description[aria-hidden=false]').waitFor()
    assert.ok((await row.locator('.setting-description').innerText()).includes(text))
    const input = row.locator('input[type=checkbox]')
    assert.ok(!(await input.isChecked()))
    await input.click()
    await page.waitForFunction(async name => (await window.light.initial()).prefs.foliaDisplay.sampling?.[name], key.slice(5).toLowerCase())
    await input.click()
    await page.waitForFunction(async name => (await window.light.initial()).prefs.foliaDisplay.sampling?.[name] === false, key.slice(5).toLowerCase())
  }
  await page.keyboard.press('Escape')
  await page.locator('.pref-grid').waitFor({ state: 'hidden' })
  await display({ pool })
  await patch({ foliaRandom: true })
  const round = []
  for (let i = 1; i <= 4; i++) round.push(await play(i))
  assert.deepEqual(round.sort(), [...pool].sort())
  console.log('PASS random-pool-plus · four unique styles')
  await director({ strategy: 'fixed' })
  const first = await play(0)
  await play(1)
  assert.equal(await play(0), first)
  assert.ok((await prefs()).foliaDisplay.director.memory.some(([key, mode]) => key === ids[0] && mode === first))
  console.log('PASS lyric-style-switcher · pin, unpin and remember')
  await director({ strategy: 'bpm' })
  assert.equal(await play(1), 'classic')
  assert.equal(await play(2), 'sonnet')
  assert.equal(await play(3), 'tempera')
  await play(5)
  const request = (await state()).session
  let live
  const until = Date.now() + 12000
  do {
    const snapshot = await state()
    assert.equal(snapshot.session,request)
    live = snapshot.styleTempo
    if (live?.session === request && live.source !== 'pending') break
    await page.waitForTimeout(80)
  } while (Date.now() < until)
  assert.equal(live?.source, 'estimate', JSON.stringify(live))
  assert.ok(Math.abs(live.bpm - 120) < 0.5 && live.confidence > 0.45)
  assert.equal((await prefs()).foliaDisplay.director.estimates.length,1)
  await play(1)
  await play(5)
  assert.equal((await state()).styleTempo.source,'cache')
  await send({ type: 'styleDirector', action: 'detect', session: (await state()).session })
  await play(3)
  await page.waitForFunction(async () => (await window.light.initial()).styleTempo?.source === 'tag')
  assert.equal(await style(),'tempera')
  console.log('PASS BPM worker, cache and stale recheck', live)
  await director({ corrections: [[ids[4], 124]] })
  assert.equal(await play(4), 'sonnet')
  console.log('PASS bpm-style-director · split, merge, tempo and correction')
  await button('打开播放页').click()
  const pin = page.locator('button.folia-pin')
  await pin.click()
  await page.waitForFunction(() => document.querySelector('.folia-pin')?.getAttribute('aria-pressed') === 'true')
  assert.deepEqual((await prefs()).foliaDisplay.director.pins,[[ids[4],'sonnet']])
  await pin.click()
  await page.waitForFunction(() => document.querySelector('.folia-pin')?.getAttribute('aria-pressed') === 'false')
  await patch({ foliaRandom: false, style: pool[2] })
  const frame = page.frameLocator('main > iframe.folia')
  const canvas = frame.locator('canvas[data-motion=picker]')
  await canvas.waitFor()
  const session = (await state()).session
  for (const [ssaa, msaa] of [[true,false],[false,true],[true,true],[false,false]]) {
    const previous = await canvas.elementHandle()
    await display({ sampling: { ssaa, msaa } })
    await frame.locator(ssaa || msaa ? 'html[data-ssaa]' : 'html:not([data-ssaa])').waitFor({ state: 'attached' })
    await previous.waitForElementState('hidden')
    await canvas.waitFor()
    const info = await canvas.evaluate(el => {
      const gl = document.createElement('canvas').getContext('webgl2', { antialias: false })
      const antialias = gl?.getContextAttributes()?.antialias
      gl?.getExtension('WEBGL_lose_context')?.loseContext()
      return { ssaa: document.documentElement.dataset.ssaa, msaa: document.documentElement.dataset.msaa,
        antialias, ratio: el.width / el.clientWidth }
    })
    if (info.ssaa === 'on') assert.ok(info.ratio >= 1.99)
    if (msaa && info.antialias !== undefined) assert.equal(info.msaa, info.antialias ? 'on' : 'unavailable')
    if (!ssaa && !msaa) assert.equal(info.ssaa, undefined)
    assert.equal((await state()).session, session)
    console.log('PASS antialias-ssaa-msaa', ssaa, msaa, info)
  }
  await display({ sampling: { ssaa:true,msaa:false,autoReload:false,smooth:true } })
  assert.equal(await frame.locator('html').getAttribute('data-ssaa'),null)
  await display({ sampling: { ssaa:true,msaa:false,autoReload:false,smooth:true,revision:1 } })
  await frame.locator('html[data-ssaa=on]').waitFor({ state: 'attached' })
  assert.equal((await state()).session,session)
  await display({ sampling: { ssaa:false,msaa:false } })
  await frame.locator('html:not([data-ssaa])').waitFor({ state:'attached' })
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
const restarted = await electron.launch(options)
try {
  const w = await restarted.firstWindow()
  await w.waitForSelector('main')
  const p = (await w.evaluate(() => window.light.initial())).prefs
  assert.ok(p.foliaProfiles.sonnet.section.cameraScale > 1)
  assert.equal(p.foliaDisplay.director.strategy, 'bpm')
  assert.equal(p.foliaDisplay.director.memory.length, 2)
  assert.deepEqual(p.foliaDisplay.director.corrections, [[ids[4], 124]])
  assert.deepEqual(p.foliaDisplay.sampling, { ssaa: false, msaa: false })
  console.log('PASS independent extensions after restart')
} finally {
  await restarted.close()
}
