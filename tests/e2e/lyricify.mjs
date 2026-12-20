import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempDisposableSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'

const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-lyricify-'))
process.once('exit', () => dir.remove())
const shots = resolve('.scratch/runs/lyricify')
mkdirSync(shots, { recursive: true })
const profile = join(dir.path, 'profile')
mkdirSync(profile)
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
delete env.ELECTRON_RUN_AS_NODE
const launch = () =>
  electron.launch({ args: [resolve('.'), '--mute-audio', '--disable-audio-output'], env })
writeFileSync(
  join(profile, 'library.json'),
  JSON.stringify({
    version: 1,
    lists: [{ id: 'local', kind: 'local', title: '本地音乐', ids: [] }],
    data: {},
    prefs: {
      autoCheckUpdates: false,
      onlineLyrics: false,
      volume: 0,
      wordByWord: true,
      translation: true,
      fontSize: 30
    }
  })
)
// Silent local audio and original bilingual timing fixture.
const wav = Buffer.alloc(44 + 44100 * 2 * 40)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(44100, 24)
wav.writeUInt32LE(88200, 28)
wav.writeUInt16LE(2, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
const track = join(dir.path, 'Paper Lanterns.wav')
writeFileSync(track, wav)
const lyrics = join(dir.path, 'Paper Lanterns.ttml')
writeFileSync(
  lyrics,
  `<?xml version="1.0" encoding="UTF-8"?>
<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata" xml:lang="en">
  <body><div>
    <p begin="0s" end="3s"><span begin="0s" end="1.2s">Streetlights</span> <span begin="1.2s" end="2.9s">flicker</span><span ttm:role="x-translation">街灯忽明忽暗</span></p>
    <p begin="3s" end="8s"><span begin="3s" end="3.6s">We</span> <span begin="3.6s" end="6.6s">float</span> <span begin="6.6s" end="7.8s">home</span><span ttm:role="x-translation">我们向家的方向漂去</span></p>
    <p begin="8s" end="12s"><span begin="8s" end="10s">Slow</span><span begin="10s" end="10.6s">ly</span> <span begin="10.6s" end="12s">turning</span><span ttm:role="x-translation">缓缓转身</span></p>
    <p begin="12s" end="16s"><span begin="12s" end="13s">纸</span><span begin="13s" end="15.7s">灯</span><span begin="15.7s" end="16s">啊</span></p>
    <p begin="16s" end="20s">Light across the river and the sleeping city</p>
    <p begin="20s" end="24s">Every window glows</p>
    <p begin="24s" end="28s">Under the same moon</p>
    <p begin="28s" end="32s">听见远方的回声</p>
    <p begin="32s" end="38s">直到天明</p>
  </div></body>
</tt>`
)
const app = await launch()
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(10000)
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  const read = () => w.evaluate(() => window.light.initial())
  const file = (path) =>
    app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] })
    }, path)
  await w.waitForSelector('main > .ambient[data-art]')
  await file(track)
  await click('添加歌曲文件')
  await w.locator('[data-track="Paper Lanterns"]').dblclick()
  await w.waitForFunction(async () => (await window.light.initial()).playing)
  const hint = w.locator('.qs-player')
  if (await hint.isVisible()) await hint.getByRole('button', { name: '完成', exact: true }).click()
  await click('Now playing')
  await click('暂停')
  await file(lyrics)
  await send({ type: 'openLyrics' })
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  const style = w.locator('[data-style="lyricify"]')
  assert.equal(await style.innerText(), 'Lyricify 律动')
  assert.equal(await w.locator('[data-edit="lyricify"]').count(), 0)
  await style.click()
  const list = w.locator('.lyric-scroll.lyricify')
  await list.waitFor()
  await w.mouse.move(15, 15)
  const session = (await read()).session
  const seek = async (time) => {
    await send({ type: 'seek', time, session })
    await w.waitForFunction(
      (t) => Math.abs(+document.querySelector('#audio-system').dataset.clock - t) < 0.02,
      time
    )
    await list.locator('.line.now').first().waitFor()
    await w.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
    )
  }
  const phases = () =>
    list.locator('.line.now .lyric-glyph').evaluateAll((nodes) =>
      nodes
        .filter((n) => n.parentElement.textContent.trim() === 'float')
        .map((n) => {
          const s = getComputedStyle(n)
          return [
            Number(s.scale) || 1,
            parseFloat(s.translate.split(' ')[1]) || 0,
            Number(s.getPropertyValue('--glow'))
          ]
        })
    )
  const anchor = () =>
    list.evaluate(
      (el) =>
        (el.querySelector('.now [data-voice="lead"]').getBoundingClientRect().top -
          el.getBoundingClientRect().top) /
        el.clientHeight
    )
  await seek(5.1)
  const first = await phases()
  assert.equal(first.length, 5)
  assert(first[0][0] > 1.1 && first[0][1] < first[4][1] && first[0][2] > first[4][2])
  assert(Math.abs((await anchor()) - 0.12) < 0.006)
  await list.screenshot({ path: join(shots, 'sustain.png') })
  await seek(6.2)
  const late = await phases()
  assert(late[0][0] < late[4][0] && late[0][2] < late[4][2])
  await seek(7.1)
  assert((await phases()).every(([scale, y, g]) => scale === 1 && y < 0 && g === 0))
  await seek(5.1)
  assert.deepEqual(await phases(), first)
  await w.emulateMedia({ reducedMotion: 'reduce' })
  await w.locator('.lyricify.low-motion').waitFor()
  assert((await phases()).every(([s, y, g]) => s === 1 && y === 0 && g === 0))
  await w.emulateMedia({ reducedMotion: 'no-preference' })
  await seek(14.4)
  const han = await list
    .locator('.line.now .word')
    .nth(1)
    .evaluate((t) => Number(getComputedStyle(t).scale))
  assert(han > 1.1)
  await seek(2.7)
  await click('播放')
  await w.mouse.move(15, 15)
  await w.waitForFunction(() => document.querySelector('.lyricify .now')?.textContent.includes('float'))
  const wave = await list.evaluate((el) =>
    [...el.querySelectorAll('.line')].slice(0, 4).map((row) => {
      const a = row.getAnimations().find((a) => a.effect.getKeyframes().some((k) => k.translate))
      if (!a) return null
      return [a.effect.getTiming().delay, a.effect.getTiming().duration]
    })
  )
  console.log('Cascade', wave, 'long note', first[0], late[4], 'single glyph', han)
  assert.deepEqual(wave, [
    [0, 520],
    [60, 520],
    [120, 520],
    [180, 520]
  ])
  const travel = await list.evaluate(async (el) => {
    const lead = el.querySelector('.now [data-voice="lead"]')
    const positions = []
    do {
      positions.push(lead.getBoundingClientRect().top)
      await new Promise(requestAnimationFrame)
    } while (
      lead
        .closest('.line')
        .getAnimations()
        .some((a) => a.effect.getKeyframes().some((k) => k.translate))
    )
    positions.push(lead.getBoundingClientRect().top)
    return positions
  })
  assert(travel[0] - travel.at(-1) > 10)
  assert(travel.every((y, i) => !i || y <= travel[i - 1] + 0.5))
  console.log('Followed', travel.length, 'frames of upward movement without rebound')
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 4)
  assert(Math.abs((await anchor()) - 0.12) < 0.006)
  await click('暂停')
  await seek(9.6)
  assert.equal(
    await list
      .locator('.now .sustained')
      .first()
      .innerText()
      .then((t) => t.trim()),
    'Slowly'
  )
  await seek(33)
  assert(Math.abs((await anchor()) - 0.12) < 0.006)
  assert.equal(await list.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .find((win) => win.webContents.getURL().includes('index.html'))
      .setContentSize(760, 560)
  )
  await seek(17)
  await w.waitForFunction(() => window.innerWidth <= 800)
  const wrapped = await list
    .locator('.now [data-voice="lead"] > div')
    .evaluate((el) => el.clientHeight / parseFloat(getComputedStyle(el).lineHeight))
  assert(wrapped > 1)
  assert(Math.abs((await anchor()) - 0.12) < 0.006)
  assert.equal(await list.evaluate((el) => el.scrollWidth - el.clientWidth), 0)
  await list.screenshot({ path: join(shots, 'narrow.png') })
  await send({ type: 'settings', patch: { language: 'en' } })
  await w.getByRole('button', { name: 'Lyric options', exact: true }).click()
  await w.getByRole('menuitem', { name: 'Lyric style' }).click()
  assert.equal(await style.innerText(), 'Lyricify Motion')
  await w.keyboard.press('Escape')
  await style.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
  console.log(
    'PASS player timing, glyph wave, positioning, seek, reduced motion, real transition and final line'
  )
} finally {
  await app.close()
}
const restart = await launch()
try {
  const w = await restart.firstWindow()
  await w.waitForSelector('main')
  assert.equal(await w.evaluate(async () => (await window.light.initial()).prefs.style), 'lyricify')
  console.log('PASS persisted native style')
} finally {
  await restart.close()
}
