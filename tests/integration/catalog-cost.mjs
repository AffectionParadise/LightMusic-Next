// Offline cost breakdown. Exercise the production codecs, without Electron, disk I/O or IPC.
import assert from 'node:assert/strict'
import { build } from 'esbuild'

const detailed = process.argv.includes('--samples')
const rounds = detailed ? 21 : 8
function record(name, count, values) {
  if (!detailed) return
  const sorted = values.slice().sort((a, b) => a - b)
  console.log('SAMPLE ' + JSON.stringify({
    name, count, median: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    values: values.map(n => +n.toFixed(4))
  }))
}

const { outputFiles } = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
      export { QueueSender, QueueReceiver, publishTrack } from './src/core/queueTransfer'
      export { musicIndex } from './src/core/localMusic'
      export { libraryChunks } from './src/main/library/snapshotWriter'
    `
  },
  bundle: true,
  write: false,
  platform: 'node',
  format: 'esm'
})
const { QueueSender, QueueReceiver, publishTrack, musicIndex, libraryChunks } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)

function measure(samples, key, fn) {
  const start = performance.now()
  const result = fn()
  const duration = performance.now() - start
  samples[key] ??= []
  samples[key].push(duration)
  return result
}
function medians(samples) {
  return Object.fromEntries(
    Object.entries(samples).map(([key, times]) => {
      const sorted = times.slice(1).sort((a, b) => a - b)
      return [key, Number(sorted[Math.floor(sorted.length / 2)].toFixed(3))]
    })
  )
}

for (const count of [10000, 50000, 100000]) {
  const ids = Array.from({ length: count }, (_, i) => i.toString(16).padStart(64, '0'))
  const tracks = Object.fromEntries(
    ids.map((id, i) => [
      id,
      {
        id,
        title: '合成曲目 ' + i,
        artist: '歌手 ' + (i % 500),
        album: '专辑 ' + Math.floor(i / 10),
        duration: 240,
        format: 'WAV'
      }
    ])
  )
  const lists = [{ id: 'local', kind: 'local', title: '本地音乐', ids }]
  const queueView = { version: 1, pins: [], tail: [], played: [], upcoming: [], failed: [], canRedo: false }
  const state = { tracks, lists, queue: [], queueView }
  const samples = {}
  let bytes
  for (let step = 0; step < rounds; step++) {
    const sender = new QueueSender()
    const receiver = new QueueReceiver()
    const base = measure(samples, 'encode', () => sender.send(state))
    bytes = [...base.catalogPages, ...base.listPages[0].pages].reduce(
      (sum, page) => sum + page.byteLength,
      0
    )
    const before = measure(samples, 'decode', () => receiver.receive(base))
    const id = ids[count - 1]
    assert.equal(before.tracks[id].title, tracks[id].title)
    assert.equal(before.lists[0].ids.length, count)
    const update = { ...tracks[id], title: '修订 ' + step }
    publishTrack(state, update)
    const delta = measure(samples, 'sendOne', () => sender.send(state))
    assert.equal(delta.changes.length, 1)
    const after = measure(samples, 'receiveOne', () => receiver.receive(delta))
    assert.equal(after.tracks[id].title, update.title)
    assert.notEqual(before.tracks[id].title, update.title)
  }
  console.log({ count, bytes, medianMs: medians(samples) })
  for (const [key, values] of Object.entries(samples)) record(key, count, values.slice(1))

  // Even with the same total number of IDs, small playlists can take another path.
  const shortLists = Array.from({ length: count / 500 }, (_, i) => ({
    ...lists[0],
    id: 'list' + i,
    kind: 'collection',
    ids: ids.slice(i * 500, i * 500 + 500)
  }))
  const sender = new QueueSender()
  const many = { ...state, lists: shortLists }
  sender.send(many)
  const unchanged = sender.send(many)
  console.log({
    count,
    unchangedFullTracks: 'tracks' in unchanged ? Object.keys(unchanged.tracks).length : 0
  })

  const rows = ids.map((id, i) => ({ t: tracks[id], i }))
  const index = musicIndex(rows)
  const indexing = {}
  for (let step = 0; step < rounds; step++) {
    const reused = measure(indexing, 'unchangedFields', () => musicIndex(rows, index))
    assert.equal(reused.text[count - 1], index.text[count - 1])
  }
  console.log({ count, medianMs: medians(indexing) })
}

for (const events of [0, 10000, 50000]) {
  const historyLog = Array.from({ length: events }, (_, i) => {
    const started = 1700000000000 + i * 300000
    const slot = Math.floor(started / 21600000)
    return {
      key: 'e' + i,
      id: 't' + (i % 10),
      title: '曲目 ' + (i % 10),
      artist: '歌手',
      album: '现场 ' + i,
      started,
      updated: started + 240000,
      duration: 240,
      position: 240,
      covered: 240,
      ms: 240000,
      quality: '无损',
      source: '',
      origin: '本地音乐',
      end: 'ended',
      slots: { [slot]: 240000 }
    }
  })
  const snapshot = { version: 1, historyLog, lists: [], queue: [] }
  const samples = {}
  let text, first
  const slices = [], totals = []
  for (let step = 0; step < rounds; step++) {
    const chunks = libraryChunks(snapshot, {}, new Set())
    first = measure(samples, 'firstChunk', () => chunks.next().value)
    if (detailed) {
      const durations = [samples.firstChunk.at(-1)]
      const all = [first]
      for (;;) {
        const start = performance.now()
        const result = chunks.next()
        if (result.done) break
        durations.push(performance.now() - start)
        all.push(result.value)
      }
      if (step) {
        slices.push(...durations)
        totals.push(durations.reduce((sum, n) => sum + n, 0))
      }
      assert.ok(all.join('') === JSON.stringify({ ...snapshot, data: {} }))
    }
    text = measure(samples, 'stringify', () => JSON.stringify(snapshot))
    const parsed = measure(samples, 'parse', () => JSON.parse(text))
    assert.equal(parsed.historyLog.length, events)
  }
  record('encodeSlice', events, slices)
  record('encodeTotal', events, totals)
  console.log({
    events,
    firstBytes: Buffer.byteLength(first),
    jsonBytes: Buffer.byteLength(text),
    medianMs: medians(samples)
  })
}
