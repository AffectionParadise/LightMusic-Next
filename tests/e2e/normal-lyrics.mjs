import '../helpers/test-output.mjs'
import { regularDefaults, spaciousDefaults } from '../../src/shared/regularAppearance.ts'
import { _electron as electron } from 'playwright'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'
import { mkdirSync, mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spectrumTrack } from './spectrum-ui.mjs'

const profile = mkdtempDisposableSync(join(tmpdir(), 'lm-regular-'))
const data = join(profile.path, 'profile')
mkdirSync(data)
const env = { ...process.env, LIGHTMUSIC_PROFILE: data, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const prefs = {
  style: 'nebbia', autoCheckUpdates: false, translation: true, romaji: true,
  lyricAlign: 'center', fontSize: 31, follow: 3, lyricReadingFirst: false, lyricHideOriginal: false
}
writeFileSync(join(data, 'library.json'), JSON.stringify({
  version: 1, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }], data: {}, prefs
}))

let app, w
async function launch() {
  app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  await w.locator('main').waitFor()
  await w.keyboard.press('Escape')
}
const click = name => w.getByRole('button', { name, exact: true }).first().click()
const get = () => w.evaluate(async () => (await window.light.initial()).prefs)
const set = patch => w.evaluate(patch => window.light.send({ type: 'settings', patch }), patch)
const frame = () => w.frameLocator('.fx-parameters iframe[data-ready]')
const row = key => frame().locator('.st-row:has([data-regular="' + key + '"])')
const slider = key => row(key).locator('input[type=range]')
const toggle = key => row(key).getByRole('switch')
const waitEditorMotion = () => w.waitForFunction(() => {
  const frame = document.querySelector('.fx-parameters iframe[data-ready]')
  // 等待参数 iframe 入场动画结束，避免焦点恢复流程收回刚打开的精确输入框。
  return !!frame && frame.getAnimations().filter(animation => animation.id === 'pane-change')
    .every(animation => animation.playState === 'finished')
})
const edit = async (key, value) => {
  await waitEditorMotion()
  const current = row(key)
  const readout = current.locator('.exact-readout')
  const input = current.locator('.exact-editor input')
  let last
  for (let attempt = 0; attempt < 3; attempt++) {
    await readout.click()
    try {
      await input.waitFor({ state: 'visible', timeout: 2500 })
      await input.fill(String(value))
      await input.press('Enter')
      await input.waitFor({ state: 'detached' })
      assert.equal(await slider(key).inputValue(), String(value))
      return
    } catch (error) {
      last = error
      if (attempt < 2) await w.waitForTimeout(60)
    }
  }
  throw last
}
async function directControls() {
  const entry = w.getByRole('menuitem', { name: '普通歌词参数', exact: true })
  const editor = w.locator('.fx-workspace[data-mode=normal]')
  const finder = editor.locator('.fx-finder input')
  const close = async () => {
    await editor.locator('.fx-close').click()
    await editor.waitFor({ state: 'detached' })
  }
  await click('歌词选项')
  assert.equal(await entry.locator('small').innerText(), '经典')
  await entry.press('Enter')
  await row('fontSize').waitFor()
  assert.equal(await w.locator('.style-tools').count(), 0)
  const custom = frame().locator('.st-row:has([data-regular-preset]) button').filter({ hasText: '自定义' })
  assert.ok(await custom.isDisabled())
  assert.ok(await custom.evaluate(el => Number(getComputedStyle(el).opacity) < 1))
  await w.keyboard.press('Control+f')
  assert.ok(await finder.evaluate(el => document.activeElement === el))
  await finder.fill('舒展')
  await frame().locator('[data-found] [data-regular-preset]').waitFor()
  await finder.fill('字号')
  await frame().locator('[data-found] [data-regular=fontSize]').waitFor()
  await finder.press('Enter')
  await frame().locator('[data-found] [data-regular=secondary]').waitFor()
  await finder.press('Shift+Enter')
  await frame().locator('[data-found] [data-regular=fontSize]').waitFor()
  await finder.fill('背景行模糊')
  await finder.fill('Highlight feather')
  await frame().locator('[data-found] [data-regular=feather]').waitFor()
  const list = frame().locator('.lm-inspector')
  const toTop = editor.locator('.fx-return')
  await w.waitForTimeout(600)
  assert.ok(await list.evaluate(el => Math.abs(el.getBoundingClientRect().right - innerWidth) < 1 && el.scrollTop > 0))
  await toTop.click()
  await frame().locator('.lm-inspector').evaluate(el => new Promise((resolve, reject) => {
    const until = performance.now() + 2000
    function tick() {
      if (el.scrollTop <= 1) resolve()
      else if (performance.now() > until) reject(Error('Controls did not return to the top'))
      else requestAnimationFrame(tick)
    }
    tick()
  }))
  await finder.fill('no-such-control')
  await editor.getByText('0 / 0').waitFor()
  assert.equal(await frame().locator('[data-found]').count(), 0)
  await click('清除参数搜索')
  await slider('fontSize').focus()
  await w.keyboard.press('Control+f')
  await w.waitForFunction(() => document.activeElement?.closest('.fx-finder'))
  await edit('fontSize', 37)
  await close()
  assert.equal((await get()).fontSize, 36)
  await click('歌词选项')
  await entry.click()
  await edit('fontSize', 37)
  await editor.locator('.fx-actions .primary').click()
  await editor.waitFor({ state: 'detached' })
  assert.equal((await get()).fontSize, 37)
  await set({ fontSize: 36 })
  console.log('PASS direct normal controls, search across folds, keyboard, discard and save')
}

