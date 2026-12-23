import { spawn } from 'node:child_process'
import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { nativeImage, net } from 'electron'
import { active, type State, type Command } from '../../shared/model'
import { artworkDimensions, smtcCommand, systemArtworkURL } from '../../shared/mediaSession'
import { responseBytes } from '../../services/media/remote'
import script from './smtc.ps1?raw'

// Like the GPU choice, Chromium's media-key ownership is set before app.ready.
export function systemMediaStartup(profile: string, switches: Electron.CommandLine) {
  const file = join(profile, 'native-smtc')
  let stored = false
  if (process.platform === 'win32') {
    try {
      stored = readFileSync(file, 'utf8') === 'on'
    } catch { /* First run. */ }
    if (stored) {
      const disabled = switches.getSwitchValue('disable-features')
      switches.appendSwitch('disable-features', [disabled, 'HardwareMediaKeyHandling'].filter(Boolean).join(','))
    }
  }
  return {
    active: stored,
    sync(value: boolean) {
      if (process.platform !== 'win32' || stored === value) return true
      try {
        writeFileSync(file + '.new', value ? 'on' : 'off')
        renameSync(file + '.new', file)
        stored = value
        return true
      } catch {
        return false
      }
    }
  }
}

async function artwork(url: string, size: string, signal: AbortSignal) {
  const response = await net.fetch(url, {
    credentials: 'omit', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(10000)])
  })
  if (!response.ok) return
  const image = nativeImage.createFromBuffer(await responseBytes(response, 16 * 1024 * 1024))
  const { width, height } = image.getSize()
  const dimensions = artworkDimensions(width, height, size)
  if (!dimensions || signal.aborted) return
  const bytes = image.resize(dimensions).toJPEG(90)
  if (bytes.length <= 4 * 1024 * 1024) return bytes.toString('base64')
}

export function registerSystemMedia(
  state: () => State, run: (action: Command) => void, status: (value: 'native' | 'failed') => void
) {
  const child = spawn(
    join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    // STA queues WinRT button callbacks behind Console.ReadLine. MTA lets a
    // paused player receive Play even when no new clock messages are sent.
    ['-MTA', '-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
  )
  let ready = false, closed = false, previous = '', buffer = '', lastPosition = 0, pending = 0
  let lastClock: { playing: boolean; duration: number; time: number } | undefined
  let cover: AbortController | undefined
  let timer = setTimeout(fail, 12_000)
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timer)
    cover?.abort()
    child.stdin.end()
    child.kill()
  }
  function fail() {
    if (closed) return
    close()
    status('failed')
  }
  function write(message: object) {
    if (closed || !ready) return
    if (pending > 32 || child.stdin.writableLength > 6 * 1024 * 1024) return fail()
    if (!pending++) timer = setTimeout(fail, 10_000)
    child.stdin.write(JSON.stringify(message) + '\n')
  }
  function clock(force = false) {
    if (closed || !ready) return
    const s = state()
    if (!s.current || s.prefs.privateControls) return
    if (!force && lastClock?.playing === s.playing && lastClock.duration === s.duration &&
        (s.playing ? Date.now() - lastPosition < 1000 : lastClock.time === s.time)) return
    lastPosition = Date.now()
    lastClock = { playing: s.playing, duration: s.duration, time: s.time }
    write({ kind: 'clock', session: s.session, ...lastClock, time: Math.min(s.duration, Math.max(0, s.time)) })
  }
  function sync() {
    if (closed || !ready) return
    const s = state()
    const t = !s.prefs.privateControls && active(s)
    const size = s.prefs.systemMediaCover
    const src = t && systemArtworkURL(t.cover, size)
    const session = s.session
    const info = t ? {
      title: t.title?.slice(0, 384), artist: t.artist?.slice(0, 384), album: t.album?.slice(0, 384)
    } : undefined
    const identity = JSON.stringify([session, info, src, size])
    const changed = identity !== previous
    if (changed) {
      previous = identity
      cover?.abort()
      write({ kind: 'track', session, enabled: !!info, ...info })
      if (src) {
        const request = cover = new AbortController()
        void artwork(src, size, request.signal).then(data => {
          if (!request.signal.aborted && data && session === state().session && !state().prefs.privateControls)
            write({ kind: 'cover', session, data })
        }).catch(() => { /* Artwork failure must not interrupt transport. */ })
      }
    }
    clock(changed)
  }
  child.on('exit', fail)
  child.on('error', fail)
  child.stdin.on('error', fail)
  child.stdout.on('error', fail)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    if (closed) return
    buffer += chunk
    if (buffer.length > 8192) return fail()
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop()!
    for (const line of lines) {
      if (!ready && line === 'ready') {
        clearTimeout(timer)
        ready = true
        status('native')
        sync()
      } else if (line === 'ok') {
        if (pending > 0 && !--pending) clearTimeout(timer)
      } else {
        const s = state()
        const action = smtcCommand(line, s.session, s.playing, s.duration)
        if (ready && action && s.current && !s.prefs.privateControls) run(action)
      }
    }
  })
  return { close, sync, clock }
}
