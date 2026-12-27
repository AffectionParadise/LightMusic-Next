// Run after npm run build. The picker and the remote catalogue use offline
// fixtures. Playback, scanning, queue updates and legacy confirmation are real.
import assert from 'node:assert/strict'
import { _electron as electron } from 'playwright'
import { join, resolve } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, renameSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { answerPrompt } from '../helpers/decision.mjs'
import { guideWave } from '../helpers/guide-wave.mjs'

const temp = mkdtempSync(join(tmpdir(), 'lightmusic-guide-'))
const shots = resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/quick-start')
mkdirSync(shots, { recursive: true })
const a = join(temp, '晨光.wav'),
  b = join(temp, '晚霞.wav')
const data = guideWave()
for (const file of [a, b]) writeFileSync(file, data)
writeFileSync(join(temp, '晨光.lrc'), '[00:00]清晨的风\n[00:06]朝霞升起')
writeFileSync(
  join(temp, 'config.lmd'),
  deflateSync(
    JSON.stringify({
      localPlaylists: [
        { localPlaylistIsDefault: true },
        { localPlaylistName: '迁移示例', localPlaylistMusicList: [b, a] }
      ],
      playQueue: [b, a],
      currSong: 1
    })
  )
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: join(temp, 'profile'), LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = process.env.LIGHTMUSIC_TEST_SCALE || '1'
const launch = () =>
  electron.launch({
    env,
    args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=' + scale]
  })
let app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(7000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const read = () => w.evaluate(() => window.light.initial())
  const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
  const set = (patch) => send({ type: 'settings', patch })
  const btn = (name, root = w) => root.getByRole('button', { name, exact: true })
  const tip = w.locator('.qs-player'),
    hint = w.locator('.qs-hint'),
    target = w.locator('[data-guide-track]')
  const open = async () => {
    await btn('主菜单').click()
    await w.locator('.popup-menu').getByText('首次使用指南').click()
    await w.locator('.guide .qs-start').waitFor()
  }
  const esc = () => w.keyboard.press('Escape')
  const snap = async (name) => {
    await w.mouse.move(5, 5)
    await w.screenshot({ path: join(shots, 'qs-' + name + '.png'), animations: 'disabled' })
  }
  const size = (width, height) =>
    app.evaluate(
      ({ BrowserWindow }, [x, y]) =>
        BrowserWindow.getAllWindows()
          .find((win) => win.webContents.getURL().endsWith('#main'))
          .setContentSize(x, y),
      [width, height]
    )
  const drop = async (file) => {
    await w.evaluate(() => {
      const input = document.createElement('input')
      input.type = 'file'
      input.hidden = true
      input.id = 'guide-fixture'
      document.body.append(input)
    })
    const input = w.locator('#guide-fixture')
    await input.setInputFiles(file)
    await input.evaluate((el) => {
      const dataTransfer = new DataTransfer()
      dataTransfer.items.add(el.files[0])
      el.remove()
      document
        .querySelector('.library')
        .dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true, cancelable: true }))
    })
  }
  await w.locator('.qs-inline').waitFor()
  await set({
    onlineLyrics: false,
    autoSwitch: false,
    skipFailed: false,
    suggest: false,
    hotSearch: false,
    reduce: true,
    followOS: false,
    theme: 'default'
  })
  for (const [name,key] of [['布拉维','bravais'],['电台','radio'],['网格','grid'],['海报','poster']]) {
    await btn(name,w.locator('.qs-inline .guide-wall')).click()
    await w.waitForFunction(async key => (await window.light.initial()).prefs.wallSuite === key, key)
  }
  await w.locator('.qs-inline .qs-steps button').last().click()
  await btn('先添加一首歌').click()
  assert.equal(
    await w
      .locator('.qs-inline .qs-steps [aria-current="step"]')
      .innerText()
      .then((t) => t.includes('选择音乐')),
    true
  )
  await btn('我的收藏').click()
  assert.equal(await w.locator('.qs-inline').count(), 0)
  await btn('本地音乐').click()
  const filter = w.locator('.filter input')
  await filter.fill('无结果')
  assert.equal(await w.locator('.qs-inline').count(), 0)
  await filter.fill('')
  await w.locator('.qs-inline').waitFor()
  await size(690, 490)
  await set({ theme: 'day', language: 'en' })
  const files = btn('Add files', w.locator('.qs-inline'))
  await files.waitFor()
  assert.ok(
    await files.evaluate((el) => {
      const r = el.getBoundingClientRect()
      return (
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) &&
        r.bottom < document.querySelector('footer').getBoundingClientRect().top
      )
    })
  )
  const branches = w.locator('.qs-inline .guide-links button')
  assert.ok(
    await branches.evaluateAll(
      (buttons) =>
        buttons.length === 2 &&
        buttons.every((el) => {
          const rect = el.getBoundingClientRect()
          return (
            rect.bottom <= document.querySelector('footer').getBoundingClientRect().top &&
            el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
          )
        })
    )
  )
  await snap('small')
  await set({ theme: 'default', language: 'zh' })
  await size(1100, 740)
  await drop(a)
  await target.filter({ hasText: '晨光' }).waitFor()
  assert.equal((await read()).playing, false)
  const pick = (path) =>
    app.evaluate(({ dialog }, value) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [value] })
    }, path)
  const watched = join(temp, 'watched')
  mkdirSync(watched)
  await pick(watched)
  await send({ type: 'catalogRoots', action: 'add' })
  const id = (await read()).catalogRoots[0].id
  const enable = send({ type: 'catalogWatch', enabled: true, id })
  await answerPrompt(w, 'settings')
  await enable
  writeFileSync(join(watched, '晚霞.wav'), data)
  await drop(a)
  await w.locator('[data-track="晚霞"]').waitFor()
  await send({ type: 'catalogWatch', enabled: false })
  const wallpaper = join(temp, 'sample.png')
  await w.screenshot({ path: wallpaper })
  await pick(wallpaper)
  await send({ type: 'wallpaper', id: 'home' })
  assert.equal((await read()).scenes.home.source, 'custom')
  await hint.getByText(/已在本地音乐中/).waitFor()
  assert.equal((await read()).lists[0].ids.length, 2)
  assert.equal(await target.getAttribute('data-track'), '晨光')
  await filter.fill('晚霞')
  await btn('清除筛选', hint).click()
  await target.filter({ hasText: '晨光' }).waitFor()
  await set({ sort: 'title', desc: true })
  assert.equal(await target.getAttribute('data-track'), '晨光')
  console.log(
    'PASS G01 G03 G04 G05 G13 empty and filtered views, narrow English, real file drops, duplicates and filtering'
  )
  await size(690, 490)
  await w.waitForFunction(() => {
    const target = document.querySelector('[data-guide-track]')
    const footer = document.querySelector('footer')
    if (!target || !footer) return false
    const rect = target.querySelector('.number').getBoundingClientRect()
    return (
      rect.bottom <= footer.getBoundingClientRect().top &&
      target.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2))
    )
  })
  await snap('compact-row')
  // Hold the real sidecar bytes until the next track owns playback. The
  // regular lyric loader must discard the late result even if I/O succeeded.
  await app.evaluate(
    (_, file) => {
      const fs = process.getBuiltinModule('node:fs/promises')
      const sync = process.getBuiltinModule('node:module').syncBuiltinESMExports
      const read = fs.readFile
      fs.readFile = async (...args) => {
        if (args[0] !== file) return read(...args)
        const data = await read(...args)
        fs.readFile = read
        sync()
        await new Promise((resolve) => {
          globalThis.releaseGuideLyrics = resolve
        })
        return data
      }
      sync()
    },
    join(temp, '晨光.lrc')
  )
  await target.press('Enter')
  await tip.waitFor()
  const first = await read()
  await tip.getByText(/正在查找歌词/).waitFor()
  assert.equal(first.loadingLyrics, true)
  assert.ok(
    await tip.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return (
        rect.width <= innerWidth - 24 &&
        rect.top >= 12 &&
        rect.bottom <= document.querySelector('footer').getBoundingClientRect().top &&
        el.scrollWidth <= el.clientWidth + 1 &&
        !el.getAnimations().length
      )
    })
  )
  await btn('打开播放页', tip).waitFor()
  assert.ok(
    await w.locator('[data-row][aria-current]').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      return (
        rect.top >= document.querySelector('.qs-player').getBoundingClientRect().bottom &&
        rect.bottom <= document.querySelector('footer').getBoundingClientRect().top
      )
    })
  )
  assert.ok(
    await w.locator('.track-toolbar .toolbar').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  )
  await snap('compact-player')
  await size(1100, 740)
  await w.locator('[data-track="晚霞"] .number').click()
  await tip.locator('strong').filter({ hasText: '晚霞' }).waitFor()
  await tip.getByText(/同名/).waitFor()
  await btn('我的收藏').click()
  await tip.waitFor({ state: 'detached' })
  await btn('本地音乐').click()
  await tip.locator('strong').filter({ hasText: '晚霞' }).waitFor()
  const next = await read()
  assert.ok(next.session > first.session)
  await app.evaluate(() => {
    globalThis.releaseGuideLyrics()
    delete globalThis.releaseGuideLyrics
  })
  await w.evaluate((key) => {
    window.light.report(key, 'failed', 'stale playback')
    window.light.report(key, 'started')
  }, first.session)
  await btn('听不到声音？', tip).click()
  await btn('输出设备', tip).click()
  await w.locator('.pref-page[data-page="output"]').waitFor()
  await esc()
  await tip.locator('strong').filter({ hasText: '晚霞' }).waitFor()
  assert.equal((await read()).error, '')
  assert.equal((await read()).prefs.volume, first.prefs.volume)
  const mini = app.waitForEvent('window')
  await send({ type: 'mini' })
  await (await mini).locator('.mini-strip').waitFor()
  await tip.waitFor({ state: 'detached' })
  await send({ type: 'main' })
  await tip.locator('strong').filter({ hasText: '晚霞' }).waitFor()
  assert.equal((await read()).session, next.session)
  assert.equal((await read()).lines.length, 0)
  await tip.getByText(/暂未找到歌词/).waitFor()
  const instrumental = join(temp, 'instrumental.lrc')
  writeFileSync(instrumental, '[00:00.00]纯音乐，请欣赏')
  await pick(instrumental)
  assert.equal(await send({ type: 'openLyrics' }), '')
  await tip.getByText(/纯音乐，可直接收藏/).waitFor()
  const graphic = join(temp, 'graphic.cdg')
  const packets = Buffer.alloc(48)
  packets.set([9, 30, 0, 0, 0, 0, 60, 0])
  packets.set([9, 6, 0, 0, 0, 1, 1, 1, 32], 24)
  writeFileSync(graphic, packets)
  await pick(graphic)
  assert.equal(await send({ type: 'openLyrics' }), '')
  await tip.getByText(/图形歌词/).waitFor()
  await w.locator('.open-cover.qs-target').click()
  await w.waitForFunction(
    () =>
      document.querySelector('canvas[aria-label="CD+G"]')?.getContext('2d').getImageData(0, 0, 1, 1)
        .data[0] === 255
  )
  await esc()
  await tip.getByText(/试着自己播放另一首歌/).waitFor()
  console.log('PASS G06 G10 late LRC ignored, instrumental marker and real CD+G canvas')
  await btn('完成', tip).click()
  await send({ type: 'stop' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  await open()
  await btn('打开本地音乐', w.locator('.guide')).click()
  await target.waitFor()
  const file = (await target.getAttribute('data-track')) === '晚霞' ? join(watched, '晚霞.wav') : a
  renameSync(file, file + '.moved')
  await target.press('Enter')
  await btn('重试播放', hint).waitFor().catch(async error=>{
    await snap('retry-failed')
    const state=await read()
    console.log('Retry state',state.session,state.playing,!!state.error,await hint.allInnerTexts(),await tip.allInnerTexts(),await target.allTextContents())
    throw error
  })
  await snap('retry')
  renameSync(file + '.moved', file)
  await btn('重试播放', hint).click()
  await tip.waitFor()
  await btn('完成', tip).click()
  console.log(
    'PASS G06 G07 G10 G14 session changes, stale reports, no lyrics, device help, mini switch, missing file and retry'
  )
  const library = await read()
  await app.evaluate(
    ({ ipcMain, dialog }, { folder, track }) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      ipcMain.removeHandler('lookup')
      ipcMain.handle('lookup', (_, __, { term }) => {
        const issue = term === '离线' ? 'timeout' : term === '登录' ? 'restricted' : ''
        return {
          songs:
            term === '仅原站'
              ? [{ ...track, source: 'UNLISTED' }]
              : term === '旧版受限'
                ? [{ ...track, restricted: true, restrictionHint: 'trial' }]
                : term === '需登录'
                  ? [{ ...track, restricted: true, restrictionHint: 'login' }]
                  : term === '受限'
                    ? [{ ...track, restricted: true }]
                    : term === '可播'
                      ? [track]
                      : [],
          items: [],
          responded: issue ? 0 : 1,
          ended: [],
          failed: issue ? ['NC'] : [],
          issues: issue ? { NC: issue } : {},
          more: false
        }
      })
    },
    { folder: temp, track: Object.values(library.tracks).find((t) => t.title === '晨光') }
  )
  const before = await read()
  await open()
  await btn('从头开始', w.locator('.guide')).click()
  await w.locator('.guide .legacy-link').click()
  const importButton = btn('导入旧版目录')
  await importButton.click()
  await answerPrompt(w, 'backup', 'cancel')
  await importButton.waitFor()
  assert.deepEqual((await read()).lists, before.lists)
  await importButton.click()
  await answerPrompt(w, 'backup', 'alternate')
  assert.ok((await read()).lastMigration)
  assert.deepEqual((await read()).queue, before.queue)
  await esc()
  await btn('查看导入的歌单', hint).click()
  await target.filter({ hasText: '晚霞' }).waitFor()
  await esc()
  console.log(
    'PASS G09 guide opens legacy folder, cancel and selective import with queue preserved and target focused'
  )
  await open()
  await btn('从头开始', w.locator('.guide')).click()
  await w.locator('.guide-links button').filter({ hasText: '在线搜索' }).click()
  const input = w.locator('.search-page input[role=combobox]')
  await input.waitFor()
  await input.fill('测试')
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true })
  assert.equal(await w.locator('.search-status').count(), 0)
  for (const [term, expected] of [
    ['空', '没有找到'],
    ['离线', '请求超时'],
    ['登录', '来源限制访问'],
    ['仅原站', '原站查看'],
    ['受限', '当前版本暂不可用'],
    ['需登录', '需在原站登录'],
    ['旧版受限', '当前版本暂不可用'],
    ['可播', '核对歌手']
  ]) {
    await input.fill(term)
    await input.press('Enter')
    await w.locator('.search-page').getByText(expected, { exact: false }).first().waitFor()
    assert.equal(await input.inputValue(), term)
    assert.equal(await target.count(), Number(term === '可播'))
    assert.doesNotMatch(await hint.innerText(), /试听|Preview only/)
    if (term === '仅原站') await snap('restricted')
    if (term === '离线') {
      await btn('重试', w.locator('.search-status')).click()
      await w
        .locator('.search-status')
        .getByText(/请求超时/)
        .waitFor()
      assert.equal(await input.inputValue(), term)
    }
  }
  await target.press('Enter')
  await tip.locator('strong').filter({ hasText: '晨光' }).waitFor()
  await btn('收藏这首歌', tip).click()
  await btn('在我的收藏中查看', tip).waitFor()
  assert.equal(await w.locator('footer .heart-button').getAttribute('aria-pressed'), 'true')
  await btn('完成', tip).click()
  await btn('我的收藏').click()
  const tabs = w.locator('.favorite-tabs')
  if (await btn('专辑', tabs).isVisible()) await btn('专辑', tabs).click()
  else {
    await btn('更多分类', tabs).click()
    await w.getByRole('menuitem',{name:/^专辑 · /}).click()
  }
  await btn('本地音乐').click()
  await open()
  await btn('带我看底栏', w.locator('.guide')).click()
  await btn('在我的收藏中查看', tip).click()
  await w.locator('[data-import-list="liked"] [data-track="晨光"]').waitFor()
  await w.waitForFunction(()=>document.activeElement.closest('[data-track]')?.dataset.track==='晨光')
  await btn('本地音乐').click()
  await btn('我的收藏').click()
  await tabs.locator('[aria-label="专辑"][aria-current]').waitFor()
  await btn('歌曲', tabs).click()
  console.log('PASS F08 guide target receives focus without overwriting the previously selected category')
  // Verify that an unsuccessful video probe keeps the previous recording.
  await btn('本地音乐').click()
  await open()
  await btn('从头开始', w.locator('.guide')).click()
  const bad = join(temp, '损坏的视频.webm')
  writeFileSync(bad, 'broken')
  await drop(bad)
  await target.filter({ hasText: '损坏的视频' }).waitFor()
  const original = (await read()).session
  await btn('播放视频', target).click()
  await hint.getByText(/视频不可用/).waitFor()
  assert.equal((await read()).session, original)
  const video = await w.evaluate(async () => {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    const stream = canvas.captureStream(10)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const pieces = []
    recorder.ondataavailable = (e) => pieces.push(e.data)
    const done = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let i = 0; i < 24; i++) {
      context.fillStyle = i % 2 ? '#376799' : '#394574'
      context.fillRect(0, 0, 300, 150)
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach((t) => t.stop())
    return Array.from(new Uint8Array(await new Blob(pieces).arrayBuffer()))
  })
  const movie = join(temp, '示例视频.webm')
  writeFileSync(movie, Buffer.from(video))
  await drop(movie)
  await target.filter({ hasText: '示例视频' }).waitFor()
  await btn('播放视频', target).click()
  await w.locator('.video').waitFor()
  await w.waitForFunction(() =>
    Array.from(document.querySelectorAll('video')).some((v) => v.currentTime > 0)
  )
  const film = await read()
  assert.ok(film.session > original)
  assert.equal(film.startedSession, film.session)
  await w.locator('[data-tip*="关闭视频"]').click()
  await w.locator('.video').waitFor({ state: 'hidden' })
  await esc()
  await w.locator('.qs-target,.qs-hint,.qs-player').first().waitFor({ state: 'detached' })
  console.log('PASS G05 G10 corrupt video leaves session intact, valid video opens and really advances')
  for (let i = 0; i < 3; i++) {
    await open()
    await esc()
    await w.locator('.guide').waitFor({ state: 'detached' })
  }
  assert.equal(await w.locator('.qs-target,.qs-hint,.qs-player').count(), 0)
  // Finish a picker after dismissal. The confirmed import should survive,
  // without navigating back to the list or stealing the current focus.
  const late = join(temp, '迟到的选择.wav')
  writeFileSync(late, data)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = () =>
      new Promise((resolve) => {
        globalThis.finishGuidePick = () => resolve({ canceled: false, filePaths: [path] })
      })
  }, late)
  await open()
  const modal = w.locator('.guide .qs-start')
  await btn('从头开始', modal).click()
  await btn('选择文件', modal).focus()
  await w.keyboard.press('Tab')
  assert.ok(await btn('添加文件夹', modal).evaluate((el) => el === document.activeElement))
  await w.keyboard.press('Shift+Tab')
  await w.keyboard.press('Enter')
  await modal.getByText(/正在选择或读取音乐/).waitFor()
  await esc()
  await modal.waitFor({ state: 'detached' })
  await btn('我的收藏').click()
  await filter.focus()
  await w.evaluate(() => {
    const stop = window.light.onState((state) => {
      if (!Object.values(state.tracks).some((t) => t.title === '迟到的选择')) return
      stop()
      document.body.dataset.testImported = 'true'
    })
  })
  await app.evaluate(() => {
    globalThis.finishGuidePick()
    delete globalThis.finishGuidePick
  })
  await w.locator('body[data-test-imported]').waitFor()
  assert.ok(
    await filter.evaluate(
      (el) => el === document.activeElement && !!el.closest('[data-import-list="liked"]')
    )
  )
  await btn('本地音乐').click()
  await w.locator('[data-track="迟到的选择"]').waitFor()
  assert.equal(await w.locator('.qs-hint,.qs-player,.guide').count(), 0)
  assert.deepEqual(errors, [])
  console.log('PASS G12 keyboard activation and late import preserves navigation, focus and dismissal')
  await app.close()
  app = await launch()
  const fresh = await app.firstWindow()
  await fresh.locator('main .library').waitFor()
  assert.equal((await fresh.evaluate(() => window.light.initial())).prefs.wallSuite,'poster')
  assert.equal(await fresh.locator('.qs-inline,.qs-hint,.qs-player,.guide').count(), 0)
  assert.ok(
    (await fresh.evaluate(() => window.light.initial())).lists.find((l) => l.id === 'liked').ids.length
  )
  console.log(
    'PASS G08 G11 G12 offline catalogue cases, real playback of local recording, favorite, repeated Esc and restart'
  )
  // Only the final fault scenarios intercept commands. Start a real song
  // first, then reject one save and leave the next playback unacknowledged.
  fresh.setDefaultTimeout(7000)
  await btn('主菜单', fresh).click()
  await fresh.locator('.popup-menu').getByText('首次使用指南').click()
  await btn('打开本地音乐', fresh.locator('.guide')).click()
  await fresh.locator('[data-track="晚霞"] .number').first().click()
  const controls = fresh.locator('.qs-player')
  await controls.waitFor()
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('command')
    const counts = { like: 0, play: 0 }
    ipcMain.handle('command', (_, cmd) => {
      if (cmd.type === 'like') {
        counts.like++
        throw Error('fixture rejection')
      }
      if (cmd.type === 'play') counts.play++
      if (cmd.type === 'testCounts') return counts
      return ''
    })
  })
  await btn('收藏这首歌', controls).click()
  await controls.getByText(/暂时没能确认收藏结果/).waitFor()
  assert.equal(await btn('收藏这首歌', controls).count(), 0)
  await fresh.locator('[data-track="晨光"] .number').first().click()
  await fresh
    .locator('.qs-hint')
    .getByText(/仍在准备/)
    .waitFor()
  await fresh.locator('[data-track="晨光"] .number').first().click()
  assert.deepEqual(await fresh.evaluate(() => window.light.send({ type: 'testCounts' })), {
    like: 1,
    play: 1
  })
  await btn('换一首', fresh.locator('.qs-hint')).click()
  await fresh
    .locator('.qs-hint')
    .getByText(/选一首歌播放/)
    .waitFor()
  console.log('PASS G07 G11 delayed playback, no duplicate requests and failed favorite recovery')
} finally {
  await app.close().catch(() => {})
  rmSync(temp, { recursive: true, force: true, maxRetries: 4 })
}