async function miniControls() {
  const created = app.waitForEvent('window', { timeout: 10000 })
  await w.evaluate(() => window.light.send({ type: 'mini' }))
  const mini = await created
  mini.setDefaultTimeout(10000)
  await mini.locator('.mini-strip').waitFor()
  await mini.mouse.move(130, 40)
  await mini.getByRole('button', { name: '更多操作' }).click()
  await mini.getByRole('tab', { name: '歌词' }).click()
  const entry = mini.getByRole('button', { name: '普通歌词参数' })
  await entry.waitFor()
  assert.ok(await mini.locator('.mini-page').evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1))
  await entry.click()
  await row('fontSize').waitFor()
  assert.equal(await slider('fontSize').inputValue(), '36')
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  console.log('PASS mini lyrics opens the same normal controls')
}

async function styles() {
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).waitFor()
  assert.equal(await w.getByRole('menuitem', { name: '普通歌词参数' }).count(), (await get()).style === 'normal' ? 1 : 0)
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  await w.locator('[data-edit=normal]').waitFor()
}
const layout = (align, size, tracks) => w.waitForFunction(({ align, size, tracks }) => {
  const panel = document.querySelector('.fx-screen .words')
  const list = panel?.querySelector('.lyric-scroll')
  const line = list?.querySelector('.line.now .line-body')
  return line && getComputedStyle(list).textAlign === align &&
    getComputedStyle(panel).getPropertyValue('--size') === size + 'px' &&
    [...line.querySelectorAll('[data-track]')].map(x => x.dataset.track).join(' ') === tracks
}, { align, size, tracks })
async function modify() {
  await row('lyricAlign').getByText('靠右', { exact: true }).click()
  await layout('right', 31, 'text roman sub')
  await edit('fontSize', 36)
  await layout('right', 36, 'text roman sub')
  await toggle('lyricReadingFirst').click()
  await layout('right', 36, 'roman text sub')
  await toggle('lyricHideOriginal').click()
  await layout('right', 36, 'roman sub')
  await edit('follow', 1)
}
async function saved(style) {
  const p = await get()
  assert.equal(p.style, style)
  assert.equal(p.lyricAlign, 'right')
  assert.equal(p.fontSize, 36)
  assert.equal(p.lyricReadingFirst, true)
  assert.equal(p.lyricHideOriginal, true)
  assert.equal(p.follow, 1)
  assert.equal(p.foliaProfiles?.normal, undefined)
  assert.ok(p.translation && p.romaji)
}
async function sizes() {
  const shots = process.env.LIGHTMUSIC_SHOTS
  if (shots) mkdirSync(shots, { recursive: true })
  for (const [width, height, zoom] of [[1366, 768, 100], [760, 560, 125], [1920, 1080, 150],
    [1366, 768, 175], [760, 560, 200], [2560, 1440, 200]]) {
    await app.evaluate(({ BrowserWindow }, [width, height]) => {
      BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).setContentSize(width, height)
    }, [width, height])
    await w.waitForTimeout(180)
    // 直接缩放页面以覆盖应用预设之外的尺寸。
    await app.evaluate(({ BrowserWindow }, zoom) => {
      BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).webContents.setZoomFactor(zoom / 100)
    }, zoom)
    await w.waitForTimeout(380)
    const actual = await w.evaluate(() => [innerWidth, innerHeight, devicePixelRatio])
    const dims = { width, height, zoom, actual }
    console.log('layout', JSON.stringify(dims))
    const play = w.locator('.fx-play')
    await play.scrollIntoViewIfNeeded()
    assert.ok(await play.evaluate(el => {
      const b = el.getBoundingClientRect()
      const box = el.closest('.fx-audition').getBoundingClientRect()
      return b.top >= box.top && b.bottom <= box.bottom && box.height >= 90 &&
        document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)?.closest('.fx-play') === el
    }), 'preview control clipped ' + JSON.stringify(dims))
    if (shots)
      writeFileSync(join(shots, width + '-' + zoom + '.png'), Buffer.from(await app.evaluate(
        async ({ BrowserWindow }) => (await BrowserWindow.getAllWindows()
          .find(win => win.webContents.getURL().endsWith('#main')).webContents.capturePage()).toPNG().toString('base64')
      ), 'base64'))
    assert.ok(await w.locator('.fx-toolbar, .fx-actions, .fx-workspace').evaluateAll(elements =>
      elements.length === 3 && elements.every(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1)
    ), JSON.stringify(dims))
    assert.ok(await frame().locator('.lm-inspector').evaluate(el => el.scrollWidth <= el.clientWidth + 1), JSON.stringify(dims))
    assert.ok(await w.locator('.fx-actions').evaluate(el => {
      const buttons = [...el.querySelectorAll('button')]
      return buttons.length === 2 && buttons.every(button => {
        const r = button.getBoundingClientRect()
        return Math.abs(r.top - buttons[0].getBoundingClientRect().top) < 1 &&
          button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
      })
    }), 'save buttons obscured ' + JSON.stringify(dims))
    await slider('follow').focus()
    // focus 已将控件滚入可操作区域，避免高缩放下再次触发未结束的平滑滚动。
    await slider('follow').press('ArrowRight')
    assert.equal(await slider('follow').inputValue(), '2')
    await slider('follow').press('ArrowLeft')
    assert.equal(await slider('follow').inputValue(), '1')
  }
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith('#main')).webContents.setZoomFactor(1)
  })
}

