import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
import { setTimeout as delay } from 'node:timers/promises'

// Do not inspect process output, record command lines or interrupt other builds.
// Check the samples bracketing the entire operation, including both endpoints.
export function observeBuilds() {
  const monitor = spawn('pwsh.exe', [
    '-NoProfile', '-NonInteractive', '-File', fileURLToPath(new URL('./build-guard.ps1', import.meta.url))
  ], { windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'] })
  const records = []
  let last = Date.now(), error, onBuild
  monitor.once('error', cause => { error = cause })
  createInterface({ input: monitor.stdout }).on('line', line => {
    const [time, builds, tests] = line.split(',').map(Number)
    if (![time, builds, tests].every(Number.isFinite)) return
    last = time
    records.push({ time, builds, tests })
    if (builds && onBuild) {
      const stop = onBuild
      onBuild = undefined
      stop()
    }
  })
  async function poll() {
    await delay(200)
    if (error) throw error
    assert.ok(monitor.exitCode == null && Date.now() - last < 12000, 'Build monitor stopped')
  }
  return {
    onNextBuild(callback) {
      onBuild = callback
      return () => { onBuild = undefined }
    },
    async quiet() {
      while (records.length < 3 || records.slice(-3).some(row => row.builds) || Date.now() - last >= 1800)
        await poll()
      records.splice(0, records.length - 3)
    },
    async review(start, end) {
      while (last < end) await poll()
      const a = records.findLastIndex(r => r.time <= start)
      const b = records.findIndex(r => r.time >= end)
      assert.ok(a >= 0 && b > a)
      const hits = records.slice(a, b + 1)
      const maxGap = Math.max(...hits.slice(1).map((r, i) => r.time - hits[i].time))
      const builds = Math.max(...hits.map(r => r.builds))
      const tests = Math.max(...hits.map(r => r.tests))
      const ok = !builds && maxGap <= 3500
      return { start, end, checks: hits.length, builds, tests, maxGap, ok }
    },
    close() { monitor.kill() }
  }
}
