import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { guideWave } from '../helpers/guide-wave.mjs'

const taskbar = process.argv.includes('--taskbar')
const manual = process.argv.includes('--manual')
const focusOnly = process.argv.includes('--focus-only')
const zoom = [200, 175, 150, 125].find((value) => process.argv.includes('--' + value))
const systemDpi = taskbar && process.argv.includes('--system-dpi')
assert.ok(!systemDpi || !zoom, '系统缩放实测不能同时指定模拟缩放')
const scale = (zoom ?? 100) / 100
const profile = mkdtempSync(join(tmpdir(), 'lm-button-feedback-'))
const env = {
  ...process.env,
  LIGHTMUSIC_PROFILE: profile,
  LIGHTMUSIC_TEST_WINDOWS: taskbar ? 'visible' : 'hidden'
}
delete env.ELECTRON_RUN_AS_NODE
let app, testError
try {
  const ids = ['A', 'B', 'C']
  const duration = manual ? 190 : 40
  const wave = guideWave(duration)
  const tracks = ids.map((id) => {
    const path = join(profile, id + '.wav')
    writeFileSync(path, wave)
    return [
      id,
      {
        id,
        path,
        title: '轻音 · 测试曲目 ' + id,
        artist: 'LightMusic',
        duration,
        format: 'WAV'
      }
    ]
  })
  writeFileSync(
    join(profile, 'library.json'),
    JSON.stringify({
      version: 1,
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
      ],
      data: Object.fromEntries(tracks),
      current: 'B',
      queue: ids.map((id) => ({ id, key: id })),
      prefs: {
        language: 'zh',
        mode: 102,
        reduce: false,
        followOS: false,
        powerSave: false,
        autoResume: false,
        onlineLyrics: false,
        hotSearch: false,
        autoCheckUpdates: false,
        suggest: false,
        minimizeToTray: false,
        barStyle: 'frosted'
      }
    })
  )
  app = await electron.launch({
    env,
    args: [
      resolve('.'),
      '--mute-audio',
      '--disable-audio-output',
      ...(systemDpi ? [] : ['--force-device-scale-factor=' + scale])
    ]
  })
  const w = await app.firstWindow()
  const errors = []
  w.on('pageerror', (err) => errors.push(err.message))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  w.setDefaultTimeout(8000)
  await w.waitForSelector('main:not(.reduce)')
  const win = await app.browserWindow(w)
  const send = (command) => w.evaluate((c) => window.light.send(c), command)
  const settings = (patch) => send({ type: 'settings', patch })
  const frame = () =>
    w.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())))
    )
  if (taskbar) {
    const { checkTaskbar } = await import('./taskbar-playback.mjs')
    await checkTaskbar({ app, w, win, send, settings, manual, focusOnly, systemDpi })
  } else {
    await checkButtons()
  }
  assert.deepEqual(errors, [])

  async function checkButtons() {
    await win.evaluate((win) => win.setContentSize(1120, 760))
    await w.locator('.track.item').first().waitFor()
    const bar = w.locator('.playback-bar')
    const play = bar.locator('.center .play')
    const next = bar.locator('.center .play + button.btn')
    const before = bar.locator('.center .btn:has(+ .play)')
    const problems = new Set()
    const check = (ok, why) => {
      if (!ok) problems.add(why)
    }
    const center = async (el) => {
      const { x, y, width, height } = await el.boundingBox()
      return [x + width / 2, y + height / 2]
    }
    const away = () => w.mouse.move(4, 4)
    const face = (el) =>
      el.evaluate((b) => {
        const css = getComputedStyle(b)
        const { width, height } = b.getBoundingClientRect()
        return [css.backgroundColor, css.boxShadow, width, height]
      })
    async function sweep(name, buttons) {
      await away()
      await frame()
      const points = await Promise.all(buttons.map(center))
      const cold = await Promise.all(buttons.map(face))
      for (const i of [0, 1, 2, 1, 0, 2, 0]) {
        await w.mouse.move(...points[i])
        const faces = await Promise.all(buttons.map(face))
        for (let j = 0; j < buttons.length; j++) {
          if (i !== j)
            check(JSON.stringify(faces[j]) === JSON.stringify(cold[j]), name + ' trailing background')
          check(faces[j][2] === cold[j][2] && faces[j][3] === cold[j][3], name + ' hit box moved')
        }
      }
      await away()
    }
    const header = w.locator('main > header .btn:enabled')
    const tools = w.locator('.local-music .toolbar:not([inert]) button:visible:enabled:not(.primary)')
    await sweep(
      'header',
      [0, 1, 2].map((i) => header.nth(i))
    )
    await sweep(
      'toolbar',
      [0, 1, 2].map((i) => tools.nth(i))
    )
    const mute = bar.locator('.volume button[aria-pressed]')
    const normal = await face(mute)
    await mute.hover()
    check((await face(mute))[0] !== normal[0], 'missing mute hover')
    await mute.focus()
    await w.keyboard.press('Tab')
    await frame()
    check((await face(mute))[0] === normal[0], 'stale hover while tabbing')
    await w.keyboard.press('Shift+Tab')
    check(await mute.evaluate((b) => b.matches(':focus-visible')), 'missing keyboard focus')
    await w.keyboard.press('Space')
    await bar.locator('.volume button[aria-pressed="true"]').waitFor()
    const selected = await face(mute)
    check(selected[0] !== normal[0], 'missing selected fill')
    await away()
    await frame()
    check((await face(mute))[0] === selected[0], 'selection lost on pointer exit')
    await w.keyboard.press('Enter')
    await bar.locator('.volume button[aria-pressed="false"]').waitFor()
    check((await face(mute))[0] === normal[0], 'stale selection after Enter')
    for (const style of ['frosted', 'aurora', 'solid']) {
      await settings({ barStyle: style })
      await sweep(style, [before, play, next])
      const box = await play.boundingBox()
      await play.hover()
      await w.mouse.down()
      await frame()
      check(JSON.stringify(await play.boundingBox()) === JSON.stringify(box), 'press moved play')
      await away()
      await w.mouse.up()
    }
    await settings({ barStyle: 'liquid' })
    await bar.locator('[data-lens] #bar-button').waitFor({ state: 'attached' })
    const layer = bar.locator('.bar-buttons')
    const lens = layer.locator('i').first()
    const atRest = () =>
      w.waitForFunction(() => {
        const layer = document.querySelector('.bar-buttons')
        return (
          !layer.hidden &&
          layer.style.getPropertyValue('--bloom') === '1' &&
          layer.querySelector('i+i').hidden
        )
      })
    await play.hover()
    await atRest()
    await w.mouse.down()
    await w.waitForFunction(
      () => document.querySelector('.bar-buttons').style.getPropertyValue('--force') === '1'
    )
    await w.mouse.move(...(await center(next)))
    await frame()
    check(
      await layer.evaluate((el) => Number(el.style.getPropertyValue('--force')) === 0),
      'press transferred to sibling'
    )
    await w.mouse.up()
    await atRest()
    await next.focus()
    await w.keyboard.press('Tab')
    await frame()
    check(await layer.isHidden(), 'stale lens after keyboard')
    for (const button of [play, next, play, next, play, before, play]) {
      await w.mouse.move(...(await center(button)))
      await frame()
      const [x, y] = await center(button)
      const [u, v] = await center(lens)
      check(Math.abs(x - u) < 1.6 && Math.abs(y - v) < 1.6, 'lens misaligned')
    }
    await away()
    await layer.waitFor({ state: 'hidden' })
    for (let i = 0; i < 4; i++) {
      await play.click()
      await play.locator('[data-icon="' + (i % 2 ? 'playSolid' : 'pauseSolid') + '"]').waitFor()
    }
    await settings({ reduce: true, language: 'en', theme: 'day', appearanceMode: 'light' })
    await win.evaluate((win) => win.setContentSize(710, 540))
    await w.locator('main.light.reduce').waitFor()
    assert.equal(await layer.count(), 0)
    await sweep('narrow', [before, play, next])
    assert.deepEqual([...problems], [])
    console.log('PASS controls, toolbar, reverse hover, pointer, keyboard and repeated toggle', scale)
  }
} catch (error) {
  testError = error
  throw error
} finally {
  try {
    try {
      await app?.close()
    } finally {
      // Windows 唤醒后部分缓存句柄可能晚于应用退出释放，只重试本轮独立资料的清理。
      rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
    }
  } catch (error) {
    if (testError) throw new AggregateError([testError, error], '按钮验收及退出清理均失败')
    throw error
  }
}
