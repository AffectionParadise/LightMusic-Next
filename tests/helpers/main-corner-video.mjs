// Opt-in, attended test only. The native sampler keeps a short raw BGRA
// sequence in memory and sends only measurements tagged by desktop present.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { resolve } from 'node:path'

export function analyseVideo(rows, names) {
  const phases = {}
  const tracks = new Map()
  const anomalies = [],
    groups = {}
  let skipped = 0,
    frames = 0,
    ambiguous = 0,
    inspected = 0,
    peakHz = 0
  for (const [output, phase, time, lost, ...data] of rows) {
    const name = names[phase]
    assert(name, 'Unknown gesture')
    const key = output + '/' + phase
    const track = tracks.get(key) ?? { times: [], values: [], change: [] }
    tracks.set(key, track)
    if (time <= track.times.at(-1)) continue
    track.times.push(time)
    // Peak over a real 100 ms interval, never the inverse of a single gap.
    while (track.times[1] <= time - 100) track.times.shift()
    const span = time - track.times[0]
    if (span >= 100) peakHz = Math.max(peakHz, Math.round((1000 * (track.times.length - 1)) / span))
    frames++
    skipped += lost
    phases[name] = (phases[name] || 0) + 1
    const [left, top, right, bottom, clipX, clipY, ...edges] = data
    const coords = [top, bottom, left, right]
    for (const [i, edge] of edges.entries()) {
      if (!edge) continue
      const [white, black, green, seam, luma, inner] = edge
      const last = track.values[i]
      // The HWND can be a frame ahead of the compositor. A moving edge
      // outside an older surface must not be counted as exposed content.
      if (!last || coords[i] !== last.coord) track.change[i] = time
      const age = time - track.change[i]
      const kind =
        white > 243
          ? 'white'
          : black > 243
            ? 'black'
            : green > 243
              ? 'exposed'
              : seam > 243
                ? 'seam'
                : inner - luma >= 45 && luma <= 12
                  ? 'dark'
                  : last && time - last.time < 25 && Math.abs(last.luma - luma) > 90
                    ? 'flash'
                    : ''
      track.values[i] = { luma, time, coord: coords[i] }
      if (age < 35) {
        if (kind) ambiguous++
        continue
      }
      inspected++
      if (kind) {
        const group = name + '/' + kind + (clipX > 0 || clipY > 0 ? '/clip' : '')
        groups[group] = (groups[group] || 0) + 1
        anomalies.push({ name, phase, output, i, kind, age: Math.round(age), edge, clipX, clipY, time })
      }
    }
  }
  return { frames, skipped, peakHz, phases, groups, inspected, ambiguous, anomalies }
}

export async function recordVideo(path, hwnd, pid, outputs) {
  const child = spawn(resolve(path), [String(hwnd), String(pid)], {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'inherit']
  })
  const lines = createInterface({ input: child.stdout })
  const exit = once(child, 'close')
  const rows = [],
    names = ['idle'],
    errors = []
  let changed = 0,
    ended = false
  const ready = Promise.withResolvers()
  const timer = setTimeout(() => ready.reject(Error('DXGI startup timeout')), 8000)
  child.stdin.on('error', (e) => errors.push(e.message))
  lines.on('line', (line) => {
    if (line.startsWith('ready ')) ready.resolve(Number(line.slice(6)))
    else if (line.startsWith('changed ')) changed++
    else if (line.startsWith('[')) {
      try {
        rows.push(JSON.parse(line))
      } catch {
        errors.push('Invalid frame')
      }
    } else errors.push(line)
  })
  exit.then(([code]) => ready.reject(Error('DXGI exit ' + code)), ready.reject)
  const stop = async () => {
    if (!ended) {
      ended = true
      child.stdin.end('-1\n')
    }
    const kill = setTimeout(() => child.kill(), 3500)
    try {
      const [code] = await exit
      assert.equal(code, 0, 'DXGI finalization')
    } finally {
      clearTimeout(kill)
    }
  }
  try {
    assert.equal(await ready.promise, outputs, 'Not all displays could be captured')
  } catch (e) {
    child.kill()
    throw e
  } finally {
    clearTimeout(timer)
  }
  return {
    begin(name) {
      child.stdin.write(names.push(name) - 1 + '\n')
    },
    end() {
      child.stdin.write('0\n')
    },
    async report() {
      await stop()
      assert.deepEqual(errors, [])
      const stats = analyseVideo(rows, names)
      const { anomalies, ...counts } = stats
      console.log(
        'DXGI',
        JSON.stringify({ ...counts, changed, issues: anomalies.length, first: anomalies.slice(0, 6) })
      )
      assert(
        stats.inspected > 0 && names.slice(1).every((_, i) => rows.some((r) => r[1] === i + 1)),
        'Missing gesture frames'
      )
      if (anomalies.length) process.exitCode = 1
    },
    [Symbol.asyncDispose]: stop
  }
}
