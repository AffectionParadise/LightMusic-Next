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
  confirmCover: z.boolean().optional(),
  fallbackCover: z.boolean().optional(),
  accepted: z.boolean().optional()
})
export type MediaReport = z.infer<typeof reply> & { acceptedSeek?: number }
export type MediaTrack = z.infer<typeof track>
export type MediaRequest = {
  action: 'poll' | 'toggle' | 'previous' | 'next' | 'seek'
  pin: number
  revision: number
  time?: number
  /** Local continuation for a fresh poll. Never sent to the Windows helper. */
  verified?: () => void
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
  let pending: (MediaRequest & { generation: number }) | undefined
  let generation = 0
  let selecting = false
  let verify: MediaRequest | undefined
  let skipping: { id: number; revision: number; until: number } | undefined
  let closed = false,
    failures = 0,
    pin = 0
  let buffer = ''
  const queue: MediaRequest[] = []
  const skip = (request: MediaRequest) => request.action === 'next' || request.action === 'previous'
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
    const request = (!skipping && (queue.shift() || verify)) || { action: 'poll', pin, revision: 0 }
    if (request === verify) verify = undefined
    pending = { ...request, generation }
    const { action, revision, time } = pending
    const verb = selecting ? 'select' : action
    selecting = false
    timeout = setTimeout(fail, 10000)
    child.stdin.write([verb, pin, revision, Math.round((time || 0) * 1e7)].join(' ') + '\n')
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
    // A → B → A can finish while the first A poll is still reading artwork.
    if (!sent || sent.generation !== generation) return write()
    if (report) {
      const current = report.track
      if (sent.action === 'seek' && report.accepted && current?.revision === sent.revision)
        report.acceptedSeek = sent.time
      // The command reply describes the song BEFORE the skip. PotPlayer may
      // still publish those same credits on the first successful follow-up.
      if (skip(sent) && report.accepted && current?.revision === sent.revision) {
        skipping = { id: current.id, revision: current.revision, until: Date.now() + 2000 }
        verify = undefined
      } else if (skipping) {
        const { id, revision, until } = skipping
        if (!current || current.id !== id || Date.now() >= until) {
          queue.length = 0
          skipping = undefined
        } else if (current.revision !== revision) {
          // Only relative skips can follow a confirmed transition on the same
          // player. Seeks, toggles and artist clicks belong to one revision.
          for (let i = queue.length - 1; i >= 0; i--) {
            const request = queue[i]
            if (skip(request) && request.revision === revision) request.revision = current.revision
            else queue.splice(i, 1)
          }
          skipping = undefined
        }
      }
      // A zero-duration reset or new art can precede the title by one poll.
      if (!skipping) receive(report)
      if (!closed && sent.generation === generation && report.track?.revision === sent.revision)
        sent.verified?.()
    }
    if (closed || pending) return
    if (skipping) poll = setTimeout(write, 90)
    else if (queue.length || verify || selecting) write()
    else if (report?.confirmCover) poll = setTimeout(write, 150)
    else poll = setTimeout(write, sent.action === 'poll' ? (report?.track?.playing ? 550 : 950) : 90)
  })
  write()
  return {
    close,
    request(command: MediaRequest) {
      if (closed) return
      if (command.action === 'poll' && command.verified) {
        if (command.pin !== pin || skipping) return
        verify = command
      } else if (command.action === 'poll') {
        generation++
        selecting = true
        verify = undefined
        skipping = undefined
        pin = command.pin
        queue.length = 0
      } else if (command.pin === pin && queue.length < 5) queue.push({ ...command })
      write()
    }
  }
}
