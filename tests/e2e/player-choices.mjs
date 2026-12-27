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
// Playwright may treat the Promise returned by an async page predicate
// as truthy before the preference or the sampled cover color is available.
async function waitForState(ready) {
  const start = Date.now()
  let state = await read()
  while (!ready(state)) {
    assert.ok(Date.now() - start < 8500, 'Timed out waiting for ' + ready)
    await w.waitForTimeout(35)
    state = await read()
  }
  return state
}
const pref = (key, value) => waitForState(s => s.prefs[key] === value)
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
      folderRoot:ids[0], folderId:ids[i], folder:['Home','Home/Live','Home/Live/2026'][i],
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
        { id: 'test-list', kind: 'playlist', title: '验证歌单', ids: all },
        { id: 'wall-scroll', kind: 'playlist', title: '浏览定位', ids: Array.from({ length: 120 }, (_, i) => ids[i%ids.length]) }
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
  const waitForLine = text => waitForState(s => s.lines.some(l => l.text === text))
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
  await lyrics.getByRole('button', { name: '显示原文', pressed: true }).click()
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
  const tools = appearance.locator('.action-order button[data-order]')
  await tools.last().press('ArrowLeft')
  await pref('barLayout', 'quality,speed,volume,lyrics,covers,float,queue')
  await w.waitForFunction(() => document.activeElement?.classList.contains('separator'))
  await tools.first().dragTo(tools.nth(1))
  await pref('barLayout', 'speed,quality,volume,lyrics,covers,float,queue')
  const pool = appearance.locator('.slot-options')
  await button('收藏',pool).click()
  await button('定时停止',pool).click()
  await pref('barLayout','speed,quality,volume,lyrics,covers,like,sleep,float,queue')
  assert.ok(await button('查看评论',pool).isDisabled())
  await button('收藏',pool).click()
  await button('定时停止',pool).click()
  await pref('barLayout','speed,quality,volume,lyrics,covers,float,queue')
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
  const lesson = w.locator('.playback-lesson')
  const lessonState = async () => {
    const {prefs, queue, current} = await read()
    return [prefs.filteredQueue,prefs.queuePlacement,prefs.barLayout,current,queue.map(item=>item.key)]
  }
  const beforeLesson = await lessonState()
  await button('雨',lesson).click()
  await button('夜雨',lesson).click()
  await button('连续演示',lesson).click()
  const advance = lesson.getByRole('button', { name: '连续演示', pressed: true })
  assert.equal(await advance.getAttribute('data-tip'), '取消自动前进')
  await advance.click()
  await w.waitForTimeout(4300)
  assert.equal(await lesson.getAttribute('data-step'),'2')
  await button('连续演示',lesson).click()
  await w.locator('.playback-lesson[data-step="3"]').waitFor()
  assert.equal(await advance.getAttribute('data-tip'), '暂停演示')
  await advance.click()
  await button('夜雨',lesson).click()
  await button('下一首播放',lesson).click()
  assert.deepEqual(await lesson.locator('.lesson-sample button').allTextContents(),['下一首播放','晨雨','夜雨','微风'])
  await w.emulateMedia({reducedMotion:'reduce'})
  await button('工具',lesson).click()
  await button('2',lesson).click()
  await button('封面',lesson).press('ArrowRight')
  assert.equal(await lesson.getAttribute('data-step'),'8')
  await button('返回开头',lesson).click()
  assert.equal(await lesson.getAttribute('data-step'),'0')
  await w.emulateMedia({reducedMotion:'no-preference'})
  await button('收起说明').click()
  await lesson.waitFor({state:'detached'})
  assert.deepEqual(await lessonState(),beforeLesson)
  console.log('PASS chapter jump, replay, automatic transition and cancel, reduced motion and sandbox state')
  await set({ songThemeMode: 'manual' })
  await tab('themes')
  await button('绑定手选主题').click()
  await waitForState(({prefs}) => prefs.songThemes[ids[0]] === prefs.theme)
  await button('取消本曲关联').click()
  await waitForState(s => !Object.hasOwn(s.prefs.songThemes, ids[0]))
  await w.keyboard.press('Escape')
  await set({ songThemeMode: 'auto' })
  const sampled = await waitForState(s => /^#[0-9a-f]{6}$/i.test(s.prefs.songThemes[ids[0]]))
  const generated = sampled.prefs.songThemes[ids[0]]
  await button('设置').click()
  await tab('themes')
  await button('取消本曲关联').click()
  await waitForState(s => s.prefs.songThemes[ids[0]] === '-')
  await button('恢复自动配色').click()
  await waitForState(s => s.prefs.songThemes[ids[0]] === generated)
  await w.keyboard.press('Escape')
  console.log('PASS page guides, manual theme binding, removal and actual cover sampling')
  await w.locator('.playback-bar[data-custom]').waitFor()
  await w.locator('.song-card-bounds .song-card').press('ArrowLeft')
  await pref('cardX', 88)
  const grip = w.locator('footer .playback-grip')
  await grip.press('ArrowUp')
  await pref('barLift',33)
  await grip.press('ArrowDown')
  await pref('barLift',32)
  const start = await grip.boundingBox()
  await w.mouse.move(start.x+start.width/2,start.y+6)
  await w.mouse.down()
  await w.mouse.move(start.x+start.width/2,0,{steps:4})
  await w.locator('footer[data-positioning]').waitFor()
  assert.ok(await w.locator('.playback-zone[data-visible]').evaluate(el=>Math.abs(el.getBoundingClientRect().top-innerHeight/2)<1))
  await w.keyboard.press('Escape')
  await w.mouse.up()
  await w.locator('footer[data-positioning]').waitFor({state:'detached'})
  assert.equal((await read()).prefs.barLift,32)
  const handleStart=await grip.boundingBox()
  const handleX=handleStart.x+handleStart.width/2
  await w.mouse.move(handleX,handleStart.y+6)
  await w.mouse.down()
  await w.mouse.move(handleX,handleStart.y-24,{steps:6})
  await w.mouse.up()
  await pref('barLift',62)
  await w.locator('.playback-zone[data-visible]').waitFor({state:'detached'})
  await set({barLift:32})
  const palette=w.locator('dialog.command-palette[open]')
  for(let i=0;i<3;i++){
    await w.keyboard.press(process.platform==='darwin'?'Meta+k':'Control+k')
    await palette.getByRole('combobox').fill('loopStart')
    await palette.locator('[data-command="loopStart"]').click()
    await palette.waitFor({state:'detached'})
  }
  await w.getByRole('button',{name:'加入底栏',exact:true}).click()
  await w.locator('footer [data-slot=loopStart] button').waitFor()
  assert.equal((await read()).prefs.barLayout.split(',').filter(k=>k==='loopStart').length,1)
  console.log('PASS grip commit, viewport boundary and command suggestion')
  await set({barLayout:'speed,quality,volume,lyrics,covers,like,sleep,float,queue'})
  await w.locator('footer [data-slot=sleep] button').waitFor()
  assert.equal(await w.locator('footer .heart-button').count(),1)
  await w.locator('footer [data-slot=sleep] button').press('Enter')
  await w.locator('[role=dialog]').first().waitFor()
  await w.keyboard.press('Escape')
  await set({barLayout:'speed,quality,volume,lyrics,covers,float,queue'})
  console.log('PASS toolbar overflow, two shortcuts, keyboard card position and grip rollback')
  await w.locator('aside').getByRole('button', { name: '验证歌单', exact: true }).first().click()
  await w.getByPlaceholder('搜索列表', { exact: true }).fill('Amber')
  const rows = w.locator('[data-track="Amber"]')
  await rows.nth(1).waitFor()
  await rows.nth(1).dblclick()
  const position = (count, index) =>
    waitForState(s => s.queue.length === count && s.queue[index]?.key === s.current)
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
  // The main process accepts a setting before the renderer binds it.
  await browser.locator('.wall-search input[aria-keyshortcuts~="F"]').waitFor()
  await tile.press('f')
  await w.locator('.wall-search input:focus').waitFor()
  await w.keyboard.type('f')
  assert.equal(await w.locator('.wall-search input').inputValue(),'f')
  await w.locator('.wall-search input').fill('')
  console.log('PASS second occurrence, both queue scopes, cover grid and commands')
  const scope = browser.locator('.wall-collection select')
  const grid = browser.locator('.cover-wall')
  const cursor = n => browser.locator('#cover-choice-'+n+'[data-cursor=true]').waitFor()
  const layout = async (name, key) => {
    await button(name, browser.locator('.wall-choice')).click()
    await pref('wallSuite', key)
    await w.locator('.cover-browser[data-suite="'+key+'"]').waitFor()
  }
  const activeKey = (await read()).current
  const cards = button('显示歌名卡片', browser)
  const verifyCards = async visible => {
    await w.waitForFunction(on => {
      const el = document.querySelector('.cover-browser')
      if (el.dataset.card !== String(on) || el.querySelector('.wall-surface').getAnimations().length) return false
      return [...el.querySelectorAll('.wall-tile')].every(tile => {
        const caption = tile.querySelector('.wall-caption')
        const picture = tile.querySelector('img,.cover-monogram').getBoundingClientRect()
        const box = tile.getBoundingClientRect()
        if (Math.abs(picture.width - picture.height) > 1) return false
        if (!on) return Math.abs(box.height - picture.height) < 1 &&
          (!caption || (!caption.clientHeight && getComputedStyle(caption).visibility === 'hidden'))
        const title = caption.getBoundingClientRect()
        return title.top >= picture.bottom - 1 && title.bottom <= box.bottom + 1 &&
          caption.clientHeight > 0 && caption.clientHeight >= caption.scrollHeight
      })
    }, visible)
    assert.equal(await cards.getAttribute('aria-pressed'), String(visible))
  }
  await verifyCards(false)
  await set({ wallCard: true, wallRemember: true })
  await verifyCards(true)
  await w.waitForFunction(() => {
    const caption = document.querySelector('.wall-caption')
    return caption && caption.clientHeight > 0 && caption.clientHeight >= caption.scrollHeight
  })
  await grid.press('Home')
  await cursor(0)
  await scope.selectOption('wall-scroll')
  await browser.locator('[aria-setsize="120"]').first().waitFor()
  await grid.press('End')
  await cursor(119)
  await grid.press('ArrowLeft')
  await cursor(118)
  const remembered = await grid.evaluate(el=>el.scrollTop)
  assert(remembered > 100)
  const searchWall = browser.locator('.wall-search input')
  await searchWall.fill('Amber')
  await grid.locator('[aria-setsize="40"]').first().waitFor()
  await grid.press('End')
  await grid.press('ArrowLeft')
  await cursor(38)
  const resultTop = await grid.evaluate(el => el.scrollTop)
  await scope.selectOption('liked')
  await grid.locator('.wall-empty').waitFor()
  assert.equal(await searchWall.inputValue(), '')
  await scope.selectOption('local')
  await grid.locator('[aria-setsize="3"]').first().waitFor()
  await scope.selectOption('wall-scroll')
  assert.equal(await searchWall.inputValue(), 'Amber')
  await cursor(38)
  assert(Math.abs(resultTop - await grid.evaluate(el => el.scrollTop)) < 2)
  await searchWall.fill('not-in-this-collection')
  await grid.locator('.wall-empty').waitFor()
  await searchWall.press('Escape')
  await cursor(118)
  assert(Math.abs(remembered - await grid.evaluate(el => el.scrollTop)) < 2)
  for (const [name, suite] of [['布拉维','bravais'], ['海报','poster'], ['电台','radio'], ['网格','grid']]) {
    await layout(name, suite)
    assert.equal(await scope.inputValue(), 'wall-scroll')
    await cursor(118)
  }
  assert(Math.abs(remembered - await grid.evaluate(el => el.scrollTop)) < 2)
  await cards.click()
  await verifyCards(false)
  await cursor(118)
  // Radio always renders titles. Its row pitch must not seed a grid caption
  // transition on deep rows when returning to a picture-only grid.
  await layout('电台', 'radio')
  await layout('网格', 'grid')
  assert(await grid.evaluate(async el => {
    for (let i = 0; i < 12; i++) {
      await new Promise(requestAnimationFrame)
      const box = el.getBoundingClientRect()
      const any = [...el.querySelectorAll('.wall-picture')].some(tile => {
        const r = tile.getBoundingClientRect()
        return r.bottom > box.top && r.top < box.bottom
      })
      if (!any) return false
    }
    return true
  }), 'Radio to grid must keep artwork visible on every frame')
  await cards.click()
  await verifyCards(true)
  await cursor(118)
  assert(Math.abs(remembered - await grid.evaluate(el => el.scrollTop)) < 2)
  assert(await browser.locator('#cover-choice-118').evaluate(el => {
    const play = el.querySelector('.wall-play').getBoundingClientRect()
    const art = el.querySelector('img,.cover-monogram').getBoundingClientRect()
    return Math.abs((play.left+play.right)-(art.left+art.right)) < 3 &&
      play.bottom <= el.querySelector('.wall-caption').getBoundingClientRect().top
  }))
  await shot('wall-cards',browser)
  const index = button('索引', browser)
  const drawer = browser.locator('.wall-drawer')
  assert(!(await read()).privateTrack)
  await index.click()
  await drawer.locator('input:focus').waitFor()
  await button('歌曲', drawer).click()
  const indexList = drawer.locator('.wall-entries')
  await indexList.evaluate(el => { el.scrollTop = 52 * 65 })
  const marked = drawer.locator('[data-key^="67-"]')
  await marked.click()
  assert.equal(await marked.getAttribute('aria-pressed'), 'true')
  const indexTop = await indexList.evaluate(el => el.scrollTop)
  await scope.selectOption('test-list')
  assert.equal(await indexList.evaluate(el => el.scrollTop), 0)
  assert.equal(await drawer.locator('.wall-entry[aria-pressed=true]').count(), 0)
  await scope.selectOption('wall-scroll')
  assert(Math.abs(indexTop - await indexList.evaluate(el => el.scrollTop)) < 2, 'Restore the index before checking selection')
  await drawer.locator('[data-key^="67-"][aria-pressed=true]').waitFor()
  assert(Math.abs(indexTop - await indexList.evaluate(el => el.scrollTop)) < 2)
  const indexSearch = drawer.locator('input')
  await indexSearch.fill('Amber')
  await drawer.locator('.queue-heading').getByText('40', { exact: true }).waitFor()
  await indexList.evaluate(el => { el.scrollTop = 52 * 20 })
  await drawer.locator('[data-key^="63-"]').waitFor()
  const filteredTop = await indexList.evaluate(el => el.scrollTop)
  assert(filteredTop > 0)
  await scope.selectOption('test-list')
  assert.equal(await indexSearch.inputValue(), '')
  await scope.selectOption('wall-scroll')
  assert.equal(await indexSearch.inputValue(), 'Amber')
  assert(Math.abs(filteredTop - await indexList.evaluate(el => el.scrollTop)) < 2)
  await indexSearch.fill('')
  await drawer.locator('[data-key^="67-"]').waitFor()
  assert(Math.abs(indexTop - await indexList.evaluate(el => el.scrollTop)) < 2)
  await w.keyboard.press('Escape')
  await drawer.waitFor({state:'detached'})
  console.log('PASS independent index selections and scroll offsets for full and filtered results')
  await scope.selectOption('')
  await cursor(0)
  await scope.selectOption('wall-scroll')
  await cursor(118)
  assert(Math.abs(remembered-await grid.evaluate(el=>el.scrollTop)) < 2)
  assert.equal((await read()).current,activeKey)
  await scope.selectOption('')
  await set({ wallRemember: false, wallCard: false })
  await pref('wallRemember', false)
  await scope.selectOption('wall-scroll')
  await cursor(0)
  await scope.selectOption('')
  await cursor(2)
  await set({wallRemember:true})
  await pref('wallRemember',true)
  await grid.press('Home')
  await cursor(0)
  await scope.selectOption('wall-scroll')
  await cursor(0)
  await set({historyPrivate:true})
  await pref('historyPrivate',true)
  await grid.press('End')
  await cursor(119)
  await scope.selectOption('')
  await cursor(2)
  await set({historyPrivate:false})
  await pref('historyPrivate',false)
  await scope.selectOption('wall-scroll')
  await cursor(0)
  await scope.selectOption('')
  await cursor(2)
  console.log('PASS independent queue and collection cursors, 120-card scroll restore, opt-out and playback unchanged')
  await set({wallLook:'partial',wallWindows:6,wallStack:true,wallDirection:'vertical',wallStyle:'hatch',wallLyrics:true,wallBlur:true})
  await layout('布拉维', 'bravais')
  await browser.locator('[data-material=hatch]').waitFor()
  await w.waitForFunction(() => document.querySelector('.wall-stage').clientWidth > 0 &&
    getComputedStyle(document.querySelector('.wall-stage')).flexDirection==='row')
  const keys = () => browser.locator('.wall-tile').evaluateAll(items=>items.map(el=>el.dataset.entry))
  const before = (await read()).queue.map(row => row.key)
  assert.deepEqual(await keys(), before)
  await set({wallFinite:false})
  await w.waitForFunction(()=>document.querySelector('.cover-wall[data-loop=true]')?.scrollTop > 0)
  const wall = browser.locator('.cover-wall')
  await wall.evaluate(el => { el.scrollTop = 0 })
  await w.waitForFunction(()=>document.querySelector('.cover-wall').scrollTop > 0)
  const repeated = await keys()
  assert.ok(repeated.length>before.length && repeated.every(x => before.includes(x)))
  assert.deepEqual((await read()).queue.map(row=>row.key),before)
  await browser.locator('.wall-search input').fill('Amber')
  await w.waitForFunction(()=>document.querySelectorAll('.wall-tile').length===2)
  await browser.locator('.wall-search input').fill('')
  await set({wallFinite:true})
  await w.waitForFunction(()=>document.querySelector('.cover-wall[data-loop=false]') && document.querySelectorAll('.wall-tile').length===4)
  assert.deepEqual(await keys(),before)
  await browser.locator('.cover-wall').press('End')
  await browser.locator('#cover-choice-3[data-cursor=true]').waitFor()
  await shot('wall-bravais',browser)
  const win = await app.browserWindow(w)
  const screen = await app.evaluate(({screen}) => {
    const {workAreaSize, scaleFactor} = screen.getPrimaryDisplay()
    return {workAreaSize, scaleFactor}
  })
  console.log('Wall screen',screen)
  for (const [width,height,zoom] of [[1366,768,1],[1920,1080,1.25],[2560,1440,1.5],[1100,800,1.75],[950,720,2]]) {
    await win.evaluate((w,size)=>w.setContentSize(...size),[width,height])
    // The window's resize listener also applies fitZoom. Let it finish first.
    await w.waitForTimeout(330)
    await win.evaluate((w,z)=>w.webContents.setZoomFactor(z),zoom)
    await w.waitForFunction(ratio=>Math.abs(devicePixelRatio-ratio)<.02,screen.scaleFactor*zoom)
    await w.waitForFunction(()=>document.querySelector('.cover-wall')?.clientWidth>0)
    const sample = await browser.evaluate(async el => {
      await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)))
      const targets = [...el.querySelectorAll('.wall-tools button, .wall-search input')]
      const rect = el.getBoundingClientRect()
      return { viewport:[innerWidth,innerHeight,devicePixelRatio], clipped:targets.filter(node=>{
        const box=node.getBoundingClientRect()
        return box.left < rect.left-1 || box.right > rect.right+1 || box.width<=0
      }).map(node=>node.textContent||node.tagName) }
    })
    const actual = await win.evaluate(w=>({content:w.getContentSize(),zoom:w.webContents.getZoomFactor()}))
    console.log('Wall viewport',width,height,zoom,actual,sample)
    assert.ok(Math.abs(actual.zoom-zoom)<.01)
    assert.ok(actual.content.every((n,i)=>Math.abs(n-sample.viewport[i]*zoom)<4))
    assert.deepEqual(sample.clipped,[])
    if (zoom === 2) {
      await index.click()
      await drawer.locator('input:focus').waitFor()
      for (const name of ['歌曲', '目录', '队列']) {
        await button(name, drawer).click()
        await drawer.getByRole('button', { name, exact: true, pressed: true }).waitFor()
      }
      assert(await drawer.locator('.wall-entries').evaluate(el => el.clientHeight >= 52))
      await w.keyboard.press('Escape')
      await drawer.waitFor({ state: 'detached' })
      assert(await index.evaluate(el => el === document.activeElement))
    }
    if (zoom===2 && process.env.LIGHTMUSIC_SHOTS) {
      const image=await win.evaluate(async b=>(await b.webContents.capturePage()).toPNG().toString('base64'))
      writeFileSync(join(process.env.LIGHTMUSIC_SHOTS,'wall-tiny.png'),Buffer.from(image,'base64'))
    }
  }
  await win.evaluate(w=>{w.webContents.setZoomFactor(1);w.setContentSize(1100,800)})
  const fold = browser.locator('.wall-tools .reveal-inline button')
  await browser.evaluate(async el=>{
    const toggle = el.querySelector('.wall-tools .reveal-inline button')
    const strip = el.querySelector('.browse-hero')
    const frame = ()=>new Promise(ok=>requestAnimationFrame(ok))
    await frame()
    await Promise.allSettled(strip.getAnimations().map(anim=>anim.finished))
    const start = strip.getBoundingClientRect().width
    toggle.click()
    await frame()
    await frame()
    const transit = strip.getAnimations().find(a=>a.transitionProperty==='inline-size')
    if (transit) {
      transit.pause()
      transit.currentTime=transit.effect.getTiming().duration/2
      const mid=strip.getBoundingClientRect().width
      if (!(mid<start && mid>44 && strip.inert)) throw Error('fold midpoint')
    }
    el.querySelector('.wall-spine button').click()
    await frame()
    await Promise.allSettled(strip.getAnimations().map(anim=>anim.finished))
    if (strip.inert || Math.abs(strip.getBoundingClientRect().width-start)>1) throw Error('fold reversal')
  })
  await fold.click()
  await browser.locator('.browse-hero[inert]').waitFor()
  await w.keyboard.press('Control+f')
  await browser.locator('.wall-search input:focus').waitFor()
  await browser.locator('.wall-search input').fill('Amber Fable')
  await w.waitForFunction(()=>document.querySelector('.wall-collection small')?.textContent === '2')
  assert.equal(await browser.locator('.wall-tile').count(), 2)
  assert.equal(await browser.getAttribute('data-fold'), '1')
  await w.keyboard.press('Escape')
  await w.waitForFunction(()=>document.querySelector('.wall-collection small')?.textContent === '4')
  await fold.click()
  await browser.locator('[aria-label="重新展开信息"]').click()
  await browser.locator('.browse-hero:not([inert])').waitFor()
  await browser.locator('.wall-spine').waitFor({state:'detached'})
  await set({wallDirection:'horizontal',wallClear:true,wallWide:true})
  await browser.locator('[data-material=clear]').waitFor()
  await w.waitForFunction(() => getComputedStyle(document.querySelector('.wall-stage')).flexDirection==='column')
  await layout('海报','poster')
  await set({wallBadge:true,wallVignette:true,wallTint:'base',wallTintAmount:60})
  await browser.locator('[data-entry] .wall-poster').first().waitFor()
  await browser.locator('.wall-poster b').first().waitFor({state:'detached'})
  assert.equal(await browser.locator('.wall-poster').count(),4)
  await set({wallTint:'custom',wallColor:'#b72563',wallTintAmount:70})
  await w.waitForFunction(()=>getComputedStyle(document.querySelector('.wall-poster'))
    .getPropertyValue('--wall-tint').includes('#b72563 70%'))
  assert.equal(await browser.locator('.wall-current').count(),1)
  assert.notEqual(await browser.locator('.wall-body').evaluate(el=>getComputedStyle(el,'::after').backgroundImage),'none')
  await shot('wall-custom', browser)
  await layout('电台','radio')
  assert.deepEqual(await keys(),before.slice(0,3))
  await set({wallRadioHide:false})
  await browser.locator('#cover-choice-3').waitFor()
  assert.deepEqual(await keys(),before)
  assert(await browser.locator('.wall-current').evaluate(el => {
    const art = el.closest('.wall-picture').getBoundingClientRect()
    const badge = el.getBoundingClientRect()
    return Math.abs(badge.left + badge.right - art.left - art.right) < 2 && badge.bottom < art.bottom
  }))
  await layout('网格','grid')
  await index.click()
  await button('关闭索引', drawer).click()
  await drawer.waitFor({state:'detached'})
  assert(await index.evaluate(el => document.activeElement === el))
  await index.click()
  await drawer.locator('input:focus').waitFor()
  await w.keyboard.press('Escape')
  await browser.locator('.wall-index-toggle:focus').waitFor()
  await w.keyboard.press('Enter')
  await drawer.locator('input:focus').waitFor()
  await drawer.locator('input').fill('Amber')
  await w.waitForFunction(()=>document.querySelectorAll('.wall-entry').length===2)
  assert.equal(await drawer.locator('[draggable=true]').count(),0)
  await drawer.locator('.queue-board .qb-now').waitFor()
  await button('定位当前曲目', drawer).click()
  assert.equal(await drawer.locator('input').inputValue(), '')
  assert.equal(await drawer.locator('.wall-entry[aria-current=true]').getAttribute('data-key'), activeKey)
  const entries = drawer.locator('.wall-entry')
  await entries.nth(3).waitFor()
  // Wait on the actual order of the draggable rows. A queue snapshot can
  // be newer than the DOM, and duplicate songs must be identified by key.
  const verifyOrder = async expected => {
    await w.waitForFunction(keys => {
      const buttons = document.querySelectorAll('.wall-entry[draggable=true]')
      return buttons.length === keys.length && keys.every((key, i) => buttons[i].dataset.key === key)
    }, expected)
    const state = await read()
    assert.deepEqual(state.queue.map(row => row.key), expected)
    return state.queueView.version
  }
  const version = await verifyOrder(before)
  await entries.nth(0).press('Alt+ArrowDown')
  const moved = await verifyOrder([before[1], before[0], ...before.slice(2)])
  assert(moved > version)
  await entries.nth(1).dragTo(entries.nth(0),{targetPosition:{x:20,y:5}})
  assert(await verifyOrder(before) > moved)
  assert.equal(await drawer.locator('[data-placement]').count(), 0)
  assert.deepEqual((await read()).queue.map(row=>row.key),before)
  // Disabling private mode does not remove the current track's privacy flag.
  assert((await read()).privateTrack)
  await button('歌曲', drawer).click()
  await scope.selectOption('wall-scroll')
  const privateIndex = drawer.locator('.wall-entries')
  await privateIndex.evaluate(el => { el.scrollTop = 52 * 65 })
  await drawer.locator('[data-key^="67-"]').click()
  await drawer.locator('[data-key^="67-"][aria-pressed=true]').waitFor()
  await scope.selectOption('test-list')
  await scope.selectOption('wall-scroll')
  assert.equal(await privateIndex.evaluate(el => el.scrollTop), 0)
  assert.equal(await drawer.locator('.wall-entry[aria-pressed=true]').count(), 0)
  assert.equal(await drawer.locator('.wall-insert:not([inert] *)').count(), 0)
  await scope.selectOption('')
  await button('目录',drawer).click()
  await entries.first().click()
  await button('返回目录',drawer).waitFor()
  await entries.filter({hasText:'Live'}).click()
  await entries.filter({hasText:'2026'}).click()
  await entries.filter({hasText:'Cedar'}).waitFor()
  assert.equal(await entries.count(),1)
  await button('返回目录',drawer).click()
  await entries.filter({hasText:'Blue'}).click()
  await drawer.locator('.wall-entry[aria-pressed=true]').waitFor()
  await shot('wall-index',browser)
  await w.keyboard.press('Escape')
  await drawer.waitFor({state:'detached'})
  assert.equal(await index.evaluate(el=>document.activeElement===el),true)
  await w.emulateMedia({ reducedMotion:'reduce',forcedColors:'active' })
  await index.press('Enter')
  await drawer.locator('input:focus').waitFor()
  await w.keyboard.press('Escape')
  await drawer.waitFor({state:'detached'})
  await w.emulateMedia({ reducedMotion:'no-preference',forcedColors:'none' })
  console.log('PASS Bravais, collapsed strip, posters, radio cutoff, duplicate queue drag and folder selection')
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
  assert.equal(saved.prefs.wallColor, '#b72563')
  assert.equal(saved.prefs.wallTint, 'custom')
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
  // A pointer move into the stage can clear keyboard modality only after
  // its event bridge is ready. The transport mounts before the iframe.
  await w.locator('main > iframe.folia[data-stage-state=ready]').waitFor()
  const handle = w.locator('footer .playback-grip')
  await handle.press('Enter')
  const shelf = w.locator('footer .compact-tools')
  await shelf.locator('.queue-trigger').waitFor()
  await handle.press('Space')
  await handle.press('Enter')
  await shelf.locator('.queue-trigger').focus()
  await w.keyboard.press('Escape')
  await shelf.locator('.queue-trigger').waitFor({state:'detached'})
  assert.ok(await handle.evaluate(el=>el===document.activeElement))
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

  // Quit with the index still open, then restore the grid and the drawer
  // independently. Closing the app must not require unmounting the picker.
  await set({ style:saved.prefs.style, wallSuite:'grid', wallRemember:true, rememberFilterText:true,
    rememberTabs:true, rememberScroll:true, rememberFilters:true, foliaAutoHide:false })
  await pref('rememberFilterText', true)
  const openWall = async () => {
    await w.locator('footer .cover-trigger').click()
    await w.locator('.cover-wall .wall-tile').first().waitFor()
  }
  const inspect = () => w.locator('.cover-browser').evaluate(el => ({
    scope: el.querySelector('.wall-collection select').value,
    text: el.querySelector('.wall-search input').value,
    top: Math.round(el.querySelector('.cover-wall').scrollTop),
    cursor: el.querySelector('.cover-wall').getAttribute('aria-activedescendant'),
    query: el.querySelector('.wall-index input').value,
    offset: Math.round(el.querySelector('.wall-entries').scrollTop),
    marked: el.querySelector('.wall-entry[aria-pressed=true]')?.dataset.key
  }))
  await app.close()
  await launch()
  await openWall()
  await w.locator('.wall-collection select').selectOption('wall-scroll')
  await w.locator('.wall-search input').fill('Amber')
  const covers = w.locator('.cover-wall')
  await covers.locator('[aria-setsize="40"]').first().waitFor()
  await covers.press('End')
  await covers.press('ArrowLeft')
  await covers.locator('#cover-choice-38[data-cursor=true]').waitFor()
  await w.locator('.wall-index-toggle').click()
  await button('Tracks', w.locator('.wall-index')).click()
  await w.locator('.wall-index input').fill('Blue')
  await w.locator('.wall-index .queue-heading').getByText('40', { exact:true }).waitFor()
  await w.locator('.wall-entries').evaluate(el => { el.scrollTop = 52 * 18 })
  const chosen = '.wall-entry[data-key^="61-"]'
  await w.locator(chosen).click()
  await w.locator(chosen + '[aria-pressed=true]').waitFor()
  const expected = await inspect()
  const orderBeforeExit = await read()
  assert(expected.marked && expected.offset > 0 && expected.top > 0)
  for (const restart of [false, true]) {
    if (restart) {
      await app.close()
      await launch()
    } else {
      await w.locator('footer .cover-trigger').click()
      await w.locator('.cover-browser').waitFor({state:'detached'})
    }
    await openWall()
    await w.locator('.wall-index-toggle').click()
    await w.locator(chosen + '[aria-pressed=true]').waitFor()
    assert.deepEqual(await inspect(), expected)
    const actual = await read()
    assert.deepEqual(actual.queue, orderBeforeExit.queue)
    assert.equal(actual.current, orderBeforeExit.current)
    assert.equal(actual.playing, false)
  }
  assert.deepEqual(errors, [])
  console.log('PASS independent cover and index filters, selection, position and queue on reopen and restart')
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
