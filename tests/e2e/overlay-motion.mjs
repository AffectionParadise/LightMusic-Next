import assert from 'node:assert/strict'

// Use actual tracks, then hold the animation at known times. An interpolated
// custom property alone cannot prove Chromium paints the image below the veil.
export async function testOverlayMotion({ app, w, send, read }) {
  const queue = w.locator('.queue-panel')
  const ids = Object.values((await read()).tracks).map((t) => t.id)
  assert.equal(ids.length, 2)
  const play = (index) => send({ type: 'play', ids, index })
  const set = (patch) => send({ type: 'settings', patch })
  const art = () => w.evaluate(() => document.documentElement.style.getPropertyValue('--dialog-art'))
  const settled = () =>
    w.waitForFunction(
      () =>
        !document.querySelector('[data-dialog-blend]') &&
        !document.documentElement.style.getPropertyValue('--dialog-previous')
    )
  await set({ reduce: false, reduceBackground: false, reduceOverlays: false, powerSave: false })
  await send({
    type: 'picture',
    key: 'dialog',
    value: {
      source: 'cover',
      texture: 'fluid',
      blur: 45,
      motion: 'still',
      fade: 480,
      grain: 0
    }
  })
  await play(0)
  await w.waitForTimeout(800)
  await w.locator('footer .queue-trigger').click()
  await queue.waitFor()
  await w.waitForTimeout(300)
  const first = await art()
  assert.ok(first.startsWith('url('))
  const rect = await queue.boundingBox()
  const clip = {
    x: Math.floor(rect.x + 6),
    y: Math.floor(rect.y + rect.height * 0.75),
    width: 3,
    height: 3
  }
  const pixel = async () => {
    assert.ok(await queue.evaluate((el, { x, y }) => document.elementFromPoint(x, y) === el, clip))
    const data = await w.screenshot({ scale: 'css', clip })
    return app.evaluate(
      ({ nativeImage }, data) =>
        Array.from(nativeImage.createFromBuffer(Buffer.from(data, 'base64')).toBitmap().subarray(0, 3)),
      data.toString('base64')
    )
  }
  const change = async (index) => {
    await play(index)
    await w.waitForFunction(() => document.querySelector('.queue-panel[data-dialog-blend]'))
  }
  const before = await pixel()
  await change(1)
  const second = await art()
  assert.ok(second && second !== first)
  const frames = []
  for (const ms of [0, 120, 240, 360, 479]) {
    await queue.evaluate((el, ms) => {
      const animation = el.getAnimations().find((a) => a.effect.getKeyframes()[0]['--dialog-reveal'])
      animation.pause()
      animation.currentTime = ms
      const css = getComputedStyle(el)
      if (!css.backgroundImage.includes('cross-fade') || !css.backgroundImage.includes('linear-gradient'))
        throw Error('Missing layered cover')
    }, ms)
    frames.push(await pixel())
  }
  await queue.evaluate((el) => el.getAnimations().forEach((a) => a.play()))
  await settled()
  const after = await pixel()
  const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])))
  console.log('Cover frames (BGR)', before, frames, after)
  assert.ok(distance(before, after) >= 6)
  assert.ok(distance(before, frames[0]) <= 2 && distance(after, frames.at(-1)) <= 2)
  assert.ok(
    distance(
      frames[2],
      before.map((v, i) => (v + after[i]) / 2)
    ) <= 3
  )
  const channel = before.findIndex((v, i) => Math.abs(v - after[i]) === distance(before, after))
  const step = Math.sign(after[channel] - before[channel])
  assert.ok(frames.slice(1).every((f, i) => (f[channel] - frames[i][channel]) * step >= -1))

  await change(0)
  for (const i of [1, 0, 1]) {
    await w.waitForTimeout(45)
    await play(i)
  }
  await w.waitForFunction(
    (expected) => document.documentElement.style.getPropertyValue('--dialog-art') === expected,
    second
  )
  await settled()
  await w.waitForTimeout(400)
  assert.ok((await art()) === second && distance(await pixel(), after) <= 2)
  await queue.locator('.qb-manage').click()
  const menu = w.locator('.qb-menu.popup-menu')
  await menu.waitFor()
  await change(0)
  await menu.evaluate((el) => {
    const animation = el.getAnimations().find((a) => a.effect.getKeyframes()[0]['--dialog-reveal'])
    animation.pause()
    animation.currentTime = 240
    const image = getComputedStyle(el).backgroundImage
    window.exitPaint = undefined
    const observer = new MutationObserver(() => {
      const exit = document.querySelector('.menu-exit')
      if (!exit) return
      observer.disconnect()
      animation.cancel()
      window.exitPaint =
        !exit.hasAttribute('data-dialog-blend') && getComputedStyle(exit).backgroundImage === image
    })
    observer.observe(el.parentElement, { childList: true })
  })
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => window.exitPaint !== undefined)
  assert.ok(await w.evaluate(() => window.exitPaint))
  await settled()
  await change(1)
  await settled()
  await set({ reduceBackground: true })
  await play(0)
  await w.waitForFunction(
    (expected) => document.documentElement.style.getPropertyValue('--dialog-art') === expected,
    first
  )
  assert.equal(await w.locator('[data-dialog-blend]').count(), 0)
  assert.ok(distance(await pixel(), before) <= 2)
  console.log('Cover transition, interrupted skips, reduced motion OK')
}
