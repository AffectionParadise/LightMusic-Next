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
try {
  const w = await app.firstWindow()
  await w.waitForSelector('main')
  const errors = []
  w.on('pageerror', (e) => errors.push(e.message))
  const send = (c) => w.evaluate((c) => window.light.send(c), c)
  await app.evaluate(
    ({ dialog }, [folder, parts]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
      globalThis.requested = []
      globalThis.fetch = async (input) => {
        const u = new URL(input.url || input)
        if (u.host !== 'www.missevan.com') return new Response(null, { status: 404 })
        globalThis.requested.push(u.pathname)
        if (u.pathname === '/sound/getsearch')
          return Response.json({
            success: true,
            info: {
              Datas: [1, 2, 3].map((id) => ({
                id,
                soundstr: '合成节目' + id,
                username: '测试台',
                duration: 6400,
                download: 1
              }))
            }
          })
        if (u.pathname === '/sound/getsound') {
          const id = u.searchParams.get('soundid')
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
      downloadLyrics: false
    }
  })
  await send({ type: 'chooseFolder' })
  const rows = await w.evaluate(async () => window.light.search('合成节目', 'ME', 1))
  assert.equal(rows.length, 3)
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
  const play = async (n) => send({ type: 'play', ids: [rows[n].id] })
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
  await send({ type: 'download', id: rows[0].id })
  const job = await completedDownload(w)
  assert.equal(job.format, 'm4a')
  assert.ok(readFileSync(join(target, job.fileName)).equals(bytes))
  await play(1)
  await w.waitForFunction(async () => /受保护/.test((await window.light.initial()).error), null, {
    timeout: 9000
  })
  assert.ok(!(await app.evaluate(() => globalThis.requested)).some((p) => p.includes('never')))
  await play(2)
  await playing()
  await app.evaluate(() => {
    globalThis.fetch = async () => {
      throw Error('offline')
    }
  })
  await send({ type: 'playDownload', id: job.id })
  await playing()
  assert.deepEqual(errors, [])
  console.log(
    'PASS ME search, public HLS, seek, protected stream, direct fallback, identical M4A and offline decode',
    parts.length,
    bytes.length
  )
} catch (error) {
  const w = app.windows()[0]
  if (w)
    console.log(
      await w.evaluate(async () => {
        const s = await window.light.initial()
        return [s.error, s.actualQuality, s.playing, s.time]
      })
    )
  console.log((await app.evaluate(() => globalThis.requested))?.slice(-15))
  throw error
} finally {
  await app.close()
  rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 })
}
