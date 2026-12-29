import { pcm16Channels, readPcmFrames } from './pcmFrames'
import { spawn } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { lstat, open, stat } from 'node:fs/promises'
import { isAbsolute, extname } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { Local } from '../../shared/model'
import { movieSampleRate } from '../../shared/lyricMovie'
import { mediaRuntime } from './mediaRuntime'

export const movieAudioFormats = [
  'wav',
  'flac',
  'mp3',
  'm4a',
  'aac',
  'alac',
  'ogg',
  'opus',
  'oga',
  'aif',
  'aiff',
  'wma',
  'ape',
  'wv'
]
export function usableAudio(path?: string): path is string {
  return (
    !!path &&
    isAbsolute(path) &&
    !/^[\\/]{2}/.test(path) &&
    movieAudioFormats.includes(extname(path).slice(1).toLowerCase())
  )
}
export function movieTrack(track?: Local) {
  if (
    !track ||
    track.missing ||
    track.video ||
    track.remote ||
    track.noDownload ||
    track.restricted ||
    !usableAudio(track.path)
  )
    return
  return track.path
}
export function canDecodeAudio(root: string, cache: string) {
  try {
    const runtime = mediaRuntime(root, cache)
    return existsSync(runtime.gstCommand || runtime.ffmpeg!)
  } catch {
    return false
  }
}
// 仅直读固定的 44 字节 WAV 头及紧随其后的单块双声道样本。
// 扩展格式、附加块、非标准长度和其他采样率仍交由原解码器识别。
async function* directMoviePcm(path: string, start: number, signal: AbortSignal) {
  if (extname(path).toLowerCase() !== '.wav') return false
  const before = await lstat(path)
  if (!before.isFile() || before.size <= 44 || (before.size - 44) % 4 !== 0) return false
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (!info.isFile() || info.size !== before.size || info.dev !== before.dev || info.ino !== before.ino)
      return false
    const header = Buffer.alloc(44)
    if ((await file.read(header, 0, 44, 0)).bytesRead !== 44 ||
        header.toString('latin1', 0, 4) !== 'RIFF' || header.readUInt32LE(4) + 8 !== info.size ||
        header.toString('latin1', 8, 16) !== 'WAVEfmt ' || header.readUInt32LE(16) !== 16 ||
        pcm16Channels(header.subarray(20, 36), movieSampleRate) !== 2 ||
        header.toString('latin1', 36, 40) !== 'data' || header.readUInt32LE(40) + 44 !== info.size)
      return false

    signal.throwIfAborted()
    const frames = (info.size - 44) / 4
    for (let first = Math.round(start * movieSampleRate); first < frames;) {
      const count = Math.min(movieSampleRate, frames - first)
      const samples = await readPcmFrames(file.read.bind(file), 44 + first * 4, count, 2, signal)
      // 开始直读后不得切回解码器拼接两份录音。每一块交付前检查文件是否发生变化。
      const latest = await file.stat()
      signal.throwIfAborted()
      if (!samples || latest.size !== info.size || latest.mtimeMs !== info.mtimeMs) throw Error('decode')
      yield new Uint8Array(samples.buffer)
      first += count
    }
    return true
  } finally {
    await file.close()
  }
}

// 解码器仅接收主进程选择的本地文件，禁止使用当前播放器的增益、设备、音效、网络链接或播放时钟。
export async function* moviePcm(
  path: string,
  start: number,
  root: string,
  cache: string,
  signal: AbortSignal
) {
  if (!usableAudio(path) || !(await stat(path)).isFile()) throw Error('decode')
  signal.throwIfAborted()
  if (yield* directMoviePcm(path, start, signal)) return
  signal.throwIfAborted()
  const { gstCommand, ffmpeg, env } = mediaRuntime(root, cache)
  const args = gstCommand
    ? [
        '-q',
        'uridecodebin',
        'uri=' + pathToFileURL(path).href,
        '!',
        'audioconvert',
        '!',
        'audioresample',
        '!',
        'audio/x-raw,format=S16LE,layout=interleaved,channels=2,rate=' + movieSampleRate,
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
        'file,pipe',
        '-i',
        path,
        '-map',
        '0:a:0',
        '-vn',
        '-ac',
        '2',
        '-ar',
        String(movieSampleRate),
        '-f',
        's16le',
        'pipe:1'
      ]
  const child = spawn(gstCommand || ffmpeg!, args, {
    env,
    cwd: cache,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  })
  const done = new Promise<boolean>((resolve) => {
    child.once('error', () => resolve(false))
    child.once('close', (code) => resolve(code === 0))
  })
  const stop = () => {
    child.kill()
    child.stdout.destroy()
  }
  signal.addEventListener('abort', stop, { once: true })
  const timeout = setTimeout(stop, 30000)
  let skip = Math.round(start * movieSampleRate) * 4
  try {
    for await (const data of child.stdout) {
      signal.throwIfAborted()
      timeout.refresh()
      const chunk = data as Buffer
      const discarded = Math.min(chunk.length, skip)
      skip -= discarded
      if (chunk.length > discarded) yield chunk.subarray(discarded)
    }
    signal.throwIfAborted()
    if (!(await done)) throw Error('decode')
  } finally {
    signal.removeEventListener('abort', stop)
    clearTimeout(timeout)
    stop()
    await done
  }
}
