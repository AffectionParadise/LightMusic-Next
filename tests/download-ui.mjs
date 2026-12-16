import { _electron as electron } from 'playwright'
import { mkdtempSync, copyFileSync, readFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const profile = mkdtempSync(join(tmpdir(), '轻音 下载解码 '))
const target = join(profile, '测试下载')
mkdirSync(target)
const gst = resolve('resources/gstreamer'),
  bin = join(gst, 'bin')
execFileSync(
  join(bin, 'gst-launch-1.0.exe'),
  [
    '-q',
    'audiotestsrc',
    'wave=sine',
    'freq=440',
    'num-buffers=180',
    '!',
    'audioconvert',
    '!',
    'audio/x-raw,rate=44100,channels=2,format=S16LE',
    '!',
    'flacenc',
    '!',
    'filesink',
    'location=fixture.flac'
  ],
  {
    cwd: profile,
    windowsHide: true,
    timeout: 20000,
    env: {
      ...process.env,
      PATH: bin + ';' + process.env.PATH,
      GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
      GST_PLUGIN_PATH: '',
      GST_REGISTRY_FORK: 'no',
      GST_REGISTRY: join(profile, 'test-registry.bin')
    }
  }
)
const example = readFileSync(join(profile, 'fixture.flac'))
assert.equal(example.toString('ascii', 0, 4), 'fLaC')
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await app.evaluate(
    ({ dialog }, [folder, encoded]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      globalThis.fetch = async (input, init) => {
        const u = new URL(input)
        if (u.hostname === 'songsearch.kugou.com')
          return Response.json({
            data: {
              lists: [
                {
                  ID: 123,
                  SongName: '合成音',
                  SingerName: '测试',
                  Duration: 4.18,
                  FileHash: '1'.repeat(32)
                }
              ]
            }
          })
        if (u.hostname === 'm.kugou.com')
          return Response.json({
            status: 1,
            bitRate: 800,
            timeLength: 4.18,
            url: 'https://demo.kugou.com/sample.flac'
          })
        if (u.hostname === 'demo.kugou.com') {
          if (init.headers?.Range) throw Error('Unexpected partial file')
          if (globalThis.downloadUnavailable) throw Error('Temporary fixture outage')
          await globalThis.downloadGate
          const data = Buffer.from(encoded, 'base64')
          return new Response(data, {
            headers: { 'content-length': String(data.length), 'content-type': 'application/octet-stream' }
          })
        }
        if (u.hostname === 'lyrics.kugou.com' && u.pathname === '/search')
          return Response.json({ candidates: [{ id: 1, accesskey: 'fixture' }] })
        if (u.hostname === 'lyrics.kugou.com' && u.pathname === '/download')
          return Response.json({ content: Buffer.from('[00:01.00]测试音').toString('base64') })
        if (
          u.hostname === 'm.comment.service.kugou.com' &&
          u.searchParams.get('extdata') === '1'.repeat(32)
        )
          return Response.json({ list: [{ user_name: '听众', content: '正在播放的合成音' }] })
        throw Error('Offline fixture')
      }
    },
    [target, example.toString('base64')]
  )
  await send({ type: 'chooseFolder' })
  await send({ type: 'chooseVideoFolder' })
  const state = () => w.evaluate(() => window.light.initial())
  assert.equal((await state()).videoDestination, '测试下载')
  await send({ type: 'defaultVideoFolder' })
  assert.equal((await state()).videoDestination, undefined)
  assert.equal((await state()).downloadDestination, '测试下载')
  const id = await w.evaluate(async () => (await window.light.search('合成音', 'KG', 1))[0].id)
  await send({ type: 'play', ids: [id] })
  await send({ type: 'toggle' })
  const comments = w.getByRole('dialog', { name: '评论' })
  for (const area of ['.dock-card', '.album-meta']) {
    if (area === '.album-meta') await w.getByRole('button', { name: 'Now playing' }).click()
    await w.locator(area + ' .track-more').click()
    await w.locator('.popup-menu .track-comments').click()
    await comments.getByText('正在播放的合成音').waitFor({ timeout: 5000 })
    await w.keyboard.press('Escape')
    await comments.waitFor({ state: 'detached' })
    if (area === '.dock-card') {
      await app.evaluate(() => {
        globalThis.downloadUnavailable = true
      })
      await w.locator('.dock-card .track-more').click()
      await w.locator('.popup-menu .track-download').click()
      await w.getByRole('menuitem', { name: '重试下载', exact: true }).waitFor({ timeout: 10000 })
      await w.keyboard.press('Escape')
    }
  }
  await app.evaluate(() => {
    globalThis.downloadUnavailable = false
    globalThis.downloadGate = new Promise((resolve) => {
      globalThis.finishDownload = resolve
    })
  })
  await w.locator('.album-meta .track-more').click()
  await w.getByRole('menuitem', { name: '重试下载', exact: true }).click()
  await w.locator('.popup-menu .track-download[aria-busy="true"]:disabled').waitFor({ timeout: 5000 })
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: 'Back', exact: true }).click()
  await w.locator('.dock-card .track-more').click()
  await w.locator('.popup-menu .track-download[aria-busy="true"]:disabled').waitFor()
  await app.evaluate(() => globalThis.finishDownload())
  await w.locator('.popup-menu .track-download.on').waitFor()
  await w.keyboard.press('Escape')
  await w.getByRole('button', { name: '下载管理', exact: true }).click()
  await w.waitForFunction(() => window.light.initial().then((s) => s.jobs[0]?.state === '已完成'), null, {
    timeout: 10000
  })
  const job = await w.evaluate(async () => (await window.light.initial()).jobs[0])
  assert.equal((await state()).jobs.length, 1)
  console.log('PASS current track comments, download progress and completed state across layouts')
  assert.equal(job.actualSource, 'KG')
  assert.equal(job.bytes, example.length)
  assert.match(job.actualQuality, /FLAC/)
  assert.equal(job.fileName, '测试 - 合成音.flac')
  assert.deepEqual(readFileSync(join(target, job.fileName)), example)
  assert.equal(readFileSync(join(target, '测试 - 合成音.lrc'), 'utf8'), '[00:01.00]测试音')
  assert.equal(readdirSync(target).length, 2)
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('Offline after download')
    }
  })
  await w.getByRole('button', { name: '播放下载文件', exact: true }).click()
  await w.waitForFunction(
    async () => {
      const s = await window.light.initial()
      const track = s.tracks[s.queue.find((e) => e.key === s.current)?.id]
      const el = document.querySelector('#audio-system')
      return (
        s.playing &&
        track?.format === 'FLAC' &&
        !track.source &&
        Number(el?.dataset.clock) > 0.45 &&
        Math.abs(Number(el?.dataset.peak) - 440) < 35 &&
        s.lines.some((l) => l.text === '测试音')
      )
    },
    null,
    { timeout: 10000 }
  )
  await send({ type: 'toggle' })
  await w.screenshot({ path: resolve(process.env.LIGHTMUSIC_SHOTS || 'docs/screenshots', 'downloads.png') })
  console.log('PASS offline playback of downloaded file, 440 Hz and sidecar lyrics')
  {
    const raw = await w.evaluate(
      async (file) => {
        const ctx = new AudioContext()
        const decoded = await ctx.decodeAudioData(
          Uint8Array.from(atob(file), (x) => x.charCodeAt(0)).buffer
        )
        await ctx.close()
        return decoded.duration
      },
      readFileSync(join(target, job.fileName)).toString('base64')
    )
    assert(raw > 4)
  }
  const other = join(profile, '重新关联')
  mkdirSync(other)
  const moved = join(other, '新名字.flac')
  copyFileSync(join(target, job.fileName), moved)
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }, moved)
  await w.getByRole('button', { name: '关联下载文件', exact: true }).click()
  await w.getByText('新名字.flac', { exact: true }).waitFor()
  assert.equal((await state()).jobs[0].fileName, '新名字.flac')
  assert.deepEqual(readFileSync(moved), example)
  console.log('PASS relink selected file without changing either copy')
  await w.getByLabel('任务状态').selectOption('done')
  await w.getByLabel('全选当前任务').check()
  const remove = w.getByRole('button', { name: '移除选中记录' })
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 0 })
  })
  await remove.click()
  assert.equal((await state()).jobs.length, 1)
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async () => ({ response: 1 })
  })
  await remove.click()
  await w.getByText('暂无下载任务').waitFor()
  assert.equal((await state()).jobs.length, 0)
  assert.deepEqual(readFileSync(join(target, job.fileName)), example)
  assert.equal(readdirSync(target).length, 2)
  console.log('PASS separate destinations, filter, select all, confirm/cancel and keep files')
  console.log('PASS synthetic FLAC', job.bytes, 'bytes + synchronized LRC, exact file and decode verified')
} finally {
  await app.close()
}
