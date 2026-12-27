// Inspect the bottom of the scrollport, including the rows below the JSON editor.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { testAmll } from './folia-amll.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-exchange-'))
const id = 'c'.repeat(64)
const path = join(profile.path, id + '.wav')
writeFileSync(path, guideWave(90))
writeFileSync(join(profile.path, id + '.lrc'), '[00:00.00]晚风吹过山岗\n[00:10.00]秋日回声')
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: { [id]: { id, path, filename: id + '.wav', format: 'WAV', title: '示例', duration: 90 } },
  lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
  queue: [{ id, key: id }],
  current: id,
  prefs: { autoCheckUpdates: false, autoResume: false, onlineLyrics: false, style: 'sonnet', followOS: false }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const shots = env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const app = await electron.launch({
  env, args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  const errors = []
  w.on('pageerror', (err) => errors.push(err.name))
  const win = await app.browserWindow(w)
  await w.locator('main').waitFor()
  await w.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), id)
  await w.getByRole('button', { name: '打开播放页', exact: true }).click()
  await w.frameLocator('main > .folia').locator('#stage canvas').first().waitFor()
  for (const task of ['调整分词', '生成歌曲主题']) {
    await w.locator('.folia-launch').click()
    await w.getByRole('button', { name: task, exact: true }).click()
    const panel = w.locator('.folia-exchange-panel')
    await panel.waitFor()
    const segment = task === '调整分词'
    if (!segment) {
      const sample = w.locator('.folia-theme-editor-shell .theme-sample')
      const state = () => sample.evaluate(el => [el.querySelector('.sample-words [data-current=true]').textContent,
        el.querySelector('.sample-progress i').style.transform])
      await w.evaluate(async () => {
        if ((await window.light.initial()).playing) await window.light.send({ type:'toggle' })
        await window.light.send({type:'seek',session:(await window.light.initial()).session,time:45})
      })
      await w.locator('.theme-sample[data-playing=false] .sample-progress').filter({ hasText:'00:45' }).waitFor()
      const paused = await state()
      assert.deepEqual(paused,['律','scaleX(0.5)'])
      await w.waitForTimeout(540)
      assert.deepEqual(await state(), paused)
      await w.evaluate(()=>window.light.send({type:'toggle'}))
      await w.locator('.theme-sample[data-playing=true] .sample-progress').filter({hasText:'00:46'}).waitFor()
      const live = await state()
      assert.notEqual(live[0],paused[0])
      assert.notEqual(live[1],paused[1])
      assert.equal(await sample.locator('strong').innerText(),'示例')
      console.log('PASS paused sample, playback, seeking, highlight and progress')
    }
    assert.equal(await panel.locator('.folia-exchange-row').count(), segment ? 2 : 1)
    const previews = panel.locator('button[aria-expanded]')
    const area = panel.locator('textarea[readonly]')
    const save = w.locator('.dialog:has(.folia-exchange-panel) .primary').last()
    for (const [width, height, zoom, language] of [
      [1180, 800, 1, 'zh'], [920, 660, 1.25, 'en'], [690, 490, 1.5, 'zh'],
      [690, 490, 1.75, 'en'], [690, 490, 2, 'en']
    ]) {
      await win.evaluate((b, size) => b.setContentSize(...size), [width, height])
      await w.evaluate((language) => window.light.send({
        type: 'settings', patch: { language, reduce: language === 'en', appearanceMode: language === 'en' ? 'light' : 'dark' }
      }), language)
      await w.waitForTimeout(330)
      await win.evaluate((b, zoom) => b.webContents.setZoomFactor(zoom), zoom)
      await w.waitForFunction((zoom) => Math.abs(devicePixelRatio - zoom) < 0.02, zoom)
      if (segment) await testAmll(app, w, zoom, language)
      const label = (segment ? 'segments' : 'theme') + '-' + zoom
      if (!segment) {
        const preview=w.locator('.folia-theme-editor-shell .theme-sample')
        assert.equal(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,label)
        if(language==='en') assert.equal(await preview.locator('.sample-wave i').first().evaluate(el=>getComputedStyle(el).scale),'none')
      }
      await panel.evaluate((el) => el.scrollIntoView({ block: 'end', behavior: 'instant' }))
      if (shots) {
        const png = await win.evaluate(async b => (await b.capturePage()).toPNG().toString('base64'))
        writeFileSync(join(shots, label + '.png'), Buffer.from(png, 'base64'))
      }
      assert.deepEqual(await panel.evaluate(audit), [], label)
      await previews.first().click()
      await area.waitFor()
      const prompt = await area.inputValue()
      await previews.last().press('Enter')
      await w.waitForFunction(() => document.querySelector('.folia-exchange-panel [aria-expanded=true]')?.textContent.includes('JSON'))
      assert.notEqual(await area.inputValue(), prompt)
      assert.deepEqual(await panel.evaluate(audit), [], label + ' preview')
      await previews.last().press('Enter')
      await area.waitFor({ state: 'detached' })
      if (segment) await panel.locator('.folia-exchange-row').last().locator('button').last().click({ trial: true })
      await save.click({ trial: true })
      console.log('PASS', label)
    }
    await w.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await win.evaluate((b) => { b.setContentSize(1180, 800); b.webContents.setZoomFactor(1) })
    await w.evaluate(() => window.light.send({ type: 'settings', patch: { language: 'zh' } }))
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}

function audit(panel) {
  const problems = []
  const dialog = panel.closest('.dialog')
  const body = panel.closest('.body') || dialog
  if (dialog.scrollWidth > dialog.clientWidth + 1) problems.push('dialog overflow ' + (dialog.scrollWidth - dialog.clientWidth))
  if (dialog.scrollHeight > dialog.clientHeight + 1 && getComputedStyle(dialog).overflowY === 'hidden')
    problems.push('dialog clipped')
  if (body.clientHeight < 40) problems.push('no room to scroll ' + body.clientHeight)
  if (body.scrollWidth > body.clientWidth + 1) problems.push('body overflow ' + (body.scrollWidth - body.clientWidth))
  for (const el of [panel, ...panel.querySelectorAll('button, small, .folia-exchange-actions')]) {
    if (el.scrollWidth > el.clientWidth + 1) problems.push(el.className || el.tagName)
  }
  const buttons = [...panel.querySelectorAll('.folia-exchange-row button')].map(b => b.getBoundingClientRect())
  for (const [i, a] of buttons.entries()) {
    if (buttons.slice(i + 1).some(b => a.right + 6 > b.left && a.left < b.right + 6 && a.bottom + 6 > b.top))
      problems.push('crowded controls ' + i)
  }
  return problems
}
