import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { z } from 'zod'
import { backgroundTest } from '../windows/testWindow'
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
  /** 仅供下次本地轮询延续使用，不发送至 Windows 辅助进程。 */
  verified?: () => void
}

// 每个连接保持一个隐藏辅助进程。一次只处理一个请求，轮询期间点击进入限长队列。标准输入仅传数字和操作名。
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
    {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
      // 隐式后台与显式后台使用相同的测试会话范围，避免媒体桥控制用户正在播放的应用。
      env: backgroundTest ? { ...process.env, LIGHTMUSIC_TEST_WINDOWS: 'hidden' } : process.env
    }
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
    // 首次轮询 A 仍在读封面时，A → B → A 可能已完成。
    if (!sent || sent.generation !== generation) return write()
    if (report) {
      const current = report.track
      if (sent.action === 'seek' && report.accepted && current?.revision === sent.revision)
        report.acceptedSeek = sent.time
      // 命令回复描述切歌前的歌曲，PotPlayer 首次后续请求成功时仍可能返回相同署名。
      if (skip(sent) && report.accepted && current?.revision === sent.revision) {
        skipping = { id: current.id, revision: current.revision, until: Date.now() + 2000 }
        verify = undefined
      } else if (skipping) {
        const { id, revision, until } = skipping
        if (!current || current.id !== id || Date.now() >= until) {
          queue.length = 0
          skipping = undefined
        } else if (current.revision !== revision) {
          // 仅相对切歌可跟随同一播放器已确认的切换，跳转、开关和艺人点击均绑定单一版本。
          for (let i = queue.length - 1; i >= 0; i--) {
            const request = queue[i]
            if (skip(request) && request.revision === revision) request.revision = current.revision
            else queue.splice(i, 1)
          }
          skipping = undefined
        }
      }
      // 时长归零或新封面可能比标题早一次轮询。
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
