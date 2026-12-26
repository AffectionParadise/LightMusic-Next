import assert from 'node:assert/strict'

export async function checkSurface(page, selector) {
  await page.locator(selector).first().waitFor()
  await page.waitForFunction((selector) => {
    const css = getComputedStyle(document.querySelector(selector))
    const art = css.getPropertyValue('--dialog-art').trim()
    return art.startsWith('url("data:image/') && css.backgroundImage.includes(art)
  }, selector)
  assert.ok(await page.locator(selector).first().evaluate((el) => {
    const box = el.getBoundingClientRect()
    const style = getComputedStyle(el)
    // DOMRect and VisualViewport retain fractional CSS pixels at mixed DPI.
    // innerWidth rounds e.g. a 578 physical-pixel surface at 125% to 462.
    return style.backgroundColor !== 'rgba(0, 0, 0, 0)' &&
      box.width <= visualViewport.width && box.height <= visualViewport.height
  }), selector)
}

export async function testDialogSurfaces({ w, click, send, read, snap }) {
  const $ = (selector) => w.locator(selector).first()
  const check = (selector) => checkSurface(w, selector)
  const close = async (selector) => {
    await w.keyboard.press('Escape')
    await $(selector).waitFor({ state: 'hidden' })
  }
  const capture = async (name) => {
    await w.waitForTimeout(280)
    await snap('dialog-' + name)
  }
  const settings = (patch) => send({ type: 'settings', patch })
  const solid = (key, color) => send({ type: 'picture', key, value: {
    source: 'solid', texture: 'solid', blur: 0, shade: 0, brightness: 100, saturation: 100,
    hue: 0, color, motion: 'still', adaptive: false, fade: 0
  } })
  const tone = (value) => w.waitForFunction((value) =>
    getComputedStyle(document.documentElement).getPropertyValue('--dialog-tone') === value, value)
  await settings({ appearanceMode: 'dark', followOS: false })
  await click('设置')
  await $('.settings .dialog > .ambient[data-art]').waitFor()
  assert.equal(await $('.settings .dialog > .ambient').evaluate((el) => getComputedStyle(el).opacity), '0.6')
  await capture('reference')
  await close('.settings')
  await click('音效')
  await check('.effects .studio')
  await capture('studio')
  await close('.effects')
  await send({ type: 'create', id: '', name: '弹层测试' })
  await $('[data-track="晚风来信"]').click({ button: 'right' })
  await check('.popup-menu.track-menu')
  await w.getByRole('menuitem', { name: '添加到歌单' }).focus()
  await w.keyboard.press('ArrowRight')
  await check('.popup-menu.child-menu')
  await capture('menus')
  await close('.child-menu')
  await w.getByRole('menuitem', { name: '查看封面' }).click()
  await check('.photo-view')
  await $('.photo-view img').waitFor()
  await capture('photo')
  await close('.photo-backdrop')
  await click('主菜单')
  await w.getByRole('menuitem', { name: '命令面板', exact: true }).click()
  await check('dialog.command-palette[open]')
  await capture('commands')
  await close('dialog.command-palette[open]')

  // A single queue stays open while home, the independent dialog source and
  // the fallback change. Validate actual rendered pixels, not just saved values.
  await $('footer .queue-trigger').click()
  await check('.queue-panel')
  await solid('home', '#274869')
  await tone('rgb(39 72 105)')
  await solid('dialog', '#106648')
  await tone('rgb(16 102 72)')
  await solid('home', '#784060')
  await w.waitForFunction(() => document.querySelector('main > canvas').dataset.art.includes('#784060'))
  await tone('rgb(16 102 72)')
  await capture('independent')
  await $('.queue-panel .qb-manage').click()
  await check('.popup-menu.qb-menu')
  await w.getByRole('menuitem', { name: '停止并清空全部' }).click()
  await check('dialog.decision[open]')
  await capture('decision')
  await close('dialog.decision[open]')
  assert.ok((await read()).queue.length > 0)
  await send({ type: 'picture', key: 'dialog' })
  await tone('rgb(120 64 96)')
  await close('.queue-panel')
  await settings({ language: 'en', appearanceMode: 'light' })
  await $('main.light').waitFor()
  await w.setViewportSize({ width: 830, height: 600 })
  await solid('dialog', '#e3f1fe')
  await tone('rgb(227 241 254)')
  await $('footer .queue-trigger').click()
  await check('.queue-panel')
  await capture('light')
  await w.emulateMedia({ forcedColors: 'active' })
  assert.equal(await $('.queue-panel').evaluate((el) => getComputedStyle(el).backgroundImage), 'none')
  await w.emulateMedia({ forcedColors: 'none' })
  await check('.queue-panel')
  await close('.queue-panel')
  await w.waitForFunction(() => document.activeElement.matches('footer .queue-trigger'))
  await checkStillWorkers(w, send)
  console.log('PASS settings, EQ, nested menus, commands, live dialog override, queue, confirmation, light, forced colors and focus')
}

async function checkStillWorkers(page, send) {
  // Keep the independently selected dialog background solid. The same
  // procedural scene must paint identically if worker startup is unavailable.
  await page.evaluate(() => {
    const Original = window.Worker
    window.stillProbe = { Original, fail: false, completed: 0, failed: 0, live: 0 }
    window.Worker = class extends Original {
      constructor(url, options) {
        const probe = window.stillProbe
        const measured = String(url).includes('stillArtwork')
        if (measured && probe.fail) {
          probe.failed++
          throw Error('Worker unavailable')
        }
        super(url, options)
        if (measured) {
          probe.live++
          this.addEventListener('message', e => { if (e.data instanceof ImageData) probe.completed++ })
          this.terminate = () => {
            probe.live--
            super.terminate()
          }
        }
      }
    }
  })
  const paint = async (texture, color) => {
    await send({ type: 'picture', key: 'home', value: {
      source: 'solid', color, motion: 'still', texture, adaptive: true, fade: 0,
      blur: 14, shade: 18, hue: 15, brightness: 100, saturation: 100
    } })
    await page.waitForFunction(([texture, color]) => {
      const current = document.querySelector('main > canvas.ambient').dataset.art
      return current && current.includes(color) && JSON.parse(current)[1] === texture
    }, [texture, color])
  }
  const pixels = () => page.locator('main > canvas.ambient').evaluate(el => el.toDataURL())
  try {
    for (const texture of ['fluid', 'fbm', 'cloud']) {
      await page.evaluate(() => { window.stillProbe.fail = false })
      await paint(texture, '#345678')
      const expected = await pixels()
      await paint('solid', '#123456')
      await page.evaluate(() => { window.stillProbe.fail = true })
      await paint(texture, '#345678')
      assert.ok(await pixels() === expected, texture + ' changed on fallback')
    }
    const result = await page.evaluate(() => {
      const { completed, failed, live } = window.stillProbe
      return { completed, failed, live }
    })
    assert.equal(result.live, 0)
    assert.ok(result.completed >= 3 && result.failed >= 3, JSON.stringify(result))
    console.log('PASS identical static fluid, fbm and cloud pixels, worker teardown and fallback')
  } finally {
    await page.evaluate(() => {
      window.Worker = window.stillProbe.Original
      delete window.stillProbe
    })
  }
}
