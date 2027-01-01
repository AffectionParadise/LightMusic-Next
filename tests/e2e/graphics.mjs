// 验证真实设置页、主窗口和隔离的 Folia 文档。
import { _electron as electron } from 'playwright'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { guideWave } from '../helpers/guide-wave.mjs'

using home = mkdtempDisposableSync(join(tmpdir(), 'lm-motion-'))
const profile = home.path
const id = '7'.repeat(64)
const path = join(profile, 'stage.wav')
writeFileSync(path, guideWave(60))
const shots = resolve('.scratch/runs/graphics')
mkdirSync(shots, { recursive: true })
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [id] }],
    data: { [id]: { id, path, title: '画质测试', format: 'WAV', duration: 60, qualityChecked: true } },
    prefs: { autoCheckUpdates: false, onlineLyrics: false, autoResume: false, output: 'browser' }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () => electron.launch({ args: [resolve('.'), '--mute-audio'], env })
const errors = []
for (const restart of [false, true]) {
  const app = await launch()
  const w = await app.firstWindow()
  w.setDefaultTimeout(8000)
  w.on('pageerror', (e) => errors.push(e.message))
  const click = (title) => w.getByRole('button', { name: title, exact: true }).first().click()
  const state = () => w.evaluate(() => window.light.initial())
  const patch = async (data) => {
    await w.evaluate((patch) => window.light.send({ type: 'settings', patch }), data)
  }
  const row = (key) => w.locator('.pref-page [data-pref="' + key + '"]')
  const waitPref = (key, value) =>
    w.waitForFunction(
      ([key, value]) => window.light.initial().then((s) => s.prefs[key] === value),
      [key, value]
    )
  const toggle = async (key, value) => {
    const box = row(key).locator('input')
    if ((await box.isChecked()) !== value) await box.click()
    await waitPref(key, value)
    await w.waitForFunction(
      ([key, value]) => document.querySelector('[data-pref="' + key + '"] input')?.checked === value,
      [key, value]
    )
  }
  const choose = async (key, value) => {
    const select = row(key).locator('select')
    if (await select.count()) await select.selectOption(String(value))
    else await row(key).locator(`button[data-value="${value}"]`).click()
    await waitPref(key, value)
  }
  const resize = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
    await w.waitForTimeout(340)
  }
  const shot = (name) => w.screenshot({ path: join(shots, name + '.png') })
  const noOverflow = async () => {
    const problems = await w
      .locator('.pref-page,.pref-card,.graphics-presets button,.graphics-actions,.pref-page .setting-line')
      .evaluateAll((elements) =>
        elements.filter((e) => e.scrollWidth > e.clientWidth + 2).map((e) => e.innerText.slice(0, 50))
      )
    assert.deepEqual(problems, [])
  }
  try {
    await w.locator('main').waitFor()
    await w.waitForTimeout(420)
    await w.keyboard.press('Escape')
    await click('设置')
    await click('动画与性能')
    await row('visualizerFps').waitFor()
    if (process.platform === 'win32') {
      const adapter = w.locator('.graphics-adapter')
      const inset = await adapter.evaluate((el) => {
        const separator = el.previousElementSibling.getBoundingClientRect().bottom
        return el.querySelector('.graphics-actions').getBoundingClientRect().top - separator
      })
      assert.ok(inset >= 12 && inset <= 16, '启动状态与显卡分隔线的间距异常 ' + inset)
      await adapter.getByRole('button', { name:'查看活动显卡' }).click()
      const status = adapter.getByRole('status')
      await status.waitFor()
      const device = await app.evaluate(async ({app}) => {
        const info = await app.getGPUInfo('complete')
        const d = info.gpuDevice?.find(entry => entry.active === true)
        if (!d) return ''
        return d.deviceString?.trim() || [d.vendorId,d.deviceId].map(x=>'0x'+x.toString(16).padStart(4,'0')).join(' · ')
      })
      assert.equal(await status.textContent(), device ? '活动显卡 · '+device : '系统未报告活动显卡，可稍后重试。')
      assert.match(await adapter.locator('strong').innerText(), restart ? /节能优先/ : /系统默认/)
      assert.equal(await w.evaluate(()=>window.light.send({type:'graphicsAdapter', extra:'ignored'})), '参数不正确')
      console.log('PASS adapter read compared with Electron', device?'active':'unavailable',restart?'restart':'first launch')
    }
    if (restart) {
      const saved = await state()
      assert.equal(saved.prefs.visualizerFps, 30)
      assert.equal(saved.prefs.lyricRenderScale, 0.75)
      assert.equal(saved.prefs.staticLyrics, true)
      assert.equal(saved.prefs.glowQuantize, 'on')
      assert.equal(saved.prefs.backgroundThrottling, true)
      if (process.platform === 'win32') {
        assert.equal(saved.startupGpu, 'low-power')
        assert.equal(
          await app.evaluate(({ app }) => app.commandLine.hasSwitch('force_low_power_gpu')),
          true
        )
      }
      await click('恢复本页默认值')
      await click('确认恢复')
      await waitPref('visualizerFps', 0)
      const prefs = (await state()).prefs
      for (const [key, value] of Object.entries({
        gpuPreference: 'auto',
        lyricRenderScale: 1,
        lyricAntialias: 'auto',
        backgroundThrottling: false,
        glowQuantize: 'auto',
        staticLyrics: false,
        powerSave: false,
        reduce: false,
        stillHome: false
      })) {
        assert.equal(prefs[key], value, key)
      }
      console.log('PASS restart, GPU preference and page reset')
      if (process.argv.includes('--benchmark')) {
        await click('开始对比')
        const preview = w.locator('.graphics-compare iframe')
        await preview.waitFor()
        await click('停止对比')
        await preview.waitFor({ state: 'detached' })
        await click('开始对比')
        await preview.waitFor()
        await click('渲染质量')
        await w.keyboard.press('Escape')
        await preview.waitFor({ state: 'detached' })
        await click('设置')
        await click('动画与性能')
        await w.locator('.graphics-presets button').nth(2).click()
        await waitPref('lyricRenderScale', 1.5)
        await click('开始对比')
        await w
          .locator('.graphics-compare .graphics-caption')
          .filter({ hasText: '120 FPS' })
          .waitFor({ timeout: 15000 })
        assert.ok(await w.getByRole('button', { name: '开始检测', exact: true }).isDisabled())
        await w.waitForTimeout(3000)
        await shot('motion-tempera')
        const results = w.locator('.graphics-results')
        await results.waitFor({ timeout: 70000 })
        await results.scrollIntoViewIfNeeded()
        await noOverflow()
        await shot('motion-recommend')
        assert.ok((await results.locator('.graphics-result').count()) >= 4)
        assert.equal(await results.locator('[data-best=true]').count(), 1)
        assert.equal((await state()).prefs.lyricRenderScale, 1.5)
        console.log('PASS stage comparison', await results.innerText())
        const suggest = results.getByRole('button')
        await patch({ lyricRenderScale: 2 })
        await waitPref('lyricRenderScale', 2)
        await suggest.click()
        await w.getByRole('button', { name: '当前已使用' }).waitFor()
        assert.ok((await state()).prefs.lyricRenderScale < 2)
      }
      continue
    }
    await resize(1100, 760)
    await shot('motion-dark')
    await noOverflow()
    await w.locator('.graphics-presets button').first().click()
    await waitPref('visualizerFps', 30)
    assert.equal((await state()).prefs.powerSave, true)
    await w.locator('.graphics-presets button').nth(2).click()
    await waitPref('lyricRenderScale', 1.5)
    await click('开始检测')
    await w.locator('.graphics-check canvas').waitFor()
    await click('停止')
    await w.locator('.graphics-check canvas').waitFor({ state: 'detached' })
    await click('开始检测')
    await w.locator('.graphics-metrics').waitFor()
    assert.match(await w.locator('.graphics-metrics').innerText(), /[1-9]\d* FPS/)
    await shot('motion-sample')
    await w.emulateMedia({ reducedMotion: 'reduce' })
    await w.locator('main.reduce').waitFor()
    await toggle('followSystemMotion', false)
    await w.locator('main:not(.reduce)').waitFor()
    await w.emulateMedia({ reducedMotion: 'no-preference' })
    for (const [pref, cls] of Object.entries({
      reduceOverlays: 'still-overlays',
      reduceListMotion: 'still-lists',
      reduceFeedback: 'still-feedback',
      reduceCollections: 'still-collections'
    })) {
      await toggle(pref, true)
      await w.locator('main.' + cls).waitFor()
      if (pref === 'reduceFeedback') {
        const button = w.locator('.graphics-presets button').first()
        assert.equal(await button.evaluate((el) => getComputedStyle(el).transitionDuration), '0s')
      }
      await toggle(pref, false)
      await w.locator('main:not(.' + cls + ')').waitFor()
    }
    await toggle('reduceSettingsScroll', true)
    await toggle('stillHome', true)
    await toggle('reduceBackground', true)
    await toggle('backgroundThrottling', true)
    const throttled = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find((w) => w.webContents.getURL().endsWith('#main'))
          .webContents.getBackgroundThrottling()
      )
    assert.equal(await throttled(), true)
    await toggle('backgroundThrottling', false)
    assert.equal(await throttled(), false)
    await patch({ theme: 'day', language: 'en' })
    await resize(690, 510)
    await click('Rendering')
    await w.waitForTimeout(350)
    await noOverflow()
    await shot('motion-small')
    await patch({ language: 'zh', theme: 'default' })
    await resize(1100, 760)
    const search = w.locator('.pref-search input')
    await search.fill('抗锯齿')
    await w.locator('.pref-results button').first().click()
    await row('lyricAntialias').waitFor()
    await row('lyricAntialias').locator('.setting-info').click()
    await w.waitForTimeout(320)
    await shot('motion-rendering')
    await choose('visualizerFps', 30)
    await choose('lyricRenderScale', 0.75)
    await choose('lyricAntialias', 'off')
    await choose('glowQuantize', 'on')
    if (process.platform === 'win32') {
      await w.locator('.pref-grid nav [data-page="themes"]').click()
      await row('material').getByRole('button', { name: 'Acrylic' }).click()
      await waitPref('material', 'acrylic')
      await w.locator('.pref-grid nav [data-page="graphics"]').click()
      await click('恢复本页默认值')
      await click('确认恢复')
      await waitPref('visualizerFps', 0)
      await waitPref('material', 'acrylic')
      await w.locator('.pref-grid nav [data-page="themes"]').click()
      await row('material').getByRole('button', { name: '关闭', exact: true }).click()
      await waitPref('material', 'none')
      assert.equal((await state()).materialActive, false)
      await w.locator('.pref-grid nav [data-page="graphics"]').click()
      await choose('visualizerFps', 30)
      await choose('lyricRenderScale', 0.75)
      await choose('lyricAntialias', 'off')
      await choose('glowQuantize', 'on')
      await choose('gpuPreference', 'low-power')
    }
    await w.keyboard.press('Escape')
    await click('歌词选项')
    await w.getByRole('menuitem', { name: '歌词样式' }).click()
    await w.locator('[data-edit=sonnet]').click()
    const editor = w.frameLocator('.fx-screen iframe')
    await editor.locator('#stage[data-mode=sonnet] canvas').first().waitFor({ timeout: 12000 })
    // 观察舞台实际配置，含挂载期间的变化。
    await w.evaluate(() => {
      const post = MessagePort.prototype.postMessage
      window.restoreStageProbe = () => {
        MessagePort.prototype.postMessage = post
        delete window.stageProbe
        delete window.restoreStageProbe
      }
      MessagePort.prototype.postMessage = function (message, ...rest) {
        if (message?.config?.mode === 'sonnet') window.stageProbe = message.config
        return post.call(this, message, ...rest)
      }
    })
    try {
      const { lyricFont, foliaColor } = (await state()).prefs
      await patch({
        lyricFont: 'mi', foliaColor: 'original', lyricAntialias: 'on', glowQuantize: 'off', staticLyrics: true
      })
      await w.waitForFunction(() => {
        const c = window.stageProbe
        return c?.fontKey === 'mi' && c.theme.fontFamily.includes('LM MiSans') &&
          c.theme.accentColor === '#88bbff' && c.antialias === 'on' && !c.quantize && c.staticMode
      })
      await patch({ lyricFont, foliaColor, lyricAntialias: 'off', glowQuantize: 'on', staticLyrics: false })
      await w.waitForFunction(() => {
        const c = window.stageProbe
        return c?.antialias === 'off' && c.quantize && !c.staticMode
      })
      console.log('PASS live Folia font, original colors, antialiasing, quantization and static mode')
    } finally {
      await w.evaluate(() => window.restoreStageProbe())
    }
    // Sonnet 编辑器将像素倍率固定为 1。全局画质和帧率应在实际播放舞台验证。
    await click('返回歌词样式')
    await w.locator('[data-edit=sonnet]').waitFor()
    await w.keyboard.press('Escape')
    await w.locator('.backdrop.style').waitFor({ state: 'detached' })
    await patch({ style: 'sonnet', foliaRandom: false })
    await w.evaluate((id) => window.light.send({ type: 'play', ids: [id] }), id)
    await click('打开播放页')
    const stage = w.locator('main > iframe.folia[data-stage-state=ready][data-stage-mode=sonnet]')
    await stage.waitFor({ timeout: 12000 })
    const frame = await (await stage.elementHandle()).contentFrame()
    await frame.waitForSelector('#stage[data-mode=sonnet] canvas')
    const canvasWidth = () =>
      frame.evaluate(() => Math.max(...Array.from(document.querySelectorAll('#stage canvas'), (e) => e.width)))
    const width = await canvasWidth()
    assert.equal((await state()).prefs.lyricRenderScale, 0.75)
    assert.ok(width > 0)
    await patch({ lyricRenderScale: 1.5, lyricAntialias: 'on' })
    await frame.waitForFunction(
      (prev) => [...document.querySelectorAll('#stage canvas')].some((c) => c.width > prev * 1.3),
      width,
      { timeout: 7000 }
    )
    const scaled = await canvasWidth()
    const fps = () =>
      frame.evaluate(
        () =>
          new Promise((resolve) => {
            let start,
              count = 0
            const sample = (time) => {
              start ??= time
              if (time - start >= 750) resolve((count * 1000) / (time - start))
              else {
                count++
                requestAnimationFrame(sample)
              }
            }
            requestAnimationFrame(sample)
          })
      )
    const capped = await fps()
    assert.ok(capped > 0 && capped <= 32, 'cap ' + capped)
    await patch({ visualizerFps: 0 })
    await w.waitForTimeout(250)
    const natural = await fps()
    console.log(
      'PASS settings, system motion, benchmark, throttling and live Folia scale / fps',
      width,
      scaled,
      capped,
      natural
    )
    await patch({
      staticLyrics: true,
      visualizerFps: 30,
      lyricRenderScale: 0.75,
      backgroundThrottling: true
    })
    await w.waitForTimeout(1300)
    await frame.waitForSelector('canvas')
  } catch (error) {
    await shot('motion-failure').catch(() => {})
    console.error(errors)
    throw error
  } finally {
    await app.close()
  }
}
assert.deepEqual(errors, [])