async function player() {
  const wav = join(profile.path, '普通歌词测试.wav')
  const rate = 16000
  const pcm = Buffer.alloc(rate * 2 * 36)
  // 开头保留静音区，后段提供低频脉冲。音乐律动应当只在有信号时推进纹理。
  spectrumTrack(pcm, rate)
  pcm.fill(0, 0, rate * 2 * 6)
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(pcm.length + 36, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(1, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 2, 28)
  header.writeUInt16LE(2, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(pcm.length, 40)
  writeFileSync(wav, Buffer.concat([header, pcm]))
  writeFileSync(wav.replace('.wav', '.lrc'), Array.from({ length: 18 }, (_, i) =>
    '[00:' + String(i * 2).padStart(2, '0') + '.00]测试行 ' + i).join('\n'))
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
  }, wav)
  await click('添加歌曲文件')
  await w.locator('[data-track="普通歌词测试"]').first().dblclick()
  await click('打开播放页')
  const lyrics = w.locator('.playpage .lyric-scroll')
  const button = w.locator('.words .follow')
  await lyrics.locator('.line.now [data-track=text]').first().waitFor()
  const s = await w.evaluate(() => window.light.initial())
  assert.equal(s.playing, true)
  assert.equal(s.lines.length, 18)
  assert.equal(await lyrics.evaluate(el => getComputedStyle(el).textAlign), 'right')
  assert.equal(await lyrics.evaluate(el => getComputedStyle(el).getPropertyValue('--size')), '36px')
  await lyrics.hover()
  await w.mouse.wheel(0, 160)
  await button.waitFor()
  await w.waitForTimeout(400)
  assert.ok(await button.isVisible())
  await button.waitFor({ state: 'hidden', timeout: 2500 })
  await set({ follow: 0 })
  await lyrics.press('PageDown')
  await button.waitFor()
  await w.waitForTimeout(1600)
  assert.ok(await button.isVisible())
  await w.keyboard.press('Home')
  await button.waitFor({ state: 'hidden' })
  console.log('PASS playback with timed lines, original fallback, delayed and manual follow')
  await set({ regularLook: spaciousDefaults })
  const reader = w.locator('.playpage .words[data-spacious]')
  await reader.waitFor()
  await click('歌词选项')
  const entry = w.getByRole('menuitem', { name: '普通歌词参数', exact: true })
  assert.equal(await entry.locator('small').innerText(), '舒展')
  await entry.click()
  await row('fontSize').waitFor()
  assert.equal((await w.evaluate(() => window.light.initial())).session, s.session)
  const sample = w.locator('.fx-screen .lyric-scroll')
  const home = w.locator('.fx-screen .follow')
  assert.doesNotMatch(await sample.getAttribute('aria-description'), /回车定位/)
  const finder = w.locator('.fx-finder input')
  await finder.fill('字号')
  await frame().locator('[data-found] [data-regular=fontSize]').waitFor()
  await sample.hover()
  await w.mouse.wheel(0, 150)
  await home.waitFor()
  assert.ok(await finder.evaluate(el => el === document.activeElement && el.value === '字号'))
  await finder.fill('')
  await frame().locator('[data-found]').waitFor({ state: 'detached' })
  await home.click()
  await home.waitFor({ state: 'hidden' })
  await sample.press('PageDown')
  await home.waitFor()
  const box = await home.boundingBox()
  const region = await sample.boundingBox()
  assert.ok(Math.abs(box.x + box.width / 2 - region.x - region.width / 2) < 3)
  await home.click()
  await home.waitFor({ state: 'hidden' })
  const cue = sample.locator('.line.now .line-body').first()
  const before = await w.evaluate(() => window.light.initial())
  await cue.dblclick()
  await cue.click({ button: 'right' })
  assert.equal(await w.locator('.lyric-menu').count(), 0)
  const after = await w.evaluate(() => window.light.initial())
  assert.equal(after.session, before.session)
  assert.ok(after.time >= before.time && after.time - before.time < 3)
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  assert.equal(await reader.evaluate(el => getComputedStyle(el).getPropertyValue('--lr-anchor')), '27%')
  await lyrics.press('PageDown')
  await button.waitFor()
  assert.ok(await button.evaluate(el => {
    const rect = el.getBoundingClientRect()
    const box = el.closest('.words').getBoundingClientRect()
    return Math.abs(rect.x + rect.width / 2 - box.x - box.width / 2) < 3
  }))
  await w.keyboard.press('Home')
  await button.waitFor({ state: 'hidden' })
  await set({ regularLook: regularDefaults })
  await reader.waitFor({ state: 'detached' })
  console.log('PASS spacious and classic layouts in the player')
  await checkPlayerBackground()
}

