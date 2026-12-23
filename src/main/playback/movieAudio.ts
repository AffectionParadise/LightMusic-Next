import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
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
// The decoder only receives a local file chosen by the main process. Do not use
// the live player's gain, device, effects, network links or playback clock.
export async function* moviePcm(
  path: string,
  start: number,
  root: string,
  cache: string,
  signal: AbortSignal
) {
  if (!usableAudio(path) || !(await stat(path)).isFile()) throw Error('decode')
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
