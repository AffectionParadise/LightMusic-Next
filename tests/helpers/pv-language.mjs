import assert from 'node:assert/strict'

// 只检查编辑器自己的文案。歌名、文件名、歌词和每个镜头带原文的提示允许使用任意语言。
async function inspectCopy(frame, en) {
  const result = await frame.evaluate(() => {
    const fields = ['aria-label', 'placeholder', 'data-tip', 'title']
    const wrong = []
    let count = 0
    for (const el of document.querySelectorAll(fields.map(key => '#app [' + key + ']').join(','))) {
      if (!el.getClientRects().length || el.closest('[inert], [hidden], #audioName, .txt, .cut-lay')) continue
      for (const key of fields) {
        const value = el.getAttribute(key)
        if (!value) continue
        count++
        if (/\p{Script=Han}/u.test(value)) wrong.push([el.id || el.className || el.tagName, key, value])
      }
    }
    return { count, wrong }
  })
  assert.ok(result.count > 10)
  if (en) assert.deepEqual(result.wrong, [])
  return result.count
}

export async function checkLanguage({ frame, w, app, en, day, shot, settle }) {
  const t = (zh, english) => en ? english : zh
  const el = id => frame.locator('#' + id)
  const win = await app.browserWindow(w)
  await win.evaluate(b => b.setContentSize(1366, 768))
  await frame.waitForFunction(() => innerWidth > 1100 && innerHeight > 620)
  assert.equal(await frame.evaluate(() => document.documentElement.classList.contains('pv-day')), day)
  await el('modePro').click()
  const lyrics = '[00:00.00]随机\n[00:01.00]风格\n[00:02.00]主题'
  await el('lyrics').fill(lyrics)
  await frame.waitForFunction(() => window.J.ui.plan.lines.length === 3 && window.J.ui.plan.lines[0].text === '随机')
  const counts = []
  for (const mode of ['modePro', 'modeEasy', 'modeMobile']) {
    await el(mode).click()
    if (mode === 'modeMobile') {
      await el('btnMenu').click()
      await settle(frame.locator('.pv-project-panel'))
      counts.push(await inspectCopy(frame, en))
      await w.keyboard.press('Escape')
      await frame.locator('.pv-project-panel').waitFor({ state: 'hidden' })
    }
    const fold = frame.locator('.sec.fold:has(#lyrics) h2')
    if (mode === 'modeMobile' && await fold.count()) await fold.click()
    await el('btnSyntax').click()
    assert.match(await el('syntax').innerText(), en ? /\[interlude 8\]/ : /\[间奏 8\]/)
    if (en) assert.doesNotMatch(await el('syntax').innerText(), /\p{Script=Han}/u)
    await el('btnSyntax').click()
    const section = frame.locator('.sec:has(#lineList)')
    if (mode === 'modeMobile' && await section.locator('h2').getAttribute('aria-expanded') === 'false')
      await section.locator('h2').click()
    const row = section.locator('.ln').first()
    const tools = row.locator('.pv-row-toggle')
    if (await tools.getAttribute('aria-expanded') === 'false') await tools.click()
    await row.locator('.edit').click()
    const input = row.locator('.txt-edit')
    assert.equal(await input.inputValue(), '随机')
    assert.equal(await input.getAttribute('aria-label'), t('第 1 行的歌词', 'Lyrics for line 1'))
    assert.match(await input.getAttribute('data-tip'), en ? /Enter to apply/ : /Enter 确认/)
    counts.push(await inspectCopy(frame, en))
    await input.press('Escape')
    assert.equal(await el('lyrics').inputValue(), lyrics)
    assert.equal(await el('songTitle').inputValue(), 'PV 0')
  }
  await el('modePro').click()
  await el('btnClearLyrics').hover()
  const tip = frame.locator('.control-hint:popover-open')
  await tip.filter({ hasText: en ? 'Clear lyrics' : '清除歌词' }).waitFor()
  assert.equal(await tip.innerText(), await el('btnClearLyrics').getAttribute('data-tip'))
  await el('btnLoop').click()
  assert.equal(await el('btnLoop').innerText(), t('行循环', 'Line loop'))
  await frame.locator('[data-tab=fx]').click()
  for (const [key, name] of [['flash', t('闪光', 'Flash')], ['koma', t('抽帧', 'Frame step')]]) {
    const lock = frame.locator('#pv-pane-fx button[data-lk="' + key + '"]')
    await lock.click()
    assert.equal(await lock.getAttribute('aria-pressed'), 'true')
    assert.equal(await lock.getAttribute('aria-label'), t('锁定 · ', 'Lock · ') + name)
    assert.match(await lock.getAttribute('data-tip'), en ? /Unlock/ : /解除/)
    assert.equal(await el('toast').textContent(), t('已锁住：', 'Locked · ') + name)
    await lock.click()
  }
  counts.push(await inspectCopy(frame, en))
  await frame.locator('[data-tab=tech]').click()
  counts.push(await inspectCopy(frame, en))
  await frame.locator('[data-tab=out]').click()
  for (const [key, name] of [['green', t('绿幕', 'Green screen')], ['black', t('黑底', 'Black')]]) {
    await el('outKey').selectOption(key)
    assert.equal(await el('keyBadge').innerText(), name)
  }
  await el('outAspect').selectOption('9:16')
  await el('outCenter').check()
  await frame.locator('#pv-pane-out .centerDirSel').waitFor()
  counts.push(await inspectCopy(frame, en))
  await shot('language-output')
  console.log('已核对模式、菜单、行内输入、特效锁、筛选和导出提示', en, day, counts)

  const load = (id, name, value) => el(id).setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(value) })
  await load('fileProject', 'invalid.json', '{}')
  await el('viewMsg').filter({ hasText: t('无法打开项目', 'Unable to open project') }).waitFor()
  assert.equal(await el('lyrics').inputValue(), lyrics)
  for (const [file, data, expected] of [
    ['input.srt', '1\n00:00:00,000 --> 00:00:01,000\n风格\n', t('已读取字幕文件', 'Subtitles loaded')],
    ['input.lrc', '[00:00.00]主题', t('已读取 LRC', 'LRC loaded')]
  ]) {
    await load('fileLrc', file, data)
    await w.locator('dialog.decision[open] [data-answer=confirm]').click()
    await el('toast').filter({ hasText: expected }).waitFor()
    assert.ok((await el('lyrics').inputValue()).includes(data.trim().slice(-2)))
  }
  console.log('已核对工程失败与字幕、LRC 导入提示，用户文字未翻译')
}
