import { _electron as electron } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { sample } from '../helpers/hls-sample.mjs'

const dir = mkdtempSync(join(tmpdir(), '轻音 双轨 '))
const packaged = process.argv.includes('--packaged')
const gst = resolve('resources/gstreamer')
const bin = join(gst, 'bin')
const save = (name, data) => writeFileSync(join(dir, name), data)
const playlist = (name, body) =>
  save(
    name + '.m3u8',
    [
      '#EXTM3U',
      '#EXT-X-VERSION:7',
      '#EXT-X-TARGETDURATION:6',
      '#EXT-X-MEDIA-SEQUENCE:0',
      body,
      '#EXT-X-ENDLIST',
      ''
    ].join('\n')
  )

// Reuse the six-second video without adding any external media to the test suite.
sample(dir)
for (const hz of [440, 880]) {
  execFileSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'audiotestsrc',
      'wave=sine',
      'volume=0.08',
      'freq=' + hz,
      'num-buffers=280',
      'samplesperbuffer=1024',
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
      'location=' + hz + '.mp4'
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
  const audio = readFileSync(join(dir, hz + '.mp4'))
  const split = audio.indexOf('moof') - 4
  assert.ok(split > 0)
  save(hz + '-init.mp4', audio.subarray(0, split))
  save(hz + '.m4s', audio.subarray(split))
  playlist(hz, '#EXT-X-MAP:URI="' + hz + '-init.mp4"\n#EXTINF:6,\n' + hz + '.m4s')
}
for (const [lang, caption] of [
  ['zh', '落日'],
  ['en', 'Sunset']
]) {
  save(lang + '.vtt', 'WEBVTT\n\n00:00:00.001 --> 00:00:05.980\n' + caption + '\n\n')
  playlist(lang, '#EXTINF:6,\n' + lang + '.vtt')
}
const master = '多轨.m3u8'
save(
  master,
  [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="tones",NAME="440 Hz",LANGUAGE="zh",DEFAULT=YES,AUTOSELECT=YES,URI="440.m3u8"',
    '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="tones",NAME="880 Hz",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=YES,URI="880.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="text",NAME="中文",LANGUAGE="zh",DEFAULT=NO,AUTOSELECT=NO,URI="zh.m3u8"',
    '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="text",NAME="English",LANGUAGE="en",DEFAULT=NO,AUTOSELECT=NO,URI="en.m3u8"',
    '#EXT-X-STREAM-INF:BANDWIDTH=900000,RESOLUTION=320x192,CODECS="avc1.42C01E,mp4a.40.2",AUDIO="tones",SUBTITLES="text"',
    'stream.m3u8',
    ''
  ].join('\n')
)
const app = await electron.launch({
  args: packaged ? ['--mute-audio'] : [resolve('.'), '--mute-audio'],
  executablePath: packaged
    ? resolve(process.env.PACKAGED_EXE || 'dist/win-unpacked/LightMusic.exe')
    : undefined,
  env: { ...process.env, LIGHTMUSIC_PROFILE: join(dir, 'profile') }
})
try {
  const w = await app.firstWindow()
  w.setDefaultTimeout(9000)
  await w.waitForSelector('#audio-system', { state: 'attached' })
  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    },
    join(dir, master)
  )
  const send = (type) => w.evaluate((type) => window.light.send({ type }), type)
  await send('files')
  await w.locator('[data-track="多轨"]').dblclick()
  const peak = async (hz) => {
    await w.waitForFunction((target) => {
      const video = document.querySelector('video')
      return (
        video?.videoWidth === 320 &&
        !video.paused &&
        video.currentTime > 0.12 &&
        Math.abs(Number(document.querySelector('#audio-system').dataset.peak) - target) < 40
      )
    }, hz)
    console.log(
      'PASS decoded video and audio',
      await w.evaluate(() => [
        document.querySelector('video').currentTime,
        Number(document.querySelector('#audio-system').dataset.peak)
      ])
    )
  }
  await peak(440)
  const audio = w.getByLabel('Audio', { exact: true })
  const subtitles = w.getByLabel('Embedded subtitles', { exact: true })
  await audio.waitFor()
  await send('toggle')
  await w.waitForFunction(() => document.querySelector('video')?.paused)
  const time = await w.locator('video').evaluate((v) => v.currentTime)
  const caption = async (id, expected) => {
    await subtitles.selectOption(String(id))
    await w.waitForFunction((text) => {
      const tracks = [...document.querySelector('video').textTracks].filter((t) => t.mode === 'showing')
      if (!text) return tracks.length === 0
      return tracks.length === 1 && tracks[0].activeCues?.[0]?.text === text
    }, expected)
    console.log('PASS caption', expected || 'disabled')
  }
  await caption(0, '落日')
  await caption(1, 'Sunset')
  await caption(-1, '')
  assert.equal(await w.locator('video').evaluate((v) => v.currentTime), time)
  await audio.selectOption({ label: '880 Hz' })
  await send('toggle')
  await peak(880)
  await audio.selectOption({ label: '440 Hz' })
  await peak(440)
  await send('closeVideo')
  await w.locator('video').waitFor({ state: 'detached' })
  console.log('PASS multitrack HLS', packaged ? 'packaged' : 'workspace')
} finally {
  await app.close()
}
