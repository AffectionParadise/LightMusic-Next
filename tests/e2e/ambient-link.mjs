import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// 统计真实分析节点与背景画布的工作量。音频时钟有自己的 1024 点分析器。
async function measure(w, ms = 650) {
  return w.evaluate(async (duration) => {
    const surface = document.querySelector('main > canvas.ambient')
    const ctx = surface.getContext('2d')
    const proto = AnalyserNode.prototype
    const read = proto.getByteFrequencyData
    const paint = ctx.drawImage
    const scale = ctx.scale
    const light = ctx.fillRect
    const nodes = new Set()
    const start = performance.now()
    const result = { reads: 0, frames: 0, draws: 0, alpha: 0, zoom: 0, nodes: 0, fps: 0 }
    proto.getByteFrequencyData = function (bins) {
      if (this.fftSize !== 1024) {
        nodes.add(this)
        result.reads++
      }
      return read.call(this, bins)
    }
    ctx.drawImage = function (...args) {
      result.draws++
      return paint.apply(this, args)
    }
    ctx.scale = function (x, y) {
      result.zoom = Math.max(result.zoom, x)
      return scale.call(this, x, y)
    }
    ctx.fillRect = function (...args) {
      result.alpha = Math.max(result.alpha, this.globalAlpha)
      return light.apply(this, args)
    }
    try {
      while (performance.now() - start < duration) {
        await new Promise(requestAnimationFrame)
        result.frames++
      }
      result.nodes = nodes.size
      result.fps = Math.round((result.draws * 1000) / (performance.now() - start))
      return result
    } finally {
      proto.getByteFrequencyData = read
      delete ctx.drawImage
      delete ctx.scale
      delete ctx.fillRect
    }
  }, ms)
}

// 禁用后台节流时 document.hidden 可能保持为假，按主进程的窗口状态和实际工作量判断。
async function checkHidden(app, w) {
  const showWindow = (visible) =>
    app.evaluate(({ BrowserWindow }, visible) => {
      const win = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#main'))
      if (visible) win.showInactive()
      else win.hide()
      return win.isVisible()
    }, visible)
  assert.equal(await showWindow(false), false)
  try {
    await w.waitForTimeout(250)
    const result = await w.evaluate(async () => {
      const proto = CanvasRenderingContext2D.prototype
      const audio = AnalyserNode.prototype
      const draw = proto.drawImage
      const read = audio.getByteFrequencyData
      const counts = { shown: true, draws: 0, samples: 0 }
      const off = window.light.onMainVisible((shown) => {
        counts.shown = shown
      })
      proto.drawImage = function (...args) {
        if (this.canvas.matches('main > .ambient, .picture-preview .ambient')) counts.draws++
        return draw.apply(this, args)
      }
      audio.getByteFrequencyData = function (data) {
        if (this.fftSize !== 1024) counts.samples++
        return read.call(this, data)
      }
      try {
        await new Promise((resolve) => setTimeout(resolve, 350))
        return counts
      } finally {
        off()
        proto.drawImage = draw
        audio.getByteFrequencyData = read
      }
    })
    console.log({ hidden: result })
    assert.deepEqual(result, { shown: false, draws: 0, samples: 0 })
  } finally {
    await showWindow(true)
  }
  await w.waitForTimeout(500)
  assert.ok((await measure(w)).alpha > 0)
}

