import { _electron as electron } from 'playwright'
import { completedDownload } from './completed-download.mjs'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

// Use a real fragmented M4A. Separate moof/mdat pairs also verify ordering.
function fixture(dir) {
  const gst = resolve('resources/gstreamer'),
    bin = join(gst, 'bin')
  execFileSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'audiotestsrc',
      'num-buffers=300',
      'freq=587',
      // Below the analyser's -30 dB ceiling, so adjacent FFT bins do not clip.
      'volume=0.03',
      '!',
      'audioconvert',
      '!',
      'audio/x-raw,rate=48000,channels=2',
      '!',
      'avenc_aac',
      '!',
      'aacparse',
      '!',
      'mp4mux',
      'fragment-duration=1000',
      '!',
      'filesink',
      'location=tone.m4a'
    ],
    {
      cwd: dir,
      windowsHide: true,
      timeout: 20000,
      env: {
        ...process.env,
        PATH: bin + ';' + process.env.PATH,
        GST_PLUGIN_SYSTEM_PATH: join(gst, 'lib/gstreamer-1.0'),
        GST_PLUGIN_PATH: '',
        GST_REGISTRY_FORK: 'no',
        GST_REGISTRY: join(dir, 'fixture.bin')
      }
    }
  )
  const bytes = readFileSync(join(dir, 'tone.m4a'))
  const offsets = [0]
  for (let i = 0; i < bytes.length;) {
    const length = bytes.readUInt32BE(i)
    assert.ok(length >= 8 && i + length <= bytes.length)
    if (bytes.toString('ascii', i + 4, i + 8) === 'moof') offsets.push(i)
    i += length
  }
  assert.ok(offsets.length > 3)
  return {
    bytes,
    parts: offsets.map((start, i) => bytes.subarray(start, offsets[i + 1]).toString('base64'))
  }
}
const profile = mkdtempSync(join(tmpdir(), 'LightMusic-ME-'))
const target = join(profile, '音频')
mkdirSync(target)
const { bytes, parts } = fixture(profile)
const exclusive = process.argv.includes('--exclusive')
const env = { ...process.env, LIGHTMUSIC_PROFILE: profile }
delete env.ELECTRON_RUN_AS_NODE
const packaged = process.argv.includes('--packaged')
const app = await electron.launch({
  env,
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined
})
const errors = []
try {
  const w = await app.firstWindow()
  w.on('pageerror', (e) => errors.push(e.message))
  await w.waitForSelector('main')
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await app.evaluate(
    ({ dialog }, [folder, parts]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      globalThis.requested = []
      // One clear audio/mp4 SegmentBase presentation, with real AAC fragments
      // and a flat SIDX. The 6.4 s synthetic signal has a known 587 Hz peak.
      const [init, ...chunks] = parts.map((p) => Buffer.from(p, 'base64'))
      const index = Buffer.alloc(32 + 12 * chunks.length)
      index.writeUInt32BE(index.length, 0)
      index.write('sidx', 4)
      index.writeUInt32BE(1, 12)
      index.writeUInt32BE(1000, 16)
      index.writeUInt16BE(chunks.length, 30)
      chunks.forEach((chunk, i) => {
        index.writeUInt32BE(chunk.length, 32 + i * 12)
        index.writeUInt32BE(i === chunks.length - 1 ? 6400 - i * 1000 : 1000, 36 + i * 12)
      })
      const dashFile = Buffer.concat([init, index, ...chunks])
      const dash = {
        audio: [
          {
            id: 128,
            mime_type: 'audio/mp4',
            codecs: 'mp4a.40.2',
            base_url: 'https://www.missevan.com/dash.m4s?temporary=example',
            size: dashFile.length,
            segment_base: {
              initialization: '0-' + (init.length - 1),
              index_range: init.length + '-' + (init.length + index.length - 1)
            }
          }
        ]
      }
      globalThis.fetch = async (input, init) => {
        const u = new URL(input.url || input)
        if (u.host === 'www.ximalaya.com' && u.pathname === '/revision/search/main') {
          globalThis.requested.push('programme-match')
          return Response.json({ data: { track: { docs: [], numFound: 0 } } })
        }
        if (u.host !== 'www.missevan.com') return new Response(null, { status: 404 })
        globalThis.requested.push(u.pathname)
        if (u.pathname === '/sound/getsearch')
          return Response.json({
            success: true,
            info: {
              Datas: [1, 2, 3, 4, 5].map((id) => ({
                id,
                soundstr: '合成节目' + id,
                username: '测试台',
                duration: 6400,
                download: 1
              }))
            }
          })
        if (u.pathname === '/sound/getdm') {
          return new Response(
            u.search === '?soundid=1' ? '<i><d p="4.25,1,25">重逢</d><d p="0.5,1,25">初见</d></i>' : '<i/>',
            { headers: { 'content-type': 'text/html; charset=UTF-8' } }
          )
        }
        if (u.pathname === '/sound/getsound') {
          const id = u.searchParams.get('soundid')
          if (id === '5')
            return Response.json({ success: true, info: { sound: { id, download: 0, dash } } })
          const url = 'https://www.missevan.com/' + id
          return Response.json({
            success: true,
            info: { sound: { id, download: 1, soundurl: url + (id === '3' ? '.m4a' : '.m3u8') } }
          })
        }
        if (u.pathname === '/1.m3u8') {
          const list = parts.slice(1).map((_, i) => '#EXTINF:1,\n/' + (i + 1) + '.m4s?temporary=example')
          return new Response(
            [
              '#EXTM3U',
              '#EXT-X-VERSION:7',
              '#EXT-X-TARGETDURATION:1',
              '#EXT-X-MAP:URI="/0.mp4"',
              ...list,
              '#EXT-X-ENDLIST'
            ].join('\n')
          )
        }
        if (u.pathname === '/4.m3u8') {
          const sizes = parts.map((p) => Buffer.from(p, 'base64').length)
          const rows = sizes
            .slice(1)
            .map((n, i) => '#EXTINF:1,\n#EXT-X-BYTERANGE:' + n + (i ? '' : '@' + sizes[0]) + '\n/whole.mp4')
          return new Response(
            [
              '#EXTM3U',
              '# created by a test',
              '#EXT-X-TARGETDURATION:1',
              '#EXT-X-MAP:URI="/whole.mp4",BYTERANGE="' + sizes[0] + '@0"',
              ...rows,
              '#EXT-X-ENDLIST'
            ].join('\n')
          )
        }
        if (u.pathname === '/whole.mp4' || u.pathname === '/dash.m4s') {
          const file =
            u.pathname === '/dash.m4s'
              ? dashFile
              : Buffer.concat(parts.map((p) => Buffer.from(p, 'base64')))
          const [a, b] = new Headers(init.headers).get('range').slice(6).split('-').map(Number)
          return new Response(file.subarray(a, b + 1), {
            status: 206,
            headers: {
              'Content-Range': 'bytes ' + a + '-' + b + '/' + file.length,
              'Content-Type': 'audio/mp4'
            }
          })
        }
        if (u.pathname === '/2.m3u8')
          return new Response(
            '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="/never.key"\n#EXTINF:7,\nnever.ts\n#EXT-X-ENDLIST'
          )
        if (u.pathname === '/3.m4a')
          return new Response(Buffer.concat(parts.map((p) => Buffer.from(p, 'base64'))), {
            headers: { 'Content-Type': 'audio/mp4' }
          })
        if (/^\/\d+\.(m4s|mp4)$/.test(u.pathname))
          return new Response(Buffer.from(parts[parseInt(u.pathname.slice(1))], 'base64'), {
            headers: { 'Content-Type': 'audio/mp4' }
          })
        return new Response(null, { status: 404 })
      }
    },
    [target, parts]
  )
  await send({
    type: 'settings',
    patch: {
      autoSwitch: false,
      skipFailed: false,
      preload: false,
      javaResolvers: false,
      connectionRetries: 0,
      downloadLyrics: true
    }
  })
  await send({ type: 'chooseFolder' })
  const rows = await w.evaluate(async () => window.light.search('合成节目', 'ME', 1))
  assert.equal(rows.length, 5)
  const read = () => w.evaluate(() => window.light.initial())
  const playing = async () => {
    const session = (await read()).session
    await w.waitForFunction(
      (session) => {
        const proof = document.querySelector('#audio-system')?.dataset
        return Number(proof?.session) === session && Number(proof?.clock) > 0.7 && Number(proof?.peak) > 0
      },
      session,
      { timeout: 12000 }
    )
  }
  const checkLyrics = async () => {
    await w.waitForFunction(
      async () => {
        const s = await window.light.initial()
        return (
          s.lyricFormat === 'lrc' &&
          s.lines.length === 2 &&
          s.lines[0].time === 0.5 &&
          s.lines[0].text === '初见' &&
          s.lines[1].time === 4.25 &&
          s.lines[1].text === '重逢'
        )
      },
      null,
      { timeout: 5000 }
    )
  }
  const play = async (n) => send({ type: 'play', ids: [rows[n].id] })
  if (exclusive) {
    // Inspect signal energy before writing silence to the real WASAPI sink.
    await app.evaluate(({ ipcMain }) => {
      globalThis.energy = []
      ipcMain.prependListener('pcm', (_event, token, rate, bytes) => {
        const samples = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
        let sum = 0
        for (const sample of samples) sum += sample * sample
        globalThis.energy.push(Math.sqrt(sum / samples.length))
        bytes.fill(0)
      })
    })
    await send({ type: 'settings', patch: { output: 'exclusive', volume: 0.2, effectsOn: true } })
  }
  await play(4)
  await playing()
  const native = await read()
  assert.equal(native.actualQuality, 'DASH')
  assert.equal(native.mePlayback, undefined)
  assert.ok(!JSON.stringify(native).includes('temporary=example'))
  const peak = await w.evaluate(() => Number(document.querySelector('#audio-system').dataset.peak))
  assert.ok(Math.abs(peak - 587) < 30, 'Unexpected peak ' + peak)
  const noPage = () =>
    app.evaluate(({ webContents }) =>
      webContents.getAllWebContents().every((w) => !w.getURL().startsWith('https://www.missevan.com/'))
    )
  assert.ok(await noPage())
  if (exclusive) {
    assert.equal(native.prefs.output, 'exclusive')
    assert.ok(!native.outputFallback)
    assert.match(native.outputInfo, /WASAPI/)
    const energy = () => app.evaluate(() => globalThis.energy.slice(-15).reduce((a, b) => a + b, 0) / 15)
    const before = await energy()
    await send({ type: 'settings', patch: { eq: Array(10).fill(-9) } })
    await w.waitForTimeout(650)
    const after = await energy()
    assert.ok(before > 0.001 && after > 0 && after < before * 0.7, JSON.stringify({ before, after }))
    console.log('PASS DASH exclusive', native.outputInfo, { peak, before, after })
  }
  await send({ type: 'seek', time: 4.2, session: native.session })
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) > 4.3, null, {
    timeout: 2300
  })
  assert.ok(await noPage())
  await send({ type: 'stop' })
  await send({ type: 'settings', patch: { output: 'browser', eq: Array(10).fill(0) } })
  console.log('PASS clear DASH, main engine, seek and spectrum', peak)
  await play(0)
  await playing()
  assert.equal((await read()).actualQuality, 'HLS')
  assert.ok((await read()).time < 2)
  await send({ type: 'seek', time: 4, session: (await read()).session })
  await w.waitForFunction(
    () => Number(document.querySelector('#audio-system').dataset.clock) > 4.15,
    null,
    { timeout: 1800 }
  )
  await checkLyrics()
  await send({ type: 'download', id: rows[0].id })
  const job = await completedDownload(w)
  assert.equal(job.format, 'm4a')
  assert.ok(readFileSync(join(target, job.fileName)).equals(bytes))
  const lrc = '[00:04.25]重逢\n[00:00.50]初见\n'
  assert.equal(job.lyricFormat, 'lrc')
  assert.equal(readFileSync(join(target, job.fileName.replace(/\.m4a$/, '.lrc')), 'utf8'), lrc)
  await send({ type: 'downloadLyric', id: rows[0].id })
  const standalone = await completedDownload(w)
  assert.equal(standalone.kind, 'lyrics')
  assert.equal(readFileSync(join(target, standalone.fileName), 'utf8'), lrc)
  await send({ type: 'settings', patch: { autoSwitch: true } })
  // The synthetic provider owns a detached element, just like the site.
  // Only this isolated session serves the fixture. Never request a real license.
  const playerURL = 'https://www.missevan.com/sound/player?id=2'
  const before = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
  await app.evaluate(
    ({ session }, [url, sound]) => {
      session.fromPartition('me-player').protocol.handle('https', (request) => {
        if (request.url !== url) return new Response(null, { status: 404 })
        globalThis.requested.push('provider-player')
        if (globalThis.unavailable) return Response.error()
        const html =
          '<div id="pld-sound-2" class="pld-sound-active"></div>' +
          '<script>window.track = new Audio("data:audio/mp4;base64,' +
          sound +
          '");track.play()</script>'
        return new Response(html, { headers: { 'Content-Type': 'text/html' } })
      })
    },
    [playerURL, bytes.toString('base64')]
  )
  const transport = () =>
    app.evaluate(async ({ webContents }, url) => {
      const wc = webContents.getAllWebContents().find((w) => w.getURL() === url)
      return (
        wc &&
        wc.executeJavaScript(
          '({bridge:typeof window.light,paused:track.paused,time:track.currentTime,volume:track.volume,rate:track.playbackRate})'
        )
      )
    }, playerURL)
  async function waitForState(matches) {
    for (let i = 0; i < 90; i++) {
      const state = await read()
      if (matches(state)) return
      if (state.error) assert.fail(state.error)
      await w.waitForTimeout(100)
    }
    assert.fail('Timed out waiting for playback')
  }
  const ready = () => waitForState((s) => s.mePlayback === 'ready' && s.time > 0.35)
  await play(1)
  await ready()
  const requests = await app.evaluate(() => globalThis.requested)
  assert.ok(requests.includes('programme-match') && requests.indexOf('programme-match') < requests.indexOf('provider-player'))
  assert.match(await w.locator('.me-playback').getAttribute('aria-label'), /独占输出|exclusive output/)
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), before)
  assert.ok(!(await app.evaluate(() => globalThis.requested)).some((p) => p.includes('never')))
  assert.equal((await transport()).bridge, 'undefined')
  assert.equal((await read()).history[0], rows[1].id)
  await send({ type: 'toggle' })
  await send({ type: 'settings', patch: { speed: 1.5, volume: 0.25 } })
  await send({ type: 'seek', time: 2.5, session: (await read()).session })
  await w.waitForFunction(
    () => Math.abs(Number(document.querySelector('#audio-system').dataset.clock) - 2.5) < 0.05,
    null,
    { timeout: 3000 }
  )
  await w.waitForTimeout(250)
  const paused = await transport()
  assert.ok(paused.paused && Math.abs(paused.time - 2.5) < 0.05)
  assert.equal(paused.volume, 0.25)
  assert.equal(paused.rate, 1.5)
  await send({ type: 'toggle' })
  await waitForState((s) => s.time > 3)
  await send({ type: 'settings', patch: { speed: 1, autoSwitch: false } })
  await play(3)
  await playing()
  assert.equal((await read()).actualQuality, 'HLS')
  await send({ type: 'seek', time: 4, session: (await read()).session })
  await w.waitForFunction(
    () => Number(document.querySelector('#audio-system').dataset.clock) > 4.15,
    null,
    { timeout: 2300 }
  )
  assert.ok((await app.evaluate(() => globalThis.requested)).filter((p) => p === '/whole.mp4').length >= 3)
  await play(2)
  await playing()
  assert.equal(await transport(), undefined)
  await send({ type: 'settings', patch: { mode: 102 } })
  await send({ type: 'play', ids: [rows[1].id, rows[2].id], index: 0 })
  await ready()
  await send({ type: 'seek', time: 5.9, session: (await read()).session })
  await waitForState((s) => !s.mePlayback && s.history[0] === rows[2].id && s.playing)
  assert.equal(await transport(), undefined)
  await send({ type: 'settings', patch: { mode: 100 } })
  await play(1)
  await ready()
  await send({ type: 'seek', time: 5.9, session: (await read()).session })
  await waitForState((s) => !s.playing && !s.mePlayback && s.deferred && s.time === 0)
  await w.waitForFunction(() => Number(document.querySelector('#audio-system').dataset.clock) === 0)
  await send({ type: 'toggle' })
  await ready()
  assert.ok((await read()).time < 2)
  await send({ type: 'stop' })
  await waitForState((s) => !s.playing && !s.mePlayback)
  assert.equal(await transport(), undefined)
  await app.evaluate(() => {
    globalThis.unavailable = true
  })
  await play(1)
  await w.locator('.toast-source').waitFor({ timeout: 8000 })
  const failed = await read()
  assert.equal(failed.playbackErrorId, rows[1].id)
  assert.equal(failed.playing, false)
  assert.equal(failed.mePlayback, undefined)
  assert.equal(await transport(), undefined)
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('offline')
    }
  })
  await send({ type: 'playDownload', id: job.id })
  await playing()
  await checkLyrics()
  console.log('PASS ME timed comments, standalone LRC, companion lyrics and offline reopening')
  assert.deepEqual(errors, [])
  console.log(
    'PASS ME public HLS, protected main playback, seek, speed, volume, auto-next, failure, direct fallback and offline decode',
    parts.length,
    bytes.length
  )
} catch (error) {
  if (errors.length) console.log('Renderer errors', errors)
  const w = app.windows()[0]
  if (w)
    console.log(
      await w.evaluate(async () => {
        const s = await window.light.initial()
        return [s.session, s.mePlayback, s.error, s.actualQuality, s.playing, s.time, s.duration]
      })
    )
  console.log((await app.evaluate(() => globalThis.requested))?.slice(-15))
  throw error
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 })
}
