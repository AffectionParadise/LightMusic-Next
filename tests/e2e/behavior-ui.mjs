import { answerPrompt } from '../helpers/decision.mjs'
import '../helpers/test-output.mjs'
import { sample } from '../helpers/hls-sample.mjs'
import { _electron as electron } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
const dir = mkdtempSync(join(tmpdir(), '轻音 行为验收 ')),
  profile = join(dir, 'profile')
function wav(name, freq) {
  const path = join(dir, name),
    n = 44100 * 18,
    b = Buffer.alloc(n * 2 + 44)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(44100, 24)
  b.writeUInt32LE(88200, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(2 * n, 40)
  for (let i = 0; i < n; i++)
    b.writeInt16LE(Math.round(2400 * Math.sin((i * freq * 2 * Math.PI) / 44100)), 44 + i * 2)
  writeFileSync(path + '.wav', b)
  writeFileSync(
    path + '.lrc',
    '[00:00.00]海风穿过早晨的窗\n[00:01.00]听见熟悉的旋律\n[00:03.00]光落在远处的山岗\n[00:06.00]云朵缓缓向前\n[00:09.00]潮水轻轻回响\n[00:13.00]等一朵花开\n[00:16.00]沿着海岸线出发'
  )
  return path + '.wav'
}

let app, w
const errors = []
async function launch() {
  app = await electron.launch({
    args: [resolve('.'), '--mute-audio'],
    env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
  })
  w = await app.firstWindow()
  w.setDefaultTimeout(12000)
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
}
const read = () => w.evaluate(() => window.light.initial())
const send = (c) => w.evaluate((c) => window.light.send(c), c)
const settings = (patch) => send({ type: 'settings', patch })
const click = (name) => w.getByRole('button', { name, exact: true }).first().click()
const peak = async (freq) =>
  w.waitForFunction((f) => Math.abs(+document.querySelector('#audio-system').dataset.peak - f) < 35, freq)
const choose = (files) =>
  app.evaluate(({ dialog }, paths) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: paths })
  }, files)
