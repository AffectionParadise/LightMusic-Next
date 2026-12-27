// Windows + PowerShell 7. Run from the repository root against two built trees.
// Print every attempt as NDJSON, including rejected ones. Never filter by speed.
import assert from 'node:assert/strict'
import { execFile, spawn } from 'node:child_process'
import { mkdtempDisposableSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { promisify } from 'node:util'
import { observeBuilds } from '../helpers/observe-builds.mjs'

const [, , before, after, ...requested] = process.argv
assert.equal(process.platform, 'win32')
assert.ok(before && after, 'Expected paths to two prebuilt source trees')
const roots = { base: realpathSync(before), candidate: realpathSync(after) }
assert.notEqual(roots.base, roots.candidate)
const names = Object.keys(roots)
const kinds = ['scale', 'save', 'memory', 'diagnostic', 'retained']
const actions = requested.length ? requested : kinds
const extra = ['repeat', 'clock', 'heap', 'heap-pair']
assert.ok(actions.every(k => kinds.includes(k) || extra.includes(k)))
const exec = promisify(execFile)

async function sample(observer, kind, index, version, attempt = 1) {
  const scale = kind === 'scale' || kind === 'retained'
  const file = scale ? 'local-music-scale' : 'performance-cycle'
  const args = scale ? ['--large'] : ['--native']
  if (kind === 'retained') args.push('--memory')
  if (kind === 'diagnostic') args.push('--network-diagnostic')
  if (extra.includes(kind)) args.push('--repeat-playback')
  if (kind === 'clock') args.push('--clock-gated')
  const heap = kind === 'heap' || kind === 'heap-pair'
  if (heap) args.push('--heap-diagnostic')
  await observer.quiet()
  // A collision invalidates the whole process. Ask only our own fixture to
  // exit at the next sample, leaving unrelated processes and profiles alone.
  const run = heap ? mkdtempDisposableSync(resolve(tmpdir(), 'lm-perf-guard-')) : null
  const env = { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden' }
  delete env.LIGHTMUSIC_PERF_BUILD_MARKER
  if (run) env.LIGHTMUSIC_PERF_BUILD_MARKER = resolve(run.path, 'build')
  const start = Date.now()
  const stop = run && observer.onNextBuild(() => writeFileSync(env.LIGHTMUSIC_PERF_BUILD_MARKER, ''))
  const { stdout } = await exec(process.execPath, [resolve('tests/e2e/' + file + '.mjs'), ...args], {
    cwd: roots[version], windowsHide: true, timeout: 340000, env
  }).catch(async error => {
    const guard = await observer.review(start, Date.now())
    console.log(JSON.stringify({ kind, index, version, attempt, failed: true, guard }))
    throw error
  }).finally(() => {
    stop?.()
    run?.remove()
  })
  const end = Date.now()
  const interrupted = stdout.match(/^INTERRUPTED (.+)$/m)
  if (interrupted) {
    const guard = await observer.review(start, end)
    assert.ok(heap && !guard.ok && guard.builds > 0, 'Unexpected cancellation')
    console.log(JSON.stringify({ kind, index, version, attempt, interrupted: true, last: JSON.parse(interrupted[1]), guard }))
    return false
  }
  assert.match(stdout, /PASS /)
  const rows = stdout.trim().split(/\r?\n/).filter(line => line.startsWith('{')).map(line => JSON.parse(line))
  const ms = scale ? JSON.parse(stdout.split(' ms ')[1]) : undefined
  const guard = await observer.review(start, end)
  // Keep phase boundaries for diagnosis only. A collision anywhere still
  // rejects the entire run, even if all playback happened in a quiet interval.
  if (kind === 'memory' || extra.includes(kind)) {
    const from = rows.find(row => row.stage === 'mini' && row.n === 30)
    const to = rows.find(row => row.stage === 'play' && row.n === 100)
    const rest = rows.find(row => row.stage === 'end' && row.n === 60)
    assert.ok(from?.time < to?.time && to.time < rest?.time)
    guard.play = await observer.review(from.time, to.time)
    guard.rest = await observer.review(to.time, rest.time)
    if (extra.includes(kind)) {
      const replay = rows.find(row => row.stage === 'replay' && row.n === 100)
      const settled = rows.find(row => row.stage === 'replayEnd' && row.n === 60)
      assert.ok(rest.time < replay?.time && replay.time < settled?.time)
      guard.replay = await observer.review(rest.time, settled.time)
    }
  }
  console.log(JSON.stringify({ kind, index, version, attempt, ms, rows, guard }))
  return guard.ok
}

for (const kind of actions) {
  if (kind === 'save') {
    // The writer checks a complete pair in one process, after both compilers exit.
    const child = spawn(process.execPath, [
      resolve('tests/integration/snapshot-cost.mjs'), roots.base, '20', roots.candidate, '--guarded'
    ], { windowsHide: true, stdio: 'inherit' })
    await new Promise((done, fail) => {
      child.once('error', fail)
      child.once('exit', code => code === 0 ? done() : fail(Error('Write benchmark failed')))
    })
    continue
  }
  const observer = observeBuilds()
  try {
    for (let i = 1; i <= (kind === 'scale' ? 20 : 1); i++) {
      const candidateOnly = kind === 'diagnostic' || (extra.includes(kind) && kind !== 'heap-pair')
      const pending = candidateOnly ? ['candidate'] : i % 2 ? names.slice() : names.slice().reverse()
      const attempts = { base: 0, candidate: 0 }
      while (pending.length) {
        const name = pending.shift()
        if (await sample(observer, kind, i, name, ++attempts[name])) continue
        if (process.env.LIGHTMUSIC_PERF_NO_RETRY === '1') throw Error('Concurrent build or monitoring gap')
        // An interrupted long run must not starve the other version. Keep
        // the prearranged order of the shorter timing pairs unchanged.
        if (kind === 'scale') pending.unshift(name)
        else pending.push(name)
      }
    }
  } finally {
    observer.close()
  }
}
