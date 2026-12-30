import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
import catalog from '../../src/shared/catalog.json' with { type: 'json' }

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-folia-scene-'))
const path = join(profile.path, 'sample.wav')
writeFileSync(path, guideWave(32))
writeFileSync(join(profile.path, 'sample.lrc'), '[00:00.00]轻音背景测试\n[00:10.00]舞台绘制\n[00:20.00]背景切换')
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1,
  data: { a: { id: 'a', title: '测试', artist: '样本', album: '', path, filename: 'sample.wav', duration: 32, format: 'WAV' } },
  lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: ['a'] }],
  prefs: {
    autoCheckUpdates: false, followOS: false, style: 'normal', hotSearch: false, onlineLyrics: false,
    foliaRandom: false, output: 'browser', foliaAutoHide: false
  }
}))

const solid = color => ({
  source: 'solid', texture: 'solid', motion: 'still', color, shade: 0, blur: 0, hue: 0, saturation: 100,
  brightness: 100, contrast: 0, temperature: 0, vignette: 0, grain: 0, zoom: 100, speed: 100, strength: 65,
  fade: 0, fps: 24, adaptive: false
})
const frame = 'main > iframe.folia'
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  const send = command => page.evaluate(c => window.light.send(c), command)
  const read = () => page.evaluate(() => window.light.initial())
  const stage = page.locator(frame)
  const select = async id => {
    await send({ type: 'settings', patch: { style: id } })
    await page.waitForFunction(({ frame, id }) => document.querySelector(frame)?.dataset.stageMode === id,
      { frame, id }, { timeout: 23000 })
    const host = await (await stage.elementHandle()).contentFrame()
    await host.waitForFunction(id => document.querySelector('#stage')?.dataset.mode === id, id)
    return host
  }
  await page.waitForSelector('main')
  await win.evaluate(b => b.setContentSize(928, 590))
  await send({ type: 'play', ids: ['a'], index: 0 })
  await page.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length >= 3
  })
  await send({ type: 'toggle' })
  await page.waitForFunction(async () => !(await window.light.initial()).playing)
  await send({ type: 'seek', time: 4, session: (await read()).session })
  await page.getByRole('button', { name: '打开播放页', exact: true }).first().click()
  await page.waitForSelector('.lyric-scroll', { state: 'attached' })

  const green = '#17d546'
  const pink = '#ce1768'
  // 检查窗口合成后的画面，不能只取背景画布或沙箱内的像素。避开标题栏、播放条和四周。
  const sample = async (color, key = 'visual') => {
    await send({ type: 'picture', key, value: solid(color) })
    await page.waitForFunction(async ({ key, color }) => {
      const s = await window.light.initial()
      return s.scenes[key]?.color === color && !!document.querySelector(
        'main > canvas.ambient[data-scene=visual][data-background-phase=visible]:not([data-background-pending])')
    }, { key, color }, { timeout: 3000 })
    await page.waitForTimeout(260)
    return win.evaluate(async b => {
      const image = await b.webContents.capturePage()
      const data = image.resize({ width: 96, height: 60 }).toBitmap()
      const values = []
      for (let y = 11; y < 46; y++) for (let x = 6; x < 90; x++) {
        const k = (y * 96 + x) * 4
        values.push(data[k + 1] - (data[k] + data[k + 2]) / 2)
      }
      return values
    })
  }
  const measure = async (key) => {
    const a = await sample(green, key)
    const b = await sample(pink, key)
    const changes = a.map((x, i) => Math.round(x - b[i])).sort((x, y) => x - y)
    return changes[Math.floor(changes.length / 2)]
  }

  const configure = (mode, value) => send({ type: 'effectProfile', mode, payload: JSON.stringify(value) })
  // 通过实际入口从内置背景切回轻音。更改来源不能覆盖已保存的配色或另一个场景。
  const miro = await select('miro')
  await send({ type: 'picture', key: 'player', value: solid('#445566') })
  await sample(pink)
  await page.locator('.folia-launch').click()
  await page.locator('.folia-tools').getByRole('button', { name: '背景', exact: true }).click()
  const selector = page.locator('.segments:has(> [data-value=host]):has(> [data-value=sora])')
  const preview = page.locator('.picture-preview canvas[data-scene=visual]')
  await preview.waitFor()
  await selector.locator('[data-value=common]').click()
  await preview.waitFor({ state: 'detached' })
  assert.equal((await read()).prefs.foliaDisplay.background, 'common')
  assert.equal((await read()).scenes.visual.color, pink)
  // 放大后用英文检查最宽的选项，并通过键盘切回轻音。
  await win.evaluate(b => {
    b.setContentSize(690, 490)
    b.webContents.setZoomFactor(1.5)
  })
  await send({ type: 'settings', patch: { languageSystem: false, language: 'en' } })
  await selector.getByText('LightMusic', { exact: true }).waitFor()
  await selector.scrollIntoViewIfNeeded()
  const overflow = await selector.evaluate(el => [el, ...el.querySelectorAll('button')].filter(
    node => node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 1
  ).map(node => node.textContent))
  assert.deepEqual(overflow, [])
  await selector.locator('[data-value=common]').press('Home')
  await preview.waitFor()
  assert.equal((await read()).prefs.foliaDisplay.background, 'host')
  await win.evaluate(b => {
    b.webContents.setZoomFactor(1)
    b.setContentSize(928, 590)
  })
  await send({ type: 'settings', patch: { languageSystem: false, language: 'zh' } })
  await page.getByRole('button', { name: '继承主界面', exact: true }).click()
  await page.waitForFunction(async () => !(await window.light.initial()).scenes.visual)
  await page.keyboard.press('Escape')
  await selector.waitFor({ state: 'detached' })
  await page.locator('.folia-tools').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.folia-launch:focus').waitFor()
  await page.locator('[role=dialog]').waitFor({ state: 'hidden' })
  const paper = visible => miro.waitForFunction(visible => {
    const canvas = document.querySelector('[data-visualizer-style="miro"] canvas.pointer-events-none')
    return canvas?.width && (canvas.getContext('2d').getImageData(1, 1, 1, 1).data[3] > 0) === visible
  }, visible)
  await paper(true)
  assert.ok(Math.abs(await measure('home')) < 20, '默认纸面被主界面底图染色')
  await configure('miro', { tuning: { transparent: true } })
  await paper(false)
  assert.ok(await measure('home') > 150, '米偌未继承主界面背景')
  await configure('miro', { tuning: { transparent: false } })
  await paper(true)
  await select('nebbia')
  await configure('nebbia', { tuning: { behind: 'backdrop' } })
  await page.waitForTimeout(800)
  assert.ok(await measure() > 100, '雾笺共用背景未生效')
  await configure('nebbia', { tuning: { behind: 'night' } })
  await page.waitForTimeout(800)
  assert.ok(Math.abs(await measure()) < 30, '雾笺街景被底图染色')
  assert.equal((await read()).scenes.player.color, '#445566')

  const modes = process.argv.length > 2 ? process.argv.slice(2)
    : catalog.styles.map(s => s.id).filter(id => id !== 'normal')
  // 独立场景与共用底图不能使用同一条判据。切换对照色的理论差值约为 299。
  const independent = new Set(['miro', 'nebbia', 'machi', 'mod:lizi-559-highway:stage', 'mod:lizi-563-arcade:stage'])
  const shared = new Set(['still', 'classic', 'partita', 'fume', 'sonnet', 'tempera', 'lumiere', 'mod:lizi-001-particles:stage'])
  const failures = []
  for (const id of modes) {
    await select(id)
    // 等待退场结束和嵌套文档首帧，防止把空白画面误认为已支持透明。
    await page.waitForTimeout(950)
    const mid = await measure()
    const blend = await stage.evaluate(el => getComputedStyle(el).mixBlendMode)
    const host = await (await stage.elementHandle()).contentFrame()
    const inner = await host.evaluate(id =>
      document.querySelector('[data-visualizer-style="' + CSS.escape(id) + '"] iframe')?.style.mixBlendMode, id)
    console.log(JSON.stringify({ id, mid, blend, inner }))
    if (blend !== (inner || 'normal') || (independent.has(id) && Math.abs(mid) > 30) ||
        (shared.has(id) && mid < 60)) failures.push({ id, mid, blend, inner })
  }
  assert.deepEqual(failures, [])
  // 透明开关只更新当前内层的合成，切走后不得留在另一个舞台上。
  const paperMode = 'mod:lizi-514-heavy-type:stage'
  await select(paperMode)
  await configure(paperMode, { params: { transparentBg: true }, opacity: 0.8 })
  await page.waitForFunction(() => {
    const style = getComputedStyle(document.querySelector('main > iframe.folia'))
    return style.mixBlendMode === 'multiply' && style.opacity === '0.8'
  })
  await configure(paperMode, { params: { transparentBg: false } })
  await page.waitForFunction(() => !document.querySelector('main > iframe.folia').dataset.blend)
  assert.ok(Math.abs(await measure()) < 30, '关闭透明后应恢复原画')
  await select('still')
  assert.equal(await stage.evaluate(el => getComputedStyle(el).mixBlendMode), 'normal')
  assert.equal((await read()).scenes.home.color, pink)
  assert.equal((await read()).scenes.player.color, '#445566')
  console.log('通过背景来源切换、主界面继承、普通播放页隔离及', modes.length, '个舞台的合成画面检查')
} finally {
  await app.close()
}