export async function testAmbientLink({ app, w, send, read, snap, click, hash }) {
  const set = (patch) => send({ type: 'settings', patch })
  const picture = (key, value) => send({ type: 'picture', key, value })
  const home = w.locator('main > canvas.ambient')
  const toggle = w.locator('[data-pref="spectrumLink"] input')
  const group = w.locator('.picture-link-controls')
  const preview = w.locator('.picture-preview')
  const focus = async (loc) => {
    await loc.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await loc.focus()
  }
  const show = async (loc) => {
    await loc.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
    await w.waitForTimeout(300)
  }
  const linked = (flag) =>
    w.waitForFunction(
      (flag) => document.querySelector('main > canvas.ambient').hasAttribute('data-linked') === flag,
      flag
    )
  const choose = (pref, name) =>
    w
      .locator('[data-pref="' + pref + '"]')
      .getByText(name, { exact: true })
      .click()
  const paused = async () => {
    const start = await hash()
    const sample = await measure(w, 450)
    assert.equal(sample.reads, 0)
    assert.equal(sample.draws, 0)
    assert.equal(await hash(), start)
    return sample
  }
  await set({
    followOS: false,
    theme: 'default',
    reduce: false,
    reduceBackground: false,
    stillHome: false,
    powerSave: false,
    spectrum: false
  })
  const base = {
    source: 'gradient',
    texture: 'linear',
    motion: 'still',
    hue: 0,
    saturation: 100,
    brightness: 100,
    fade: 180,
    blur: 0,
    shade: 25,
    strength: 100,
    zoom: 100,
    linkAmount: 100,
    fps: 60
  }
  await picture('home', base)
  await w.waitForFunction(
    () => document.querySelector('main > canvas.ambient').dataset.texture === 'linear'
  )
  await w.waitForTimeout(300)
  await paused()
  await click('设置')
  await w.locator('.pref-grid nav [data-page="themes"]').click()
  await focus(toggle)
  await w.keyboard.press('Space')
  await group.waitFor()
  await linked(true)
  await w.waitForFunction(() => {
    const bars = [...document.querySelectorAll('.picture-bands i')]
    return bars.length === 3 && bars.every(el => el.getBoundingClientRect().width > 0)
  })
  await show(group)
  assert.ok(
    (await preview.boundingBox()).y + (await preview.boundingBox()).height <= (await toggle.boundingBox()).y,
    '吸顶预览不能挡住频谱开关'
  )
  await snap('link-settings')
  const blend = await measure(w)
  console.log({ blend })
  assert.equal(blend.nodes, 1)
  assert.ok(blend.reads <= blend.frames + 1 && blend.reads > 0)
  // 首页满强度下的缩放和单侧光晕各自限幅。默认强度的可见变化由像素用例核验。
  assert.ok(blend.zoom > 1 && blend.zoom <= 1 + 0.036 * 0.85 + 1e-6)
  assert.ok(blend.alpha > 0 && blend.alpha <= 0.52 * 0.85 + 1e-6)
  assert.ok(blend.fps <= 32)
  assert.equal((await read()).scenes.home.motion, 'audio')
  await checkHidden(app, w)
  await choose('linkStyle', '柔光')
  await choose('linkResponse', '灵敏')
  await w.waitForTimeout(1300)
  const glow = await measure(w)
  console.log({ glow })
  assert.equal(glow.zoom, 1)
  assert.ok(glow.alpha > 0)
  assert.equal((await read()).scenes.home.linkResponse, 'fast')
  await choose('linkStyle', '律动')
  await w.waitForTimeout(1300)
  const pulse = await measure(w)
  console.log({ pulse })
  assert.equal(pulse.alpha, 0)
  assert.ok(pulse.zoom > 1)
  const slider = group.getByRole('slider', { name: /联动强度/ })
  await focus(slider)
  await w.keyboard.press('Home')
  await w.waitForFunction(async () => (await window.light.initial()).scenes.home.linkAmount === 0)
  await w.waitForTimeout(1350)
  await paused()
  assert.ok(
    await preview
      .locator('.picture-bands i')
      .evaluateAll(els => els.length === 3 && els.every(el => el.getBoundingClientRect().width === 0))
  )
  await w.keyboard.press('End')
  await linked(true)
  await focus(toggle)
  await w.keyboard.press('Space')
  await w.waitForFunction(() => document.querySelector('.picture-link-controls')?.closest('[inert]'))
  await w.keyboard.press('Space')
  await group.waitFor()
  await linked(true)
  assert.ok(await toggle.isChecked())
  await w.waitForTimeout(380)
  await choose('linkStyle', '融合')
  await w.getByPlaceholder('预设名称', { exact: true }).fill('光影测试')
  await click('保存预设')
  await w.waitForFunction(async () =>
    (await window.light.initial()).designs.some((d) => d.name === '光影测试')
  )
  await picture('home', base)
  await linked(false)
  await click('光影测试')
  await linked(true)
  assert.equal((await read()).scenes.home.linkResponse, 'fast')
  await show(group)
  await set({ powerSave: true })
  await w.waitForTimeout(500)
  const save = await measure(w, 1000)
  console.log({ save })
  assert.ok(save.fps > 0 && save.fps <= 13)
  await set({ powerSave: false, reduceBackground: true })
  await linked(false)
  await w.waitForTimeout(400)
  await paused()
  await set({ reduceBackground: false })
  await linked(true)
  for (const media of [
    { reducedMotion: 'reduce' },
    { reducedMotion: 'no-preference', forcedColors: 'active' }
  ]) {
    await w.emulateMedia(media)
    await linked(false)
    await w.waitForTimeout(400)
    await paused()
    assert.ok(await toggle.isChecked())
  }
  await w.emulateMedia({ forcedColors: 'none', reducedMotion: 'no-preference' })
  await linked(true)
  await set({ language: 'en', theme: 'day' })
  await preview.getByText('Bass').waitFor()
  const dimensions = []
  for (const [width, height, zoom] of [
    [1366, 768, 1],
    [1920, 1080, 1.25],
    [2560, 1440, 1.5],
    [1366, 768, 1.75],
    [1366, 768, 2]
  ]) {
    await app.evaluate(
      ({ BrowserWindow }, [width, height, zoom]) => {
        const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
        win.setContentSize(width, height)
        win.webContents.setZoomFactor(zoom)
      },
      [width, height, zoom]
    )
    await show(group)
    const size = await group.evaluate((el) => ({
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      overflow: Math.max(
        ...[
          el,
          ...el.querySelectorAll('.segment-setting, .segments'),
          document.querySelector('.picture-preview')
        ].map((n) => n.scrollWidth - n.clientWidth)
      )
    }))
    dimensions.push(size)
    const gap = await group.evaluate((el) => {
      const page = el.closest('[data-list-viewport]')
      const back = page.nextElementSibling.querySelector('.back-to-top')
      if (!back || !back.getBoundingClientRect().width) return null
      const card = el.closest('.pref-card')
      const right = Math.max(
        ...[...card.querySelectorAll('.picture-link, [data-pref="adaptive"] input')].map(
          (n) => n.getBoundingClientRect().right
        )
      )
      const bounds = page.getBoundingClientRect()
      return Math.min(bounds.top - back.getBoundingClientRect().bottom, bounds.right - right)
    })
    assert.ok(gap === null || gap >= 0, JSON.stringify({ gap, size }))
    if (zoom === 2) {
      assert.notEqual(gap, null)
      await choose('linkResponse', 'Gentle')
      await w.waitForFunction(
        async () => (await window.light.initial()).scenes.home.linkResponse === 'smooth'
      )
      await show(w.locator('[data-pref="linkResponse"]'))
      // 页面缩放后按 Electron 的完整客户区截图，避免视口二次裁剪。
      const image = await app.evaluate(async ({ BrowserWindow }) => {
        const win = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().endsWith('#main'))
        return (await win.webContents.capturePage()).toPNG().toString('base64')
      })
      await writeFile(
        join(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/appearance', 'link-narrow.png'),
        Buffer.from(image, 'base64')
      )
    }
    assert.ok(size.overflow <= 1, JSON.stringify(size))
  }
  console.log({ dimensions })
  await app.evaluate(({ BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows().find((win) => win.webContents.getURL().endsWith('#main'))
    win.webContents.setZoomFactor(1)
    win.setContentSize(1280, 800)
  })
  await set({ language: 'zh', theme: 'default' })
  await toggle.waitFor()
  await show(group)
  await choose('linkResponse', '灵敏')
  await focus(toggle)
  await w.keyboard.press('Space')
  await group.waitFor({ state: 'detached' })
  assert.ok(await toggle.evaluate((el) => el === document.activeElement))
  assert.equal((await read()).scenes.home.motion, 'still')
  await w.keyboard.press('Space')
  await group.waitFor()
  await w.keyboard.press('Escape')
  await preview.waitFor({ state: 'hidden' })
  await click('暂停')
  await w.waitForTimeout(2850)
  console.log({ paused: await paused() })
  await click('播放')
  await w.waitForTimeout(600)
  assert.ok((await measure(w)).reads > 0)
  await picture('player', { ...base, motion: 'audio', linkStyle: 'glow' })
  await set({ spectrum: true, spectrumFps: 60 })
  await w.getByRole('button', { name: /^(打开播放页|Now playing)$/ }).click()
  await w.locator('.bars').waitFor()
  await w.waitForTimeout(700)
  assert.equal(await home.getAttribute('data-scene'), 'player')
  const both = await measure(w)
  console.log({ both })
  assert.ok(both.reads > 0 && both.reads <= both.frames + 1)
  assert.equal(both.nodes, 1)
  assert.ok(both.alpha > 0 && both.zoom === 1)
  await snap('link-playback')
  await set({ spectrum: false })
  await w.locator('.bars').waitFor({ state: 'hidden' })
  await w.waitForTimeout(360)
  assert.ok((await measure(w)).alpha > 0)
  await checkHidden(app, w)
  assert.equal((await read()).scenes.home.linkStyle, 'blend')
  console.log('背景频谱联动验收完成')
}
