// Run after the individual playback scenarios in docs/reports/viper-stack.md.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const base = process.argv[2] || '.scratch/runs/effect-matrix'
const read = (key) => JSON.parse(readFileSync(join(base, key + '.json')))
const startup = {}
for (const output of ['shared', 'browser', 'exclusive']) {
  const [sweep] = read('wav-' + output + '-sweep')
  assert.ok(sweep.step > 0 && sweep.step < 0.003, output + ' switching')
  for (const mode of ['live', 'cold', 'retry']) {
    const retry = mode === 'retry'
    const key = output + '-' + mode
    const tests = output === 'shared' ? (mode === 'cold' ? 8 : 3) : 1
    const rows = (startup[key] = [])
    for (let i = 0; i < tests; i++) {
      const id = output === 'shared' ? key + '-' + i : 'pcm-' + key + '-quick'
      const entries = read(id)
      assert.equal(entries.length, 1, id)
      const [r] = entries
      assert.ok(r.ok && r.rms > 0.02 && r.peak >= r.rms && r.peak < 1, id)
      assert.match(r.route, output === 'browser' ? /^Web Audio$/ : /^WASAPI/, id)
      const names = r.events.map((e) => e.name)
      assert.equal(names[0], 'source', id)
      const sequence = retry ? ['pcm', 'rejected', 'pcm'] : ['pcm']
      assert.deepEqual(names.filter((n) => n === 'pcm' || n === 'rejected'), sequence, id)
      if (mode === 'live') {
        assert.ok(names.includes('native-error') && names.indexOf('native-error') < names.indexOf('pcm'), id)
      }
      const metadata = names.indexOf('loadedmetadata')
      assert.ok(metadata > names.lastIndexOf('pcm') && names.indexOf('playing') > metadata, id)
      assert.ok(r.events.every((e, j) => e.ms >= (r.events[j - 1]?.ms ?? 0)), id)
      if (retry) {
        const [a, b] = r.events.filter((e) => e.name === 'pcm')
        r.retryMs = b.ms - a.ms
        assert.ok(r.retryMs >= 115, id)
      }
      rows.push(r)
    }
    console.log(key, rows.map((r) => r.events.find((e) => e.name === 'playing').ms))
  }
}

// Also require the complete matrix and the original reconstruction limits.
execFileSync(process.execPath, [fileURLToPath(new URL('./phase-routes.mjs', import.meta.url)), base])
const data = read('phase-routes')
for (const { key, route } of data.routes) {
  if (!key.startsWith('pcm-')) continue
  for (const mode of ['live', 'cold', 'retry'])
    for (const row of startup[key.slice(4) + '-' + mode]) assert.equal(row.route, route, key)
}
const content = JSON.stringify({ ...data, cases: undefined, startup }, null, 2).slice(0, -2)
const cases = Object.entries(data.cases).map(
  ([name, values]) => '    ' + JSON.stringify(name) + ': ' + JSON.stringify(values)
)
writeFileSync(join(base, 'stack-routes.json'), content + ',\n  "cases": {\n' + cases.join(',\n') + '\n  }\n}\n')
