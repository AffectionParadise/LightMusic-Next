// Generate a disposable local catalogue with independently playable, distinct
// melodies and decoded PNG covers. All artefacts live below a new directory.
import { mkdirSync, mkdtempSync, writeFileSync, writeSync, openSync, closeSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { crc32, deflateSync } from 'node:zlib'
import { join, resolve } from 'node:path'
const count = Number(process.argv[2] ?? 100000)
if (!Number.isInteger(count) || count < 10 || count > 100000) throw Error('Expected 10–100000 tracks')
mkdirSync('.scratch', { recursive: true })
const dir = mkdtempSync(resolve('.scratch/queue-fixture-'))
console.log(dir)
const covers = join(dir, 'LightMusic Media Cache')
mkdirSync(covers)
function chunk(name, data) {
  const b = Buffer.alloc(12 + data.length)
  b.writeUInt32BE(data.length)
  b.write(name, 4)
  data.copy(b, 8)
  b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4)
  return b
}
const header = Buffer.alloc(13)
header.writeUInt32BE(256, 0)
header.writeUInt32BE(256, 4)
header[8] = 8
header[9] = 3
const start = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header)])
const end = chunk('IEND', Buffer.alloc(0))
const images = Array.from({ length: 32 }, (_, style) => {
  const pixels = Buffer.alloc(257 * 256)
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 256; x++) {
      const r = Math.hypot(x - 80 - style * 3, y - 128)
      pixels[y * 257 + x + 1] =
        r < 65 ? 1 + (Math.floor(r / 13) % 4) : 5 + (((x + (style % 5) * y) >> 5) % 3)
    }
  return Buffer.concat([chunk('IDAT', deflateSync(pixels)), end])
})
const digest = (b) => createHash('sha256').update(b).digest('hex')
function cover(i) {
  const colors = Buffer.alloc(24)
  for (let j = 0; j < 8; j++)
    colors.writeUIntBE(Math.imul(i + 1 + j * 10937, 0x9e3779) & 0xffffff, 3 * j, 3)
  const bytes = Buffer.concat([start, chunk('PLTE', colors), images[i % 32]])
  const file = digest(bytes) + '.png'
  writeFileSync(join(covers, file), bytes)
  return 'light://cover/' + file
}
const rate = 12000,
  len = rate / 2,
  seconds = 8
const notes = Array.from({ length: 32 }, (_, i) => {
  const b = Buffer.alloc(len)
  const hz = 146.83 * 2 ** (i / 12)
  for (let j = 0; j < len; j++) {
    const a = (j * 2 * Math.PI * hz) / rate
    b[j] =
      128 +
      Math.round(
        (Math.sin(a) * 22 + Math.sin(a * 2) * 6 + Math.sin(a * 3) * 3) *
          Math.min(1, j / 100, (len - j) / 350)
      )
  }
  return b
})
const wav = Buffer.alloc(44 + seconds * rate)
wav.write('RIFF')
wav.writeUInt32LE(wav.length - 8, 4)
wav.write('WAVEfmt ', 8)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(1, 22)
wav.writeUInt32LE(rate, 24)
wav.writeUInt32LE(rate, 28)
wav.writeUInt16LE(1, 32)
wav.writeUInt16LE(8, 34)
wav.write('data', 36)
wav.writeUInt32LE(wav.length - 44, 40)
const keys = [],
  queue = [],
  unique = new Set()
const file = openSync(join(dir, 'seed.json'), 'wx')
writeSync(file, '{"version":1,"data":{')
for (let i = 0; i < count; i++) {
  const id = digest('Queue ' + i)
  const no = String(i + 1).padStart(6, '0')
  const path = join(dir, 'music-' + Math.floor(i / 1000), no + '.wav')
  if (i % 1000 === 0) mkdirSync(join(dir, 'music-' + Math.floor(i / 1000)))
  // The first four base-32 digits encode the index without collisions.
  let seq = i
  for (let beat = 0; beat < 16; beat++) {
    if (beat === 4) seq = Math.imul(i + 17, 2654435761) >>> 0
    notes[(seq + beat * 7) % 32].copy(wav, 44 + beat * len)
    seq = beat < 4 ? seq >>> 5 : (Math.imul(seq, 1664525) + 1013904223) >>> 0
  }
  writeFileSync(path, wav)
  const title =
    ['星轨', '晨间', 'Summer', '桜の夜', '雨巷', '远航', '归途', 'Blue'][i % 8] +
    ' ' +
    no +
    (i % 19 === 0 ? ' · 长标题现场录制试听版本 (Live recording deluxe edition)' : '')
  const data = {
    id,
    title,
    path,
    filename: no + '.wav',
    album: 'Album ' + Math.floor(i / 10),
    artist: '演奏者 ' + (i % 5000),
    duration: seconds,
    format: 'WAV',
    cover: cover(i),
    coverChecked: true,
    qualityChecked: true
  }
  unique.add(data.cover)
  keys.push(id)
  queue.push({ key: 'q' + no, id })
  writeSync(file, (i ? ',' : '') + JSON.stringify(id) + ':' + JSON.stringify(data))
  if ((i + 1) % 10000 === 0) console.log('records', i + 1)
}
const prefs = {
  mode: 102,
  output: 'browser',
  preload: true,
  autoResume: false,
  onlineLyrics: false,
  autoCheckUpdates: false,
  reduce: true,
  suggest: false,
  hotSearch: false,
  skipFailed: false,
  followOS: false,
  transition: 'normal'
}
writeSync(
  file,
  '},' +
    JSON.stringify({
      lists: [
        { id: 'local', kind: 'local', title: '本地音乐', ids: keys },
        { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
      ],
      queue,
      current: queue[0].key,
      prefs
    }).slice(1)
)
closeSync(file)
if (unique.size !== count || new Set(keys).size !== count) throw Error('Duplicate fixture')
console.log('Generated:', count, 'tracks and', unique.size, 'covers')
