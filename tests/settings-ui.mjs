import assert from 'node:assert/strict'

// Measure hit targets, including wrapped rows, at the player's minimum supported size.
function spacing(root, settings) {
  const groups = settings
    ? '.row,.setting-line,.theme-tools,.picture-recipes'
    : '.heading,.toolbar,.explore-heading,.search-field,.download-tools,.playback-bar .right,.now-actions,.bar-tools'
  const controls = settings ? 'button,select,input' : ':scope > button, :scope > select'
  const errors = []
  if (settings && root.scrollWidth > root.clientWidth + 1) errors.push('settings overflow')
  for (const group of root.querySelectorAll(groups)) {
    if (!group.offsetWidth) continue
    if (group.scrollWidth > group.clientWidth + 1) errors.push([group.className, 'overflow'])
    const buttons = [...group.querySelectorAll(controls)].filter(
      (x) => x.offsetWidth && !x.closest('.segments,.clear-field')
    )
    buttons.forEach((b, i) => {
      const r = b.getBoundingClientRect()
      for (const next of buttons.slice(i + 1)) {
        const t = next.getBoundingClientRect()
        if (Math.max(t.left - r.right, r.left - t.right, t.top - r.bottom, r.top - t.bottom) < 3)
          errors.push([group.className, b.className, next.className])
      }
    })
  }
  return errors
}

export async function testSettings({ app, w, send, read, snap, click }) {
  const resize = async (width, height) => {
    await app.evaluate(
      ({ BrowserWindow }, size) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(...size),
      [width, height]
    )
    await w.waitForTimeout(350)
  }
  await click('暂停')
  await click('设置')
  const page = w.locator('.pref-page')
  const tabs = w.locator('.pref-grid nav button')
  await tabs.nth(9).click()
  const before = (await read()).prefs.suggest
  const help = page.locator('[data-pref="suggest"] .setting-info')
  const description = page.locator('[data-pref="suggest"] .setting-description')
  await help.focus()
  await help.press('Enter')
  await w.waitForTimeout(300)
  assert.equal(await help.getAttribute('aria-expanded'), 'true')
  assert.ok((await description.boundingBox()).height > 20)
  assert.equal((await read()).prefs.suggest, before)
  await snap('search-settings')
  await help.press('Space')
  await w.waitForTimeout(300)
  assert.equal((await description.boundingBox()).height, 0)
  assert.equal((await read()).prefs.suggest, before)
  await tabs.nth(4).click()
  await page.locator('[data-pref="doubleClick"] button').click()
  await page.locator('[data-pref="skipFailed"] button').click()
  await w.waitForTimeout(300)
  await snap('playback-settings')
  await tabs.nth(7).click()
  await page.locator('[data-pref="downloadPattern"] button').click()
  await w.waitForTimeout(300)
  await snap('download-settings')
  const issues = []
  await resize(690, 490)
  for (const language of ['zh', 'en']) {
    await send({ type: 'settings', patch: { language, reduce: true } })
    for (let index = 0; index < (await tabs.count()); index++) {
      await tabs.nth(index).click()
      const problems = await page.evaluate(spacing, true)
      if (index === 7 || problems.length) await snap('prefs-' + language + '-' + index)
      if (problems.length) issues.push({ language, index, problems })
    }
    await tabs.nth(9).click()
    await help.click()
    assert.ok((await description.boundingBox()).height > 35)
    assert.equal(await description.evaluate((el) => el.scrollWidth <= el.clientWidth), true)
    await snap('prefs-' + language + '-help')
  }
  await click('Done')
  for (const language of ['zh', 'en']) {
    await send({ type: 'settings', patch: { language, hotSearch: false, suggest: false } })
    for (let i = 0; i <= 5; i++) {
      await w.locator('aside .nav').nth(i).click()
      const problems = await w.locator('main').evaluate(spacing, false)
      if (problems.length) issues.push({ language, i, problems })
      if (problems.length || i === 0 || i === 4 || i === 5) await snap('controls-' + language + '-' + i)
    }
  }
  assert.deepEqual(issues, [])
  console.log('PASS keyboard explanations, settings spacing and wrapping at minimum size in both languages')
}
