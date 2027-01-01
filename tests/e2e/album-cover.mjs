import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright'
import { guideWave } from '../helpers/guide-wave.mjs'

using profile = mkdtempDisposableSync(join(tmpdir(), 'lm-album-cover-'))
const cache = join(profile.path, 'media-cache')
mkdirSync(cache)
const data = {}
const sound = guideWave(60)
for (const [id, name] of Object.entries({
  bare: '', first: 'autumn', second: 'deepSea', same: 'deepSea', slow: 'brook', broken: 'broken'
})) {
  const path = join(profile.path, id + '.wav')
  writeFileSync(path, sound)
  const track = data[id] = {
    id, path, format: 'WAV', title: id, artist: 'Test', duration: 60, qualityChecked: true, coverChecked: true
  }
  if (!name) continue
  const art = name === 'broken' ? Buffer.from('invalid') : readFileSync(resolve('resources/theme/images', name + '.jpg'))
  const file = createHash('sha256').update(art).digest('hex') + '.jpeg'
  writeFileSync(join(cache, file), art)
  track.cover = 'light://cover/' + file
}
const ids = Object.keys(data)
writeFileSync(join(profile.path, 'library.json'), JSON.stringify({
  version: 1, data, lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids }],
  queue: ids.map(id => ({ id, key: id + '-key' })), current: 'bare-key',
  prefs: {
    autoCheckUpdates: false, autoResume: false, onlineLyrics: false, suggest: false, hotSearch: false,
    language: 'zh', style: 'normal', followOS: false, reduce: false, coverBounce: false,
    immersiveCover: false, output: 'browser', transition: 'normal'
  }
}))
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile.path, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  env, args: [resolve('.'), '--mute-audio', '--disable-audio-output', '--force-device-scale-factor=1']
})
try {
  const page = await app.firstWindow()
  const win = await app.browserWindow(page)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.locator('main').waitFor()
  page.setDefaultTimeout(6000)
  const send = command => page.evaluate(cmd => window.light.send(cmd), command)
  const set = patch => send({ type: 'settings', patch })
  const play = async id => {
    await send({ type: 'play', ids: [id] })
    await page.locator('.album .song strong').filter({ hasText: id }).waitFor()
  }
  const cover = page.locator('.album img.cover')
  const settled = id => page.waitForFunction(src => {
    const image = document.querySelector('.album img.cover')
    return image?.complete && image.naturalWidth > 0 &&
      (src ? image.src === src : image.hasAttribute('data-placeholder')) &&
      !document.querySelector('.album-outgoing[src]')
  }, data[id].cover)
  const changes = () => page.evaluate(() => window.coverChanges)
  await win.evaluate(b => b.setContentSize(1280, 810))
  await page.locator('button.open-cover').first().click()
  await settled('bare')
  await page.evaluate(slow => {
    window.coverChanges = []
    // 只挂起指定图片的真实解码结果，模拟较早的请求在下一首之后返回。
    const decode = HTMLImageElement.prototype.decode
    HTMLImageElement.prototype.decode = async function () {
      await decode.call(this)
      if (this.src === slow && !this.isConnected) {
        await new Promise(resolve => { window.releaseCover = resolve })
      }
    }
    document.addEventListener('animationstart', event => {
      if (event.animationName !== 'album-dissolve') return
      const old = event.target, image = old.parentElement.querySelector('.cover')
      const a = old.getBoundingClientRect(), b = image.getBoundingClientRect()
      const animation = old.getAnimations().find(item => item.animationName === event.animationName)
      if (window.holdNextCover) {
        window.holdNextCover = false
        window.heldCover = animation
        animation.pause()
        animation.currentTime = animation.effect.getComputedTiming().duration / 2
      }
      window.coverChanges.push({
        from: old.hasAttribute('data-placeholder') ? '' : old.src, to: image.src,
        duration: animation?.effect.getComputedTiming().duration || 0,
        inert: old.inert && old.ariaHidden === 'true' && getComputedStyle(old).pointerEvents === 'none',
        delta: Math.max(...['top', 'left', 'right', 'bottom'].map(k => Math.abs(a[k] - b[k])))
      })
    })
  }, data.slow.cover)
  await play('first')
  await settled('first')
  await play('second')
  await settled('second')
  const initial = await changes()
  assert.deepEqual(initial.map(c => [c.from, c.to]), [['', data.first.cover], [data.first.cover, data.second.cover]])
  assert.ok(initial.every(c => c.inert && c.delta <= 1 && c.duration > 0), JSON.stringify(initial))
  await play('same')
  await settled('same')
  assert.deepEqual(await changes(), initial)
  await play('slow')
  await page.waitForFunction(() => !!window.releaseCover)
  await play('first')
  await settled('first')
  await page.evaluate(() => window.releaseCover())
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  assert.equal(await cover.getAttribute('src'), data.first.cover)
  await play('broken')
  await settled('bare')
  assert.ok(!(await changes()).some(c => c.to === data.slow.cover || c.to === data.broken.cover))
  await play('first')
  await settled('first')
  // 在半程切回上一首，必须从当前帧反向播放，不能卸载焦点所在的封面。
  await cover.focus()
  await page.evaluate(() => { window.holdNextCover = true })
  await play('second')
  await page.waitForFunction(() => window.heldCover?.playState === 'paused')
  await play('first')
  await settled('first')
  assert.ok(await page.evaluate(() => window.heldCover.playbackRate < 0))
  assert.ok(await cover.evaluate(el => document.activeElement === el))
  await cover.press('Enter')
  await page.locator('.photo-view').waitFor()
  await page.keyboard.press('Escape')
  await page.locator('.photo-view').waitFor({ state: 'detached' })
  assert.ok(await cover.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Escape')
  await cover.waitFor({ state: 'detached' })
  const opener = page.locator('button.open-cover').first()
  await opener.locator('img').evaluate(img => img.decode())
  const cached = await changes()
  await opener.click()
  await settled('first')
  assert.deepEqual(await changes(), cached, 'A ready thumbnail must not flash the placeholder on expansion')
  await set({ immersiveCover: true, appearanceMode: 'light' })
  await page.locator('main[data-immersive]').waitFor()
  await win.evaluate(b => { b.setContentSize(690, 490); b.webContents.setZoomFactor(2) })
  await play('second')
  await settled('second')
  assert.equal((await changes()).at(-1).to, data.second.cover)
  for (const patch of [{ reduce: true }, { reduce: false, powerSave: true }, { powerSave: false, reduceFeedback: true }]) {
    await set(patch)
    const before = await changes()
    await play('first')
    await settled('first')
    await play('second')
    await settled('second')
    assert.deepEqual(await changes(), before)
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await set({ reduceFeedback: false })
  const count = (await changes()).length
  await play('bare')
  await settled('bare')
  assert.ok((await changes()).slice(count).every(c => c.duration === 0))
  assert.deepEqual(errors, [])
  console.log('PASS album cover handoff, stale decode, fallback, keyboard, immersive and reduced motion')
} finally {
  await app.close()
}
