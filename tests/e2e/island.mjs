import { checkSurface } from './dialog-surfaces.mjs'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

const action = (page, name) => page.locator('[data-action="' + name + '"]')
async function testWindowsPlayer(card, strip, read, snap, smtc) {
  const script = readFileSync(new URL('./island-player.ps1', import.meta.url), 'utf8')
  const player = spawn('powershell.exe', ['-Mta', '-NoProfile', '-NonInteractive', '-Command', script], {
    env: { ...process.env, LIGHTMUSIC_TEST_SMTC: smtc },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const messages = createInterface({ input: player.stdout })
  const button = () => once(messages, 'line', { signal: AbortSignal.timeout(7000) }).then(([name]) => name)
  try {
    assert.equal(await button(), 'Ready')
    const original = await read()
    await action(card, 'source').click()
    await card.locator('[data-player="0"]').click()
    await card.locator('.island-cover strong', { hasText: '晚风来信' }).waitFor()
    await strip.getByText('星光沿着指尖流动', { exact: true }).waitFor()
    await card.waitForFunction(
      () =>
        document.querySelector('.island-cover img').src.startsWith('data:image/') &&
        document.querySelector('.island-cover img').naturalWidth > 0
    )
    assert.equal(await action(card, 'like').count(), 0)
    assert.equal(await action(card, 'mute').count(), 0)
    assert.equal(await card.getByRole('slider', { name: '播放进度' }).isDisabled(), true)
    await action(card, 'source').click()
    assert.equal(await action(card, 'online').getAttribute('aria-pressed'), 'false')
    await snap('island-sources', card)
    await action(card, 'online').click()
    await card.locator('[data-action="online"][aria-pressed=true]').waitFor()
    await action(card, 'online').click()
    await card.locator('[data-action="online"][aria-pressed=false]').waitFor()
    const fixture = card.locator('[data-player]:not([data-player="-1"]):not([data-player="0"])')
    assert.equal(await fixture.count(), 1)
    const name = (await fixture.innerText()).trim()
    assert.ok(name)
    assert.equal(await action(card, 'source').getAttribute('aria-label'), '选择播放器 · ' + name)
    await card.getByRole('button', { name, exact: true }).click()
    await card.getByText('固定', { exact: true }).waitFor()
    await strip.getByText('星光沿着指尖流动', { exact: true }).waitFor()
    await card.waitForFunction(() =>
      document.querySelector('.island-cover img').src.startsWith('data:image/')
    )
    await card.evaluate((token) => window.light.act('next', token), original.session)
    const expectSong = async (title, line, seconds, image) => {
      await card.locator('.island-cover strong', { hasText: title }).waitFor()
      await strip.getByText(line, { exact: true }).waitFor()
      await card.waitForFunction(
        (t) => Number(document.querySelector('input[aria-label="播放进度"]').value) === t,
        seconds
      )
      const src =
        'data:image/jpeg;base64,' + readFileSync(join('resources/theme/images', image)).toString('base64')
      for (const page of [strip, card]) {
        await page.waitForFunction((url) => {
          const art = document.querySelector('.island-cover img, .island-disc img')
          return art.naturalWidth > 0 && art.src === url
        }, src)
      }
    }
    await expectSong('晚风来信', '星光沿着指尖流动', 14, 'abstractLandscape.jpg')
    // 单独换图无需更换标题，也不应重启时钟。
    player.stdin.write('art\n')
    await expectSong('晚风来信', '星光沿着指尖流动', 14, 'autumn.jpg')
    player.stdin.write('first\n')
    await expectSong('晚风来信', '星光沿着指尖流动', 14, 'abstractLandscape.jpg')
    for (const [surface, name, expected] of [
      [strip, 'toggle', 'Play'],
      [strip, 'next', 'Next'],
      [card, 'previous', 'Previous']
    ]) {
      console.log('Checking SMTC', expected)
      const [pressed] = await Promise.all([button(), action(surface, name).click()])
      assert.equal(pressed, expected)
      if (pressed === 'Next') {
        player.stdin.write('second\n')
        await card.locator('.island-cover strong', { hasText: '云上车站' }).waitFor()
        assert.equal(await card.getByRole('slider', { name: '播放进度' }).inputValue(), '0')
        assert.equal(
          await card.locator('.island-cover img').evaluate((img) => img.src.startsWith('data:image/jpeg')),
          false
        )
        player.stdin.write('timeline\n')
        await strip.getByText('路灯照亮云层', { exact: true }).waitFor()
        // 时间线更新仍携带旧缩略图。第二次轮询后检查两个窗口，再提供真实替换图。
        const oldArt = 'data:image/jpeg;base64,' +
          readFileSync(join('resources/theme/images', 'abstractLandscape.jpg')).toString('base64')
        for (const page of [strip, card]) {
          const art = page.locator('.island-cover img, .island-disc img')
          assert.equal(await art.evaluate((img, old) => img.src === old, oldArt), false,
            'old artwork reappeared after the new timeline')
        }
        player.stdin.write('art\n')
        await expectSong('云上车站', '路灯照亮云层', 4, 'autumn.jpg')
      }
      if (pressed === 'Previous') {
        player.stdin.write('first\n')
        await expectSong('晚风来信', '星光沿着指尖流动', 14, 'abstractLandscape.jpg')
      }
    }
    player.stdin.write('enable-seek\n')
    await card.locator('input[aria-label="播放进度"]:enabled').waitFor()
    const [position] = await Promise.all([
      button(),
      card.getByRole('button', { name: '我们在此刻相遇' }).click()
    ])
    assert.equal(position, '00:00:18')
    player.stdin.write('advance\n')
    await card.getByText('Here we meet').waitFor()
    await strip.getByText('我们在此刻相遇', { exact: true }).waitFor()
    player.stdin.write('playing\n')
    await card.getByRole('button', { name: '暂停', exact: true }).waitFor()
    const [paused] = await Promise.all([button(), action(card, 'toggle').click()])
    assert.equal(paused, 'Pause')
    await strip.getByText('顺着微光一直向前', { exact: true }).waitFor()
    player.stdin.write('paused\n')
    await card.getByRole('button', { name: '播放', exact: true }).waitFor()
    const positionBar = card.getByRole('slider', { name: '播放进度' })
    assert.equal(await positionBar.inputValue(), '23')
    await card.waitForTimeout(1050)
    assert.equal(await positionBar.inputValue(), '23')
    // 这次让相邻歌曲共用专辑图片。确认新时间线后图片应可用。
    player.stdin.write('second\n')
    await card.locator('.island-cover strong', { hasText: '云上车站' }).waitFor()
    player.stdin.write('timeline\n')
    await expectSong('云上车站', '路灯照亮云层', 4, 'abstractLandscape.jpg')
    player.stdin.write('switch\n')
    await card.locator('.island-cover strong', { hasText: '新曲目' }).waitFor()
    await card.getByText(/暂无同步歌词/).waitFor()
    await card.waitForFunction(
      () => !document.querySelector('.island-cover img').src.startsWith('data:image/jpeg')
    )
    for (const kind of ['pot', 'wmp', 'truncated']) {
      player.stdin.write(kind + '\n')
      if (kind === 'truncated')
        await card.locator('.island-cover strong', { hasText: '不完整的封面' }).waitFor()
      for (const page of [strip, card]) {
        await page.waitForFunction((kind) => {
          const img = document.querySelector('.island-cover img, .island-disc img')
          if (!img.complete || !img.naturalWidth) return false
          if (kind === 'truncated') return !/^data:image\/(png|bmp)/.test(img.src)
          if (!img.src.startsWith('data:image/png') || img.naturalWidth !== 512 || img.naturalHeight !== 512)
            return false
          const paint = document.createElement('canvas').getContext('2d')
          paint.drawImage(img, 0, kind === 'pot' ? -511 : 0)
          return paint.getImageData(0, 0, 1, 1).data[2] > 200
        }, kind)
      }
      assert.equal(await positionBar.inputValue(), kind === 'truncated' ? '2' : '1')
    }
    player.stdin.end()
    await card.getByText('等待播放器开启系统媒体控制').waitFor()
    assert.equal(await action(strip, 'toggle').isDisabled(), true)
    await action(card, 'source').click()
    await card.locator('[data-player="-1"]').click()
    await card.getByText('Here we meet').waitFor()
    const after = await read()
    assert.equal(after.session, original.session)
    assert.equal(after.playing, false)
    assert.equal(after.time, original.time)
    console.log(
      'PASS Windows SMTC: real silent fixture, artwork, timed lyrics, five media commands, pin and disconnect'
    )
  } finally {
    messages.close()
    if (player.exitCode === null) player.kill()
  }
}
async function openWindow(app, trigger, mode) {
  const created = app.waitForEvent('window')
  await trigger()
  const page = await created
  page.setDefaultTimeout(7000)
  await page.locator('.music-island[data-mode="' + mode + '"]').waitFor()
  return page
}

// 主进程允许在受限工作区放置最小 282 × 176 DIP 的卡片。仅调整测试窗口，
// 不改变系统工作区或应用缩放，保留原来的移动、焦点和全屏时序检查。
async function checkShortCard(app, card, sizes) {
  const panel = await app.browserWindow(card)
  const saved = await panel.evaluate(w => w.getContentSize())
  const resize = async size => {
    await panel.evaluate((w, size) => w.setContentSize(...size), size)
    await card.waitForFunction(([w, h]) => Math.abs(innerWidth - w) <= 2 && Math.abs(innerHeight - h) <= 2, size)
  }
  try {
    for (const size of sizes) {
      await resize(size)
      const failures = await card.evaluate(() => {
        const errors = []
        const box = el => el.getBoundingClientRect()
        const q = s => document.querySelector(s)
        const controls = document.querySelectorAll('.island-action, .island-browse, .island-neighbor, .progress input')
        for (const el of controls) {
          if (!el.checkVisibility({ visibilityProperty: true })) continue
          const r = box(el)
          if (!el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)))
            errors.push(el.dataset.action || el.className || el.tagName)
          if (el.matches('.island-neighbor') && el.scrollHeight > el.clientHeight + 1)
            errors.push('clipped lyric')
        }
        if (box(q('.seek-rail')).width < 90) errors.push('short seek rail')
        if (q('[data-mode="portrait"]') && innerHeight > 280) {
          const text = box(q('.island-cover strong'))
          const art = box(q('.island-cover img'))
          if (!text.height || text.top < art.top - 1 || text.left < art.right - 1)
            errors.push('portrait title')
        }
        return errors
      })
      assert.deepEqual(failures, [], 'Music Island ' + size.join('×'))
    }
  } finally {
    await resize(saved)
  }
}

