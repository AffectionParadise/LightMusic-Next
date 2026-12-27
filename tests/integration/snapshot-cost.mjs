// Compare actual Library.later writes in two checked-out source trees. Offline only.
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import { setTimeout as delay } from 'node:timers/promises'
import { observeBuilds } from '../helpers/observe-builds.mjs'

const runs = Number(process.argv[3] || 20)
const guarded = process.argv[5] === '--guarded'
assert.ok(Number.isInteger(runs) && runs > 0 && runs <= 100)
async function compile(root) {
  const dev = await createServer({
    root: resolve(root), configFile: false, logLevel: 'error', appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    ssr: { noExternal: ['electron'] },
    plugins: [{
      name: 'no-desktop-dialogs', enforce: 'pre',
      resolveId: id => id === 'electron' ? '\0test-electron' : null,
      load: id => id === '\0test-electron' ? 'export const dialog = {}, shell = {}' : null
    }]
  })
  try {
    const { Library } = await dev.ssrLoadModule('/src/main/library/library.ts')
    return Library
  } finally {
    await dev.close()
  }
}

const after = await compile(process.argv[4] || '.')
const versions = process.argv[2] ? { before: await compile(process.argv[2]), after } : { after }
const events = Array.from({ length: 50000 }, (_, i) => {
  const started = 1700000000000 + i * 300000
  return {
    key: 'e' + i, id: 't' + (i % 10), title: 'Test ' + i, artist: 'Test', album: 'Album ' + i,
    start: 0, started, updated: started + 240000, duration: 240, position: 240, covered: 240, ms: 240000,
    quality: 'WAV', source: '', origin: 'local', end: 'ended', slots: { [Math.floor(started / 21600000)]: 240000 }
  }
})
const dirs = []
let observer
try {
  const cases = Object.entries(versions).map(([name, Library]) => {
    const dir = mkdtempDisposableSync(join(tmpdir(), 'lm-write-cost-'))
    dirs.push(dir)
    const lib = new Library(dir.path)
    const ids = Array.from({ length: 10 }, (_, i) => 't' + i)
    lib.s.lists[0].ids = ids
    for (const id of ids) lib.data[id] = { id, title: 'Track ' + id, artist: 'Test', format: 'WAV' }
    lib.historyBook.load(events)
    lib.save()
    const file = join(dir.path, 'library.json')
    const raw = JSON.parse(readFileSync(file, 'utf8'))
    assert.equal(raw.historyLog.length, events.length)
    assert.deepEqual(Object.keys(raw.data).sort(), ids)
    return { name, lib, file }
  })
  if (cases.length > 1) {
    const [a, b] = cases.map(({ file }) => JSON.parse(readFileSync(file, 'utf8')))
    assert.deepEqual(a.historyLog, b.historyLog)
    assert.deepEqual(a.data, b.data)
    assert.deepEqual(a.lists, b.lists)
  }
  let attempt = 0
  for (let i = 0; i <= runs;) {
    if (guarded && i) {
      observer ??= observeBuilds()
      await observer.quiet()
    }
    const rows = []
    const began = Date.now()
    ++attempt
    for (const { name, lib, file } of i % 2 ? cases : cases.slice().reverse()) {
      const previous = readFileSync(file)
      const marker = 'run' + i + (guarded ? '-' + attempt : '')
      lib.s.searches = [marker]
      let start, last, longest = 0
      const sample = () => {
        const now = performance.now()
        longest = Math.max(longest, now - last)
        last = now
      }
      const done = Promise.withResolvers()
      lib.onSaveResult = ok => {
        sample()
        done.resolve([ok, last - start])
      }
      const startMs = Date.now()
      const requested = performance.now()
      const original = globalThis.setTimeout
      // Observe entry into the real debounce callback, preserving the 400 ms wait.
      globalThis.setTimeout = (fn, ms, ...args) => original((...values) => {
        start = last = performance.now()
        return fn(...values)
      }, ms, ...args)
      try { lib.later() } finally { globalThis.setTimeout = original }
      const tick = setInterval(() => { if (start) sample() }, 2)
      const timeout = original(() => done.reject(new Error('save timed out')), 30000)
      let result
      try { result = await done.promise } finally { clearInterval(tick); clearTimeout(timeout) }
      const endMs = Date.now()
      assert.equal(result[0], true)
      assert.deepEqual(readFileSync(file + '.bak'), previous)
      const next = JSON.parse(readFileSync(file, 'utf8'))
      assert.deepEqual(next.searches, [marker])
      assert.equal(next.historyLog.length, events.length)
      assert.deepEqual(next.historyLog, JSON.parse(previous).historyLog)
      assert.equal(Object.keys(next.data).length, 10)
      const round = n => +n.toFixed(2)
      const row = {
        i, name, ...(guarded && { startMs, endMs }), debounceMs: round(start - requested), writeMs: round(result[1]),
        maxGapMs: round(longest), bytes: statSync(file).size
      }
      if (observer) rows.push(row)
      else if (i) console.log(JSON.stringify(row))
      await delay(20)
    }
    if (observer) {
      const guard = await observer.review(began, Date.now())
      console.log(JSON.stringify({ kind: 'save', index: i, attempt, rows, guard }))
      if (!guard.ok) {
        if (process.env.LIGHTMUSIC_PERF_NO_RETRY === '1') throw Error('Concurrent build or monitoring gap')
        continue
      }
    }
    attempt = 0
    i++
  }
} finally {
  observer?.close()
  for (const dir of dirs) dir.remove()
}
