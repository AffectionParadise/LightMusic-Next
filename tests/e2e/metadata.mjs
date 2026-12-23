import { Worker } from 'node:worker_threads'
import { parseFile } from 'music-metadata'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, delimiter } from 'node:path'
import { javaRoot } from '../../scripts/java-root.mjs'
import { payloadHash } from '../reference/download-reference.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
const profile = mkdtempSync(join(tmpdir(), 'LightMusic 标签 '))
const dir = profile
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

const gst = resolve('resources/gstreamer'),
  bin = join(gst, 'bin')
function encode(ext, encoder) {
  const path = join(profile, 'fixture.' + ext)
  execFileSync(
    join(bin, 'gst-launch-1.0.exe'),
    [
      '-q',
      'audiotestsrc',
      'num-buffers=120',
      '!',
      'audioconvert',
      '!',
      ...encoder.split(' '),
      '!',
      'filesink',
      'location=fixture.' + ext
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
        GST_REGISTRY: join(profile, 'extra.bin')
      }
    }
  )
  return path
}

const wavPath = wav('中文', 330)
const mp3Path = join(profile, 'demo.mp3')
const frame = Buffer.alloc(417)
frame.set([255, 251, 144, 100])
writeFileSync(mp3Path, Buffer.concat(Array(190).fill(frame)))
const flacPath = encode('flac', 'flacenc')
const files = [
  wavPath,
  mp3Path,
  flacPath,
  encode('aiff', 'aiffmux'),
  encode('ogg', 'vorbisenc ! oggmux'),
  encode('opus', 'opusenc ! oggmux'),
  encode('m4a', 'avenc_aac ! mp4mux')
]
const task = (files, patch, download = false) =>
  new Promise((ok, bad) => {
    const w = new Worker(resolve('out/main/metadata.js'), {
      workerData: { files, patch, download },
      env: { ...process.env, LIGHTMUSIC_TAG_TEST: '1' }
    })
    w.once('message', ok)
    w.once('error', bad)
    w.once('exit', () => bad(new Error('Unexpected exit')))
  })
const cover =
  'data:image/png;base64,' + readFileSync('resources/theme/images/default.png').toString('base64')
const fields = {
  title: '长夜',
  artist: '青山',
  album: '雨',
  albumArtist: '青山乐团',
  composer: '李明',
  conductor: '王宇',
  track: '2',
  trackCount: '12',
  disc: '1',
  discCount: '2',
  version: '现场',
  genre: '摇滚',
  year: '2020',
  rating: '208',
  bpm: '120',
  key: 'C',
  lyricist: '白云',
  recordLabel: '湖畔',
  copyright: '© 2020',
  language: 'zho',
  country: '中国',
  mood: '安静',
  occasion: '晨间',
  lyrics: '[00:02]你好\n[00:05]再会',
  comment: '测试'
}
const original = files.map((path) => readFileSync(path))
const copies = (name) =>
  files.map((file, i) => {
    const path = join(profile, name + '.part.' + file.split('.').pop())
    writeFileSync(path, original[i])
    return path
  })
const fresh = copies('new')
const download = { title: '海岸', artist: '青山', album: '风声' }
assert.deepEqual(await task(fresh, { ...download, cover }, true), fresh)
const tags = async (path) => {
  const { common } = await parseFile(path)
  return {
    title: common.title,
    artist: common.artist,
    album: common.album,
    cover: common.picture?.[0]?.format,
    lyrics: common.lyrics?.length || 0
  }
}
for (const [i, path] of fresh.entries()) {
  assert.deepEqual(await tags(path), { ...download, cover: 'image/png', lyrics: 0 }, path)
  if (/\.(mp3|flac|m4a)$/.test(path)) {
    const payload = payloadHash(original[i])
    assert.ok(payload, path)
    assert.equal(payloadHash(readFileSync(path)), payload, path)
  }
}
console.log('PASS automatic tags on seven new audio files')
const embedded = copies('embedded')
assert.deepEqual(await task(embedded, { ...download, cover, lyrics: fields.lyrics }, true), embedded)
for (const [i, path] of embedded.entries()) {
  const check = await task([path])
  assert.equal(check.values.lyrics.replaceAll('\r\n', '\n'), fields.lyrics)
  assert.equal((await tags(path)).cover, 'image/png')
  if (/\.(mp3|flac|m4a)$/.test(path)) {
    assert.equal(payloadHash(readFileSync(path)), payloadHash(original[i]))
  }
}
console.log('PASS embedded download lyrics, cover and audio payload')

