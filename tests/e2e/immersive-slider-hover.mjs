import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'
using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-player-focus-'))
const ids = ['a'.repeat(64), 'b'.repeat(64)]
const data = {}
for (const [i, id] of ids.entries()) {
  const filename = id + '.wav'
  const path = join(profile.path, filename)
  writeFileSync(path, guideWave(60).fill(0, 44))
  writeFileSync(
    join(profile.path, id + '.lrc'),
    '[00:00.00]First line\n[00:10.00]Second line\n[00:20.00]Third line\n[00:30.00]Fourth line\n[00:40.00]Fifth line\n[00:50.00]Sixth line'
  )
  data[id] = { id, path, filename, title: 'Sample ' + i, format: 'WAV', duration: 60, qualityChecked: true }
}
const layout = 'quality,speed,volume,float,lyrics,covers,queue'
writeFileSync(
  join(profile.path, 'library.json'),
  JSON.stringify({
    version: 1,
    data,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
    queue: ids.map((id) => ({ id, key: id })),
    current: ids[0],
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      autoResume: false,
      hotSearch: false,
      output: 'browser',
      style: 'normal',
      followOS: false,
      followSystemMotion: false,
      mode: 101,
      mute: true,
      language: 'zh',
      languageSystem: false,
      barLayout: layout,
      foliaAutoHide: false
    }
  })
)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const scale = Number(process.env.LIGHTMUSIC_TEST_SCALE || 1)
const app = await electron.launch({ args: [resolve('.'), '--mute-audio', '--force-device-scale-factor=' + scale], env })
const w = await app.firstWindow()
w.setDefaultTimeout(10000)
const errors = []
w.on('pageerror', (e) => errors.push(e.message))
const send = (cmd) => w.evaluate((c) => window.light.send(c), cmd)
const set = (patch) => send({ type: 'settings', patch })

async function blurAndRestore(page) {
  // Exercise activation in the isolated WebView without focusing an OS window.
  const win = await app.browserWindow(page)
  const session = await page.context().newCDPSession(page)
  try {
    await page.evaluate(() => {
      window.focusLog = []
      for (const type of ['blur', 'focus'])
        window.addEventListener(type, (e) => window.focusLog.push(type + ':' + e.isTrusted), { once: true })
    })
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: false })
    await win.evaluate((b) => b.blurWebView())
    await page.waitForFunction(() => !document.hasFocus())
    await win.evaluate((b) => b.focusOnWebView())
    await session.send('Emulation.setFocusEmulationEnabled', { enabled: true })
    await page.waitForFunction(() => document.hasFocus())
    const events = await page.evaluate(() => window.focusLog)
    console.log('Focus events', events)
    assert.deepEqual(events, ['blur:true', 'focus:true'])
  } finally {
    await session.detach()
  }
}

try {
  await w.locator('main').waitFor()
  await send({ type: 'play', ids, index: 0 })
  await w.waitForFunction(async () => {
    const s = await window.light.initial()
    return s.playing && s.lines.length >= 2
  })
  await send({ type: 'toggle' })
  await w.waitForFunction(async () => !(await window.light.initial()).playing)

  const win = await app.browserWindow(w)
  await win.evaluate((b, small) => b.setContentSize(...(small ? [840, 620] : [1280, 800])), scale >= 1.5)
  console.log('SIZE', await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio]))
  await set({ immersiveCover: true })
  await w.getByRole('button', { name: '打开播放页', exact: true }).first().click()
  await w.locator('main[data-immersive] footer.sidecontrols').waitFor()
  const cdp = await w.context().newCDPSession(w)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  async function opacity() {
    const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true })
    const { nodeId } = await cdp.send('DOM.querySelector', {
      nodeId: root.nodeId,
      selector: 'footer .seek-rail input'
    })
    const { node } = await cdp.send('DOM.describeNode', { nodeId, depth: -1, pierce: true })
    // Read Chromium's actual UA shadow thumb. getComputedStyle(input, pseudo) returns the host style.
    const findThumb = (n) =>
      n.attributes?.includes('thumb') ? n : n.children?.map(findThumb).find(Boolean)
    const thumb = findThumb(node.shadowRoots[0])
    const { computedStyle } = await cdp.send('CSS.getComputedStyleForNode', { nodeId: thumb.nodeId })
    return computedStyle.find((prop) => prop.name === 'opacity').value
  }
  for (const part of ['.seek-rail', '.volume']) {
    const item = w.locator('footer ' + part + ' input[type=range]').first()
    async function read(stage) {
      await w.waitForTimeout(310)
      const state = await item.evaluate((el) => [
        el.matches(':focus-visible'),
        el.matches(':hover'),
        document.activeElement === el,
        document.documentElement.hasAttribute('data-list-keys'),
        el.value
      ])
      const display =
        part === '.seek-rail'
          ? await opacity()
          : await item.evaluate((el) =>
              el.nextElementSibling.checkVisibility({ opacityProperty: true, visibilityProperty: true })
            )
      const keyboard = stage === 'keyboard' || stage === 'resume'
      assert.deepEqual(state.slice(0, 4), [true, false, true, keyboard])
      console.log(part, stage, JSON.stringify(state), display)
      assert.equal(display, part === '.seek-rail' ? String(Number(keyboard)) : keyboard)
      return Number(state[4])
    }
    await w.mouse.move(10, 80)
    await item.press('Tab')
    await w.keyboard.press('Shift+Tab')
    await w.keyboard.press('ArrowRight')
    const adjusted = await read('keyboard')
    await item.hover()
    await w.mouse.move(36, 80)
    await read('pointer')
    await blurAndRestore(w)
    await read('restore')
    await w.keyboard.press('ArrowLeft')
    assert.ok((await read('resume')) < adjusted)
  }
  assert.deepEqual(errors, [])
} finally {
  await app.close()
}