async function checkPlayerBackground() {
  const seek = time => w.evaluate(async time => {
    const { session } = await window.light.initial()
    await window.light.send({ type: 'seek', session, time })
  }, time)
  const change = (texture, color, motion = 'flow') => w.evaluate(value => window.light.send({
    type: 'picture', key: 'player', value
  }), { texture, color, motion, source: 'solid', blur: 14, shade: 18, hue: 0, brightness: 100,
    saturation: 100, adaptive: true, fade: 0 })
  const shown = color => w.waitForFunction(c =>
    document.querySelector('main > canvas.ambient[data-scene=player]')?.dataset.art?.includes(c), color)
  await change('solid', '#355779', 'still')
  await shown('#355779')
  await w.evaluate(() => {
    const Original = window.Worker
    const drawing = CanvasRenderingContext2D.prototype
    const stats = window.framesProbe = {
      Original, draw: drawing.drawImage, live: 0, peak: 0, replies: 0, fail: false, failed: 0,
      waiting: false, painted: 0, early: 0
    }
    drawing.drawImage = function (...args) {
      if (this.canvas.matches('main > canvas.ambient[data-scene=player]')) {
        stats.painted++
        if (stats.waiting) stats.early++
      }
      return stats.draw.apply(this, args)
    }
    window.Worker = class extends Original {
      constructor(url, options) {
        super(url, options)
        if (!String(url).includes('stillArtwork')) return
        stats.live++
        let pending = 0
        this.postMessage = data => {
          stats.peak = Math.max(stats.peak, ++pending)
          if (stats.fail) {
            stats.failed++
            queueMicrotask(() => this.dispatchEvent(new MessageEvent('messageerror')))
          } else super.postMessage(data)
        }
        this.addEventListener('message', e => {
          if (e.data instanceof ImageData) {
            stats.replies++
            stats.waiting = true
            requestAnimationFrame(() => { stats.waiting = false })
          }
          pending--
        })
        this.terminate = () => {
          stats.live--
          super.terminate()
        }
      }
    }
  })
  try {
    for (const [texture, color, motion] of [
      ['fluid', '#305070', 'tide'], ['fbm', '#704030', 'flow'], ['cloud', '#407030', 'audio']
    ]) {
      if (motion === 'audio') {
        await seek(0.5)
        await w.waitForFunction(async () => {
          const { time } = await window.light.initial()
          return time > 0.8 && time < 4
        })
      }
      await change(texture, color, motion)
      await shown(color)
      const n = await w.evaluate(() => window.framesProbe.replies)
      if (motion === 'audio') {
        await w.waitForTimeout(350)
        assert.equal(await w.evaluate(() => window.framesProbe.replies), n, '静音区不应重复计算纹理')
        await seek(9)
      }
      await w.waitForFunction(before => window.framesProbe.replies >= before + 3, n)
      assert.equal(await w.evaluate(() => window.framesProbe.live), 1)
    }
    const [painted, early] = await w.evaluate(() => [window.framesProbe.painted, window.framesProbe.early])
    assert.ok(painted >= 9)
    assert.equal(early, 0, 'Worker replies must wait for the next animation frame')
    await w.evaluate(() => { window.framesProbe.fail = true })
    await change('fluid', '#643285')
    // 失败切换会保留上一张可见背景，等待失败回包即可验证没有黑屏或重复启动任务。
    await w.waitForFunction(() => window.framesProbe.failed > 0 &&
      window.framesProbe.live === 0 && window.framesProbe.peak === 1)
    const [live, peak, failed] = await w.evaluate(() => {
      const { live, peak, failed } = window.framesProbe
      return [live, peak, failed]
    })
    assert.equal(live, 0)
    assert.equal(peak, 1)
    assert.ok(failed > 0)
    const canvas = w.locator('main > canvas.ambient')
    assert.ok(await canvas.getAttribute('data-art'))
    const before = await canvas.evaluate(el => el.toDataURL())
    await w.waitForTimeout(350)
    assert.equal(await canvas.evaluate(el => el.toDataURL()), before,
      'failed transition should retain the existing background frame')
    console.log('PASS moving player textures, one outstanding frame, disposal and retained fallback')
  } finally {
    await w.evaluate(() => {
      window.Worker = window.framesProbe.Original
      CanvasRenderingContext2D.prototype.drawImage = window.framesProbe.draw
      delete window.framesProbe
    })
  }
}

