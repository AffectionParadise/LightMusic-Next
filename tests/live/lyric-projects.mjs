// Public LRCv2 examples are downloaded on demand. For locally installed
// PowerKaraoke examples and the independent HSP writer, pass the two paths
// described in docs/reports/lyric-projects.md. No song text leaves the machine.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'vite'

const sha = (value) => createHash('sha256').update(value).digest('hex')
const ms = (time) => Math.round(time * 1000)
const asMs = (s) => {
  const [minutes, seconds] = s.split(':')
  return Math.round(Number(minutes) * 60000 + Number(seconds) * 1000)
}
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-projects-'))
try {
  const { readLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  async function read(path) {
    const d = await readLyrics(path)
    const lines = parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
    const words = lines.flatMap((l) => l.words)
    assert.ok(lines.length > 0 && lines.every((l) => l.time >= 0 && (!l.endTime || l.endTime > l.time)))
    assert.ok(words.every((w) => w.startTime >= 0 && w.endTime >= w.startTime))
    return { lines, words, body: lines.map((l) => l.text).join('\n') }
  }
  const [examples, native, cache] = process.argv.slice(2)
  if (examples) {
    // Hash every line and every independent start/end pair in the two
    // version 11 tables. The installer and the media files are never opened.
    for (const [file, hash, bodyHash, clockHash, count] of [
      [
        'mary.pk2',
        '919643c2942f54e7969d3dfad21e20330ef9f207d670c122cee6f4c2ec34880b',
        '7d1952836c9301a110830cb428816272360c9b3467fe6c616a2378054a3ccc82',
        '0f5af56ea15104a0bc14e745af10a73ddf79f3c4de63aef32164a5e15561e628',
        91
      ],
      [
        'nobody knows you.pk2',
        'a3f294e18eed43680392a159514fbf948fe92645d0e423c533b0b53d5fe14b5c',
        '1bd0cb29c28497d26591f58f2c27ff5e61942ffe032a20333c02e4d63bee1afc',
        'b692e282fb486d8924d648822aa8810bf747371a82683eb655f146485ea1ba67',
        128
      ]
    ]) {
      const path = join(examples, file)
      assert.equal(sha(readFileSync(path)), hash, 'Different sample version')
      const { lines, words, body } = await read(path)
      assert.equal(lines.length, 16)
      assert.equal(words.length, count)
      assert.equal(sha(body), bodyHash)
      assert.equal(sha(JSON.stringify(words.map((w) => [ms(w.startTime), ms(w.endTime)]))), clockHash)
      if (file.startsWith('nobody')) {
        const reference = readFileSync(join(examples, 'nobody knows you.txt'), 'utf8').trim().split(/\r?\n/)
        assert.equal(reference.length, lines.length)
        assert.ok(lines.every((l, i) => l.text === reference[i]))
      }
      console.log(file, lines.length, words.length, ms(lines[0].time), ms(lines.at(-1).endTime))
    }
  } else console.log('PK2 not requested')
  if (native) {
    const { lines, words, body } = await read(native)
    assert.equal(body, '海風\nBC')
    assert.equal(lines[0].furigana[0].reading, 'umi')
    assert.deepEqual(
      words.map((w) => [ms(w.startTime), ms(w.endTime)]),
      [
        [0, 1250],
        [1250, 2100],
        [3000, 4750]
      ]
    )
    console.log('RLF', lines.length, words.length)
  } else console.log('RLF not requested')
  const base =
    'https://raw.githubusercontent.com/marz1877/LRCv2/b6a2e840d6ae71253db398f5c349203e03d82911/Example/'
  for (const [type, name, hash, bodyHash, expected] of [
    [
      'words',
      'Full Song Word-by-Word.lrc2',
      '32cd1532f20726dfd0a2ec9cf47a0d011f1412dff346a249bee463b778696550',
      '571fa1ec9e3c7bab1927d96d8e783f0e47cfa123351485524cc015d580cf98fe',
      70
    ],
    [
      'meaning',
      'FullSong-meaning with-hyperlink_&_Per_line_sync.lrc2',
      'eb35c053241c97b34f44b263c05d74577a11e07d13121ba108df94fc47936b01',
      '43d18eb18fff75be6b497eae82234267599043a45f32ca73c13ad47a119e11b0',
      40
    ],
    [
      'singers',
      'Multi_Singer.lrc2',
      '2b87d2d7e6f031777a9a78f7526c0bddb1e79f5b73207c5a1671fda76ac0574e',
      'd3ad7c1e105b7eafcfc4ecf7881afd5f68b3bcce69671c5be8b6b0be63d2d268',
      41
    ]
  ]) {
    const file = join(cache || tmp.path, name)
    if (!cache) {
      const response = await fetch(base + encodeURIComponent(name), { signal: AbortSignal.timeout(20000) })
      assert.equal(response.status, 200)
      writeFileSync(file, new Uint8Array(await response.arrayBuffer()))
    }
    const data = readFileSync(file)
    assert.equal(sha(data), hash, 'Different LRCv2 example version')
    const source = data.toString('utf8')
    const { lines, words, body } = await read(file)
    assert.equal(lines.length, expected)
    assert.equal(sha(body), bodyHash)
    const starts = Array.from(source.matchAll(/^<([\d:.]+)>/gm), (m) => asMs(m[1]))
    assert.deepEqual(
      lines.map((l) => ms(l.time)),
      starts.slice(0, expected)
    )
    if (type === 'words') {
      const pairs = Array.from(source.matchAll(/<([\d:.]+)>([^<>]+)<\/([\d:.]+)>/g))
      assert.equal(pairs.length, 450)
      assert.equal(words.length, pairs.length)
      assert.ok(
        words.every(
          (w, i) =>
            ms(w.startTime) === asMs(pairs[i][1]) &&
            ms(w.endTime) === asMs(pairs[i][3]) &&
            w.text.trim() === pairs[i][2].trim()
        )
      )
    } else if (type === 'singers') {
      assert.equal(words.length, 0)
      const singers = Array.from(source.matchAll(/<s:([^>]+)>/g), (m) => m[1])
      assert.deepEqual(
        lines.map((l) => l.agent),
        singers
      )
      assert.equal(lines.filter((l) => l.time === 18).length, 2)
      assert.equal(lines.find((l) => l.time === 18 && l.agent === 'All').endTime, 20)
    } else {
      assert.equal(words.length, 0)
      assert.equal(lines.find((l) => l.time === 148.78).endTime, undefined)
      assert.equal(lines.at(-1).endTime, 226.74)
    }
    console.log('LRCv2', type, lines.length, words.length)
  }
} finally {
  tmp.remove()
  await dev.close()
}
