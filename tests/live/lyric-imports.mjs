import { createServer } from 'vite'
import { mkdtempDisposableSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'

const dev = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null, ws: false },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
})
const tmp = mkdtempDisposableSync(join(tmpdir(), 'lm-publyrics-'))
try {
  const { readLyrics } = await dev.ssrLoadModule('/src/services/lyrics/localLyrics.ts')
  const { parseLyric } = await dev.ssrLoadModule('/src/core/lyrics.ts')
  async function get(url, name) {
    const r = await fetch(url.startsWith('https:') ? url : 'https://raw.githubusercontent.com/' + url, {
      signal: AbortSignal.timeout(20000)
    })
    if (!r.ok) throw Error('Sample unavailable ' + r.status)
    const body = Buffer.from(await r.arrayBuffer())
    assert.ok(body.length < 4000000)
    writeFileSync(join(tmp.path, name), body)
    return body.toString().replace(/^\uFEFF/, '')
  }
  async function read(name) {
    const d = await readLyrics(join(tmp.path, name))
    return parseLyric(d.lyric, d.translation, d.roman, d.voices, d.kana).filter((x) => !x.kind)
  }
  const raw = JSON.parse(
    await get(
      'kengwang/ALRC/9f5afe5ba3/examples/csharp/ALRC/ALRC.Tests/Case/alrc/sayonarahikari.alrc',
      'case.alrc'
    )
  )
  const lines = await read('case.alrc')
  const notes = raw.l.flatMap((x) => x.w ?? [])
  const words = lines.flatMap((l) => [l, ...(l.backing ?? [])]).flatMap((l) => l.words)
  console.log('ALRC', raw.l.length, lines.length, notes.length, words.length)
  const check = (l, p) =>
    Math.round(l.startTime * 1000) === p.f && Math.round(l.endTime * 1000) === p.t && l.text === p.w
  assert.ok(notes.length === words.length && words.every((w, i) => check(w, notes[i])))
  const sxf = JSON.parse(
    await get('sonoxus/sxf/00d43ca62e/examples/02-line-synced-translations.sxf', 'case.sxf')
  )
  const rich = await read('case.sxf')
  assert.ok(
    rich.length === sxf.lyrics.length &&
      rich.every(
        (l, i) =>
          l.text === sxf.lyrics[i].text &&
          l.time === sxf.lyrics[i].start / 1000 &&
          l.endTime === sxf.lyrics[i].end / 1000 &&
          l.sub === sxf.lyrics[i].translations[0].text
      )
  )
  console.log('SXF', rich.length)
  const prefix = 'f90/jamendolyrics/f093b7a74e/'
  const name = 'Avercage_-_Embers'
  const rows = (await get(prefix + 'annotations/lines/' + name + '.csv', 'lines.csv'))
    .trim()
    .split('\n')
    .slice(1)
  const original = await read('lines.csv')
  console.log('Jamendo lines', original.length)
  assert.ok(original.length === rows.length)
  for (const [i, r] of rows.entries()) {
    const [a, b, ...rest] = r.split(',')
    const l = original[i]
    assert.equal(Math.round(l.time * 1000), Math.round(Number(a) * 1000))
    assert.equal(Math.round(l.endTime * 1000), Math.round(Number(b) * 1000))
    assert.ok(l.text.trim() === rest.join(',').trim().replace(/^"|"$/g, ''), 'Jamendo line ' + i)
  }
  const csv = (await get(prefix + 'annotations/words/' + name + '.csv', 'song.csv'))
    .trim()
    .split('\n')
    .slice(1)
  await assert.rejects(read('song.csv'))
  const list = (await get(prefix + 'lyrics/' + name + '.words.txt', 'song.words.txt')).trim().split(/\r?\n/)
  const timed = await read('song.csv'),
    all = timed.flatMap((r) => r.words)
  console.log('Jamendo words', list.length, csv.length, all.length, timed.length)
  assert.ok(
    timed.length === original.length &&
      all.length === list.length &&
      all.every((w, i) => {
        const [start, end] = csv[i].split(',').map((n) => Math.round(Number(n) * 1000))
        return check({ ...w, text: w.text.trim() }, { f: start, t: end, w: list[i].trim() })
      })
  )
  const gp = 'CoderLine/alphaTab/7e56b9ff5a/packages/alphatab/test-data/'
  const count = async (name, n) => {
    const result = await read(name)
    const timed = result.flatMap((l) => l.words)
    assert.equal(timed.length, n)
    assert.ok(timed.every((w) => w.startTime >= 0 && w.endTime > w.startTime))
    console.log(name, timed.length)
    return timed
  }
  await get(gp + 'guitarpro4/notes.gp4', 'notes.gp4')
  await assert.rejects(read('notes.gp4'))
  const gp4 = readFileSync(join(tmp.path, 'notes.gp4'))
  // The upstream note exercise has an empty verse slot. Add original test lyrics only.
  assert.equal(gp4.readInt32LE(84), 0)
  gp4.writeInt32LE(1, 76)
  gp4.writeInt32LE(8, 84)
  writeFileSync(
    join(tmp.path, 'track.gp4'),
    Buffer.concat([gp4.subarray(0, 88), Buffer.from('Sea Wind'), gp4.subarray(88)])
  )
  assert.ok((await count('track.gp4', 2)).map((w) => w.text.trim()).join(' ') === 'Sea Wind')
  for (const [path, name, n] of [
    ['guitarpro5/beat-text-lyrics.gp5', 'track.gp5', 29],
    ['guitarpro8/lyrics-placement-above-score-tab.gp', 'eight.gp', 4],
    ['guitarpro7/beat-lyrics.gp', 'seven.gp', 6]
  ]) {
    await get(gp + path, name)
    await count(name, n)
  }
  // Repack the test score into uncompressed GPX sectors and compare every beat.
  const xml = unzipSync(readFileSync(join(tmp.path, 'seven.gp')))['Content/score.gpif']
  const header = Buffer.alloc(8192)
  header.writeInt32LE(2, 4096)
  header.write('score.gpif', 4100)
  header.writeInt32LE(xml.length, 4236)
  for (let i = 0; i < Math.ceil(xml.length / 4096); i++) header.writeInt32LE(2 + i, 4244 + 4 * i)
  writeFileSync(
    join(tmp.path, 'six.gpx'),
    Buffer.concat([Buffer.from('BCFS'), header, xml, Buffer.alloc(4096)])
  )
  const six = await count('six.gpx', 6)
  assert.deepEqual(
    six,
    (await read('seven.gp')).flatMap((l) => l.words)
  )
  const ol = 'https://gitlab.com/openlp/openlp/-/raw/master/tests/resources/songs/'
  const normalize = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  for (const [file, expected] of [
    ['openlp/songs-1.9.7.sqlite', 'openlp/songs-1.9.7.json'],
    ['datasoul/Amazing%20Grace.song', 'datasoul/Amazing%20Grace.json'],
    ...[4, 5, 6].map((n) => ['propresenter/Amazing%20Grace.pro' + n, 'propresenter/Amazing%20Grace.json']),
    ['worshipassistant/du_herr.csv', 'worshipassistant/du_herr.json']
  ]) {
    const name = file.split('/').at(-1)
    await get(ol + file, name)
    const fixture = JSON.parse(await get(ol + expected, 'expected.json'))
    const lines = await read(name)
    assert.ok(lines.length && lines.every((l) => l.time < 0))
    assert.ok(
      normalize(lines.map((l) => l.text).join(' ')) ===
        normalize(fixture.verses.map((v) => v[0]).join(' ')),
      file
    )
    console.log(file, lines.length)
  }
} finally {
  tmp.remove()
  await dev.close()
}
