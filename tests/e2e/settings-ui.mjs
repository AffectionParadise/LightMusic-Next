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
  if (settings)
    for (const control of root.querySelectorAll('.segment-setting .segments')) {
      if (control.scrollWidth > control.clientWidth + 1)
        errors.push([control.getAttribute('aria-label'), 'segments overflow'])
      for (const button of control.children)
        if (button.scrollWidth > button.clientWidth + 1) errors.push([button.innerText, 'text overflow'])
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
  await tabs.nth(10).click()
  const verifyStep = async (key, delta) => {
    const control = page.locator('[data-pref="' + key + '"] input[type="range"]')
    const initial = (await read()).prefs[key]
    await control.press(delta > 0 ? 'ArrowRight' : 'ArrowLeft')
    assert.equal((await read()).prefs[key], initial + delta)
    await control.press(delta > 0 ? 'ArrowLeft' : 'ArrowRight')
    assert.equal((await read()).prefs[key], initial)
  }
  await verifyStep('pageSize', -5)
  await verifyStep('commentPageSize', -5)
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
  await tabs.nth(1).click()
  const lyricSwitches = ['translation', 'romaji', 'traditionalLyric'].map((key) =>
    page.locator('[data-pref="' + key + '"] input')
  )
  for (const control of lyricSwitches) if (!(await control.isChecked())) await control.click()
  assert.deepEqual(await Promise.all(lyricSwitches.map((el) => el.isChecked())), [true, true, true])
  await lyricSwitches[2].click()
  assert.deepEqual(await Promise.all(lyricSwitches.map((el) => el.isChecked())), [true, true, false])
  const editor = page.locator('.reading-editor')
  await editor.locator('summary').click()
  const dictionary = editor.getByLabel('本地读音词典')
  const saveReading = editor.getByRole('button', { name: '保存读音' })
  await dictionary.fill('東京')
  assert.ok(await saveReading.isDisabled())
  await dictionary.fill('東京 = toukyou')
  await editor.getByLabel('本曲整行修正').fill('明日 = asu')
  await editor.getByRole('button', { name: '日语', exact: true }).click()
  await saveReading.click()
  await editor.getByText('已保存', { exact: true }).waitFor()
  assert.equal((await read()).readingDictionary, '東京 = toukyou')
  assert.deepEqual((await read()).songReadings, { mode: 'japanese', corrections: '明日 = asu' })
  await lyricSwitches[1].click()
  await tabs.nth(5).click()
  const mode = page.locator('[data-pref="transition"]')
  for (const [label, value] of [
    ['交叉淡化', 'crossfade'],
    ['无缝', 'gapless'],
    ['普通', 'normal']
  ]) {
    await mode.getByRole('button', { name: label, exact: true }).click()
    assert.equal((await read()).prefs.transition, value)
    if (value === 'crossfade') {
      await verifyStep('crossfadeSeconds', 1)
      const law = page.locator('[data-pref="crossfadeCurve"]')
      await law.getByRole('button', { name: '等增益', exact: true }).click()
      assert.equal((await read()).prefs.crossfadeCurve, 'linear')
      await law.getByRole('button', { name: '等功率', exact: true }).click()
    } else await page.locator('[data-pref="crossfadeSeconds"]').waitFor({ state: 'hidden' })
  }
  await page.locator('[data-pref="doubleClick"] button').click()
  await page.locator('[data-pref="skipFailed"] button').click()
  await w.waitForTimeout(300)
  await snap('playback-settings')
  const upgrade = page.locator('[data-pref="autoUpgrade"]')
  const box = upgrade.locator('input')
  assert.equal(await box.isChecked(), true)
  await upgrade.locator('.setting-info').click()
  await box.uncheck()
  assert.equal((await read()).prefs.autoUpgrade, false)
  await box.check()
  assert.equal((await read()).prefs.autoUpgrade, true)
  await w.waitForTimeout(330)
  await snap('audio-upgrade')
  await tabs.nth(8).click()
  await page.locator('[data-pref="downloadPattern"] button').click()
  await w.waitForTimeout(300)
  await snap('download-settings')
  assert.equal(await page.locator('[data-pref="lyricLrcCopy"] input').isChecked(), false)
  assert.equal(await page.locator('[data-pref="downloadLyricTracks"] input').isChecked(), true)
  await tabs.nth(11).click()
  await verifyStep('bufferMiB', 1)
  await verifyStep('bufferSeconds', 1)
  const disk = page.locator('[data-pref="diskCache"] input')
  await disk.check()
  assert.equal((await read()).prefs.diskCache, true)
  await disk.uncheck()
  assert.equal((await read()).prefs.diskCache, false)
  await page.locator('.cache-summary p').first().waitFor()
  assert.match(await page.locator('.cache-summary').innerText(), /转码.*图片.*其他/)
  const cleanup = page.locator('[data-pref="cachePolicy"]')
  await cleanup.getByRole('button', { name: '仅手动', exact: true }).click()
  assert.equal((await read()).prefs.cachePolicy, 'manual')
  await page.locator('[data-pref="cacheLimit"]').waitFor({ state: 'hidden' })
  await cleanup.getByRole('button', { name: '按上限', exact: true }).click()
  await page.locator('[data-pref="cacheLimit"]').waitFor()
  await tabs.nth(9).click()
  await w.waitForTimeout(320)
  await snap('segments')
  const issues = []
  await resize(690, 490)
  for (const language of ['zh', 'en']) {
    await send({ type: 'settings', patch: { language, reduce: true } })
    for (let index = 0; index < (await tabs.count()); index++) {
      await tabs.nth(index).click()
      const problems = await page.evaluate(spacing, true)
      if (index === 8 || index === 9 || problems.length) await snap('prefs-' + language + '-' + index)
      if (problems.length) issues.push({ language, index, problems })
    }
    await tabs.nth(10).click()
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
  await send({
    type: 'settings',
    patch: {
      language: 'zh',
      smoothPause: true,
      recommendTabEnabled: false,
      rankTabEnabled: true,
      userTabEnabled: true
    }
  })
  const aside = w.locator('aside')
  await aside.getByRole('button', { name: '榜单', exact: true }).waitFor()
  assert.equal(await aside.getByRole('button', { name: '推荐', exact: true }).count(), 0)
  await aside.getByRole('button', { name: '用户', exact: true }).click()
  await w.waitForFunction(() => document.querySelector('.search-type select')?.value === 'user')
  await send({ type: 'toggle' })
  await w.waitForTimeout(260)
  await send({ type: 'toggle' })
  await w.waitForTimeout(30)
  await send({ type: 'toggle' })
  await w.waitForTimeout(220)
  assert.equal((await read()).playing, true)
  await send({ type: 'toggle' })
  await w.waitForTimeout(180)
  assert.equal((await read()).playing, false)
  console.log('PASS keyboard explanations, settings spacing and wrapping at minimum size in both languages')
}