if (process.argv.includes('--java')) {
  const reference = copies('java')
  const classpath = ['classes', 'runtime-lib/*'].map((p) => join(javaRoot(), 'target', p)).join(delimiter)
  execFileSync(
    process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', 'java') : 'java',
    [
      '-Djava.awt.headless=true',
      '-Dfile.encoding=UTF-8',
      '-cp',
      classpath,
      resolve('tests/reference/DownloadMetadataReference.java'),
      resolve('resources/theme/images/default.png'),
      // Java's jaudiotagger 3.0.1 has no .opus reader. Electron tests Opus above.
      download.title,
      download.artist,
      download.album,
      ...reference.filter((p) => !p.endsWith('.opus'))
    ],
    { cwd: profile, timeout: 45000, windowsHide: true }
  )
  for (const [i, path] of reference.entries()) {
    if (path.endsWith('.opus')) continue
    assert.deepEqual(await tags(fresh[i]), await tags(path), path)
  }
  console.log('PASS Java MediaUtil download tags for WAV, MP3, FLAC, AIFF, Ogg Vorbis and M4A')
}
const written = await task(files, { ...fields, cover })
console.log(
  'Wrote',
  written.map((path) => path.split('.').pop())
)
assert.deepEqual(written, files)

// The automatic writer operates on new, private copies only. Lyrics, other
// fields and existing artwork survive when the provider has no cover.
const staged = files.map((path) => {
  const copy = join(profile, 'audio.part.' + path.split('.').pop())
  writeFileSync(copy, readFileSync(path))
  return copy
})
const song = { title: '海岸', artist: 'AC/DC / 歌手乙', album: '风声' }
assert.deepEqual(await task(staged, song, true), staged)
assert.deepEqual((await task(staged)).values, { ...fields, ...song })
for (const path of staged) {
  const { common } = await parseFile(path)
  for (const [key, expected] of Object.entries(song)) assert.equal(common[key], expected, path)
  assert.equal(common.picture?.[0].format, 'image/png', path)
}
assert.deepEqual(await task(staged, { ...song, album: '' }, true), staged)
assert.equal((await task(staged)).values.album, '')
assert(!readdirSync(profile).some((n) => n.includes('.part.') && n.endsWith('.bak')))
console.log('PASS download tags, artist credits, album removal and preservation of artwork and other tags')
const m4a = files.at(-1)
const bytes = readFileSync(m4a)
const covr = bytes.indexOf('covr')
const data = bytes.indexOf('data', covr)
assert.ok(covr > 0 && data > covr)
bytes.writeUInt32BE(0, data + 4)
const alternate = join(profile, '未指定图片类型.M4A')
writeFileSync(alternate, bytes)
function scan(roots, minimum = 0) {
  return new Promise((ok, bad) => {
    const worker = new Worker(resolve('out/main/scan.js'), {
      workerData: { roots, dir, recursive: false, minimum }
    })
    worker.once('message', ok)
    worker.once('error', bad)
    worker.once('exit', () => bad(Error('Missing scan result')))
  })
}
const ogg = files.find((path) => path.endsWith('.ogg'))
const disguised = join(profile, '误标.MP3')
writeFileSync(disguised, readFileSync(ogg))
const [reference, detected] = await scan([ogg, disguised], 1)
assert.equal(detected.format, 'OGG')
assert.ok(detected.duration > 1)
for (const key of ['title', 'artist', 'album', 'duration', 'sampleRate', 'channels', 'cover'])
  assert.equal(detected[key], reference[key], key)