try {
  await launch()
  const bad = join(dir, 'invalid.webm')
  writeFileSync(bad, 'invalid')
  await choose([wav('海岸线', 440), wav('暮色', 880), bad, sample(dir)])
  await send({ type: 'files' })
  const tracks = Object.values((await read()).tracks)
  const [a, b, invalid, stream] = ['海岸线', '暮色', 'invalid', 'stream'].map(
    (name) => tracks.find((t) => t.title === name).id
  )
  await send({ type: 'play', ids: [a, b] })
  await peak(440)
  await send({ type: 'append', ids: [invalid, stream] })
  const before = await read()
  assert.match(await send({ type: 'select', id: before.queue[2].key }), /视频不可用/)
  const json = join(dir, '曲库.json')
  writeFileSync(
    json,
    JSON.stringify({
      localPlaylists: [{ localPlaylistName: '新导入', localPlaylistMusicList: [join(dir, 'missing.flac')] }]
    })
  )
  await choose([json])
  const importing = send({ type: 'legacy' })
  await answerPrompt(w, 'backup')
  assert.match(await importing, /已导入/)
  const after = await read()
  assert.equal(after.session, before.session)
  assert.equal(after.error, '')
  assert.equal(after.playing, true)
  assert.deepEqual(after.queue, before.queue)
  console.log('Invalid video and list-only import preserve playback')
  const missing = Object.values(after.tracks).find((t) => t.missing).id
  await settings({
    skipFailed: true,
    mode: 102,
    skipLimit: 3,
    videoMode: 'next',
    videoOnly: true,
    hideDeskVideo: true,
    rememberSources: true
  })
  await send({ type: 'play', ids: [missing, a] })
  await w.waitForFunction(async () => (await window.light.initial()).error)
  await send({ type: 'play', ids: [b, a] })
  await peak(880)
  const good = await read()
  await w.waitForTimeout(2250)
  assert.equal((await read()).session, good.session)
  await send({ type: 'desktop' })
  const visibleDesk = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().some(
        (x) => x.webContents.getURL().endsWith('#desktop') && x.isVisible()
      )
    )
  await w.waitForTimeout(900)
  assert.ok(await visibleDesk())
  await send({ type: 'play', ids: [stream, invalid, stream] })
  await w.waitForFunction(() => document.querySelector('video')?.currentTime > 0.1)
  assert.equal(await visibleDesk(), false)
  const first = await read()
  assert.equal(first.current, first.queue[0].key)
  await w.evaluate((session) => window.light.report(session, 'ended'), first.session)
  await w.waitForFunction(
    async (key) =>
      (await window.light.initial()).current === key && document.querySelector('video')?.currentTime > 0.1,
    first.queue[2].key
  )
  await w.getByRole('button', { name: '关闭视频', exact: true }).click()
  await w.locator('.playpage').waitFor({ state: 'hidden' })
  await peak(880)
  const back = await read()
  assert.equal(back.current, good.current)
  assert.equal(back.playing, true)
  assert.ok(back.time >= good.time - 0.2)
  assert.ok(await visibleDesk())
  await send({ type: 'desktop' })
  console.log('Failure cancellation, continuous HLS, desktop visibility and original audio resume OK')
  await send({ type: 'toggle' })
  if (!(await w.locator('.playpage').isVisible())) await click('Now playing')
  await click('歌词选项')
  await w.getByRole('menuitem', { name: '歌词样式' }).click()
  const star = w.locator('.style-item').nth(1)
  const id = await star.locator('[data-style]').getAttribute('data-style')
  await star.locator('[data-tip*="收藏样式"]').click()
  await star.locator('[data-tip*="取消收藏样式"]').waitFor()
  const shots = process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots'
  mkdirSync(shots, { recursive: true })
  await w.screenshot({ path: join(shots, 'style-library.png') })
  await w.locator('.style-tools').getByText('收藏', { exact: true }).click()
  await w.waitForFunction(() => document.querySelectorAll('.style-item').length === 1)
  await w.locator('.style-item [data-style]').click()
  await settings({ style: 'normal' })
  assert.deepEqual((await read()).styleRecent, ['normal', id])
  await click('Back')
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  mini.setDefaultTimeout(6500)
  await mini.getByRole('button', { name: '播放队列', exact: true }).click()
  const chosen = back.queue.find((e) => e.id === a)
  assert.ok(chosen)
  await mini.locator('.mini-list [data-entry="' + chosen.key + '"]').click()
  // A hidden main renderer does not repaint spectrum peaks. Validate the
  // active session and advancing clock here, then measure its audio on return.
  await mini.waitForFunction(async key=>{
    const s=await window.light.initial()
    return s.current===key&&s.playing&&s.time>0.2&&!s.error
  },chosen.key)
  const switched=await read()
  assert.equal(switched.current,chosen.key)
  assert.equal(switched.playing,true)
  await mini.getByRole('button', { name: '音量', exact: true }).click()
  await mini.getByLabel('Mini volume').fill('0.23')
  await w.waitForFunction(async () => (await window.light.initial()).prefs.volume === 0.23)
  await send({ type: 'mini' })
  await peak(440)
  assert.equal((await read()).session,switched.session)
  console.log('Style picker, favorites, recent entries, mini queue and volume OK')
  await app.evaluate(() => {
    globalThis.fetch = async (input) => {
      const p = new URL(String(input)).pathname
      const fixtures = {
        '/api/toplist': { list: [{ id: 1, name: '本周榜单' }] },
        '/eapi/cloudsearch/pc': { result: { artists: [{ id: 10, name: '测试乐团' }] } },
        '/api/v1/artist/songs': { songs: [{ id: 6, name: '试音作品' }] },
        '/api/artist/albums/10': { hotAlbums: [{ id: 7, name: '雾中专辑' }] },
        '/api/artist/mvs': { mvs: [{ id: 8, name: '试音短片' }] }
      }
      return fixtures[p]
        ? Response.json({ code: 200, ...fixtures[p] })
        : new Response(null, { status: 403 })
    }
  })
  await click('推荐')
  await w.locator('.tile').getByText('本周榜单').waitFor()
  assert.equal(await w.getByLabel('搜索类型').count(), 0)
  await click('搜索')
  await w.locator('.station').selectOption('NC')
  const section = w.getByLabel('搜索类型')
  await section.selectOption('artist')
  await w.locator('.search-field input').fill('测试')
  await w.locator('.search-field input').press('Enter')
  await w.locator('.tile').getByText('测试乐团').waitFor()
  await w.locator('.tile>button').first().click()
  await w.locator('.resource-song').getByText('试音作品').waitFor()
  await w.locator('.profile-tabs').getByText('专辑').click()
  await w.locator('.tile').getByText('雾中专辑').waitFor()
  await w.locator('.profile-tabs').getByText('MV').click()
  await w.locator('.resource-song').getByText('试音短片').waitFor()
  await click('Back')
  await w.locator('.tile').getByText('测试乐团').waitFor()
  assert.deepEqual((await read()).catalogSearches.artist, ['测试'])
  await w.getByRole('button', { name: '最近搜索', exact: true }).click()
  await w.locator('[data-tip*="清除此分类的搜索历史"]').click()
  await answerPrompt(w, 'remove')
  await w.waitForFunction(async () => !(await window.light.initial()).catalogSearches.artist.length)
  assert.deepEqual((await read()).catalogSearches.artist, [])
  await section.selectOption('playlist')
  await w.locator('.station').selectOption('KG')
  await section.selectOption('artist')
  await w.waitForFunction(() => document.querySelector('.station')?.value === 'NC')
  assert.equal(await section.inputValue(), 'artist')
  assert.equal(await w.locator('.search-field input').inputValue(), '测试')
  console.log('Artist page, nested navigation, history and source recall OK (fixture)')
  await settings({ volumeMode: 'fixed', fixedVolume: 0.32, startup: 'main', autoResume: false })
  await app.close()
  app = undefined
  await launch()
  const saved = await read()
  assert.deepEqual(saved.styleRecent, ['normal', id])
  assert.deepEqual(saved.styleStars, [id])
  assert.equal(saved.prefs.volume, 0.32)
  assert.equal(saved.playing, false)
  assert.equal(saved.sourceMemory.artist, 'NC')
  assert.deepEqual(errors, [])
  console.log('Preferences, paused startup, fixed volume and style history restored')
} finally {
  await app?.close()
}
