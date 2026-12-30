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
  // 每次先取到完整快照再判断，不能把尚未完成的异步读取当作条件已满足。
  const waitState = async (matches, deadline = Date.now() + 30000) => {
    while (!matches(await read())) {
      if (Date.now() >= deadline) throw Error('未等到播放器状态 ' + matches)
      await page.waitForTimeout(20)
    }
  }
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
  await waitState(s => s.playing && s.lines.length >= 3)
  await send({ type: 'toggle' })
  await waitState(s => !s.playing)
  await send({ type: 'seek', time: 4, session: (await read()).session })
  await page.getByRole('button', { name: '打开播放页', exact: true }).first().click()
  await page.waitForSelector('.lyric-scroll', { state: 'attached' })

  const green = '#17d546'
  const pink = '#ce1768'
  // 独立窗口可能晚一帧提交合成结果。在取样区外放置色标，只按色标判断截图时序。
  await page.evaluate(() => {
    const marker = document.createElement('div')
    marker.id = 'scene-frame-marker'
    marker.style.cssText = 'position:fixed;left:10px;top:10px;width:32px;height:32px;z-index:2147483647;pointer-events:none'
    document.querySelector('main').append(marker)
  })
  let staleFrames = 0
  // 检查窗口合成后的画面，不能只取背景画布或沙箱内的像素。避开标题栏、播放条和四周。
  const sample = async (color, key = 'visual') => {
    await send({ type: 'picture', key, value: solid(color) })
    const deadline = Date.now() + 3000
    await waitState(s => s.scenes[key]?.color === color, deadline)
    await page.waitForFunction(color => {
      // 设置已写回时上一张底图也可能仍是可见态。等画布接收了本次颜色再截窗口。
      const canvas = document.querySelector(
        'main > canvas.ambient[data-scene=visual][data-background-phase=visible]:not([data-background-pending])')
      if (JSON.parse(canvas?.dataset.art || '[]')[0] !== color) return false
      document.getElementById('scene-frame-marker').style.backgroundColor = color
      return true
    }, color, { timeout: Math.max(1, deadline - Date.now()) })
    await page.waitForTimeout(260)
    do {
      const pixels = await win.evaluate(async (b, isGreen) => {
        const image = await b.webContents.capturePage()
        const data = image.resize({ width: 96, height: 60 }).toBitmap()
        const marker = (2 * 96 + 2) * 4
        if ((data[marker + 1] - data[marker + 2]) * (isGreen ? 1 : -1) < 100) return null
        const values = []
        for (let y = 11; y < 46; y++) for (let x = 6; x < 90; x++) {
          const k = (y * 96 + x) * 4
          values.push(data[k + 1] - (data[k] + data[k + 2]) / 2)
        }
        return values
      }, color === green)
      if (pixels) return pixels
      staleFrames++
      await page.waitForTimeout(16)
    } while (Date.now() < deadline)
    throw Error('未收到本次换色后的合成帧 ' + key + ' ' + color)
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
  await waitState(s => !s.scenes.visual)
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
  const fog = await select('nebbia')
  await configure('nebbia', { tuning: { behind: 'backdrop' } })
  // 切换设置时米偌还可能在淡出。保留立即修改的时机，等到首绘和旧层退场后再比较两帧。
  const fogCanvas = fog.locator('[data-visualizer-style="nebbia"]:not([inert]) canvas').first()
  await fogCanvas.waitFor()
  await fog.locator('[data-visualizer-style="miro"]').waitFor({ state: 'detached' })
  await fog.locator('[data-visualizer-style="nebbia"] [data-picture-arriving]').waitFor({ state: 'detached' })
  assert.ok(await measure() > 100, '雾笺共用背景未生效')
  for (const behind of ['snowNight', 'aquarium', 'night']) {
    // 窗外场景变化会重建 WebGL 画布，不能对上一张画布取样。
    const old = await fogCanvas.elementHandle()
    try {
      await configure('nebbia', { tuning: { behind } })
      await fog.waitForFunction(el => !el.isConnected, old)
      await fogCanvas.waitFor()
    } finally {
      await old.dispose()
    }
    assert.ok(Math.abs(await measure()) < 30, '雾笺场景被底图染色 ' + behind)
  }
  assert.equal((await read()).scenes.player.color, '#445566')

  const modes = process.argv.length > 2 ? process.argv.slice(2)
    : catalog.styles.map(s => s.id).filter(id => id !== 'normal')
  // 同为带背景的舞台，原版有的取消底图，有的仍会把画纸铺满窗口。两种情况都要核对合成后的画面。
  const opaque = new Set([
    'miro', 'nebbia', 'tune', 'machi', 'metaphor', 'mod:lizi-559-highway:stage', 'mod:lizi-563-arcade:stage',
    'mod:wave-light:wave-light', 'mod:lizi-imessage-504:delivered', 'mod:visualizer-kinetic:kinetic',
    'mod:letterpress:letterpress', 'mod:sweet-lyrics:sweet-lyrics', 'mod:visualizer-motionlab:console', 'mod:room:room'
  ])
  const shared = new Set([
    'still', 'classic', 'partita', 'fume', 'sonnet', 'tempera', 'lumiere', 'mod:lizi-001-particles:stage',
    'mod:lizi-582-tunnel:stage', 'mod:lizi-604-noir:stage', 'mod:lizi-564-darkroom:stage'
  ])
  // 以同一帧两种底色在原版背景层的差值为参照，滤色和纸张覆盖不应强求整幅透底。
  const layers = new Map([
    ['mod:lizi-514-heavy-type:stage', ['multiply', 150]],
    ['mod:lizi-665-color-gazette:stage', ['screen', 4]],
    ['mod:lizi-668-polarity-kinetics:stage', ['normal', 150]],
    ['mod:lizi-672-bobo-pop:stage', ['normal', 150]],
    ['mod:lizi-680-fl-track-deck:stage', ['normal', 0]],
    ['mod:lizi-696-washi-poetry:stage', ['normal', 150]],
    ['mod:lizi-700-zero-gravity:stage', ['screen', 15]],
    ['mod:lizi-715-handwriting:stage', ['normal', 0]],
    ['mod:lizi-716-walking-line:stage', ['normal', 65]]
  ])
  const optional = new Set([
    'mod:pixel-journey:pixel-journey', 'mod:signal-channel:signal-channel', 'mod:zhaixing:zhaixing',
    'mod:moonfall:moonfall', 'mod:candy-flight:candy-flight', 'mod:huayu:huayu',
    'mod:huanjing:huanjing', 'mod:sandglint:sandglint', 'mod:go-code-lyrics:editor'
  ])
  const failures = []
  for (const id of modes) {
    const host = await select(id)
    // 等待退场结束和嵌套文档首帧，防止把空白画面误认为已支持透明。
    await page.waitForTimeout(950)
    const mid = await measure()
    const blend = await stage.evaluate(el => getComputedStyle(el).mixBlendMode)
    const inner = await host.evaluate(id =>
      document.querySelector('[data-visualizer-style="' + CSS.escape(id) + '"] iframe')?.style.mixBlendMode, id)
    console.log(JSON.stringify({ id, mid, blend, inner }))
    if (blend !== (inner || 'normal') || (opaque.has(id) && Math.abs(mid) > 30) ||
        (shared.has(id) && mid < 60) || (id === 'hanabi' && (mid < 10 || mid > 100)) ||
        (id === 'mod:lizi-629-motionpath:stage' && (blend !== 'screen' || mid < 1)))
      failures.push({ id, mid, blend, inner })

    const change = async (params, expected, low, high) => {
      await configure(id, { params })
      await page.waitForTimeout(650)
      const value = await measure()
      const actual = await stage.evaluate(el => getComputedStyle(el).mixBlendMode)
      const record = { id, params, value, actual }
      console.log(JSON.stringify(record))
      if (actual !== expected || value < low || value > high) failures.push(record)
    }
    if (id === 'hanabi') {
      for (const tuning of [{ sky: 0 }, { sky: 1 }, { sky: 1, textOnly: true }]) {
        await configure(id, { tuning })
        await page.waitForTimeout(650)
        const value = await measure()
        console.log(JSON.stringify({ id, tuning, value }))
        if (tuning.sky && !tuning.textOnly ? Math.abs(value) > 20 : value < 140)
          failures.push({ id, tuning, value })
      }
    } else if (layers.has(id)) {
      const [expected, minimum] = layers.get(id)
      if (blend !== expected || (minimum ? mid < minimum : Math.abs(mid) > 30))
        failures.push({ id, mid, expected, minimum })
      await change({ transparentBg: false }, 'normal', -30, 30)
      await change({ transparentBg: true }, expected, minimum || -30, minimum ? 330 : 30)
    } else if (optional.has(id)) {
      if (Math.abs(mid) > 35) failures.push({ id, mid })
      const key = id === 'mod:go-code-lyrics:editor' ? 'transparentBg' : 'transparentBackground'
      await change({ [key]: true }, 'normal', 60, 330)
      await change({ [key]: false }, 'normal', -35, 35)
    } else if (id === 'mod:wenflash:wenflash') {
      await change({ backdropMode: 'clear' }, 'normal', 100, 330)
      await change({ backdropMode: 'semi' }, 'normal', 0, 170)
    }
  }
  console.log('因色标不符排除的旧合成帧', staleFrames)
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
