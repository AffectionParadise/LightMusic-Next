import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { _electron as electron } from 'playwright'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-query-marks-'))
const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, lists: [], data: {}, prefs: {
    defaultSource: 'NC', language: 'zh', autoCheckUpdates: false, onlineLyrics: false, autoResume: false,
    hotSearch: false, suggest: true, rememberSources: false, followSystemMotion: false, reduce: false
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  const win = await app.browserWindow(w)
  w.setDefaultTimeout(7500)
  await win.evaluate(b => b.setContentSize(1130, 745))
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const input = w.locator('.lookup-field input')
  const source = w.locator('.search-page .source-picker select')
  const tips = w.locator('.popup-layer:not([inert]) .lookup-tips [role=option]')
  const rows = w.locator('.search-page .track.item')
  const clear = w.locator('.lookup-field .field-clear')
  const current = w.locator('.search-page .lookup-term')
  const wait = ms => w.waitForTimeout(ms)
  const focused = () => input.evaluate(el => document.activeElement === el)
  await input.waitFor()
  const choose = async site => {
    await source.click()
    await w.locator('select:open').waitFor()
    await source.locator('option[value="' + site + '"]').click()
    await w.waitForFunction(() => document.activeElement?.matches('.lookup-field input'))
    assert.equal(await source.inputValue(), site)
  }

  const cdp = await w.context().newCDPSession(w)
  const ime = text => cdp.send('Input.imeSetComposition', {
    text, selectionStart: text.length, selectionEnd: text.length
  })
  const errors = []
  w.on('pageerror', e => errors.push(e.message))
  const matches = w.locator('.search-page .lookup-match')
  const verify = async (labels, word) => {
    const count = await labels.evaluateAll((els, term) => {
      let marked = 0, expected = 0, invalid = 0
      for (const el of els) {
        expected += el.textContent.split(term).length - 1
        for (const mark of el.querySelectorAll('.lookup-match')) {
          marked++
          const rect = mark.getBoundingClientRect()
          const line = el.getBoundingClientRect()
          const middle = rect.y + rect.height / 2
          if (mark.textContent !== term || !rect.width || !rect.height || middle < line.top || middle > line.bottom)
            invalid++
        }
      }
      return { expected, marked, invalid }
    }, word)
    assert.ok(count.expected > 0, '真实响应没有字面匹配，无法验证高亮')
    assert.equal(count.marked, count.expected)
    assert.equal(count.invalid, 0)
    assert.ok(await focused())
    return count.marked
  }
  // 只记录公开接口的域名与状态。延迟放行真实响应，不改写返回内容。
  await app.evaluate(() => {
    const fetch = globalThis.fetch
    globalThis.observed = []
    globalThis.fetch = async (url, init) => {
      const host = new URL(url.url || url).hostname
      const gate = globalThis.gate
      const start = performance.now()
      const response = await fetch(url, init)
      if (!response.headers.get('content-type')?.startsWith('image/')) {
        globalThis.observed.push([host, response.status, Math.round(performance.now() - start)])
        if (gate?.host === host && response.ok) {
          gate.ready = true
          await gate.promise
        }
      }
      return response
    }
  })
  const failures = []
  for (const site of ['NC', 'QQ', 'KG', 'KW']) {
    const report = { site }
    try {
      await input.fill('')
      if (await source.inputValue() !== site) await source.selectOption(site)
      assert.equal(await source.inputValue(), site)
      await input.focus()
      await ime('shen')
      await clear.click()
      assert.equal(await input.inputValue(), '')
      assert.ok(await focused())
      await input.fill('周杰')
      await input.fill('周')
      await ime('shen')
      await wait(400)
      assert.equal(await tips.count(), 0)
      await cdp.send('Input.insertText', { text: '深' })
      assert.equal(await input.inputValue(), '周深')
      if (await tips.first().waitFor({ timeout: 8500 }).then(() => true, () => false)) {
        report.suggestions = await tips.count()
        report.suggestionMarks = await verify(tips.locator(':scope > span'), '周深')
        await input.press('ArrowDown')
        assert.equal(await input.getAttribute('aria-activedescendant'), 'lookup-tip-0')
        if (shots) await w.locator('.lookup-tips').screenshot({ path: join(shots, site + '-suggest.png') })
        await input.press('Escape')
        assert.ok(await focused())
      } else failures.push(site + ' 未显示建议')
      await input.fill('晴天')
      await input.press('Enter')
      await rows.first().waitFor({ timeout: 16000 })
      assert.equal(await tips.count(), 0)
      assert.equal(await current.textContent(), '晴天')
      report.songs = await rows.count()
      report.titleMarks = await verify(rows.locator('.track-name strong'), '晴天')
      if (shots) await rows.first().screenshot({ path: join(shots, site + '-song.png') })
      const titles = await rows.locator('.track-name strong').allTextContents()
      await clear.click()
      await wait(300)
      assert.deepEqual(await rows.locator('.track-name strong').allTextContents(), titles)
      assert.equal(await matches.count(), 0)
      assert.ok(await focused())
      await input.fill('周深')
      await input.press('Enter')
      await current.filter({ hasText: '周深' }).waitFor({ timeout: 16000 })
      await rows.first().waitFor()
      report.artistMarks = await verify(rows.locator('.artists .credit'), '周深')
      await ime('zhou')
      await wait(350)
      assert.equal(await tips.count(), 0)
      await clear.click()
      await wait(400)
      assert.equal(await input.inputValue(), '')
      assert.equal(await matches.count(), 0)
      assert.ok(await focused())
    } catch (e) {
      failures.push(site + ' ' + e.message.split('\n')[0] + ' ' + (await w.locator('.search-feedback').allTextContents()).join(' ').slice(0, 80))
    }
    report.requests = await app.evaluate(() => globalThis.observed.splice(0).slice(0, 8))
    console.log(JSON.stringify(report))
  }
  await input.fill('')
  await source.selectOption('NC')
  const delaySearch = async (term, suggest = false) => {
    await app.evaluate((_, host) => {
      const { promise, resolve } = Promise.withResolvers()
      globalThis.gate = { host, promise, resolve }
    }, suggest ? 'music.163.com' : 'interface.music.163.com')
    await input.fill(term)
    if (!suggest) await input.press('Enter')
    for (let i = 0; i < 100; i++) {
      if (await app.evaluate(() => {
        if (!globalThis.gate.ready) return false
        globalThis.release = globalThis.gate.resolve
        globalThis.gate = undefined
        return true
      })) return
      await wait(60)
    }
    throw Error('未收到要延迟放行的网易云真实响应')
  }
  const release = async () => {
    // 延迟回包前就开始逐帧核对，防止中间闪回旧词、结束时又恢复而漏检。
    await w.evaluate(() => {
      const field = document.querySelector('.lookup-field input')
      const read = () => JSON.stringify([
        field.value, field === document.activeElement, field.getAttribute('aria-activedescendant'),
        ...Array.from(document.querySelectorAll('.search-page .lookup-match, .lookup-term, .track.item .track-name strong'),
          el => el.textContent)
      ])
      const expected = read()
      const sample = window.searchSample = { frames: 0, changed: 0 }
      function check() {
        if (!window.searchSample) return
        sample.frames++
        if (read() !== expected) sample.changed++
        requestAnimationFrame(check)
      }
      requestAnimationFrame(check)
    })
    await app.evaluate(() => {
      globalThis.release()
      globalThis.release = undefined
    })
    await wait(500)
    const sample = await w.evaluate(() => {
      const result = window.searchSample
      delete window.searchSample
      return result
    })
    console.log('回包采样', sample)
    assert.ok(sample.frames > 1)
    assert.equal(sample.changed, 0)
  }
  await delaySearch('林俊杰', true)
  await input.fill('陈')
  await input.fill('陈奕')
  await input.fill('陈奕迅')
  await tips.first().waitFor({ timeout: 8500 })
  const latest = await tips.allTextContents()
  await input.press('ArrowUp')
  const selected = await input.getAttribute('aria-activedescendant')
  await release()
  assert.deepEqual(await tips.allTextContents(), latest)
  assert.equal(await input.getAttribute('aria-activedescendant'), selected)
  await verify(tips.locator(':scope > span'), '陈奕迅')
  await clear.click()
  assert.equal(await tips.count(), 0)
  await delaySearch('稻香')
  await clear.click()
  await release()
  assert.equal(await rows.count(), 0)
  assert.equal(await current.count(), 0)
  assert.equal(await input.inputValue(), '')
  assert.ok(await focused())
  await delaySearch('大鱼')
  await choose('QQ')
  await rows.first().waitFor({ timeout: 16000 })
  const titles = await rows.locator('.track-name strong').allTextContents()
  await release()
  assert.equal(await source.inputValue(), 'QQ')
  assert.deepEqual(await rows.locator('.track-name strong').allTextContents(), titles)
  await verify(rows.locator('.track-name strong'), '大鱼')
  await input.fill('周深')
  await ime('shen')
  await choose('KG')
  await current.filter({ hasText: '周深' }).waitFor({ timeout: 16000 })
  await rows.first().waitFor()
  assert.equal(await input.inputValue(), '周深')
  await verify(rows.locator('.artists .credit'), '周深')
  console.log('延迟放行后清空、跨源切换、输入框焦点通过')
  assert.deepEqual(errors, [])
  assert.deepEqual(failures, [])
} finally {
  await app.close()
}
