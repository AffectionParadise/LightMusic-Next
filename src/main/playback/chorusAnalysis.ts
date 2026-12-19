import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import type { ChorusScan } from '../../core/chorus'
import { task } from '../worker'
import { mediaRuntime } from './mediaRuntime'

// Pass only an already-open regular file to the decoder. No media URLs,
// user-controlled pipeline fragments, output files or playback requests.
export async function decodeChorus(
  root: string,
  cache: string,
  input: { path: string; size?: number },
  duration: number,
  signal: AbortSignal
) {
  signal.throwIfAborted()
  if (!Number.isFinite(duration) || duration < 25 || duration > 900) return
  const stat = await lstat(input.path)
  if (!stat.isFile() || stat.size < 128 || stat.size > 128 * 1024 * 1024) return
  const file = await open(input.path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (
      !info.isFile() ||
      stat.ino !== info.ino ||
      stat.dev !== info.dev ||
      stat.size !== info.size ||
      (input.size !== undefined && (info.nlink !== 1 || info.size !== input.size))
    )
      return
    // Skip playlists, text responses and unrecognized containers.
    const header = Buffer.alloc(16)
    await file.read(header, 0, 16, 0)
    if (
      !/^(?:RIFF|fLaC|ID3|OggS|FORM|wvpk|MAC |MPCK|caff|....ftyp)/s.test(header.toString('latin1')) &&
      !(header[0] === 255 && (header[1] & 224) === 224)
    )
      return
    signal.throwIfAborted()
    const { gstCommand, ffmpeg, env } = mediaRuntime(root, cache)
    const args = gstCommand
      ? [
          '-q',
          'fdsrc',
          'fd=0',
          '!',
          'decodebin',
          '!',
          'audioconvert',
          '!',
          'audioresample',
          '!',
          'audio/x-raw,format=S16LE,channels=1,rate=8000',
          '!',
          'fdsink',
          'fd=1'
        ]
      : [
          '-nostdin',
          '-v',
          'error',
          '-protocol_whitelist',
          'pipe',
          '-i',
          'pipe:0',
          '-vn',
          '-ac',
          '1',
          '-ar',
          '8000',
          '-f',
          's16le',
          'pipe:1'
        ]
    const pcm = new Uint8Array(Math.ceil(duration + 3) * 16000)
    let size = 0
    const ok = await new Promise<boolean>((resolve, reject) => {
      const child = spawn(gstCommand || ffmpeg!, args, {
        cwd: cache,
        windowsHide: true,
        env,
        signal,
        stdio: [file.fd, 'pipe', 'ignore']
      })
      child.once('error', reject)
      child.stdout!.on('error', () => child.kill())
      child.stdout!.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > pcm.length) {
          child.kill()
          return
        }
        pcm.set(chunk, size - chunk.length)
      })
      child.once('close', (code) => resolve(code === 0))
    })
    // Partial downloads, previews and mismatched recordings cannot provide
    // an accurate timeline. Never stretch their timestamps to fit.
    if (!ok || signal.aborted || size > pcm.length || size % 2 || Math.abs(size / 16000 - duration) > 2)
      return
    return new Int16Array(pcm.buffer, 0, size / 2)
  } finally {
    await file.close()
  }
}

export async function analyzeChorus(
  root: string,
  cache: string,
  input: { path: string; size?: number },
  duration: number,
  signal: AbortSignal
) {
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(20000)])
  const pcm = await decodeChorus(root, cache, input, duration, bounded)
  if (pcm)
    return task<ChorusScan>(new URL('./chorusWorker.js', import.meta.url), pcm, bounded, [pcm.buffer])
}