assert.equal((await task([disguised])).values.artist, fields.artist)
assert.deepEqual(await task([disguised], { mood: '舒缓' }), [disguised])
assert.equal((await task([disguised])).values.mood, '舒缓')
assert.equal((await scan([disguised]))[0].duration, reference.duration)
assert.equal(readFileSync(disguised).toString('ascii', 0, 4), 'OggS')
console.log('PASS Ogg with MP3 suffix, duration filtering and native tag editing')
const scanned = await scan([m4a, alternate])
assert.equal(scanned.length, 2)
assert.match(scanned[0].cover, /^light:\/\/cover\/[a-f0-9]{64}\.png$/)
assert.equal(scanned[1].cover, scanned[0].cover)
assert.deepEqual(
  readFileSync(join(dir, scanned[1].cover.split('/').at(-1))),
  readFileSync('resources/theme/images/default.png')
)
assert.deepEqual(readFileSync(alternate), bytes)
if (process.argv.includes('--repair')) {
  const { _electron: electron } = await import('playwright')
  const upgrade = mkdtempSync(join(tmpdir(), 'LightMusic 升级 '))
  const old = { ...scanned[1], cover: undefined, coverChecked: undefined, title: '保留手动标题' }
  const misread = {
    ...detected, format: 'MP3', duration: 0.093, title: '误标', tagTitle: '', artist: '', album: '',
    sampleRate: 22050, bitrate: 24000, qualityChecked: true
  }
  const db = join(upgrade, 'library.json')
  const stale = { ...scanned[0], cover: 'light://cover/' + '0'.repeat(64) + '.png' }
  writeFileSync(
    db,
    JSON.stringify({
      version: 1,
      data: { [old.id]: old, [stale.id]: stale, [misread.id]: misread },
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: [old.id, stale.id, misread.id] },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
      ]
    })
  )
  const env = { ...process.env, LIGHTMUSIC_PROFILE: upgrade, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({ args: [resolve('.'), '--mute-audio'], env })
  try {
    const w = await app.firstWindow()
    await w.waitForSelector('main')
    await w.waitForFunction(async (id) => (await window.light.initial()).tracks[id]?.cover, old.id, {
      timeout: 10000
    })
    const repaired = await w.evaluate(async (id) => {
      const track = (await window.light.initial()).tracks[id]
      const image = new Image()
      image.src = track.cover
      await image.decode().catch(() => {
        throw Error('Failed to decode ' + track.cover + ' from ' + location.href)
      })
      return { cover: track.cover, title: track.title }
    }, old.id)
    assert.deepEqual(repaired, { cover: scanned[0].cover, title: old.title })
    const audio = await w.evaluate(async (id) => {
      const { title, artist, duration, format } = (await window.light.initial()).tracks[id]
      const r = await fetch('light://media/' + id, { headers: { Range: 'bytes=0-3' } })
      return { title, artist, duration, format, mime: r.headers.get('content-type'), magic: await r.text() }
    }, misread.id)
    assert.deepEqual(audio, {
      title: fields.title, artist: fields.artist, duration: reference.duration, format: 'OGG',
      mime: 'audio/ogg', magic: 'OggS'
    })
  } finally {
    await app.close()
  }
  const saved = JSON.parse(readFileSync(db, 'utf8'))
  assert.equal(saved.data[old.id].coverChecked, true)
  assert.equal(saved.data[misread.id].duration, reference.duration)
  assert.equal(saved.data[misread.id].format, 'OGG')
  assert.equal(saved.data[stale.id].cover, scanned[0].cover)
  assert.deepEqual(readFileSync(alternate), bytes)
  console.log(
    'PASS M4A repair, image decoding, title retention, cache persistence and unchanged source bytes'
  )
}
assert.deepEqual((await task(files)).values, fields)
for (const [i, file] of files.entries()) {
  const backup = readdirSync(profile).find(
    (n) => join(profile, n).startsWith(file + '.lightmusic-') && n.endsWith('.bak')
  )
  assert(backup && readFileSync(join(profile, backup)).equals(original[i]))
}
assert.deepEqual(await task([wavPath], { title: '另一首' }), [wavPath])
const shared = await task(files)
assert.equal(shared.values.title, undefined)
assert.equal(shared.values.album, fields.album)
assert.equal(shared.read, files.length)
assert.deepEqual(
  await task(files, { cover: '', lyrics: '', year: '', bpm: '', rating: '', country: '' }),
  files
)
const cleared = await task(files)
assert.equal(cleared.values.lyrics, '')
assert.equal(cleared.values.comment, fields.comment)
assert(!readdirSync(profile).some((n) => n.startsWith('.lm-')))
console.log('PASS metadata roundtrip, mixed values, backups and removals')
