import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

const profile = mkdtempSync(join(tmpdir(), 'lm-player-choices-'))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
let app, w
const errors = []
const read = () => w.evaluate(() => window.light.initial())
const set = (patch) => w.evaluate((patch) => window.light.send({ type: 'settings', patch }), patch)
const pref = (key, value) =>
  w.waitForFunction(async ([k, v]) => (await window.light.initial()).prefs[k] === v, [key, value])
const shot = async (name, region) => {
  if (!process.env.LIGHTMUSIC_SHOTS) return
  await region.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await region.screenshot({
    path: join(process.env.LIGHTMUSIC_SHOTS, name + '.png'),
    animations: 'disabled',
    scale: 'css'
  })
}
const launch = async () => {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
  w = await app.firstWindow()
  w.on('pageerror', (e) => errors.push(e.message))
  w.setDefaultTimeout(8500)
  await w.waitForSelector('main')
  await (await app.browserWindow(w)).evaluate((win) => win.setContentSize(1100, 800))
}
try {
  const ids = ['a', 'b', 'c'].map((c) => c.repeat(64))
  const data = {}
  const art = readFileSync(resolve('resources/theme/images/autumn.jpg'))
  const image = createHash('sha256').update(art).digest('hex') + '.jpeg'
  mkdirSync(join(profile, 'media-cache'))
  writeFileSync(join(profile, 'media-cache', image), art)
  for (const [i, id] of ids.entries()) {
    const filename = id + '.wav'
    const path = join(profile, filename)
    writeFileSync(path, guideWave(60))
    writeFileSync(
      join(profile, id + '.lrc'),
      '[00:00.00]作词：演示\n[00:02.00]keep\n[00:04.00]skip\n[00:06.00]last'
    )
    writeFileSync(
      join(profile, id + '.srt'),
      '1\n00:00:01,000 --> 00:00:04,000\nSubtitle\n\n2\n00:00:04,000 --> 00:00:08,000\nNext'
    )
    data[id] = {
      id,
      path,
      filename,
      format: 'WAV',
      duration: 60,
      title: ['Amber', 'Blue', 'Cedar'][i],
      artist: 'Fable',
      coverChecked: true,
      ...(i === 0 && { cover: 'light://cover/' + image }),
      qualityChecked: true
    }
  }
  const all = [ids[0], ids[1], ids[0], ids[2]]
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      data,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids },
        { id: 'liked', title: '我的收藏', kind: 'collection', ids: [] },
        { id: 'test-list', kind: 'playlist', title: '验证歌单', ids: all }
      ],
      queue: ids.map((id, i) => ({ id, key: 'song' + i })),
      current: 'song0',
      prefs: {
        mode: 102,
        autoCheckUpdates: false,
        hotSearch: false,
        autoResume: false,
        onlineLyrics: false,
        output: 'browser',
        offset: 0.125,
        language: 'zh',
        mixNeuralAuto: false
      }
    })
  )
  await launch()
  const button = (name, scope = w) => scope.getByRole('button', { name, exact: true }).first()
  const tab = (key) => w.locator('.pref-grid nav [data-page=' + key + ']').click()
  const lyrics = w.locator('.pref-page[data-page=lyrics]')
  const appearance = w.locator('.pref-page[data-page=appearance]')
  const waitForLine = (text) =>
    w.waitForFunction(
      async (text) => (await window.light.initial()).lines.some((l) => l.text === text),
      text
    )
  const original = await read()
  assert.equal(original.prefs.filteredQueue, true)
  assert.equal(original.prefs.crossLyrics, 'off')
  assert.equal(original.prefs.offset, 0.125)
  await button('设置').click()
  await tab('lyrics')
  const order = lyrics.locator('.action-order button')
  await order.nth(1).press('ArrowLeft')
  await pref('lyricPreference', 'lrc,ttml,qrc,krc,yrc,srt,vtt,ass')
  await waitForLine('keep')
  await set({ lyricPreference: 'srt,lrc,ttml,qrc,krc,yrc,vtt,ass' })
  await waitForLine('Subtitle')
  await set({ lyricPreference: 'lrc,ttml,qrc,krc,yrc,srt,vtt,ass' })
  await waitForLine('keep')
  console.log('PASS sidecar keyboard priority and real-time LRC / SRT selection')
  const timing = lyrics.locator('.choice-studio').filter({ has: w.locator('.timing-sample') })
  const ruler = timing.getByRole('slider', {name:'毫秒标尺'})
  await ruler.press('PageUp')
  await ruler.press('Shift+ArrowLeft')
  assert.equal(await ruler.getAttribute('aria-valuenow'),'215')
  const scale=await ruler.boundingBox()
  await w.mouse.move(scale.x+scale.width/2,scale.y+scale.height/2)
  await w.mouse.down()
  await w.mouse.move(scale.x+scale.width/2-25,scale.y+scale.height/2,{steps:3})
  await w.mouse.up()
  assert.equal(await ruler.getAttribute('aria-valuenow'),'240')
  await button('取消',timing).click()
  assert.equal((await read()).prefs.offset,0.125)
  await button('+10 ms', timing).click()
  await button('+1 ms', timing).click()
  await timing
    .getByText(/136 ms/)
    .first()
    .waitFor()
  await shot('choice-timing', timing)
  assert.equal((await read()).prefs.offset, 0.125)
  await button('取消', timing).click()
  await timing
    .getByText(/125 ms/)
    .first()
    .waitFor()
  await button('-1 ms', timing).click()
  await button('应用偏移', timing).click()
  await pref('offset', 0.124)
  console.log('PASS preview, cancel, apply ±1/10 ms and seconds persistence')
  await lyrics.locator('[data-pref=hideLyricCredits] input').click()
  const pattern = lyrics.getByLabel('受限正则', { exact: true })
  await pattern.fill('(a+)+')
  assert.ok(await button('应用规则', lyrics).isDisabled())
  await pattern.fill('')
  await lyrics.getByLabel('过滤词', { exact: true }).fill('skip')
  await lyrics.getByText(/当前歌曲命中 · 2/).waitFor()
  assert.ok(
    await lyrics.locator('[data-pref=lyricKeywords] .clear-field').evaluate((el) => {
      const box = el.querySelector('input').getBoundingClientRect()
      const button = el.querySelector('.field-clear').getBoundingClientRect()
      return button.right <= box.right && button.left > box.left
    })
  )
  await shot('choice-filter', lyrics.locator('.choice-studio:has([data-pref=lyricPattern])'))
  await button('应用规则', lyrics).click()
  await pref('lyricKeywords', 'skip')
  await button('显示原文',lyrics).click()
  await pref('lyricRulesPaused',true)
  await button('恢复过滤',lyrics).click()
  await pref('lyricRulesPaused',false)
  assert.equal((await read()).prefs.lyricKeywords,'skip')
  await set({crossLyrics:'best'})
  await lyrics.locator('[data-pref=excludedLyrics]').waitFor()
  await lyrics.locator('.choice-status button').first().click()
  await pref('excludedLyrics','QQ')
  await lyrics.locator('.choice-status button').first().click()
  await pref('excludedLyrics','')
  await set({crossLyrics:'off'})
  assert.equal((await read()).lines.length, 4)
  console.log('PASS invalid expression, credit and keyword preview with original retained')
  await tab('appearance')
  const tools = appearance.locator('.action-order button')
  await tools.last().press('ArrowLeft')
  await pref('barLayout', 'quality,speed,volume,lyrics,covers,float,queue')
  await w.waitForFunction(() => document.activeElement?.classList.contains('separator'))
  await tools.first().dragTo(tools.nth(1))
  await pref('barLayout', 'speed,quality,volume,lyrics,covers,float,queue')
  await shot('choice-tools', appearance.locator('.choice-studio:has([data-pref=barLayout])'))
  await shot('choice-preview', appearance.locator('.bar-preview'))
  await set({ barLift: 32, cardMode: 'always', tipsMode: 'always' })
  const placement = appearance.locator('.song-card-placement .song-card')
  await placement.press('ArrowUp')
  await pref('cardY',10)
  await placement.press('ArrowDown')
  await pref('cardY',12)
  await button('本页使用提示').click()
  await w.locator('.setting-lesson p').waitFor()
  await button('收起说明').click()
  await set({ songThemeMode: 'manual' })
  await tab('themes')
  await button('绑定手选主题').click()
  await w.waitForFunction(async (id) => {
    const { prefs } = await window.light.initial()
    return prefs.songThemes[id] === prefs.theme
  }, ids[0])
  await button('取消本曲关联').click()
  await w.waitForFunction(
    async (id) => !Object.hasOwn((await window.light.initial()).prefs.songThemes, id),
    ids[0]
  )
  await w.keyboard.press('Escape')
  await set({ songThemeMode: 'auto' })
  await w.waitForFunction(
    async (id) => /^#[0-9a-f]{6}$/i.test((await window.light.initial()).prefs.songThemes[id]),
    ids[0]
  )
  const generated = (await read()).prefs.songThemes[ids[0]]
  await button('设置').click()
  await tab('themes')
  await button('取消本曲关联').click()
  await w.waitForFunction(async id=>(await window.light.initial()).prefs.songThemes[id]==='-',ids[0])
  await button('恢复自动配色').click()
  await w.waitForFunction(async ([id, color])=>(await window.light.initial()).prefs.songThemes[id]===color,[ids[0], generated])
  await w.keyboard.press('Escape')
  console.log('PASS page guides, manual theme binding, removal and actual cover sampling')
  await w.locator('.playback-bar[data-custom]').waitFor()
  await w.locator('.song-card-bounds .song-card').press('ArrowLeft')
  await pref('cardX', 88)
  console.log('PASS toolbar overflow and keyboard card position')
  await w.locator('aside').getByRole('button', { name: '验证歌单', exact: true }).first().click()
  await w.getByPlaceholder('搜索列表', { exact: true }).fill('Amber')
  const rows = w.locator('[data-track="Amber"]')
  await rows.nth(1).waitFor()
  await rows.nth(1).dblclick()
  const position = (count, index) =>
    w.waitForFunction(
      async ([n, i]) => {
        const s = await window.light.initial()
        return s.queue.length === n && s.queue[i]?.key === s.current
      },
      [count, index]
    )
  await position(2, 1)
  await set({
    filteredQueue: false,
    clickView: 'covers',
    wallSquare: true,
    wallBleed: true,
    wallShortcut: true,
    wallMinOpacity: 50
  })
  await pref('filteredQueue', false)
  await rows.nth(1).dblclick()
  await position(4, 2)
  assert.deepEqual(
    (await read()).queue.map((item) => item.id),
    all
  )
  await w.locator('.cover-browser').waitFor()
  await w.locator('.wall-tile').first().waitFor()
  const tile = w.locator('.wall-tile').first()
  assert.equal(await tile.evaluate((el) => getComputedStyle(el).borderRadius), '0px')
  const gap = () => tile.evaluate((el) => getComputedStyle(el.parentElement).columnGap)
  assert.equal(await gap(), '2px')
  await set({ wallBleed: false })
  await w.waitForFunction(() => ['10px', '14px'].includes(getComputedStyle(document.querySelector('.wall-tile').parentElement).columnGap))
  await set({ wallBleed: true })
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.wall-tile').parentElement).columnGap === '2px')
  await set({ wallMinSize: 65, wallGesture: 'search' })
  await w.waitForFunction(() => [...document.querySelectorAll('.wall-tile')].some(el =>
    Number.parseFloat(el.style.scale) < 1 && Number.parseFloat(el.style.opacity) < 1))
  const browser = w.locator('.cover-browser')
  await browser.dispatchEvent('pointerdown', { isPrimary: true, button: 0, pointerId: 2, clientX: 180, clientY: 40 })
  await browser.dispatchEvent('pointerup', { isPrimary: true, button: 0, pointerId: 2, clientX: 50, clientY: 42 })
  await w.locator('.wall-search input:focus').waitFor()
  await set({ wallMinSize: 100, wallGesture: 'off' })
  await w.waitForFunction(() => [...document.querySelectorAll('.wall-tile')].every(el => !el.style.scale))
  await tile.press('s')
  await w.locator('dialog.command-palette[open]').waitFor()
  await w.keyboard.press('Escape')
  await w.locator('dialog.command-palette[open]').waitFor({ state: 'detached' })
  await set({wallShortcutKey:'F',wallAction:'search'})
  await pref('wallShortcutKey','F')
  await tile.press('f')
  await w.locator('.wall-search input:focus').waitFor()
  await w.keyboard.type('f')
  assert.equal(await w.locator('.wall-search input').inputValue(),'f')
  await w.locator('.wall-search input').fill('')
  console.log('PASS second occurrence, both queue scopes, cover grid and commands')
  await set({
    startupPlayer: true,
    autoResume: false,
    hideAudioProgress: true,
    hideAudioTools: true,
    language: 'en'
  })
  await pref('startupPlayer', true)
  await app.close()
  await launch()
  const saved = await read()
  assert.equal(saved.prefs.startupPlayer, true)
  await w.locator('.playpage').waitFor()
  assert.equal(saved.playing, false)
  assert.equal(saved.prefs.offset, 0.124)
  assert.equal(saved.prefs.lyricKeywords, 'skip')
  assert.equal(saved.prefs.cardX, 88)
  assert.equal(saved.prefs.songThemes[ids[0]], generated)
  assert.equal(saved.prefs.barLayout, 'speed,quality,volume,lyrics,covers,float,queue')
  assert.equal(saved.prefs.barLift, 32)
  assert.equal(saved.prefs.filteredQueue, false)
  assert.equal(await w.locator('.playback-bar .progress,.playback-bar .right').count(), 0)
  const lines = w.locator('.playpage .words .line')
  await lines.first().waitFor()
  assert.equal(await lines.count(), 2)
  assert.match(await lines.first().textContent(), /keep/)
  assert.match(await lines.last().textContent(), /last/)
  await set({
    style: 'sonnet',
    foliaAutoHide: true,
    cursorMode: 'bar',
    persistentTransport: true,
    persistentBack: false,
    hideAudioProgress: false,
    hideAudioTools: false
  })
  await w.locator('footer[data-mode=compact][data-persist]').waitFor()
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  await w.mouse.move(5, 185)
  await w.locator('main[data-idle-cursor] footer[data-idle]').waitFor()
  await w.locator('header .collapse').waitFor({state:'hidden'})
  assert.equal(await w.locator('footer .progress').evaluate((el) => getComputedStyle(el).opacity), '0')
  assert.ok(await w.locator('footer .center').isVisible())
  await w.mouse.move(250, 230)
  await w.locator('main:not([data-idle-cursor]) footer:not([data-idle])').waitFor()
  await w.locator('header .collapse').waitFor()
  console.log('PASS filtered display and Folia idle cursor, persistent controls, pointer wake')
  await w.evaluate(() => window.light.send({ type: 'toggle' }))
  await w.keyboard.press('Escape')
  await w.locator('header .collapse').waitFor({ state: 'detached' })
  await (await app.browserWindow(w)).evaluate((win) => win.setContentSize(720, 550))
  await button('Settings').click()
  await tab('lyrics')
  const page = w.locator('.pref-page[data-page=lyrics]')
  await page.getByLabel('Keywords', { exact: true }).waitFor()
  await page.locator('.action-order').scrollIntoViewIfNeeded()
  assert.ok(
    await page
      .locator('.choice-studio')
      .evaluateAll(
        (items) => items.length >= 3 && items.every((el) => el.scrollWidth <= el.clientWidth + 1)
      )
  )
  await shot('choice-narrow', page.locator('.choice-studio').first())
  await tab('appearance')
  const preview = w.locator('.bar-preview')
  await preview.scrollIntoViewIfNeeded()
  assert.ok(await preview.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  console.log('PASS narrow English controls, ordering and preview widths')
  assert.deepEqual(errors, [])
  console.log('PASS startup view without playback, hidden controls and restart persistence')
} catch (e) {
  if (w && !w.isClosed()) {
    console.error(
      await w
        .evaluate(async () => {
          const s = await window.light.initial()
          return {
            startup: s.prefs.startup,
            style: s.prefs.style,
            mini: s.mini,
            full: !!document.querySelector('header .collapse'),
            active: document.activeElement?.outerHTML.slice(0, 150),
            page: document.querySelector('.pref-page')?.dataset.page,
            lines: s.lines.map((l) => l.text),
            queue: s.queue.map((e) => e.id.slice(0, 1)),
            index: s.queue.findIndex((e) => e.key === s.current)
          }
        })
        .catch(() => {}),
      errors
    )
  }
  throw e
} finally {
  await app?.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4 })
}
