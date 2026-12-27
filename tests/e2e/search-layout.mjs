// Rendering and keyboard checks. Source traffic is replaced with deterministic lookup responses.
import { clickGlyph } from '../helpers/icon-target.mjs'
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, mkdirSync } from 'node:fs'

const shots = process.env.LIGHTMUSIC_SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const env = { ...process.env, LIGHTMUSIC_PROFILE: mkdtempSync(join(tmpdir(), 'lm-layout-')) }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({ env, args: [resolve('.'), '--mute-audio'] })
try {
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(4500)
  await w.waitForSelector('main')
  const settings = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
  await settings({
    reduce: true,
    hotSearch: false,
    suggest: false,
    rememberSources: false,
    followOS: false,
    theme: 'day'
  })
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setSize(1600, 940)
    globalThis.calls = []
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind) => {
      globalThis.calls.push(kind)
      return { items: [], songs: [], notes: [] }
    })
    ipcMain.removeHandler('lookup')
    const cancelled = new Set()
    ipcMain.on('cancel-lookup', (_, id) => cancelled.add(id))
    ipcMain.handle('lookup', async (event, id, { kind, source, term, retry }) => {
      if (term === '离线') throw Error('offline')
      if (term === '慢请求') await new Promise((resolve) => { globalThis.finishSlowLookup = resolve })
      // Let React clean up the outgoing category after the new request starts.
      if (kind === 'music') {
        await new Promise((resolve) => setTimeout(resolve, 80))
        if (cancelled.has(id)) throw Error('cancelled lookup ' + id)
      }
      const partial = source === 'ALL' && kind === 'programSearch'
      const rows = Array.from({ length: term === '空白' ? 0 : retry ? 1 : 60 }, (_, i) => ({
        source: retry ? 'XM' : 'NC',
        id: (retry ? 'XM' : 'NC') + i,
        title: [
          '晴天',
          '晴天 (Live)',
          '晴天 (伴奏)',
          '晴天 · 录音室特别版 (Acoustic Session)',
          '晴天 (翻唱版)'
        ][i % 5],
        album: '夏日来信 Vol. 2',
        artist: '星河乐队',
        credits: [{ name: '星河乐队', id: '133' }],
        releaseId: '111',
        duration: 209 + i,
        format: 'NC',
        plays: i ? 1024567 : 0
      }))
      if (term === '荔枝专辑') {
        return {
          songs: rows.map((song, i) => ({
            ...song, source: 'LZ', id: 'LZ' + i, resourceId: String(i + 10), album: '专辑'
          })),
          items: [], responded: 1, ended: ['LZ'], more: false, failed: [], issues: {}
        }
      }
      if (term === '先返回') {
        const preview = {
          songs: rows.slice(0, 35),
          items: [{ source: 'NC', kind: 'album', id: '42', name: '晴天', by: '乐队' }],
          responded: 1, ended: ['NC'], more: false, failed: [], issues: {}
        }
        event.sender.send('lookup-ready', { id, page: preview })
        await new Promise((resolve) => { globalThis.finishAfterBack = resolve })
        return { ...preview, songs: [rows[35], ...rows.slice(0, 35)] }
      }
      const page = {
        songs: rows,
        items: [],
        responded: 1,
        ended: [source],
        more: false,
        failed: partial ? ['XM'] : [],
        issues: partial ? { XM: 'timeout' } : {}
      }
      if (term === '分批查询') {
        event.sender.send('lookup-ready', { id, page: { ...page, songs: rows.slice(0, 3) } })
        await new Promise((resolve) => { globalThis.finishPreview = resolve })
      }
      return page
    })
  })
  await w.locator('aside .nav').filter({ hasText: '搜索' }).click()
  const section = w.locator('.search-page'),
    input = section.locator('.lookup-field input')
  const modes = section.locator('.lookup-more select'),
    source = section.locator('.source-picker select')
  const state = section.locator('.lookup-term')
  const size = async (width) =>
    section.evaluate(async (el, width) => {
      // Container queries refer to the content box and exclude outer padding.
      Object.assign(el.style, {
        width: width + 'px',
        boxSizing: 'content-box',
        flex: 'none',
        minWidth: 0,
        paddingInline: '0',
        maxWidth: 'none'
      })
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    }, width)
  const capture = async (name) => {
    if (shots) await section.screenshot({ path: join(shots, name + '.png') })
  }
  const submit = async (term) => {
    await input.fill(term)
    await input.press('Enter')
    await state.getByText(term, { exact: true }).waitFor()
  }
  const ids = ['playlistId', 'rankId', 'albumId', 'artistId', 'radioId', 'userId']
  const tabs = section.locator('.lookup-tabs')
  const zoomTo = (zoom) =>
    app.evaluate(
      ({ BrowserWindow }, zoom) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().includes('index.html'))
          .webContents.setZoomFactor(zoom),
      zoom
    )
  const checkIds = async (width, active) => {
    await size(width)
    const layout = await tabs.evaluate((bar) => {
      const buttons = [...bar.querySelectorAll('button[data-kind]')]
      const more = bar.querySelector('.lookup-more')
      const controls = [bar.querySelector('.lookup-return'), ...buttons, more].filter(Boolean)
      const bounds = bar.getBoundingClientRect()
      return {
        visible: buttons.map((button) => button.dataset.kind),
        selected: buttons
          .filter((b) => b.getAttribute('aria-pressed') === 'true')
          .map((b) => b.dataset.kind),
        overflow: [...bar.querySelectorAll('option:not([hidden])')].map((option) => option.value),
        more: !!more,
        fits: controls.every((el) => {
          const rect = el.getBoundingClientRect()
          return (
            rect.left >= bounds.left - 1 &&
            rect.right <= bounds.right + 1 &&
            rect.top < bounds.bottom &&
            el.scrollWidth <= el.clientWidth + 1
          )
        })
      }
    })
    assert.deepEqual(layout.selected, [active])
    assert.ok(layout.fits, JSON.stringify({ width, layout }))
    assert.deepEqual([...layout.visible, ...layout.overflow].sort(), [...ids].sort())
    assert.equal(layout.more, layout.visible.length < ids.length)
    if (width >= 920) assert.deepEqual(layout.visible, ids)
    if (width === 350) assert.ok(layout.overflow.length > 0)
  }
  await source.selectOption('ALL')
  const direct = section.locator('.lookup-direct')
  for (const target of ['BV1MU411S7iJ', 'av170001', 'au13598', 'https://www.bilibili.com/video/BV1MU411S7iJ?p=2']) {
    await input.fill(target)
    await direct.filter({ hasText: '音视频详情' }).waitFor()
    assert.equal(await modes.locator('option[value="biliInfoId"]').count(), 0)
  }
  await input.fill('')
  await direct.waitFor({ state: 'hidden' })
  await source.selectOption('NC')
  await input.fill('123456')
  for (const language of ['zh', 'en']) {
    await settings({ language, theme: language === 'zh' ? 'day' : 'default' })
    await modes.locator('option.id-entry:not([hidden])').waitFor({ state: 'attached' })
    await modes.selectOption('playlistId')
    await section.locator('.lookup-return').waitFor()
    for (const zoom of [1, 1.25, 1.5]) {
      await zoomTo(zoom)
      for (const width of [1200, 920, 720, 500, 350]) {
        await checkIds(width, 'playlistId')
        if (zoom === 1 && [350, 920].includes(width)) await capture('id-' + language + '-' + width)
      }
    }
    await modes.selectOption('userId')
    await checkIds(350, 'userId')
    assert(await input.evaluate((el) => el === document.activeElement))
    await zoomTo(1)
    await checkIds(920, 'userId')
    // Keep container styles fixed and shrink just the tab row to its exact content width.
    const exact = await tabs.evaluate((bar) => {
      // Measure the controls at their intrinsic widths, including both borders.
      const previous = bar.style.width
      bar.style.width = 'max-content'
      const width = Math.ceil(bar.getBoundingClientRect().width)
      bar.style.width = previous
      if (bar.getBoundingClientRect().width > width + 2) throw Error('ID navigation stretched')
      return width
    })
    await tabs.evaluate((bar, width) => (bar.style.width = width + 'px'), exact - 1)
    await modes.waitFor({ state: 'attached' })
    await tabs.locator('button[data-kind=userId][aria-pressed=true]').waitFor()
    await tabs.evaluate((bar, width) => (bar.style.width = width + 'px'), exact)
    await modes.waitFor({ state: 'detached' })
    await tabs.evaluate((bar) => bar.style.removeProperty('width'))
    await tabs.locator('button[data-kind=artistId]').press('Enter')
    await checkIds(920, 'artistId')
    assert(await input.evaluate((el) => el === document.activeElement))
    await tabs.locator('button[data-kind=radioId]').click()
    await checkIds(500, 'radioId')
    await input.fill('654321')
    await section.locator('.lookup-return').click()
    assert.equal(await source.inputValue(), 'NC')
    assert.equal(await input.inputValue(), '123456')
    assert(await input.evaluate((el) => el === document.activeElement))
  }
  await settings({ language: 'zh', theme: 'day' })
  console.log('PASS ID buttons, adaptive overflow, keyboard focus and draft restoration in 30 layouts')
  await modes.selectOption('user')
  await section.locator('[aria-pressed=true][data-kind=user]').waitFor()
  await section.locator('[data-kind=music]').click()
  await input.fill('https://unknown.invalid/unsupported')
  await input.press('Enter')
  await w.locator('#lookup-problem').waitFor()
  assert.equal(await input.inputValue(), 'https://unknown.invalid/unsupported')
  await source.selectOption('NC')
  await submit('晴天')
  const back = section.locator('.result-back')
  async function checkBack(kind) {
    assert.equal(await back.count(), 1, kind)
    assert.ok(await back.locator('svg').isVisible(), kind)
    const bounds = await back.boundingBox()
    const term = await state.boundingBox()
    assert.ok(bounds.width >= 20 && bounds.x + bounds.width <= term.x, kind + ' back before term')
  }
  await checkBack('music')
  const clickSelected = async (kind) => {
    const tab = tabs.locator('button[data-kind="' + kind + '"]')
    await clickGlyph(w, tab, '.category-icon')
    assert.equal(await tab.getAttribute('aria-pressed'), 'true')
  }
  await clickSelected('music')
  for (const other of [
    'artist',
    'album',
    'programSearch',
    'lyricSearch',
    'mv',
    'playlist',
    'radio',
    'user'
  ]) {
    await modes.selectOption(other)
    await section.locator('.catalogue-scroll[aria-busy=false] .resource-song').first().waitFor()
    assert.equal(await section.locator('.resource-song[data-leader]').count(), 0)
    await checkBack(other)
    await clickSelected(other)
    assert.ok(await section.locator('[data-kind="' + other + '"] .category-icon').isVisible())
    assert.equal(await section.locator('.lookup-tabs button .category-icon').count(), 1)
    await section.locator('[data-kind=music]').click()
    await w.waitForFunction(
      () => document.querySelector('.track.item') || document.querySelector('.search-status button')
    )
    assert.equal(
      await section.locator('.search-status').count(),
      0,
      other + ' → music: ' + (await section.locator('.search-status').allTextContents())
    )
    assert.equal(await state.innerText(), '晴天')
  }
  console.log('PASS switching back to songs without cancelling the next lookup')
  await back.click()
  await state.waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), '晴天')
  assert.equal(await source.inputValue(), 'NC')
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  await submit('晴天')
  await modes.selectOption('programSearch')
  await section.locator('.catalogue-scroll[aria-busy=false] .resource-song').first().waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await back.waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), '晴天')
  await section.locator('[data-kind=music]').click()
  await submit('晴天')
  console.log('PASS one visible back arrow across all keyword categories, click and Alt+Left')
  await input.fill('新草稿')
  await input.press('Escape')
  assert.equal(await input.inputValue(), '')
  await input.fill('另一份草稿')
  await w.getByLabel('清除输入', { exact: true }).click()
  assert.equal(await state.innerText(), '晴天')
  assert.equal(await input.inputValue(), '')
  assert.equal(await section.locator('.track.item').first().isVisible(), true)
  await input.fill('晴天')
  await input.blur()
  assert.equal(
    (await app.evaluate(() => globalThis.calls)).some((kind) => ['trends', 'suggest'].includes(kind)),
    false
  )
  const measurements = []
  for (const language of ['zh', 'en']) {
    await settings({ language, theme: language === 'zh' ? 'day' : 'default' })
    await section
      .locator('[data-kind=music]')
      .getByText(language === 'zh' ? '歌曲' : 'Songs')
      .waitFor()
    for (const zoom of [1, 1.25, 1.5]) {
      await zoomTo(zoom)
      for (const width of [350, 500, 720, 920, 1200]) {
        await size(width)
        const result = await section.evaluate((el) => {
          const by = (q) => el.querySelector(q),
            rect = (e) => e.getBoundingClientRect()
          const bar = by('.lookup-tabs')
          const kinds = Array.from(bar.querySelectorAll('button[data-kind]'), (b) => b.dataset.kind)
          const duplicate = Array.from(bar.querySelectorAll('option:not([hidden])')).filter((o) =>
            kinds.includes(o.value)
          )
          const track = by('.track.item')
          const issues = []
          if (kinds.length === bar.querySelectorAll('.lookup-measure > span').length - 1) {
            const width = bar.style.width
            const actual = rect(bar).width
            bar.style.width = 'max-content'
            if (actual > rect(bar).width + 2) issues.push('keyword navigation stretched')
            bar.style.width = width
          }
          for (const button of bar.querySelectorAll('button[data-kind]')) {
            const glyph = button.querySelector('.category-icon')
            const active = button.getAttribute('aria-pressed') === 'true'
            if (active !== !!glyph || (glyph && (rect(glyph).width < 12 || !glyph.checkVisibility())))
              issues.push('icon ' + button.dataset.kind)
          }
          for (const selector of [
            '.number',
            '.trackTitle>img',
            '.artists',
            '.track-credits:not(.artists)',
            '.favorite',
            '.search-row-more',
            '.track-numbers small'
          ]) {
            const cell = track.querySelector(selector)
            if (!cell || !rect(cell).width || rect(cell).right > rect(track).right + 1)
              issues.push(selector)
          }
          const controls = el.querySelectorAll(
            '.lookup-heading,.lookup-field,.lookup-tabs button,.lookup-more,.lookup-state,.track.item .search-row-more,.track.item .track-numbers'
          )
          for (const node of controls) {
            if (
              rect(node).left < rect(el).left - 1 ||
              rect(node).right > rect(el).right + 1 ||
              node.scrollWidth > node.clientWidth + 1
            )
              issues.push(node.className || node.textContent)
          }
          if (
            rect(by('.lookup-more')).right > rect(bar).right + 1 ||
            duplicate.length ||
            !bar.querySelector('[aria-pressed=true]')
          )
            issues.push('type overflow')
          if (track.scrollWidth > track.clientWidth + 1 || el.scrollWidth > el.clientWidth + 1)
            issues.push([
              'page overflow',
              track.scrollWidth,
              track.clientWidth,
              el.scrollWidth,
              el.clientWidth
            ])
          return { width: el.clientWidth, issues }
        })
        if (zoom === 1 && [350, 720, 1200].includes(width))
          await capture('search-' + language + '-' + width)
        if (result.issues.length || Math.abs(result.width - width) > 1)
          measurements.push({ language, zoom, width, result })
      }
    }
  }
  if (measurements.length) console.log(JSON.stringify(measurements.slice(0, 4)))
  assert.deepEqual(measurements, [])
  console.log('PASS 30 bilingual viewport / zoom combinations, draft, link and ID mode')
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .webContents.setZoomFactor(1)
  )
  await settings({ language: 'zh' })
  await size(920)
  await section.locator('.search-row-more').first().click()
  await w.locator('.popup-menu').first().waitFor()
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.matches('.search-row-more'))
  const list = section.locator('.scroll:has(.track.item)')
  await list.evaluate((el) => (el.scrollTop = 390))
  await w.locator('.search-page[data-condensed]').waitFor()
  await w.keyboard.press('Control+f')
  await w.waitForFunction(() => document.activeElement === document.querySelector('.lookup-field input'))
  await w.locator('.search-page[data-condensed]').waitFor({ state: 'detached' })
  await modes.selectOption('programSearch')
  await source.selectOption('ALL')
  await section.locator('.lookup-retry').waitFor()
  await size(350)
  await capture('search-partial')
  const retry = section.locator('.failed-sources')
  assert.match(await retry.locator('option[value=XM]').innerText(), /超时.*第 1 批/)
  await retry.selectOption('XM')
  await section.locator('.lookup-retry').waitFor({ state: 'detached' })
  assert.match(await section.locator('.lookup-count').innerText(), /61/)
  assert.ok(await section.locator('.lookup-count').evaluate((el) => document.activeElement === el))
  await source.selectOption('NC')
  await submit('空白')
  assert.equal(await section.locator('.lookup-retry').count(), 0)
  await checkBack('empty')
  await w.keyboard.press('Alt+ArrowLeft')
  await state.waitFor({ state: 'detached' })
  assert.equal(await input.inputValue(), '空白')
  console.log('PASS keyboard, menu, collapsed header, partial retry and empty state')
  await section.locator('[data-kind=music]').click()
  await input.fill('离线')
  await input.press('Enter')
  await section.locator('.search-status .link').waitFor()
  const indicator = section.locator('.search-feedback .busy-indicator')
  assert.equal(await indicator.count(), 0)
  await back.click()
  await input.fill('慢请求')
  await input.press('Enter')
  await indicator.waitFor()
  assert.equal(await indicator.getAttribute('aria-hidden'), 'true')
  await section.locator('.search-feedback .result-back').click()
  await indicator.waitFor({ state: 'detached' })
  await app.evaluate(() => globalThis.finishSlowLookup())
  await submit('新查询')
  assert.equal(await state.innerText(), '新查询')
  await back.click()
  console.log('PASS failed lookup and cancelling while a request is pending')

  await size(900)
  await modes.selectOption('album')
  await submit('先返回')
  const previewRows = section.locator('.catalogue-scroll .resource-song')
  await previewRows.nth(1).dispatchEvent('click', { ctrlKey: true })
  await section.locator('.tile button').first().click()
  await section.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  await w.keyboard.press('Alt+ArrowLeft')
  await state.getByText('先返回').waitFor()
  const pendingIcon = section.locator('.lookup-busy .busy-indicator')
  assert.equal(await pendingIcon.count(), 1)
  assert.equal(await pendingIcon.evaluate((el) => getComputedStyle(el).animationName), 'none')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ reduce: false })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.lookup-busy svg')).animationName === 'lm-busy-turn')
  await settings({ reduce: true })
  await w.emulateMedia({ reducedMotion: null })
  const previewList = section.locator('.catalogue-scroll')
  const y = await previewList.evaluate((el) => (el.scrollTop = 280, el.scrollTop))
  assert.ok(y > 0)
  await app.evaluate(() => globalThis.finishAfterBack())
  await previewRows.nth(35).waitFor()
  await section.locator('.lookup-busy').waitFor({ state: 'detached' })
  assert.equal(await previewList.evaluate((el) => el.scrollTop), y)
  assert.deepEqual(await previewRows.evaluateAll((els) =>
    els.flatMap((el, i) => el.classList.contains('selected') ? [i] : [])
  ), [2])
  await back.click()
  await section.locator('[data-kind=music]').click()
  console.log('PASS late result after Back preserves active list, selection by ID and current scroll')

  await source.selectOption('LZ')
  await submit('荔枝专辑')
  await list.evaluate((el) => (el.scrollTop = 600))
  const album = list.locator('[data-row="12"]')
  await album.waitFor()
  await album.dispatchEvent('click', { ctrlKey: true })
  await album.focus()
  const scrollY = await list.evaluate((el) => el.scrollTop)
  assert.ok(scrollY > 0)
  // Exercise both clicks on the same row, clear of the inline playback controls.
  await album.dblclick({ position: { x: 4, y: 24 } })
  await w.locator('.catalogue-scroll[aria-busy=false]').waitFor()
  await w.locator('.result-back:visible').click()
  await album.waitFor()
  assert.equal(await source.inputValue(), 'LZ')
  assert.equal(await state.innerText(), '荔枝专辑')
  await w.waitForFunction(() => document.activeElement?.matches('[data-row="12"]'))
  assert.ok(await album.evaluate((el) => el.classList.contains('selected')))
  assert.ok(Math.abs(await list.evaluate((el) => el.scrollTop) - scrollY) <= 1)
  await back.click()
  await source.selectOption('NC')
  console.log('PASS LZ album detail preserves song search, selection, focus and scroll')

  await submit('分批查询')
  const count = section.locator('.lookup-count')
  const busy = count.locator('.lookup-busy')
  await busy.waitFor()
  const spinner = busy.locator('.busy-indicator')
  await spinner.waitFor()
  const animation = () => spinner.evaluate((el) => getComputedStyle(el).animationName)
  assert.equal(await animation(), 'none')
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await settings({ reduce: false })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.lookup-busy svg')).animationName === 'lm-busy-turn')
  await w.emulateMedia({ reducedMotion: 'reduce' })
  assert.equal(await animation(), 'none')
  await settings({ reduce: true })
  await w.emulateMedia({ reducedMotion: null })
  for (const language of ['en', 'zh']) {
    await settings({ language })
    await busy.getByText(language === 'zh' ? '查询中' : 'Searching').waitFor()
    for (const zoom of [1, 1.25, 1.5]) {
      await zoomTo(zoom)
      await size(350)
      // Measure the text itself, not the outer box of the animated suffix.
      const offset = await count.evaluate((el) => {
        const top = (node) => {
          const range = document.createRange()
          range.selectNodeContents(node)
          return range.getBoundingClientRect().top
        }
        return top(el.querySelector('.lookup-busy')) - top(el.firstChild)
      })
      assert.ok(Math.abs(offset) < 0.5, `${language} at ${zoom}x: status offset ${offset}px`)
    }
  }
  await zoomTo(1)
  assert.match(await count.textContent(), /已加载 3 首 · 查询中/)
  await app.evaluate(() => globalThis.finishPreview())
  await busy.waitFor({ state: 'detached' })
  assert.equal(await count.innerText(), '已加载 60 首')
  await back.click()
  console.log('PASS bilingual progressive search status alignment and final count')

  // The selected ID type must stay visible even when chosen through More.
  await input.fill('')
  await modes.selectOption('playlistId')
  await section.locator('.lookup-return').waitFor()
  for (const kind of ['playlistId', 'artistId', 'albumId', 'rankId', 'radioId', 'userId']) {
    const button = section.locator('button[data-kind="' + kind + '"]')
    if (!(await button.isVisible())) await modes.selectOption(kind)
    else if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click()
    await button.locator('.category-icon').waitFor()
    await clickSelected(kind)
    assert.equal(await section.locator('.lookup-tabs button .category-icon').count(), 1)
    assert.equal(await section.locator('.lookup-more option .category-icon').count(), 0)
    if (await source.locator('option[value=NC]').count()) await source.selectOption('NC')
    await input.fill('123456')
    await input.press('Enter')
    await section.locator('.catalogue-scroll[aria-busy=false]').waitFor()
    assert.equal(await back.count(), 1, kind)
    await back.click()
    await back.waitFor({ state: 'detached' })
    assert.equal(await input.inputValue(), '123456', kind)
    assert.equal(await button.getAttribute('aria-pressed'), 'true', kind)
    await input.fill('')
  }
  await section.locator('.lookup-return').click()
  await section.evaluate((el) => {
    for (const prop of ['width', 'box-sizing', 'flex', 'min-width', 'padding-inline', 'max-width'])
      el.style.removeProperty(prop)
  })
  // Use real window geometry here. A container-only resize misses the floating
  // transport as well as the search header painting on top of its buttons.
  const win = await app.browserWindow(w)
  const findKey = process.platform === 'darwin' ? 'Meta+f' : 'Control+f'
  await modes.selectOption('music')
  await source.selectOption('NC')
  await input.fill('晴天')
  const checkDock = async () => {
    await w.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    const result = await section.evaluate((page) => {
      const dock = document.querySelector('footer.playback-bar')
      const top = document.querySelector('main > header').getBoundingClientRect().bottom
      const bottom = dock.getBoundingClientRect().top
      const misses = []
      const check = (node, search) => {
        const r = node.getBoundingClientRect()
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        if ((search && (r.top < top - 1 || r.bottom > bottom + 1)) || !node.contains(hit))
          misses.push([node.className, r.top, r.bottom, hit?.className])
      }
      for (const node of page.querySelectorAll(
        '.lookup-field input, .search-submit, .source-picker select, .lookup-tabs button, .lookup-more select'
      )) check(node, true)
      check(dock.querySelector('.center .play'), false)
      check(dock.querySelector('.queue-trigger'), false)
      return { size: [innerWidth, innerHeight, devicePixelRatio], bottom, misses }
    })
    assert.deepEqual(result.misses, [], JSON.stringify(result))
    return result.size
  }
  for (const [height, zoom, language, barLift] of [
    [490, 1, 'zh', 0], [490, 1.25, 'en', 32], [490, 1.5, 'zh', 0],
    [490, 1.75, 'en', 0], [928, 2, 'en', 96], [884, 2, 'zh', 96],
    [490, 2, 'zh', 96], [490, 2, 'en', 0]
  ]) {
    await win.evaluate((b, h) => b.setContentSize(690, h), height)
    await settings({ language, barLift, appearanceMode: language === 'en' ? 'light' : 'dark' })
    // As in viewport-layout, stress zoom beyond the automatic fit limit.
    await w.waitForTimeout(330)
    await zoomTo(zoom)
    const [width, actualHeight] = await checkDock()
    assert.ok(Math.abs(width * zoom - 690) < 4 && Math.abs(actualHeight * zoom - height) < 4)
  }
  await input.click()
  await section.locator('.search-submit').click()
  await state.getByText('晴天', { exact: true }).waitFor()
  await w.waitForFunction(() => {
    const row = document.querySelector('.search-page .lookup-state').getBoundingClientRect()
    return row.top >= document.querySelector('main > header').getBoundingClientRect().bottom &&
      row.bottom <= document.querySelector('.playback-bar').getBoundingClientRect().top
  })
  await w.keyboard.type('A')
  await checkDock()
  await w.keyboard.press('Backspace')
  const last = list.locator('.track.item').last()
  await list.evaluate((el) => {
    el.scrollIntoView({ block: 'end' })
    el.scrollTop = el.scrollHeight
  })
  await last.locator('.search-row-more').click()
  await w.getByRole('menu').first().waitFor()
  await w.keyboard.press('Escape')
  await w.waitForFunction(() => document.activeElement?.matches('.search-row-more'))
  await w.keyboard.press(findKey)
  await checkDock()
  // Repeating Find with the input still focused must bring it back into view.
  await section.evaluate((page) => { page.scrollTop = page.scrollHeight })
  assert.ok(await input.evaluate((el) => el === document.activeElement))
  await w.keyboard.press(findKey)
  await checkDock()
  assert.equal(await input.inputValue(), '晴天')
  await section.locator('.lookup-tabs button[data-kind="artist"]').click()
  await section.locator('.lookup-tabs button[data-kind="artist"][aria-pressed="true"]').waitFor()
  await settings({ language: 'zh', barLift: 0 })
  await zoomTo(1)
  console.log('PASS short search, transport hit targets, menu return and repeated Find at 100–200%')
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    ipcMain.removeHandler('discover')
    ipcMain.handle('discover', (_, kind, term, page, source) => ({
      items: [],
      notes: [],
      more: false,
      songs: Array.from({ length: kind === 'new' ? 5 : 1 }, (_, i) => ({
        source: source === 'ALL' && i % 2 ? 'QQ' : 'NC',
        id: source + i,
        title: ['晴天', '海岸', '夜航', '夜色', '清晨'][i],
        artist: '星河乐队',
        album: '夏日来信',
        duration: 209,
        chart: source === 'ALL' ? { rank: 1 + Math.floor(i / 2), period: '示例' } : undefined
      }))
    }))
    ipcMain.removeHandler('recommendation-tags')
    ipcMain.handle('recommendation-tags', () => ({
      tags: Array.from({ length: 45 }, (_, i) => '动态标签 ' + i),
      failed: []
    }))
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setContentSize(790, 650)
  })
  await w.locator('aside .nav').filter({ hasText: '推荐' }).click()
  const station = w.getByLabel('推荐音源', { exact: true })
  const nav = w.locator('.browse-nav')
  const filters = w.locator('.recommendation-filters')
  const choose = async (row, name) => {
    const item = row.getByRole('button', { name, exact: true })
    const shape = (el) => el.dataset.icon || el.innerHTML
    let fromMenu
    if (await item.isVisible()) await item.click()
    else {
      await row.locator('.browse-more').click()
      const menu = w.getByRole('menuitemradio', { name, exact: true })
      await menu.waitFor()
      const choice = menu.locator(':scope > :is(svg, [data-icon])')
      assert.equal(await choice.count(), 1)
      fromMenu = await choice.evaluate(shape)
      assert.ok(fromMenu)
      await clickGlyph(w, menu, ':scope > :is(svg, [data-icon])')
    }
    const icon = item.locator('.choice-icon')
    await icon.waitFor()
    await clickGlyph(w, item, '.choice-icon')
    assert.equal(await row.locator('.choice-icon').count(), 1)
    assert.ok(await item.evaluate((el) => el.matches('[aria-current=page],[aria-pressed=true]')))
    assert.ok(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), name)
    const selected = await icon.evaluate(shape)
    assert.ok(selected)
    if (fromMenu) assert.equal(selected, fromMenu)
    return selected
  }
  await station.selectOption('ALL')
  await nav.locator('.choice-icon').waitFor()
  const glyphs = new Set()
  for (const name of [
    '榜单',
    '热门歌曲',
    '新歌',
    '推荐歌单',
    '新碟',
    '新 MV',
    '精选歌单',
    '全部歌单',
    '热门歌手',
    '飙升',
    '热门电台',
    '新晋电台',
    '节目',
    '分类',
    '已收藏'
  ]) {
    glyphs.add(await choose(nav, name))
  }
  assert.equal(glyphs.size, 15)
  await choose(nav, '新歌')
  await filters.locator('.choice-icon').waitFor()
  const recommendations = w.locator('.catalogue-scroll .song-results .resource-song')
  const checkLeaders = async () => {
    await recommendations.nth(4).waitFor()
    assert.deepEqual(await recommendations.locator('.number').allTextContents(), ['1', '2', '3', '4', '5'])
    assert.deepEqual(
      await recommendations.evaluateAll((rows) => rows.map((row) => row.dataset.leader)),
      [undefined, undefined, undefined, undefined, undefined]
    )
  }
  await checkLeaders()
  await w.keyboard.press('Control+f')
  const pageFilter = w.locator('.page-filter input:visible').first()
  await pageFilter.fill('夜')
  await recommendations.nth(2).waitFor({ state: 'detached' })
  assert.deepEqual(await recommendations.locator('.number').allTextContents(), ['1', '2'])
  await pageFilter.press('Escape')
  await checkLeaders()
  const moreTags = filters.locator('.browse-more')
  await moreTags.click()
  const tagMenu = w.getByRole('menu').filter({ hasText: '动态标签 44' })
  await tagMenu.waitFor()
  const bar = await tagMenu.evaluate((el) => {
    const rect = el.getBoundingClientRect()
    const width = el.offsetWidth - el.clientWidth - 2 * el.clientLeft
    return {
      style: getComputedStyle(el).scrollbarWidth,
      overflow: el.scrollHeight - el.clientHeight,
      x: rect.right - el.clientLeft - width / 2,
      top: rect.top + el.clientTop + width / 2,
      bottom: rect.bottom - el.clientTop - width / 2
    }
  })
  assert.ok(bar.overflow > 0)
  assert.equal(bar.style, 'thin')
  // Windows draws a line-scroll button at each end of the picker scrollbar.
  if (process.platform === 'win32') {
    await w.mouse.click(bar.x, bar.bottom)
    await w.waitForFunction(() => document.querySelector('.popup-menu')?.scrollTop > 0)
    assert.ok(await tagMenu.evaluate((el) => el.scrollTop < el.clientHeight / 2))
    await w.mouse.click(bar.x, bar.top)
    await w.waitForFunction(() => document.querySelector('.popup-menu')?.scrollTop === 0)
  }
  await w.keyboard.press('Escape')
  await tagMenu.waitFor({ state: 'detached' })
  assert.ok(await moreTags.evaluate((el) => document.activeElement === el))
  const tagIcon = await choose(filters, '动态标签 44')
  if (shots) await w.screenshot({ path: join(shots, 'recommend-active-tag.png') })
  assert.notEqual(await choose(filters, '默认分类'), tagIcon)
  await station.selectOption('NC')
  await choose(nav, '新歌')
  await w.locator('.resource-song[data-result-id="NC0"]').waitFor()
  await checkLeaders()
  assert.doesNotMatch(await recommendations.first().locator('.number').getAttribute('aria-label'), /第 1 名/)
  await recommendations.nth(1).hover()
  await w.waitForFunction(() => {
    const number = document.querySelector('.resource-song[data-result-id="NC1"] .number')
    return number && getComputedStyle(number.querySelector('.hoverPlay')).opacity === '1' &&
      !number.querySelector('.chart-place')
  })
  if (shots) await w.screenshot({ path: join(shots, 'recommend-neutral-list.png') })
  console.log('PASS merged and single-source recommendations, neutral numbering after filtering and hover action')
  await station.selectOption('DB')
  await nav.getByText('电影与游戏', { exact: true }).waitFor()
  assert.ok(!glyphs.has(await choose(nav, '电影与游戏')))
  assert.deepEqual(errors, [])
  console.log('PASS selected icons for 6 ID types, 15 recommendation sections, dynamic filters and Douban')
} finally {
  await app.close()
}
