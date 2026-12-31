import assert from 'node:assert/strict'
import { checkControls, checkTextarea, dragTextarea } from '../helpers/browser-ui.mjs'

// 按播放器支持的最小尺寸测量命中目标，含折行。
function spacing(root, settings) {
  const groups = settings
    ? '.row,.setting-line,.theme-tools,.picture-recipes,.lx-current,.lx-import,.source-buttons,.lx-entry,.lx-tools'
    : '.heading,.toolbar,.explore-heading,.search-field,.download-tools,.playback-bar .right,.now-actions,.bar-tools'
  const controls = settings ? 'button,select,input' : ':scope > button, :scope > select'
  const errors = []
  if (settings && root.scrollWidth > root.clientWidth + 1) errors.push('settings overflow')
  // 单行省略号不会增加下拉框的滚动宽度。按收起时的真实字体复核全部中英文选项。
  const sort = root.querySelector('.music-sort-select')
  if (sort?.clientWidth) {
    const css = getComputedStyle(sort)
    const room = sort.clientWidth - parseFloat(css.paddingInlineStart) - parseFloat(css.paddingInlineEnd)
    const ruler = document.createElement('span')
    Object.assign(ruler.style, {
      position: 'fixed', visibility: 'hidden', whiteSpace: 'nowrap', font: css.font,
      letterSpacing: css.letterSpacing, width: 'max-content'
    })
    document.body.append(ruler)
    try {
      for (const option of sort.options) {
        ruler.textContent = option.label
        if (ruler.getBoundingClientRect().width > room + 0.5)
          errors.push(['music-sort-select', option.label, ruler.getBoundingClientRect().width, room])
      }
    } finally {
      ruler.remove()
    }
  }
  for (const group of root.querySelectorAll(groups)) {
    if (!group.offsetWidth) continue
    if (group.scrollWidth > group.clientWidth + 1)
      errors.push([group.className, 'overflow', group.closest('[data-pref]')?.dataset.pref,
        group.scrollWidth, group.clientWidth])
    const title = group.querySelector(':scope > .slider-row > span:first-child')
    const info = group.querySelector(':scope > .setting-info')
    if (title?.offsetWidth && info?.offsetWidth) {
      // 测量字形，避免拉伸后的标题框掩盖大间隙。
      const range = document.createRange()
      range.selectNodeContents(title)
      const text = range.getBoundingClientRect()
      const icon = info.getBoundingClientRect()
      const gap = Math.round(icon.left - text.right)
      if (gap < 0 || gap > 12 || icon.top >= text.bottom || icon.bottom <= text.top)
        errors.push([title.textContent, 'slider help gap', gap])
    }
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
  // 待播放会话确认暂停后再开对话框。桌面繁忙时点击后工具栏可能仍在更新。
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  await click('设置')
  const page = w.locator('.pref-page')
  const tabs = w.locator('.pref-grid nav button')
  await w.locator('.pref-grid nav [data-page="search"]').click()
  assert.equal(await page.locator('[data-pref="defaultSource"]').count(), 0)
  // 受控开关反映点击后主进程的应答。
  const verifyToggle = async (key, expected) => {
    const row = page.locator('[data-pref="' + key + '"]')
    const input = row.locator('input[type="checkbox"]')
    assert.equal(await input.isChecked(), !expected, key)
    await input.click()
    await row.locator(expected ? 'input:checked' : 'input:not(:checked)').waitFor()
    assert.equal((await read()).prefs[key], expected, key)
  }
  const verifyStep = async (key, delta) => {
    const control = page.locator('[data-pref="' + key + '"] input[type="range"]')
    const initial = (await read()).prefs[key]
    const step = async (arrow, expected) => {
      await control.press(arrow)
      // 慢速桌面上须等受控输入和播放器偏好一致后再按反向箭头。
      await w.waitForFunction(({ key, expected }) => {
        const input = document.querySelector('[data-pref="' + key + '"] input[type="range"]')
        return input?.valueAsNumber === expected
      }, { key, expected })
      assert.equal((await read()).prefs[key], expected, key)
    }
    await step(delta > 0 ? 'ArrowRight' : 'ArrowLeft', initial + delta)
    await step(delta > 0 ? 'ArrowLeft' : 'ArrowRight', initial)
  }
  assert.deepEqual(await page.evaluate(spacing, true), [])
  const sliderRow = page.locator('[data-pref="pageSize"]')
  const sliderHelp = sliderRow.locator('.setting-info')
  const originalSize = (await read()).prefs.pageSize
  await sliderHelp.click()
  await sliderRow.locator('.setting-description[aria-hidden="false"]').waitFor()
  assert.equal((await read()).prefs.pageSize, originalSize)
  await sliderHelp.press('Space')
  await sliderRow.locator('.setting-description').waitFor({ state: 'hidden' })
  assert.equal(await sliderHelp.getAttribute('aria-expanded'), 'false')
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
  await w.locator('.pref-grid nav [data-page="lyrics"]').click()
  const lyricSwitches = ['translation', 'romaji', 'traditionalLyric'].map((key) =>
    page.locator('[data-pref="' + key + '"] input')
  )
  for (const control of lyricSwitches) {
    if (!(await control.isChecked())) await control.click()
    await control.and(page.locator('input:checked')).waitFor()
  }
  assert.deepEqual(await Promise.all(lyricSwitches.map((el) => el.isChecked())), [true, true, true])
  await lyricSwitches[2].click()
  await page.locator('[data-pref="traditionalLyric"] input:not(:checked)').waitFor()
  assert.deepEqual(await Promise.all(lyricSwitches.map((el) => el.isChecked())), [true, true, false])
  const editor = page.locator('.reading-editor')
  await editor.locator('summary').click()
  const dictionary = editor.getByLabel('本地读音词典')
  const saveReading = editor.getByRole('button', { name: '保存读音' })
  await checkTextarea(w, dictionary)
  const desktopSize = await w.evaluate(() => [innerWidth, innerHeight])
  const entries = Array.from({ length: 90 }, (_, i) => '東京' + i + ' = toukyou').join('\n')
  await dictionary.fill(entries)
  await dictionary.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  assert.ok(await dragTextarea(w, dictionary, 270) > 100)
  await resize(690, 490)
  assert.ok(await dictionary.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const pane = el.closest('.pref-page').getBoundingClientRect()
    return rect.top >= pane.top && rect.bottom <= pane.bottom &&
      document.elementFromPoint(rect.right - 6, rect.bottom - 6) === el
  }), 'a narrow pane must keep the entire editor and grip reachable')
  await dictionary.focus()
  await dictionary.evaluate(el => { el.scrollTop = el.scrollHeight })
  const outerScroll = () => page.evaluate(el => el.scrollTop)
  const offset = await outerScroll()
  await dictionary.hover()
  await w.mouse.wheel(0, 160)
  await w.waitForTimeout(250)
  assert.equal(await outerScroll(), offset, 'scrolling past the last line should not move the settings page')
  assert.equal(await dictionary.inputValue(), entries)
  assert.ok(await dragTextarea(w, dictionary, -75) < -40)
  await dictionary.fill('東京 = toukyou')
  await dictionary.hover()
  await w.mouse.wheel(0, -160)
  await w.waitForFunction(y => document.querySelector('.pref-page').scrollTop < y, offset)
  await resize(...desktopSize)
  await dictionary.fill('東京')
  assert.ok(await saveReading.isDisabled())
  assert.equal(await dictionary.getAttribute('aria-invalid'), 'true')
  await dictionary.fill('東京 = toukyou')
  assert.equal(await dictionary.getAttribute('aria-invalid'), 'false')
  await editor.getByLabel('本曲整行修正').fill('明日 = asu')
  await editor.getByRole('button', { name: '日语', exact: true }).click()
  await saveReading.click()
  await editor.getByText('已保存', { exact: true }).waitFor()
  assert.equal((await read()).readingDictionary, '東京 = toukyou')
  assert.deepEqual((await read()).songReadings, { mode: 'japanese', corrections: '明日 = asu' })
  await lyricSwitches[1].click()
  await w.locator('.pref-grid nav [data-page="playback"]').click()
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
      await verifyToggle('adaptiveMix', true)
      await page.locator('.blend-preview').waitFor()
      await page.evaluate((el) => el.scrollTo({ top: 0, behavior: 'instant' }))
      await page.evaluate((el) => Promise.all(el.getAnimations({ subtree: true })
        .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime)).map((a) => a.finished)))
      await snap('playback-mix')
      await verifyToggle('adaptiveMix', false)
      const law = page.locator('[data-pref="crossfadeCurve"]')
      await law.getByRole('button', { name: '等增益', exact: true }).click()
      assert.equal((await read()).prefs.crossfadeCurve, 'linear')
      await law.getByRole('button', { name: '等功率', exact: true }).click()
    } else await page.locator('[data-pref="crossfadeSeconds"]').waitFor({ state: 'hidden' })
  }
  const gain = page.locator('[data-pref="replay"]')
  await gain.getByRole('button', { name: '智能', exact: true }).click()
  await verifyStep('smartTarget', 1)
  await verifyToggle('smoothPause', true)
  await verifyStep('pauseFadeMs', 5)
  await verifyStep('resumeFadeMs', 5)
  await verifyToggle('fadeStop', true)
  await verifyStep('stopFadeMs', 10)
  await w.locator('.pref-anchors button').filter({ hasText: '声音与解码' }).click()
  await w.waitForTimeout(350)
  await snap('playback-sound')
  await verifyToggle('smoothPause', false)
  await verifyToggle('fadeStop', false)
  await gain.getByRole('button', { name: '关闭', exact: true }).click()
  const placement = page.locator('[data-pref="queuePlacement"]')
  await placement.getByRole('button', { name: '下一首', exact: true }).click()
  assert.equal((await read()).prefs.queuePlacement, 'insert')
  await placement.getByRole('button', { name: '队尾', exact: true }).click()
  await verifyToggle('shuffleRoundNoRepeat', false)
  await verifyToggle('shuffleRoundNoRepeat', true)
  const doubleClick = page.locator('[data-pref="doubleClick"]')
  await doubleClick.locator('[data-value=source]').press('End')
  await doubleClick.locator('[data-value=append][aria-pressed=true]').waitFor()
  assert.equal((await read()).prefs.doubleClick, 'append')
  await doubleClick.locator('[data-value=append]').press('Home')
  await doubleClick.locator('[data-value=source][aria-pressed=true]').waitFor()
  await doubleClick.locator('.setting-info').click()
  await w.waitForTimeout(300)
  await snap('playback-settings')
  assert.equal(await page.locator('.lx-panel,[data-pref="autoSwitch"],[data-pref="autoUpgrade"]').count(), 0)
  await w.locator('.pref-grid nav [data-page="sources"]').click()
  await page.locator('.source-config-entry').getByText('内置解析', { exact: true }).waitFor()
  assert.deepEqual(await w.locator('.pref-anchors button').allTextContents(), ['音源账号', '音源配置', '搜索来源', '换源与重试'])
  await page.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  await snap('sources')
  const source = page.locator('[data-pref="defaultSource"] select')
  const prefs = (await read()).prefs
  await source.selectOption('KG')
  assert.equal((await read()).prefs.defaultSource, 'KG')
  await verifyToggle('rememberSources', !prefs.rememberSources)
  await verifyToggle('rememberSources', prefs.rememberSources)
  await source.selectOption(prefs.defaultSource)
  await page.locator('[data-pref="skipFailed"] button').click()
  const upgrade = page.locator('[data-pref="autoUpgrade"]')
  await upgrade.locator('.setting-info').click()
  await verifyToggle('autoUpgrade', false)
  await verifyToggle('autoUpgrade', true)
  await w.waitForTimeout(330)
  await snap('audio-upgrade')
  await w.locator('.pref-grid nav [data-page="downloads"]').click()
  await page.locator('[data-pref="downloadPattern"] .setting-info').click()
  await w.waitForTimeout(300)
  await snap('download-settings')
  assert.equal(await page.locator('[data-pref="lyricLrcCopy"] input').isChecked(), false)
  assert.equal(await page.locator('[data-pref="downloadLyricTracks"] input').isChecked(), true)
  await w.locator('.pref-grid nav [data-page="network"]').click()
  await verifyStep('bufferMiB', 1)
  await verifyStep('bufferSeconds', 1)
  await w.locator('.pref-grid nav [data-page="storage"]').click()
  await verifyToggle('diskCache', true)
  await verifyToggle('diskCache', false)
  await page.locator('.cache-summary p').first().waitFor()
  assert.match(await page.locator('.storage-head').innerText(), /个文件.*可释放/)
  assert.deepEqual(await page.locator('.storage-item > div:first-of-type strong').allTextContents(),
    ['转码音频', '在线音频', '本地封面', '其他文件', '在线歌词', '在线歌单', '混音特征', '网络资源', '浏览与查询', '音频分析'])
  const cleanup = page.locator('[data-pref="cachePolicy"]')
  await cleanup.getByRole('button', { name: '仅手动', exact: true }).click()
  assert.equal((await read()).prefs.cachePolicy, 'manual')
  await page.locator('[data-pref="cacheLimit"]').waitFor({ state: 'hidden' })
  await cleanup.getByRole('button', { name: '按上限', exact: true }).click()
  await page.locator('[data-pref="cacheLimit"]').waitFor()
  await w.locator('.pref-grid nav [data-page="general"]').click()
  await w.waitForTimeout(320)
  await snap('segments')
  const issues = []
  await resize(690, 490)
  for (const language of ['zh', 'en']) {
    await send({ type: 'settings', patch: { language, reduce: true } })
    for (let index = 0; index < (await tabs.count()); index++) {
      await tabs.nth(index).click()
      await checkControls(w, 'settings ' + language + ' ' + index)
      const problems = await page.evaluate(spacing, true)
      if (['sources', 'downloads', 'general', 'network'].includes(await page.getAttribute('data-page')) || problems.length) await snap('prefs-' + language + '-' + index)
      if (problems.length) issues.push({ language, index, problems })
    }
    await w.locator('.pref-grid nav [data-page="search"]').click()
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
      if (i === 0) {
        // 首次打开曲库仍可能处于多选模式。保留选区检查，再切回常规工具栏。
        const cancel = w.locator('.music-selection-group').getByRole('button', {
          name: language === 'zh' ? '取消选择' : 'Cancel', exact: true
        })
        if (await cancel.isVisible()) await cancel.click()
        const sort = w.locator('.local-music .music-sort-select')
        await sort.waitFor()
        const errors = await w.locator('.local-music').evaluate(spacing, false)
        if (errors.length) issues.push({ language, i, problems: errors })
        await snap('sort-' + language)
      }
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
