import '../helpers/test-output.mjs'
import { _electron as electron } from 'playwright'
import { completedDownload } from './completed-download.mjs'
import { realpathSync, mkdtempSync, copyFileSync, readFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { flacFixture } from '../helpers/flac-fixture.mjs'
import assert from 'node:assert/strict'
import { parseFile } from 'music-metadata'
import { payloadHash } from '../reference/download-reference.mjs'

const profile = realpathSync.native(mkdtempSync(join(tmpdir(), '轻音 下载解码 ')))
const target = join(profile, '测试下载')
mkdirSync(target)
const example = flacFixture(profile)
const app = await electron.launch({
  args: [resolve(process.env.LIGHTMUSIC_TEST_APP || '.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await app.evaluate(
    ({ dialog, nativeImage }, [folder, encoded, artwork]) => {
      const jpeg = nativeImage.createFromBuffer(Buffer.from(artwork, 'base64')).toJPEG(90)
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
                  AlbumName: '回读专辑',
                  Image: 'https://img.kgimg.com/{size}/fixture.jpg',
                  Duration: 4.18,
                  FileHash: '1'.repeat(32)
                }
              ]
            }
          })
        if (u.href === 'https://img.kgimg.com/400/fixture.jpg')
          return new Response(jpeg, { headers: { 'content-type': 'image/jpeg' } })
        if (
          u.hostname === 'm.kugou.com' ||
          (u.hostname === 'gateway.kugou.com' &&
            u.pathname === '/v5/url' &&
            u.searchParams.get('behavior') === 'download')
        )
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
          return Response.json({ count: 1024, list: [{ user_name: '听众', content: '正在播放的合成音' }] })
        throw Error('Offline fixture')
      }
    },
    [
      target,
      example.toString('base64'),
      readFileSync('resources/theme/images/default.png').toString('base64')
    ]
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
  await send({ type: 'settings', patch: { miniWidth: 340, miniHide: false, language: 'en' } })
  const created = app.waitForEvent('window')
  await send({ type: 'mini' })
  const mini = await created
  await mini.getByRole('button', { name: 'More actions' }).click()
  const miniComments = mini.getByRole('button', { name: 'Comments' })
  await miniComments.locator('.comment-count').waitFor()
  assert.equal(await miniComments.locator('.comment-count').textContent(), '999+')
  assert.ok(await miniComments.evaluate((el) => el.scrollWidth <= el.clientWidth))
  await mini.screenshot({
    path: resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots', 'mini-comment-count.png')
  })
  await send({ type: 'main' })
  await send({ type: 'settings', patch: { language: 'zh' } })
  const comments = w.getByRole('dialog', { name: '评论' })
  for (const area of ['.dock-card', '.album-meta']) {
    if (area === '.album-meta') await w.getByRole('button', { name: 'Now playing' }).click()
    await w.locator(area + ' .track-more').click()
    await w.locator('.popup-menu .track-comments').getByText('999+', { exact: true }).waitFor()
    await w.locator('.popup-menu .track-comments').click()
    await comments.getByText('正在播放的合成音').waitFor({ timeout: 5000 })
    assert.equal(await comments.locator('.comment-toolbar > span').textContent(), '1,024')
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
  const job = await completedDownload(w)
  assert.equal((await state()).jobs.length, 1)
  console.log('PASS current track comments, download progress and completed state across layouts')
  assert.equal(job.actualSource, 'KG')
  const audioPath = join(target, job.fileName)
  const tagged = readFileSync(audioPath)
  assert.equal(job.bytes, tagged.length)
  assert.equal(job.total, tagged.length)
  const { common } = await parseFile(audioPath)
  assert.equal(common.title, '合成音')
  assert.equal(common.artist, '测试')
  assert.equal(common.album, '回读专辑')
  assert.equal(common.picture?.[0].format, 'image/png')
  assert.equal(common.lyrics?.length || 0, 0)
  const frames = payloadHash(example)
  assert.ok(frames)
  assert.equal(payloadHash(tagged), frames, 'FLAC audio frames changed')
  assert.match(job.actualQuality, /FLAC/)
  assert.equal(job.fileName, '测试 - 合成音.flac')
  assert.equal(readFileSync(join(target, '测试 - 合成音.lrc'), 'utf8'), '[00:01.00]测试音')
  assert.equal(readdirSync(target).length, 2)
  await app.evaluate(() => {
    globalThis.fixtureFetch = globalThis.fetch
    globalThis.fetch = async () => {
      throw Error('Offline after download')
    }
  })
  await w.locator('.job .job-name').first().click({ button: 'right' })
  await w.getByRole('menuitem', { name: '播放下载文件', exact: true }).click()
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
  await w.screenshot({
    path: resolve(process.env.LIGHTMUSIC_SHOTS || '.scratch/runs/screenshots', 'downloads.png')
  })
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
  await w.locator('.dl-more').first().click()
  await w.getByRole('menuitem', { name: '关联下载文件…', exact: true }).click()
  await w.locator('.dl-open').first().click()
  await w.locator('.dl-detail').getByText('新名字.flac', { exact: true }).waitFor()
  assert.equal((await state()).jobs[0].fileName, '新名字.flac')
  assert.ok(readFileSync(moved).equals(tagged))
  console.log('PASS relink selected file without changing either copy')
  await w.locator('.dl-tabs button').filter({ hasText: '已完成' }).click()
  await w.getByLabel('全选当前任务').check()
  const remove = w.getByRole('button', { name: '移除选中记录' })
  const prompt = w.locator('dialog.decision[data-kind="download"][open]')
  await remove.click()
  await prompt.locator('[data-answer="cancel"]').click()
  await prompt.waitFor({ state: 'hidden' })
  assert.equal((await state()).jobs.length, 1)
  await remove.click()
  await prompt.locator('[data-answer="confirm"]').click()
  await w.getByText('暂无下载任务').waitFor()
  assert.equal((await state()).jobs.length, 0)
  assert.ok(readFileSync(join(target, job.fileName)).equals(tagged))
  assert.ok(readFileSync(moved).equals(tagged))
  assert.equal(readdirSync(target).length, 2)
  await w.getByRole('button', { name: '撤销移除记录', exact: true }).click()
  await w.locator('.job').first().waitFor()
  assert.equal((await state()).jobs[0].fileName, '新名字.flac')
  const clear = send({ type: 'clearJobs' })
  await prompt.locator('[data-answer="confirm"]').click()
  await clear
  await w.getByText('暂无下载任务').waitFor()
  console.log('PASS separate destinations, filter, select all, confirm/cancel and keep files')
  await app.evaluate(() => {
    globalThis.fetch = async (url, init) =>
      String(url).includes('kgimg.com') ? new Response('invalid cover') : globalThis.fixtureFetch(url, init)
  })
  await send({ type: 'settings', patch: { downloadLyrics: false, duplicate: 'rename' } })
  await send({ type: 'download', id })
  const retry = await completedDownload(w)
  assert.equal(retry.fileName, '测试 - 合成音 (1).flac')
  const retried = await parseFile(join(target, retry.fileName))
  assert.equal(retried.common.title, common.title)
  assert.equal(retried.common.artist, common.artist)
  assert.equal(retried.common.album, common.album)
  assert.equal(retried.common.picture?.length || 0, 0)
  assert.equal(readdirSync(target).length, 3)
  assert.ok(readFileSync(audioPath).equals(tagged))
  console.log('PASS automatic rename, unavailable cover, lyrics disabled and original file preserved')
  const webp = await w.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 26
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#0484ab'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/webp')
  })
  assert.match(webp, /^data:image\/webp;base64,/)
  await app.evaluate((_, payload) => {
    globalThis.fetch = async (url, init) =>
      String(url).includes('kgimg.com')
        ? new Response(Buffer.from(payload, 'base64'), { headers: { 'content-type': 'image/webp' } })
        : globalThis.fixtureFetch(url, init)
  }, webp.split(',')[1])
  await send({ type: 'download', id })
  const withWebp = await completedDownload(w)
  const output = join(target, withWebp.fileName)
  const { common: converted } = await parseFile(output)
  assert.equal(converted.picture?.[0].format, 'image/png')
  assert.equal(converted.title, common.title)
  const png = Buffer.from(converted.picture[0].data)
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [32, 26])
  assert.equal(payloadHash(readFileSync(output)), frames)
  console.log('PASS WebP decoded to embedded PNG, dimensions and unchanged audio verified')
  const manage = (operation, jobIds = [retry.id], target) =>
    send({ type: 'downloadCenter', operation, jobIds, target })
  for (const op of ['repairCover', 'repairTags']) {
    const task = manage(op)
    await w
      .locator('dialog.decision[data-kind="edit"][open] [data-answer="confirm"]')
      .click({ timeout: 6000 })
    await task
    const fixed = await parseFile(join(target, retry.fileName))
    assert.equal(fixed.common.picture?.[0].format, 'image/png')
    assert.equal(fixed.common.title, common.title)
    assert.equal(payloadHash(readFileSync(join(target, retry.fileName))), frames)
  }
  await manage('saveCover')
  assert.ok(readFileSync(join(target, '测试 - 合成音 (1).cover.png')).equals(png))
  await manage('repairLyrics')
  assert.equal(readFileSync(join(target, '测试 - 合成音 (1).lrc'), 'utf8'), '[00:01.00]测试音')
  await manage('verify')
  assert.equal((await state()).jobs.find((x) => x.id === retry.id).integrity, 'ok')
  await manage('duplicates', [withWebp.id, retry.id])
  assert.ok((await state()).jobs.some((x) => x.duplicateOf))
  await send({ type: 'create', name: '本机测试歌单' })
  const destination = (await state()).lists.find((l) => l.title === '本机测试歌单')
  const both = [withWebp.id, retry.id]
  await manage('addTo', both, destination.id)
  assert.equal((await state()).lists.find((l) => l.id === destination.id).ids.length, 2)
  await manage('offline', both)
  assert.equal((await state()).queue.length, 2)
  await manage('append', [retry.id])
  assert.equal((await state()).queue.length, 3)
  const archive = join(profile, 'records.json')
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
  }, archive)
  await manage('export', both)
  const raw = readFileSync(archive, 'utf8')
  assert.equal(JSON.parse(raw).records.length, 2)
  assert.doesNotMatch(raw, /https?:|coverFile|lyricFiles|测试下载/)
  const report = join(profile, 'report.json')
  await app.evaluate(({ dialog }, p) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: p })
  }, report)
  await manage('report', both)
  assert.deepEqual(JSON.parse(readFileSync(report, 'utf8')).failures, [])
  const forget = send({ type: 'manageJobs', action: 'remove', jobIds: both })
  await prompt.locator('[data-answer="confirm"]').click()
  await forget
  assert.equal((await state()).jobs.length, 0)
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, archive)
  const restore = send({ type: 'downloadCenter', operation: 'import' })
  await w.locator('dialog.decision[data-kind=backup] [data-answer=confirm]').click({ timeout: 6000 })
  await restore
  assert.equal((await state()).jobs.length, 2)
  assert.ok((await state()).jobs.every((j) => !j.fileName && j.previousName))
  await app.evaluate(({ dialog }, p) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] })
  }, target)
  await send({ type: 'relinkFolder' })
  assert.ok((await state()).jobs.every((j) => j.fileName))
  console.log('PASS diagnostics and records import with safe folder relinking')
  console.log(
    'PASS undo, independent cover, tag and lyric repairs, waveform integrity, duplicate detection, playlist, offline playback, enqueue and JSON export'
  )
  console.log(
    'PASS synthetic FLAC',
    job.bytes,
    'bytes + synchronized LRC, tags, cover, unchanged frames and decode verified'
  )
} finally {
  await app.close()
}
