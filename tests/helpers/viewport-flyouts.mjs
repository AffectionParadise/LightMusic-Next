import assert from 'node:assert/strict'

// Check before Playwright can scroll the target into view for a click.
// An open select paints its options in the top layer, outside the form.
function obstruction(el) {
  const rect = el.getBoundingClientRect()
  const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
  if (!el.contains(hit)) return 'covered by ' + (hit?.className || hit?.tagName)
  let top = 0, bottom = innerHeight, left = 0, right = innerWidth
  if (!el.matches('option')) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const style = getComputedStyle(p)
      const r = p.getBoundingClientRect()
      if (style.overflowY !== 'visible') {
        top = Math.max(top, r.top)
        bottom = Math.min(bottom, r.bottom)
      }
      if (style.overflowX !== 'visible') {
        left = Math.max(left, r.left)
        right = Math.min(right, r.right)
      }
    }
  }
  return rect.top < top - 1 || rect.bottom > bottom + 1 || rect.left < left - 1 || rect.right > right + 1
    ? [rect.top, rect.bottom, rect.left, rect.right, 'outside', top, bottom, left, right].join(' ')
    : ''
}

export async function checkFlyouts({ w, win, nav, frame, open, label, language, resize }) {
  const menu = w.locator('.popup-menu:not(.child-menu)')
  const child = w.locator('.popup-menu.child-menu')
  const key = k => w.keyboard.press(k)
  const check = async target => {
    await frame()
    const problem = await target.evaluate(obstruction)
    assert.equal(problem, '', label + ' ' + target + ' ' + problem)
  }
  const focus = async target => {
    await target.focus()
    await check(target)
  }
  const menuEdges = async root => {
    await root.waitFor()
    await check(root)
    const clipped = await root.evaluate(el => [...el.querySelectorAll('button, button > span')]
      .filter(n => n.clientWidth && (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1))
      .map(n => n.textContent.trim().slice(0, 40)))
    assert.deepEqual(clipped, [], label + ' clipped commands ' + clipped)
    for (const k of ['Home', 'End']) {
      await key(k)
      await check(root.locator('button:focus'))
    }
  }
  const picker = async select => {
    const value = await select.inputValue()
    await select.click()
    await w.locator('select:open').waitFor()
    for (const k of ['End', 'Home']) {
      await key(k)
      await check(select.locator('option:focus'))
    }
    await key('Escape')
    await check(select)
    assert.equal(await select.inputValue(), value)
    assert.ok(await select.evaluate(el => el === document.activeElement))
  }
  const colorError = async panel => {
    await panel.locator('.theme-tools button:has([data-icon=editTheme])').click()
    const trigger = panel.locator('.theme-editor .color-trigger').first()
    await trigger.click()
    const color = w.locator('dialog.color-picker[open]')
    const hex = color.locator('.color-hex input')
    const actions = color.locator('.color-actions')
    const confirm = actions.locator('.color-confirm')
    await hex.fill('#QQ')
    await actions.evaluate(el => el.scrollIntoView({ block: 'nearest' }))
    await check(actions.locator('[role=status]'))
    assert.ok(await confirm.isDisabled())
    for (const button of await actions.locator('button').all()) await check(button)
    await hex.fill('123456')
    assert.ok(await confirm.isEnabled())
    await key('Escape')
    await color.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
    await check(trigger)
  }

  const main = w.locator('main > header button[aria-haspopup=menu]').first()
  await main.click()
  await menuEdges(menu)
  if (resize) {
    const session = await w.context().newCDPSession(w)
    const deviceScaleFactor = await w.evaluate(() => devicePixelRatio)
    try {
      for (const [width, height] of [[553, 393], [345, 245], [460, 327]]) {
        await session.send('Emulation.setDeviceMetricsOverride', { width, height, mobile: false, deviceScaleFactor })
        await frame()
        await check(menu.locator('button:focus'))
      }
    } finally {
      await session.send('Emulation.clearDeviceMetricsOverride')
      await session.detach()
    }
  }
  await key('Escape')
  assert.ok(await main.evaluate(el => el === document.activeElement))

  await nav.nth(4).click()
  const job = w.locator('.download-center .job').first()
  await job.click({ button: 'right' })
  await menuEdges(menu)
  for (const icon of ['addToPlaylist', 'repairFile']) {
    const trigger = menu.locator('button:has([data-icon=' + icon + '])')
    await focus(trigger)
    await key('ArrowRight')
    await menuEdges(child)
    await key('ArrowLeft')
    await child.waitFor({ state: 'detached' })
    assert.ok(await trigger.evaluate(el => el === document.activeElement))
    await check(trigger)
  }
  await key('Escape')
  await menu.waitFor({ state: 'detached' })
  await nav.nth(6).click()
  await picker(w.locator('.source-picker select:visible').first())
  await nav.first().click()

  const panel = w.locator('.backdrop > [role=dialog]').first()
  for (const [name, selector] of [
    ['info', '.info-record .credit-line button:last-of-type'],
    ['style', '.styles [data-style]'],
    ['theme', '.themes button'],
    ['background', '.picture-recipes button'],
    ['settings:themes', '.picture-recipes button'],
    ['settings:lyrics', '.desktop-options .desk-layouts .setting-info'],
    ['lyricFile', 'textarea'],
    ['settings:appearance', '[data-pref=windowSize] select']
  ]) {
    await open(name)
    await panel.waitFor()
    const controls = panel.locator(selector)
    if (name === 'settings:appearance') {
      const select = controls.first()
      await picker(select)
      const fits = await select.evaluate(el => {
        const style = getComputedStyle(el)
        const ctx = document.createElement('canvas').getContext('2d')
        ctx.font = style.font
        const available = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
        return ctx.measureText(el.selectedOptions[0].text).width <= available + 1
      })
      assert.ok(fits, label + ' clipped window size')
    } else {
      await focus(controls.nth(Math.floor((await controls.count()) / 2)))
      if (name === 'theme') await colorError(panel)
    }
    await open('')
    await panel.waitFor({ state: 'hidden' })
  }

  // The same IPC prompt as browser-ui. Only cancel in the isolated profile.
  await w.evaluate(() => { void window.light.send({ type: 'mixFile', action: 'trash', model: 1 }) })
  const prompt = w.locator('dialog.decision[open]')
  await check(prompt.locator('[data-answer=cancel]:focus'))
  await check(prompt.locator('[data-answer=confirm]'))
  const items = prompt.locator('.decision-items')
  await focus(items)
  if (await items.evaluate(el => el.scrollHeight > el.clientHeight + 1)) {
    await key('End')
    await w.waitForFunction(() => {
      const el = document.querySelector('dialog[open] .decision-items')
      return el && el.scrollHeight - el.scrollTop <= el.clientHeight + 1
    })
    await check(items)
    await key('Home')
    await w.waitForFunction(() => document.querySelector('dialog[open] .decision-items')?.scrollTop === 0)
    await check(items)
  }
  await key('Escape')
  await prompt.waitFor({ state: 'hidden' })

  // Exercise the four-answer layout with local notes, without running an updater.
  await win.evaluate((b, en) => b.webContents.send('decision', {
    token: 'viewport-release',
    decision: {
      kind: 'install',
      title: en ? 'Restart and install LightMusic 1.1.0?' : '重启并安装 LightMusic 1.1.0？',
      description: en ? 'Restarting will interrupt playback.' : '重启会中断播放。',
      release: { version: '1.1.0', channel: 'preview', size: 65536, notes: '## Notes\n\n' + 'Sample\n\n'.repeat(15) },
      cancel: en ? 'Later' : '稍后安装',
      confirm: en ? 'Restart and install' : '重启并安装'
    }
  }), language === 'en')
  await prompt.locator('.release-notes h3').waitFor()
  await check(prompt.locator('[data-answer=cancel]:focus'))
  const answers = prompt.locator('.decision-actions button')
  assert.equal(await answers.count(), 4)
  for (const button of await answers.all()) await check(button)
  await key('Escape')
  await prompt.waitFor({ state: 'hidden' })
  console.log('Checked menus, picker edges, dialog controls and confirmation', label)
}