export async function testEmptyIsland({ app, w, click, read }) {
  await click('主菜单')
  const entry = w.getByRole('menuitemcheckbox', { name: '音乐岛' })
  const strip = await openWindow(app, () => entry.click(), 'strip')
  assert.equal(await entry.getAttribute('aria-checked'), 'true')
  await w.keyboard.press('Escape')
  assert.equal(await action(strip, 'toggle').isDisabled(), true)
  assert.deepEqual(await strip.evaluate(() => Object.keys(window.light).sort()), ['act', 'watch'])
  const card = await openWindow(app, () => action(strip, 'expand').click(), 'wide')
  await card.getByRole('button', { name: '去主窗口选歌' }).waitFor()
  await checkShortCard(app, card, [[282, 176]])
  if (process.platform === 'win32') {
    const source = action(card, 'source')
    await card.emulateMedia({ reducedMotion: 'no-preference' })
    await source.click()
    await card.getByRole('dialog', { name: '选择播放器' }).getByText('Windows · 自动跟随').waitFor()
    const animation = () => card.locator('.island-picker[open]').evaluate((el) => getComputedStyle(el).animationName)
    assert.equal(await animation(), 'shade-in')
    await checkSurface(card, '.island-picker[open]')
    const overlays = (reduceOverlays) => w.evaluate(
      (reduceOverlays) => window.light.send({ type: 'settings', patch: { reduceOverlays } }),
      reduceOverlays
    )
    await overlays(true)
    await card.locator('.music-island.still-overlays').waitFor()
    assert.equal(await animation(), 'none')
    await card.keyboard.press('Escape')
    await card.locator('[data-action="source"]:focus').waitFor()
    await overlays(false)
  }
  await card.waitForFunction(() => document.querySelector('.island-cover img').naturalWidth > 0)
  assert.equal(await action(card, 'like').isDisabled(), true)
  await action(card, 'close').click()
  await w.waitForFunction(async () => !(await window.light.initial()).island)
  assert.equal((await read()).mini, false)
}

