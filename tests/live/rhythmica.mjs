// Local originals only. Sources and arguments in docs/reports/rhythmica-projects.md.
// No song text, audio, or executable is bundled or sent to another service.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { unzipSync } from 'fflate'
import { createServer } from 'vite'

const [projects, windows, mac] = process.argv.slice(2)
assert.ok(
  projects && windows && mac,
  'Expected nicokara_project directory, joyhack_win.zip and joyhack.zip'
)
const samples = [
  [
    'Graceful Anomaly/佐倉紗織 - Graceful Anomaly.rlf',
    '佐倉紗織 - Graceful Anomaly.lrc',
    46,
    503,
    '3752dcdaae214cdd9cab7e8bb1523899a1bc9c0856f63fe39157942cf917649f'
  ],
  [
    'Re-promise/main.rlf',
    'main.lrc',
    40,
    418,
    '6ff8b5f6a1a98bf85056a5812e93e4016710b00904a4973a17eccc8a30417ffd'
  ],
  [
    'Sugar Ripple/backup.rlf',
    null,
    49,
    485,
    'f638d473e47754b90346e72156a239bed94366d7e39682d2b44e65c13ac2b413'
  ],
  [
    'Sugar Ripple/佐倉紗織 - Sugar Ripple.rlf',
    '佐倉紗織 - Sugar Ripple.lrc',
    51,
    485,
    '9192fb353b9a90c7f97d8548e6fcbc4fb9b18a60a9fd9b6659ca99e1f02e7068'
  ],
  [
    'きらきらエブリディ/all.rlf',
    'audio.lrc',
    45,
    416,
    '568e3de3602686b72fa06339ce601577127c1d301d3c28de91fe1fd4cb492429'
  ],
  [
    'なかよし!〇!なかよし!/all.rlf',
    'all.lrc',
    71,
    646,
    'aaf84ebf4640a0d34609e1d9410aa436333ad234efe464f6cdfc5a08965c66d7'
  ],
  [
    'ユメウツツ→ハッピータイム/lyric.rlf',
    'MV.lrc',
    64,
    629,
    '00a18a9ffacc3b181f9b74ebde90d6a6bf57d96052337f8ed385a8820b5921e6'
  ],
  [
    '夢と色でできている/main.rlf',
    'main.lrc',
    64,
    607,
    'faaa5b33f4d3b187f9ed837ef899c66e7f29beff314731bd887d061e07fdf0e5'
  ],
  [
    '思い出のカケラ/main.rlf',
    'ruby.lrc',
    50,
    506,
    '24e0f8e77947397bcf532337d067d19004a3ac7c782fecc4ac52b94560d241a8'
  ],
  [
    '思い出のカケラ/music.rlf',
    null,
    35,
    351,
    '30df037cbb5ce7a1c2b86087f6959ddbd640c3c8bc47805c643fb0fb7184cdca'
  ],
  [
    '恋と魔法のセカイで/all.rlf',
    'all.lrc',
    54,
    593,
    'e183fb8a2781ac521a96a12562bc59996c2ef20e5eed91f82f72a443c6dbacd8'
  ]
]
const sha = (value) => createHash('sha256').update(value).digest('hex')
const ms = (time) => Math.round(time * 1000)
const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-rlf-'))
try {
  const { readLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  async function read(file) {
    const d = await readLyrics(file)
    return parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((l) => !l.kind)
  }
  for (const [name, reference, count, tokens, expected] of samples) {
    const file = join(projects, name)
    const lines = await read(file)
    const voices = lines.flatMap((l) => [l, ...(l.backing ?? [])])
    const words = voices.flatMap((l) => l.words)
    assert.equal(lines.length, count)
    assert.equal(words.length, tokens)
    assert.ok(lines.every((l, i) => l.time >= 0 && (!i || l.time >= lines[i - 1].time)))
    assert.ok(words.every((w) => w.startTime >= 0 && w.endTime >= w.startTime))
    // Fixed across runs, including the two works in progress with no matching export.
    const signature = [
      lines.map((l) => [l.text, l.before, l.after, l.backing?.map((b) => b.text)]),
      voices.map((l) => l.furigana),
      voices.map((l) => [ms(l.time), ms(l.endTime)]),
      words.map((w) => [ms(w.startTime), ms(w.endTime)]),
      words.map((w) => w.text)
    ]
    assert.equal(sha(JSON.stringify(signature)), expected, name)
    if (reference) {
      const lrc = await read(join(dirname(file), reference))
      assert.equal(sha(JSON.stringify(lines)), sha(JSON.stringify(lrc)), name + ' and LRC disagree')
    }
    if (name.endsWith('music.rlf')) assert.equal(lines.at(-1).after.length, 15)
    if (name.endsWith('backup.rlf')) assert.equal(ms(lines.at(-1).endTime), 277790)
    if (name.startsWith('なかよし'))
      assert.deepEqual(
        lines
          .filter((l) => l.backing)
          .map((l) => [l.time, l.endTime, l.backing[0].time, l.backing[0].endTime]),
        [
          [135.89, 139.23, 137.78, 140.39],
          [139.75, 143.04, 141.64, 143.88]
        ]
      )
    console.log(
      name,
      lines.length,
      words.length,
      voices.reduce((n, l) => n + (l.furigana?.length ?? 0), 0),
      reference ? 'paired' : 'project'
    )
  }
  for (const [path, done, draft] of [
    [
      windows,
      '360aae43a996e5a2398eb9d39fc304b5d0f37e0e6c017dbcb4b07b20565fb056',
      '23ae3e09eb6d56a88f263d927825fcd87bd6f8295de4d4af77f25b4983d183a5'
    ],
    [
      mac,
      '53056f0075597ec66cc86739a6a7be91277e22d455ea473e4d6d2aa4feec9982',
      'c293eccecf8874b5d9fb426af0c372dadb1e8baf68f9c2e8db7bf466bba37529'
    ]
  ]) {
    const files = Object.values(
      unzipSync(readFileSync(path), { filter: (e) => e.name.endsWith('.txt') && e.originalSize <= 1024 })
    )
    for (const hash of [done, draft]) {
      const source = files.find((bytes) => sha(bytes) === hash)
      assert.ok(source, 'Expected JoyHack Rec sample missing')
      const file = join(tmp.path, hash + '.txt')
      writeFileSync(file, source)
      const lines = await read(file)
      const bodies = lines.flatMap((l) => [l.text, ...(l.after ?? [])])
      const ref = new TextDecoder('shift_jis')
        .decode(source)
        .split(/[\r\n]+/)
        .slice(14)
        .filter(Boolean)
      assert.equal(lines.length, hash === done ? 7 : 2)
      assert.equal(bodies.length, 7)
      assert.equal(lines.flatMap((l) => l.words).length, hash === done ? 21 : 10)
      for (const [i, row] of ref.entries()) {
        const [body, clock] = row.split('\t<time>')
        const cells = body.split('\t')
        assert.ok(cells.join('') === bodies[i])
        if (i >= lines.length) {
          assert.ok(!clock.trim())
          continue
        }
        const marks = clock.split('\t').map((t) => {
          const [m, s, f] = t.split(':').map(Number)
          return Math.round((m * 60 + s + f / 60) * 1000)
        })
        assert.deepEqual(
          lines[i].words.map((w) => [ms(w.startTime), ms(w.endTime)]),
          cells.flatMap((c, j) => (c ? [[marks[j], marks[j + 1]]] : []))
        )
      }
      console.log('JoyHack', hash.slice(0, 8), lines.length, bodies.length, ms(lines.at(-1).endTime))
    }
  }
} finally {
  tmp.remove()
  await dev.close()
}
