import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { z } from 'zod'
import script from './windowsMedia.ps1?raw'

const id = z.number().int().positive()
const field = z.string().max(384)
const track = z.object({
  id,
  revision: id,
  title: field,
  artist: field,
  album: field,
  playing: z.boolean(),
  toggle: z.boolean(),
  previous: z.boolean(),
  next: z.boolean(),
  seek: z.boolean(),
  duration: z.number(),
  position: z.number(),
  updated: z.number(),
  rate: z.number()
})
const reply = z.object({
  players: z.array(z.object({ id, name: field })).max(32),
  track: track.optional(),
  cover: z.string().max(2796204).nullish(),
  accepted: z.boolean().optional()
})
export type MediaReport = z.infer<typeof reply>
export type MediaTrack = z.infer<typeof track>
export type MediaRequest = {
  action: 'poll' | 'toggle' | 'previous' | 'next' | 'seek'
  pin: number
  revision: number
  time?: number
}

// One hidden helper for the lifetime of the connection. One request in flight,
// with a bounded queue for clicks during a poll. Only numbers and verbs cross stdin.
export function windowsMedia(receive: (report?: MediaReport) => void) {
  const child = spawn(
    join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    ),
    ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] }
  )
  let poll: NodeJS.Timeout | undefined
  let timeout: NodeJS.Timeout | undefined
  let pending: MediaRequest | undefined
  let closed = false,
    failures = 0,
    pin = 0
  let buffer = ''
  const queue: MediaRequest[] = []
  function close() {
    if (closed) return
    closed = true
    clearTimeout(poll)
    clearTimeout(timeout)
    child.stdin.end()
    child.kill()
  }
  function fail() {
    if (closed) return
    close()
    receive()
  }
  function write() {
    if (closed || pending) return
    clearTimeout(poll)
    pending = queue.shift() || { action: 'poll', pin, revision: 0 }
    const { action, revision, time } = pending
    timeout = setTimeout(fail, 10000)
    child.stdin.write([action, pin, revision, Math.round((time || 0) * 1e7)].join(' ') + '\n')
  }
  child.on('error', fail)
  child.on('exit', fail)
  child.stdin.on('error', fail)
  child.stdout.on('error', fail)
  child.stdout.setEncoding('utf8')
  child.stdout.on('data', (chunk: string) => {
    if (closed) return
    buffer += chunk
    if (buffer.length > 3_000_000) return fail()
    if (!buffer.endsWith('\n')) return
    clearTimeout(timeout)
    const sent = pending
    pending = undefined
    let report: MediaReport | undefined
    try {
      report = reply.parse(JSON.parse(buffer))
      failures = 0
    } catch {
      if (++failures >= 3) return fail()
    }
    buffer = ''
    if (!sent || sent.pin !== pin) return write()
    if (report) receive(report)
    if (queue.length) write()
    else poll = setTimeout(write, sent.action === 'poll' ? (report?.track?.playing ? 550 : 950) : 90)
  })
  write()
  return {
    close,
    request(command: MediaRequest) {
      if (closed) return
      if (command.action === 'poll') {
        pin = command.pin
        queue.length = 0
      } else if (command.pin === pin && queue.length < 5) queue.push(command)
      write()
    }
  }
}