export async function testIsland({ app, w, click, send, read, snap, errors, smtc }) {
  const set = (patch) => send({ type: 'settings', patch })
  await set({ translation: true, wordByWord: true, reduce: true, mode: 103, volume: 0.5 })
  await click('设置')
  const search = w.locator('.pref-search input')
  await search.fill('音乐岛')
  await search.press('Enter')
  const settingPreview = w.locator('.island-setting-preview')
  await settingPreview.waitFor()
  const lyricOnlySetting = w.locator('[data-pref="islandLyricOnly"] input')
  assert.equal(await settingPreview.locator('.island-setting-strip.only').count(), 0)
  await lyricOnlySetting.check()
  await settingPreview.locator('.island-setting-strip.only').waitFor()
  await w.locator('[data-pref="islandLyricAlign"]').getByRole('button', { name: '右对齐', exact: true }).click()
  await w.locator('[data-pref="islandLyricBackground"] input').uncheck()
  await w.locator('[data-pref="islandLyricSize"] input[type="range"]').press('End')
  await settingPreview.locator('.island-setting-strip.only.no-background[data-align="right"][data-lyric-size="22"]').waitFor()
  assert.equal(await settingPreview.locator('.island-setting-lyric').evaluate((e) => getComputedStyle(e).textAlign), 'right')
  assert.equal(await settingPreview.locator('.island-setting-lyric').evaluate((e) => getComputedStyle(e).fontSize), '22px')
  assert.equal(
    await settingPreview.locator('.island-setting-strip').evaluate((e) => getComputedStyle(e).backgroundColor),
    'rgba(0, 0, 0, 0)'
  )
  await lyricOnlySetting.uncheck()
  await settingPreview.locator('.island-setting-strip:not(.only)').waitFor()
  const strip = await openWindow(app, () => click('打开音乐岛'), 'strip')
  await w.keyboard.press('Escape')
  strip.on('pageerror', (e) => errors.push(e.message))
  const { session, time } = await read()
  await w.waitForFunction(async (start) => (await window.light.initial()).time > start + 0.1, time)
  await action(strip, 'toggle').locator('[data-icon="pauseSolid"]').waitFor()
  await action(strip, 'toggle').click()
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  assert.equal((await read()).session, session)
  await send({ type: 'seek', session, time: 18.5 })
  await strip.getByText('我们在此刻相遇', { exact: true }).waitFor()
  const card = await openWindow(app, () => action(strip, 'expand').click(), 'wide')
  card.on('pageerror', (e) => errors.push(e.message))
  await card.getByText('Here we meet').waitFor()
  await action(card, 'toggle').locator('[data-icon="playSolid"]').waitFor()
  await action(card, 'previous').locator('[data-icon="previousSolid"]').waitFor()
  await action(card, 'next').locator('[data-icon="nextSolid"]').waitFor()
  await card.waitForFunction(() => document.querySelector('main').style.getPropertyValue('--art-a'))
  await strip.mouse.move(0, 0)
  await snap('island-strip', strip)
  await snap('island-card', card)
  await checkShortCard(app, card, [[562, 212], [540, 212], [282, 176]])
  if (smtc) await testWindowsPlayer(card, strip, read, snap, smtc)
  await strip.mouse.move(100, 24)
  await strip.mouse.wheel(0, 100)
  await strip.getByRole('status').filter({ hasText: '音量 45%' }).waitFor()
  assert.equal((await read()).prefs.volume, 0.45)
  await strip.getByText('我们在此刻相遇', { exact: true }).waitFor()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().endsWith('#main'))
      .hide()
  })
  await set({ backgroundThrottling: true })
  await send({ type: 'seek', session, time: 17.4 })
  await strip.getByText('星光沿着指尖流动', { exact: true }).waitFor()
  await action(card, 'toggle').click()
  try {
    await strip.getByText('我们在此刻相遇', { exact: true }).waitFor()
  } catch (error) {
    const state = await read()
    console.error('Hidden playback diagnostic', {
      playing: state.playing,
      sameSession: state.session === session,
      time: state.time,
      output: state.prefs.output,
      failed: !!state.error,
      missing: !!state.deviceMissing,
      clock: await w.locator('#audio-system').getAttribute('data-clock')
    })
    throw error
  }
  await card.getByText('Here we meet').waitFor()
  await action(strip, 'toggle').click()
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  assert.equal((await read()).session, session)
  await send({ type: 'main' })
  const check = async (mode) => {
    await card.locator('[data-mode="' + mode + '"]').waitFor()
    const issues = await card.evaluate(() => {
      const el = document.querySelector('.music-island')
      const issues = []
      if (el.scrollWidth > innerWidth || el.scrollHeight > innerHeight)
        issues.push([el.scrollWidth, el.scrollHeight, innerWidth, innerHeight])
      for (const btn of el.querySelectorAll('button')) {
        const b = btn.getBoundingClientRect()
        if (b.x < -1 || b.y < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1)
          issues.push([btn.className, b.toJSON()])
      }
      return issues
    })
    assert.deepEqual(issues, [])
  }
  await check('wide')
  const panel = await app.browserWindow(card)
  const originalBounds = await panel.evaluate((w) => w.getBounds())
  const titleGrip = card.locator('.island-grip')
  const zone = await titleGrip.boundingBox()
  assert.ok(zone.width >= 64 && zone.height >= 28)
  // 暂停命令早于音频图最后一次时钟更新。发送控制手势前先建立静止基准。
  await w.waitForFunction(async () => {
    const before = await window.light.initial()
    if (before.playing) return false
    await new Promise((resolve) => setTimeout(resolve, 100))
    const after = await window.light.initial()
    return !after.playing && before.time === after.time
  })
  const priorTime = (await read()).time
  for (const item of [
    action(card, 'toggle'),
    action(card, 'mute'),
    card.getByRole('button', { name: '顺着微光一直向前' }),
    action(card, 'source')
  ]) {
    if (!(await item.count())) continue
    const rect = await item.boundingBox()
    await card.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
    await card.mouse.down()
    await card.mouse.move(zone.x + 8, zone.y + 10, { steps: 3 })
    await card.mouse.up()
    assert.deepEqual(await panel.evaluate((w) => w.getBounds()), originalBounds)
    assert.equal(await card.locator('[data-moving],dialog[open]').count(), 0)
    const current = await read()
    assert.equal(current.time, priorTime)
    assert.equal(current.playing, false)
    assert.equal(current.session, session)
  }
  console.log('PASS I04 controls retain their gestures')
  const dock = action(card, 'dock')
  if (await dock.isVisible()) {
    const bottom = () => strip.evaluate(() => window.screenY + innerHeight)
    const original = await bottom()
    await dock.click()
    await card.locator('[data-action="dock"][aria-pressed=true]').waitFor()
    const target = await bottom()
    assert.ok(target > original)
    // 工作区重排等程序移动不等于从任务栏拖离。
    await app.evaluate(({ BrowserWindow }) => {
      const strip = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island'))
      const bounds = strip.getBounds()
      strip.setPosition(bounds.x, bounds.y - 96)
    })
    await strip.waitForFunction((value) => window.screenY + innerHeight === value, target)
    assert.equal(await dock.getAttribute('aria-pressed'), 'true')
    await set({ islandLyricOnly: true })
    await strip.locator('main.music-island.island-lyric-only[data-lyric-align="right"][data-lyric-background="off"][data-lyric-size="22"]').waitFor()
    assert.equal(await strip.locator('.island-disc').getAttribute('aria-hidden'), 'true')
    assert.equal(await strip.locator('.island-transport').getAttribute('aria-hidden'), 'true')
    await strip.waitForFunction(() => {
      const disc = document.querySelector('.island-disc')
      const transport = document.querySelector('.island-transport')
      return (
        disc &&
        transport &&
        getComputedStyle(disc).opacity === '0' &&
        getComputedStyle(transport).opacity === '0' &&
        disc.getBoundingClientRect().width < 1 &&
        transport.getBoundingClientRect().width < 1
      )
    })
    assert.equal(await strip.locator('.island-levels, .island-elapsed, .island-volume, .island-move-message').count(), 0)
    assert.equal(await strip.locator('.island-current').count(), 1)
    await strip.getByText('我们在此刻相遇', { exact: true }).waitFor()
    await set({ islandLyricOnly: false })
    await strip.locator('main.music-island:not(.island-lyric-only)').waitFor()
    await strip.locator('.island-disc').waitFor()
    await dock.click()
    await card.locator('[data-action="dock"][aria-pressed=false]').waitFor()
    assert.equal(await bottom(), original)
    console.log('PASS Windows taskbar overlay placement and restore')
  }
  await card.getByRole('button', { name: '顺着微光一直向前' }).click()
  await w.waitForFunction(async () => (await window.light.initial()).time === 22)
  const rail = card.getByRole('slider', { name: '播放进度' })
  await rail.press('ArrowLeft')
  await w.waitForFunction(async () => (await window.light.initial()).time < 22)
  const b = await rail.boundingBox()
  await card.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2)
  await card.mouse.down()
  assert.ok((await read()).time < 22)
  await card.mouse.up()
  await w.waitForFunction(async () => Math.abs((await window.light.initial()).time - 30) < 1)
  assert.deepEqual(await panel.evaluate(w=>w.getBounds()),originalBounds)
  await action(card, 'like').click()
  await card.locator('[data-action="like"][aria-pressed=true]').waitFor()
  await send({ type: 'seek', session, time: 52 })
  await strip.waitForFunction(() => parseFloat(document.querySelector('.desk-text').style.translate) < 0)
  // 音乐岛与桌面歌词窗口独立加载。换行后歌词可能看似短于视口，导致始终未启动时间跟随。
  for (const surface of [strip, card]) {
    await surface.waitForFunction(() => {
      const text = document.querySelector('.island-current .desk-text')
      const box = text?.parentElement
      return box && text.offsetWidth > box.clientWidth && text.getClientRects().length === 1 &&
        parseFloat(text.style.translate) < 0 && getComputedStyle(box).overflowX === 'hidden'
    })
  }
  await send({ type: 'seek', session, time: 9.4 })
  await card.locator('.island-current .word').first().waitFor()
  // 逐个尺寸采样首绘。只等最终定位器会漏掉旧封面被拉伸至全屏的一帧。
  await card.evaluate(() => {
    window.resizeModes = []
    window.watchMode = () => requestAnimationFrame(() => {
      const mode = document.querySelector('.music-island').dataset.mode
      if (window.resizeModes.at(-1) !== mode) window.resizeModes.push(mode)
    })
    window.addEventListener('resize', window.watchMode)
  })
  await action(card, 'portrait').click()
  await card.waitForFunction(() => innerWidth < innerHeight)
  await card.mouse.move(0, 0)
  await check('portrait')
  await snap('island-portrait', card)
  const before = await card.evaluate(() => [innerWidth, innerHeight])
  await action(card, 'focus').locator('[data-icon=focusIsland]').waitFor()
  await action(card, 'focus').click()
  await card.locator('[data-mode="focus"]').waitFor()
  await action(card, 'focus').locator('[data-icon=leaveIslandFocus]').waitFor()
  // 分数缩放时 Windows 将外边缘取整到设备整像素。核对精确原生矩形和能覆盖这些像素的客户区尺寸。
  const full = await app.evaluate(({ BrowserWindow, screen }) => {
    const card = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().endsWith('#island-card'))
    const bounds = card.getBounds()
    const display = screen.getDisplayMatching(bounds).bounds
    const expected =
      process.platform === 'win32'
        ? screen.screenToDipRect(card, screen.dipToScreenRect(card, display))
        : display
    return { bounds, expected }
  })
  assert.deepEqual(full.bounds, full.expected)
  await card.waitForFunction(
    ({ width, height }) =>
      innerWidth === width &&
      innerHeight === height &&
      innerWidth >= screen.width &&
      innerHeight >= screen.height,
    full.expected
  )
  await card.mouse.move(0, 0)
  await card.locator('[data-mode="focus"][data-idle]').waitFor()
  await snap('island-focus', card)
  await card.keyboard.press('Escape')
  await card.locator('[data-mode="portrait"]').waitFor()
  await card.waitForFunction(([x, y]) => innerWidth === x && innerHeight === y, before)
  await card.locator('[data-mode="portrait"] [data-action="focus"]:focus').waitFor()
  const modes = await card.evaluate(async () => {
    await new Promise((done) => requestAnimationFrame(done))
    window.removeEventListener('resize', window.watchMode)
    return window.resizeModes
  })
  assert.deepEqual(modes, ['portrait', 'focus', 'portrait'])
  await checkShortCard(app, card, [[332, 300], [282, 176]])
  await set({ language: 'en', reduce: false, theme: 'day' })
  if (process.platform === 'win32') {
    await card.getByRole('button', { name: 'Choose player · LightMusic' }).click()
    await card.getByRole('dialog').getByText('Windows · Auto').waitFor()
    await card.locator('[data-player="-1"]').click()
    await card.locator('[data-action="source"]:focus').waitFor()
  }
  await card.getByRole('button', { name: 'Landscape card' }).click()
  await card.waitForFunction(() => innerWidth > innerHeight)
  await check('wide')
  const start = await panel.evaluate((w) => w.getBounds())
  const motion = (kind, detail) =>
    card.evaluate((c) => window.light.act('position', c), { kind, id: 1253, ...detail })
  await motion('start', { x: start.x + 180, y: start.y + 20, touch: false })
  await motion('drag', { x: start.x + 235, y: start.y + 20, alt: true })
  await card.locator('[data-moving]').waitFor()
  await action(strip, 'next').click()
  await card
    .locator('.island-cover strong')
    .filter({ hasText: /^秋日回声$/ })
    .waitFor()
  await card.locator('[data-moving]').waitFor()
  await motion('cancel', {})
  await card.locator('main:not([data-moving])').waitFor()
  assert.deepEqual(await panel.evaluate((w) => w.getBounds()), start)
  console.log('PASS I05 track change during move and rollback')
  assert.notEqual((await read()).session, session)
  // 本地无时间歌词也可阅读。换行应保留阅读器键盘焦点，不影响播放时钟。
  const reader = card.locator('.island-current[aria-label^="Unsynced lyrics"]')
  await reader.waitFor()
  assert.equal(await reader.innerText(), '没有同步时间的歌词')
  await reader.focus()
  for (const flags of [{ isComposing: true }, { keyCode: 229 }]) {
    assert.ok(
      await reader.evaluate(
        (el, flags) =>
          el.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'ArrowDown',
              ...flags,
              bubbles: true,
              cancelable: true
            })
          ),
        flags
      ),
      'IME arrows should not navigate untimed lyrics'
    )
    assert.equal(await reader.innerText(), '没有同步时间的歌词')
  }
  await card.keyboard.press('ArrowDown')
  assert.equal(await reader.innerText(), '手动阅读下一句')
  assert.ok(await reader.evaluate((el) => el.matches(':focus-visible')))
  await card.keyboard.press('ArrowDown')
  const text = reader.locator('.desk-text')
  const beforePage = await text.boundingBox()
  await card.keyboard.press('ArrowDown')
  assert.equal(await reader.innerText(), '长行滚动阅读'.repeat(12))
  assert.ok((await text.boundingBox()).x < beforePage.x - 1)
  await card.keyboard.press('ArrowUp')
  await card.keyboard.press('ArrowUp')
  assert.equal(await reader.innerText(), '手动阅读下一句')
  await card.keyboard.press('ArrowUp')
  assert.equal(await reader.innerText(), '没有同步时间的歌词')
  await card.evaluate((token) => window.light.act('seek', token, 45), session)
  await card.evaluate((token) => window.light.act('seek', token, -1), (await read()).session)
  await action(card, 'toggle').click()
  await w.waitForFunction(async () => !(await window.light.initial()).playing)
  assert.ok((await read()).time < 20)
  await send({ type: 'islandPosition', action: 'lock' })
  await strip.locator('main[data-locked]').waitFor()
  await action(card, 'next').click()
  await card.locator('.island-cover strong').filter({ hasText: '长标题测试' }).waitFor()
  assert.deepEqual(await panel.evaluate((win) => win.getBounds()), start)
  assert.equal((await read()).islandPosition.locked, true)
  await send({ type: 'islandPosition', action: 'unlock' })
  console.log('PASS I11 track navigation while locked')
  await card.getByText(/No synced lyrics/).waitFor()
  assert.equal(
    await card.locator('.island-current').innerText(),
    await card.locator('.island-cover strong').innerText()
  )
  await card.waitForFunction(() => document.querySelector('.island-cover img').naturalWidth > 0)
  await check('wide')
  // 按键会销毁当前窗口，在接收焦点的窗口释放。
  await Promise.all([card.waitForEvent('close'), card.keyboard.down('Escape')])
  await strip.keyboard.up('Escape')
  await strip.locator('[data-action="expand"][aria-expanded=false]:focus').waitFor()
  assert.ok((await read()).time < 20)
  await Promise.all([strip.waitForEvent('close'), strip.keyboard.down('Escape')])
  await w.keyboard.up('Escape')
  await w.waitForFunction(async () => !(await window.light.initial()).island)
  assert.equal((await read()).playing, true)
  console.log(
    'PASS Music Island: controls, synced lyrics, layout, focus, keyboard, session guard and teardown'
  )
}