try {
  await launch()
  await styles()
  const regular = w.locator('[data-edit=normal]')
  assert.equal(await regular.getAttribute('data-custom'), 'true')
  await regular.click()
  await layout('center', 31, 'text roman sub')
  await click('暂停预览')
  await modify()
  assert.equal((await get()).fontSize, 31)
  assert.equal((await get()).follow, 3)
  await click('恢复默认')
  await layout('left', 28, 'text roman sub')
  assert.equal(await slider('follow').inputValue(), '5')
  assert.equal(await toggle('lyricHideOriginal').isChecked(), false)
  assert.equal(await toggle('lyricReadingFirst').isChecked(), false)
  await w.locator('.fx-back').click()
  await regular.click()
  await layout('center', 31, 'text roman sub')
  await modify()
  await click('仅保存')
  await regular.waitFor()
  await saved('nebbia')
  console.log('PASS legacy preferences, draft, preview, reset, discard and save only')
  await regular.click()
  await layout('right', 36, 'roman sub')
  await sizes()
  await click('保存并使用')
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  await saved('normal')
  await app.close()
  await launch()
  await saved('normal')
  console.log('PASS apply, restart and profile isolation')
  await directControls()
  await miniControls()
  await set({ romaji: false, translation: false })
  await styles()
  await w.locator('.style-tune-current').click()
  assert.ok(await toggle('lyricReadingFirst').isDisabled())
  assert.ok(await toggle('lyricHideOriginal').isDisabled())
  await layout('right', 36, 'text')
  await w.locator('.fx-close').click()
  await w.locator('.fx-workspace').waitFor({ state: 'detached' })
  await set({ romaji: true, translation: true })
  await player()
} finally {
  await app?.close()
  profile.remove()
}
