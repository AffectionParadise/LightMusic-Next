// Offline Electron regression. Use synthetic audio and exercise the actual chooser IPC.
import { _electron as electron } from 'playwright'
import { mkdtempSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { flacFixture } from '../helpers/flac-fixture.mjs'
const profile = mkdtempSync(join(tmpdir(), 'lm-switch-'))
const example = flacFixture(profile, 1800)
const app = await electron.launch({
  args: [resolve('.'), '--mute-audio'],
  env: { ...process.env, LIGHTMUSIC_PROFILE: profile }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(6500)
  w.on('pageerror', (error) => console.log(error.message))
  await w.waitForSelector('main')
  const state = () => w.evaluate(() => window.light.initial())
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await app.evaluate((_, encoded) => {
    const title = '海岸线',
      artist = '林晓',
      duration = 41.8
    const flac = Buffer.from(encoded, 'base64')
    const low = Buffer.alloc(417 * 1600)
    for (let i = 0; i < 1600; i++) low.writeUInt32BE(0xfffb9000, i * 417)
    globalThis.fetch = async (input, init) => {
      const u = new URL(input)
      switch (u.hostname) {
        case 'songsearch.kugou.com':
          return Response.json({
            data: {
              lists: [
                {
                  ID: 123,
                  SongName: title,
                  SingerName: artist,
                  AlbumName: '潮汐',
                  Duration: duration,
                  SQFileSize: 1024000,
                  FileHash: '1'.repeat(32)
                }
              ]
            }
          })
        case 'm.kugou.com':
          return Response.json({
            status: 1,
            bitRate: 800,
            timeLength: duration,
            url: 'https://demo.kugou.com/sample.flac'
          })
        case 'u.y.qq.com':
          return Response.json({
            req: {
              data: {
                body: {
                  song: {
                    list: [
                      {
                        mid: 'songmid',
                        title,
                        singer: [{ name: artist }],
                        interval: duration,
                        album: { name: '潮汐' },
                        file: { size_320mp3: 1234, media_mid: 'mediamid' }
                      }
                    ]
                  }
                }
              }
            }
          })
        case 'search.kuwo.cn':
          return Response.json({
            abslist: [
              '潮汐',
              '夏夜电台',
              globalThis.backup ? '潮汐' : '沿途的风景',
              '晚安，海边',
              '城市慢游',
              '旅行日记',
              '海岸线'
            ].map((ALBUM, i) => ({
              MUSICRID: 'MUSIC_' + (20 + i),
              SONGNAME: title,
              ARTIST: artist,
              ALBUM,
              // Same recording as the original, rounded to a whole second.
              DURATION: i ? duration + i * 0.4 : Math.round(duration),
              N_MINFO: i % 2 ? 'format:mp3,bitrate:320' : 'format:flac,bitrate:2000',
              payInfo: { play: '1100' }
            }))
          })
        case 'mobi.kuwo.cn':
          if (u.searchParams.get('rid') === '21')
            return Response.json({ code: 200, data: { isPreview: 1 } })
          if (u.searchParams.get('br') === '128kmp3')
            return Response.json({
              code: 200,
              data: { duration: 42, bitrate: 128, url: 'https://cdn.kuwo.cn/ordinary.mp3' }
            })
          if (u.searchParams.get('br') !== '2000kflac') throw Error('wrong quality')
          return Response.json({
            code: 200,
            data: {
              duration: 42,
              bitrate: 2000,
              url:
                u.searchParams.get('rid') === '22'
                  ? 'https://cdn.kuwo.cn/backup.flac'
                  : 'https://cdn.kuwo.cn/sample.flac'
            }
          })
        case 'demo.kugou.com':
        case 'cdn.kuwo.cn': {
          const data = u.pathname.endsWith('.mp3') ? low : flac
          const part = /^bytes=(\d+)-(\d*)$/.exec(init?.headers?.Range || '')
          const start = part ? +part[1] : 0,
            end = part?.[2] ? Math.min(+part[2], data.length - 1) : data.length - 1
          return new Response(data.subarray(start, end + 1), {
            status: part ? 206 : 200,
            headers: {
              'content-type': data === low ? 'audio/mpeg' : 'audio/flac',
              'content-length': String(end - start + 1),
              ...(part ? { 'content-range': 'bytes ' + start + '-' + end + '/' + data.length } : {})
            }
          })
        }
        default:
          throw Error('Offline fixture')
      }
    }
  }, example.toString('base64'))
  await send({
    type: 'settings',
    patch: {
      // Later checks change the bytes behind the same provider ID.
      // Require a new request so the decoder observes each delivery change.
      ...('memoryReplay' in (await state()).prefs ? { memoryReplay: false } : {}),
      diskCache: false,
      autoSwitch: false,
      skipFailed: false,
      javaResolvers: false,
      playQuality: 999000,
      preferLossless: false,
      connectionRetries: 0
    }
  })
  const id = await w.evaluate(async () => (await window.light.search('海岸线', 'KG', 1))[0].id)
  await send({ type: 'play', ids: [id] })
  const decoded = async (source) => {
    for (let i = 0; i < 80; i++) {
      const ready = await w.evaluate(async (src) => {
        const s = await window.light.initial()
        const p = document.querySelector('#audio-system').dataset
        return (
          s.playing &&
          !s.error &&
          s.actualSource === src &&
          s.actualQuality?.startsWith('FLAC') &&
          +p.session === s.session &&
          +p.clock > 0.2 &&
          +p.peak > 0
        )
      }, source)
      if (ready) return
      await w.waitForTimeout(100)
    }
    const { actualSource, actualQuality, error } = await state()
    assert.fail(JSON.stringify({ expected: source, actualSource, actualQuality, error }))
  }
  await decoded()
  const before = await state()
  const session = before.session
  const same = await w.evaluate(
    async ({ session, id }) => {
      await window.light.findSources(session, 'same', true)
      return window.light.inspectSource(session, 'same', id)
    },
    { session, id }
  )
  assert.equal(same.label, before.actualQuality)
  assert.equal(await send({ type: 'switchSource', id, quality: same.level, session, token: 'same' }), '')
  assert.equal((await state()).session, session)
  assert.equal((await state()).handoff, before.handoff)
  console.log('PASS same measured quality retained the current decoder')
  const list = await w.evaluate((session) => window.light.findSources(session, 'old'), session)
  assert.ok(list.length >= 3)
  await w.evaluate(() => window.light.cancelSources('old'))
  assert.ok(await send({ type: 'switchSource', id: list[0].id, token: 'old', session }))
  await w.locator('.now-actions .track-more').first().click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  const open = () => w.getByRole('button', { name: '手动换源', exact: true }).click()
  await open()
  const modal = w.getByRole('dialog', { name: '手动换源' })
  const rows = modal.locator('.source-version')
  await rows.first().waitFor()
  const choose = modal.getByRole('button', { name: '切换音源' })
  const shot = async (name) => {
    const folder = process.env.LIGHTMUSIC_SHOTS
    if (!folder) return
    mkdirSync(folder, { recursive: true })
    await w.waitForTimeout(320)
    await w.screenshot({ path: join(folder, name + '.png') })
  }
  const inspect = modal.getByRole('button', { name: '重新检测' })
  // Results should appear without the user starting a probe.
  await inspect.waitFor()
  await rows.filter({ hasText: 'FLAC' }).first().waitFor()
  assert.match(
    await rows.filter({ hasText: '酷我' }).filter({ hasText: '潮汐' }).first().innerText(),
    /FLAC/
  )
  assert.match(await rows.filter({ hasText: '夏夜电台' }).innerText(), /暂不可用/)
  assert.equal((await state()).session, before.session)
  assert.match(await rows.filter({ has: w.locator('input:checked') }).innerText(), /FLAC/)
  await shot('chooser')
  await inspect.click()
  await rows.filter({ hasText: 'FLAC' }).first().waitFor()
  const occupied = await modal.evaluate(
    (el) => el.querySelector('.source-now').clientWidth / el.clientWidth
  )
  assert.ok(occupied > 0.85, 'The recording card should fill the dialog')
  await modal.getByRole('button', { name: '重新匹配' }).click()
  await rows.filter({ hasText: '夏夜电台' }).click()
  await choose.click()
  await modal.getByRole('alert').waitFor()
  assert.equal((await state()).session, before.session)
  await decoded()
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows()
      .find((b) => b.isVisible())
      ?.setSize(800, 560)
  })
  await shot('compact')
  const watch = () =>
    w.evaluate(() => {
      window.timeline = []
      window.watchClock = setInterval(
        () => window.timeline.push(+document.querySelector('#audio-system').dataset.clock),
        20
      )
    })
  async function continuous(session) {
    await w.waitForTimeout(240)
    const timeline = await w.evaluate(() => {
      clearInterval(window.watchClock)
      return window.timeline
    })
    assert.ok(
      timeline.length > 5 && timeline.every((n, i) => i === 0 || n >= timeline[i - 1]),
      JSON.stringify(timeline)
    )
    assert.ok(timeline.at(-1) > timeline[0] + 0.12)
    assert.equal((await state()).session, session)
    assert.ok((await state()).handoff)
  }
  const kw = rows.filter({ hasText: '沿途的风景' })
  const quality = kw.locator('.source-level')
  await inspect.waitFor()
  assert.equal(await quality.inputValue(), '999000')
  // The 320 request falls back to 128. It must never be offered as a separate tier.
  assert.deepEqual(await quality.locator('option').evaluateAll((nodes) => nodes.map((n) => n.value)), [
    '999000',
    '128000'
  ])
  assert.equal(await rows.filter({ hasText: '夏夜电台' }).locator('option').count(), 0)
  await quality.selectOption('128000')
  assert.equal(await kw.locator('.source-quality [data-quality]').getAttribute('data-quality'), 'lq')
  await watch()
  await choose.click()
  await modal.waitFor({ state: 'hidden' })
  assert.equal((await state()).actualSource, 'KW')
  assert.equal((await state()).actualRecording.album, '沿途的风景')
  assert.match((await state()).actualQuality, /MP3 · ≈12\d kbps/)
  await continuous(before.session)
  assert.equal((await state()).prefs.playQuality, 999000)
  await open()
  await modal.locator('.source-peak').filter({ hasText: 'FLAC' }).waitFor()
  await watch()
  await modal.locator('.source-now .source-level').selectOption('999000')
  await decoded('KW')
  await continuous(before.session)
  assert.equal((await state()).current, before.current)
  await w.keyboard.press('Escape')
  await modal.waitFor({state:'detached'})
  const badge = w.locator('footer .quality-trigger')
  await badge.focus()
  await w.keyboard.press(process.platform==='darwin'?'Meta+k':'Control+k')
  await w.locator('dialog.command-palette').getByRole('combobox').fill('quality')
  await w.keyboard.press('Enter')
  const quick = w.getByRole('menu', { name: '切换音质' })
  await quick.getByRole('menuitemradio', { name: '无损' }).waitFor()
  assert.equal(await quick.getByRole('menuitemradio').count(), 2)
  await shot('quality')
  await watch()
  await quick.getByRole('menuitemradio', { name: '128 kbps' }).click()
  await quick.waitFor({ state: 'hidden' })
  assert.match((await state()).actualQuality, /MP3 · ≈12\d kbps/)
  assert.equal(await badge.locator('[data-quality]').getAttribute('data-quality'), 'lq')
  assert.equal((await state()).actualRecording.album, '沿途的风景')
  await continuous(before.session)
  await badge.click()
  await watch()
  await quick.getByRole('menuitemradio', { name: '无损' }).click()
  await quick.waitFor({ state: 'hidden' })
  await decoded('KW')
  await continuous(before.session)
  assert.equal((await state()).prefs.playQuality, 999000)
  assert.equal((await state()).current, before.current)
  await w.locator('.now-actions .track-more').first().click()
  await w.getByRole('menuitem', { name: '歌曲信息', exact: true }).click()
  await send({ type: 'toggle' })
  const paused = await state()
  await send({ type: 'settings', patch: { playQuality: 128000 } })
  assert.equal((await state()).deferred, true)
  await send({ type: 'settings', patch: { preferLossless: true } })
  assert.equal((await state()).playing, false)
  await send({ type: 'toggle' })
  await decoded('KW')
  const resumed = await state()
  assert.equal(resumed.actualRecording?.album, '沿途的风景')
  assert.ok(resumed.session > paused.session)
  assert.ok(resumed.time >= paused.time - 0.3)
  await open()
  await modal
    .locator('.source-now')
    .getByText(/沿途的风景/)
    .waitFor()
  await modal.locator('.source-restore').getByText(/FLAC/).waitFor()
  await shot('restore')
  await watch()
  await modal.getByRole('button', { name: '恢复原音源' }).click()
  await decoded()
  await continuous(resumed.session)
  assert.equal((await state()).actualRecording, undefined)
  assert.equal((await state()).current, before.current)
  console.log('Verified source chooser, stale token, retry, unavailable preview, FLAC switch and restore')

  // Both candidates have identical metadata and advertise lossless. The faster
  // KG probe actually returns 128 kbps. It must never reach the decoder.
  await app.evaluate(() => {
    const fixture = globalThis.fetch
    globalThis.kgRanges = []
    globalThis.fetch = async (input, init) => {
      const host = new URL(input).hostname
      if (host === 'demo.kugou.com') {
        globalThis.kgRanges.push(init?.headers?.Range)
        const prefix = Buffer.alloc(1024)
        for (let i = 0; i + 4 < prefix.length; i += 417) prefix.writeUInt32BE(0xfffb9064, i)
        return new Response(prefix, {
          status: 206,
          headers: { 'content-type': 'audio/mpeg', 'content-range': 'bytes 0-1023/668800' }
        })
      }
      if (host === 'cdn.kuwo.cn') await new Promise((resolve) => setTimeout(resolve, 150))
      return fixture(input, init)
    }
  })
  await send({ type: 'settings', patch: { autoSwitch: true, playQuality: 999000, preferLossless: false } })
  const qq = await w.evaluate(async () => (await window.light.search('海岸线', 'QQ', 1))[0].id)
  await send({ type: 'play', ids: [qq] })
  await decoded('KW')
  assert.deepEqual(await app.evaluate(() => globalThis.kgRanges), ['bytes=0-1023'])
  assert.equal((await state()).actualRecording?.album, '潮汐')
  console.log('Verified automatic switch from QQ to the lossless stream over a faster 128 kbps tie')
  // Unlike failure recovery, a quality upgrade must leave the original playing
  // while the matching version is verified and must preserve a manual restore.
  assert.equal((await state()).prefs.autoUpgrade, true)
  await send({ type: 'settings', patch: { autoSwitch: false, autoUpgrade: false } })
  await app.evaluate(() => {
    const fixture = globalThis.fetch
    const low = Buffer.alloc(417 * 1600)
    for (let i = 0; i < 1600; i++) low.writeUInt32BE(0xfffb9000, i * 417)
    globalThis.probes = 0
    globalThis.fetch = async (input, init) => {
      const host = new URL(input).hostname
      const range = new Headers(init?.headers).get('Range')
      const probe = range === 'bytes=0-1023'
      if (host === 'cdn.kuwo.cn' && probe) globalThis.probes++
      if (host === 'cdn.kuwo.cn' && !probe && globalThis.hold) {
        globalThis.inFlight = true
        await new Promise((r) => setTimeout(r, 820))
      }
      const backup = new URL(input).pathname === '/backup.flac'
      if (backup && probe) await new Promise((resolve) => setTimeout(resolve, 240))
      if (
        host === 'demo.kugou.com' ||
        (host === 'cdn.kuwo.cn' && globalThis.degrade && !probe && !backup)
      ) {
        if (host === 'cdn.kuwo.cn') globalThis.rejected = true
        const part = /^bytes=(\d+)-(\d*)$/.exec(range || '')
        const start = part ? +part[1] : 0
        const end = part?.[2] ? Math.min(+part[2], low.length - 1) : low.length - 1
        return new Response(low.subarray(start, end + 1), {
          status: part ? 206 : 200,
          headers: {
            'content-type': 'audio/mpeg',
            'accept-ranges': 'bytes',
            'content-length': String(end - start + 1),
            ...(part ? { 'content-range': 'bytes ' + start + '-' + end + '/' + low.length } : {})
          }
        })
      }
      return fixture(input, init)
    }
  })
  async function lowPlaying(minTime, after = 0) {
    for (let i = 0; i < 90; i++) {
      const s = await state()
      if (
        s.session > after &&
        !s.error &&
        s.playing &&
        !s.actualSource &&
        s.actualQuality?.includes('128 kbps') &&
        s.time > minTime
      )
        return s
      await w.waitForTimeout(100)
    }
    const s = await state()
    assert.fail(JSON.stringify([s.actualSource, s.actualQuality, s.session, s.error, s.time]))
  }
  await send({ type: 'play', ids: [id] })
  const original = await lowPlaying(0.2)
  await send({ type: 'seek', time: 9, session: original.session })
  await lowPlaying(9)
  assert.equal(await app.evaluate(() => globalThis.probes), 0)
  await w.evaluate(() => {
    window.times = []
    window.watch = setInterval(
      () => window.times.push(+document.querySelector('#audio-system').dataset.clock),
      25
    )
  })
  await send({ type: 'settings', patch: { autoUpgrade: true } })
  await decoded('KW')
  await w.waitForTimeout(360)
  const times = await w.evaluate(() => {
    clearInterval(window.watch)
    return window.times
  })
  assert.ok(
    times.length > 5 && times[0] >= 9 && times.every((t, i) => !i || t >= times[i - 1]),
    JSON.stringify(times)
  )
  assert.ok(times.at(-1) > times[0] + 0.2)
  const better = await state()
  assert.equal(better.current, original.current)
  assert.equal(better.session, original.session)
  assert.ok(better.handoff)
  assert.equal(better.actualRecording.album, '潮汐')
  assert.ok(better.time >= 9)
  await w.evaluate((session) => window.light.findSources(session, 'restore'), better.session)
  assert.equal(await send({ type: 'switchSource', id, session: better.session, token: 'restore' }), '')
  const restored = await lowPlaying(9)
  assert.equal(restored.session, better.session)
  assert.ok(restored.handoff && restored.handoff !== better.handoff)
  await w.waitForTimeout(500)
  assert.equal((await state()).session, restored.session)
  assert.equal(await app.evaluate(() => globalThis.probes), 1)
  console.log('Verified optional quality upgrade after 9s and manual restore to playable 128 kbps')

  // The probe can be FLAC even though the subsequent decoder request downgrades.
  await app.evaluate(() => {
    globalThis.degrade = true
  })
  await send({ type: 'play', ids: [id] })
  const back = await lowPlaying(0.4, restored.session)
  assert.equal(back.session, restored.session + 1)
  await w.waitForTimeout(500)
  assert.equal((await state()).session, back.session)
  assert.equal(await app.evaluate(() => globalThis.probes), 2)
  console.log('Verified uninterrupted original stream after a delivery downgrade, no retry loop')
  await app.evaluate(() => {
    globalThis.backup = true
    globalThis.rejected = false
  })
  await send({ type: 'play', ids: [id] })
  await decoded('KW')
  const backup = await state()
  assert.ok(await app.evaluate(() => globalThis.rejected))
  assert.equal(backup.session, back.session + 1)
  assert.ok(backup.handoff)
  console.log('Verified a second lossless match takes over when the first drops to LQ during warm-up')
  await app.evaluate(() => {
    globalThis.backup = false
    globalThis.degrade = false
    globalThis.hold = true
  })
  await send({ type: 'play', ids: [id] })
  const busy = await lowPlaying(0.1, back.session)
  for (let i = 0; i < 40 && !(await app.evaluate(() => globalThis.inFlight)); i++)
    await w.waitForTimeout(50)
  assert.ok(await app.evaluate(() => globalThis.inFlight))
  await send({ type: 'seek', session: busy.session, time: 14 })
  await lowPlaying(15, back.session)
  const afterSeek = await state()
  assert.equal(afterSeek.session, busy.session)
  assert.ok(!afterSeek.handoff)
  console.log('Verified seek cancels a pending upgrade with a delayed decoder response')
  const menuFor = async (token) => {
    const { session } = await state()
    const candidates = await w.evaluate(({ session, token }) => window.light.findSources(session, token), {
      session,
      token
    })
    const target = candidates.find((t) => t.source === 'KW' && t.album === '潮汐')
    assert.ok(target)
    return { type: 'switchSource', id: target.id, session, token }
  }
  await app.evaluate(() => {
    globalThis.inFlight = false
  })
  const downgrade = await menuFor('downgrade')
  const measured = await w.evaluate(
    ({ session, token, id }) => window.light.inspectSource(session, token, id),
    downgrade
  )
  assert.equal(measured.verified[0].tier, 999000)
  await app.evaluate(() => {
    globalThis.degrade = true
  })
  const refusal = await send({ ...downgrade, quality: measured.level })
  assert.match(refusal, /音质/)
  assert.equal((await state()).actualSource, undefined)
  assert.equal((await state()).session, afterSeek.session)
  await app.evaluate(() => {
    globalThis.degrade = false
    globalThis.inFlight = false
  })
  console.log('Rejected a decoder downgrade after a successful lossless inspection')
  const cancel = await menuFor('cancel')
  const manual = send(cancel)
  for (let i = 0; i < 40 && !(await app.evaluate(() => globalThis.inFlight)); i++)
    await w.waitForTimeout(50)
  assert.ok(await app.evaluate(() => globalThis.inFlight))
  await w.evaluate(() => window.light.cancelSources('cancel'))
  await manual
  await w.waitForTimeout(900)
  const unchanged = await state()
  assert.equal(unchanged.session, afterSeek.session)
  assert.ok(unchanged.playing && !unchanged.handoff && unchanged.time > afterSeek.time)
  await app.evaluate(() => {
    globalThis.hold = false
  })
  await send({ type: 'toggle' })
  const position = (await state()).time
  assert.equal(await send(await menuFor('paused')), '')
  const quiet = await state()
  assert.equal(quiet.playing, false)
  assert.equal(quiet.actualSource, 'KW')
  assert.ok(Math.abs(quiet.time - position) < 0.15)
  await send({ type: 'toggle' })
  await decoded('KW')
  assert.ok((await state()).time >= position - 0.15)
  console.log('Verified cancelling a delayed manual switch and changing sources while paused')
} finally {
  await app.close()
}
