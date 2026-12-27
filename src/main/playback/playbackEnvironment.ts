import { join } from 'node:path'
import { execFile } from 'node:child_process'
import type { State } from '../../shared/model'

// NonPackaged registry names replace each path separator with '#'. Match
// the entire executable, not its basename (other apps can use electron.exe).
export function captureStatus(output: string, executable: string): boolean | undefined {
  const self = executable.replace(/[\\/]/g,'#').toLowerCase()
  let found = false
  let own = false
  for (const line of output.split(/\r?\n/)) {
    if (/^\s*HKEY_/i.test(line)) {
      own = line.trimEnd().toLowerCase().endsWith('\\nonpackaged\\' + self)
      continue
    }
    const value = /^\s*LastUsedTimeStop\s+REG_QWORD\s+(?:0x)?([a-f0-9]+)\s*$/i.exec(line)
    if (!value) continue
    found = true
    if (!own && /^0+$/.test(value[1])) return true
  }
  return found ? false : undefined
}

// Windows exposes a zero end time for an in-use capture session. Keep only
// occupancy, never open a microphone or persist any application identifiers.
export function captureActive(): Promise<boolean | undefined> {
  if (process.platform !== 'win32') return Promise.resolve(undefined)
  const path =
    'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone'
  return new Promise((resolve) => {
    execFile(
      join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe'),
      ['query', path, '/s', '/v', 'LastUsedTimeStop'],
      {
        windowsHide: true,
        timeout: 2200,
        maxBuffer: 512 * 1024
      },
      (error, output) => {
        resolve(error ? undefined : captureStatus(output, process.execPath))
      }
    )
  })
}

type DisplayBlocker = {
  start: (kind: 'prevent-display-sleep') => number
  stop: (id: number) => void
}

// The pause belongs to a single playback session. Only that pause may be
// undone. Manual resume during a call wins until capture becomes idle.
export function playbackEnvironment(
  blocker: DisplayBlocker,
  state: () => State,
  toggle: () => void,
  notify: () => void,
  read = captureActive
) {
  let lock: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let generation = 0
  let watched: number | undefined
  let paused = false
  let override = false
  let idle = 0
  let occupied = 0
  let closed = false
  function display(keep: boolean) {
    if (!keep && lock !== undefined) {
      blocker.stop(lock)
      lock = undefined
    }
    if (keep && lock === undefined) {
      try {
        lock = blocker.start('prevent-display-sleep')
      } catch {
        /* OS policy may deny this */
      }
    }
    state().displayAwake = lock !== undefined
  }
  function reset() {
    clearTimeout(timer)
    generation++
    watched = undefined
    paused = override = false
    idle = occupied = 0
    state().voiceStatus = undefined
  }
  function schedule(token: number, delay: number) {
    timer = setTimeout(async () => {
      const active = await read().catch(() => undefined)
      const s = state()
      if (token !== generation || closed) return
      if (s.session !== watched || !s.prefs.voiceInputPause || s.error || s.stopping || s.deferred) {
        reset()
        return
      }
      const before = s.voiceStatus
      idle = active === false ? idle + 1 : 0
      occupied = active === true ? occupied + 1 : 0
      if (idle >= 2) override = false
      if (occupied >= 2 && !override && !paused && s.playing) {
        paused = true
        s.voiceStatus = 'paused'
        toggle()
      } else if (paused && !s.playing && idle >= 2) {
        paused = false
        s.voiceStatus = 'waiting'
        toggle()
      } else {
        s.voiceStatus = active == null ? 'unavailable' : paused ? 'paused' : 'waiting'
        if (before !== s.voiceStatus) notify()
      }
      if (token === generation && !closed) schedule(token, 2000)
    }, delay)
  }
  function sync() {
    if (closed) return
    const s = state()
    const eligible = !s.error && !s.deferred && !s.stopping && !!s.current
    display(!!(eligible && s.playing && s.prefs.preventDisplaySleep))
    if (
      watched !== undefined &&
      (s.session !== watched || !eligible || !s.prefs.voiceInputPause || (!s.playing && !paused))
    )
      reset()
    if (!eligible || !s.nativeOutput || !s.prefs.voiceInputPause || !s.playing) return
    if (paused) {
      paused = false
      override = true
      s.voiceStatus = 'waiting'
    }
    if (watched === undefined) {
      watched = s.session
      s.voiceStatus = 'waiting'
      schedule(generation, 0)
    }
  }
  return {
    sync,
    close() {
      closed = true
      reset()
      display(false)
    }
  }
}
