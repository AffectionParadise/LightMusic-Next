import { dirname } from 'node:path'
import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import { maxStemDuration } from '../../core/stemMixer'
import type { ChorusScan } from '../../core/chorus'
import { task } from '../worker'
import { coldStemPlugins, mediaRuntime, stemPluginEnv } from './mediaRuntime'
import { mixInputLimit } from './mediaBuffer'

// Decode an already-open regular file or a bounded complete response. No media URLs,
// user-controlled pipeline fragments, output files or playback requests.
export async function decodeChorus(
  root: string,
  cache: string,
  input: { path: string; size?: number } | { bytes: Buffer },
  duration: number,
  signal: AbortSignal,
  rate = 8000,
  channels = 1,
  singleRepeat = false,
  coldStart = true
): Promise<Int16Array<ArrayBuffer> | undefined> {
  signal.throwIfAborted()
  // A complete response can precede the playback clock. Bound both mix
  // analysis and the stereo repeat scan to the same 900 s limit.
  const measure = duration === 0 && (
    (rate === 22050 && channels === 1) || (singleRepeat && rate === 12000 && channels === 2)
  )
  // Only the current local stereo mixer may exceed the regular analysis limit.
  const localMixer = rate === 44100 && channels === 2 && 'path' in input && !singleRepeat
  if (!measure && (!Number.isFinite(duration) || duration < (rate === 8000 ? 25 : 12) || duration > (localMixer ? maxStemDuration : 900)))
    return
  const bytes = 'bytes' in input ? input.bytes : undefined
  if (bytes && (bytes.length < 128 || bytes.length > mixInputLimit(singleRepeat))) return
  const stat = 'path' in input ? await lstat(input.path) : undefined
  if (stat && (!stat.isFile() || stat.size < 128 || stat.size > 128 * 1024 * 1024)) return
  const file =
    'path' in input ? await open(input.path, constants.O_RDONLY | constants.O_NONBLOCK) : undefined
  try {
    if (file && stat && 'path' in input) {
      const info = await file.stat()
      if (
        !info.isFile() ||
        stat.ino !== info.ino ||
        stat.dev !== info.dev ||
        stat.size !== info.size ||
        (input.size !== undefined && (info.nlink !== 1 || info.size !== input.size))
      )
        return
    }
    // Skip playlists, text responses and unrecognized containers.
    const header = Buffer.alloc(16)
    if (file) await file.read(header, 0, 16, 0)
    else bytes?.copy(header, 0, 0, 16)
    if (
      !/^(?:RIFF|fLaC|ID3|OggS|FORM|wvpk|MAC |MPCK|caff|....ftyp)/s.test(header.toString('latin1')) &&
      !(header[0] === 255 && (header[1] & 224) === 224)
    )
      return
    signal.throwIfAborted()
    const { gstCommand, ffmpeg, env } = mediaRuntime(root, cache)
    const plugins = coldStart && gstCommand && channels === 2 && rate === 44100 && 'path' in input
      ? coldStemPlugins(env, input.path) : []
    const args = gstCommand
      ? [
          ...plugins,
          '-q',
          'fdsrc',
          'fd=0',
          // Read local stereo analysis tracks in larger chunks, without changing pipe-backed streams.
          ...(file && channels === 2 && rate === 44100 ? ['blocksize=65536'] : []),
          '!',
          'decodebin',
          '!',
          'audioconvert',
          '!',
          'audioresample',
          '!',
          'audio/x-raw,format=S16LE,layout=interleaved,channels=' + channels + ',rate=' + rate,
          '!',
          'fdsink',
          'fd=1',
          'sync=false'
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
          String(channels),
          '-ar',
          String(rate),
          '-f',
          's16le',
          'pipe:1'
        ]
    const bytesPerSecond = rate * channels * 2
    const pcm = new Uint8Array((measure ? 900 : Math.ceil(duration + 3)) * bytesPerSecond)
    let size = 0
    const ok = await new Promise<boolean>((resolve, reject) => {
      const child = spawn(gstCommand || ffmpeg!, args, {
        cwd: plugins.length ? dirname(gstCommand!) : cache,
        // Windows still allocates a console host for hidden CLI children,
        // including those inheriting our verified descriptor. Detach from
        // the console only. Keep the child referenced, piped and abortable.
        detached: process.platform === 'win32',
        windowsHide: true,
        env: plugins.length ? stemPluginEnv(env) : env,
        signal,
        stdio: [file?.fd ?? 'pipe', 'pipe', 'ignore']
      })
      child.once('error', reject)
      if (bytes && child.stdin) {
        child.stdin.on('error', () => child.kill())
        child.stdin.end(bytes)
      }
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
    if (
      !ok ||
      signal.aborted ||
      size > pcm.length ||
      size % 2 ||
      (measure ? size < bytesPerSecond * 12 : Math.abs(size / bytesPerSecond - duration) > 2)
    ) {
      // Unusual codecs may need a plugin outside the fast set. Reopen and
      // validate the file again, keeping the original cancellation deadline.
      if (plugins.length && !signal.aborted && size <= pcm.length)
        return decodeChorus(root, cache, input, duration, signal, rate, channels, singleRepeat, false)
      return
    }
    return new Int16Array(measure ? pcm.buffer.slice(0, size) : pcm.buffer, 0, size / 2)
  } finally {
    await file?.close()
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
