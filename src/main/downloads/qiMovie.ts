import { app } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { constants } from 'node:fs'
import { copyFile, mkdtemp, rm, stat, open } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import type { TransferCheckpoint } from './transferCheckpoint'
import { mediaRuntime } from '../playback/mediaRuntime'
import type { Job, Local } from '../../shared/model'
import { resolveMedia, allowed } from '../../services/media/mediaSources'
import { qiParts } from '../../services/media/qiVideo'

// GStreamer's MP4s can have a final moov box and no duration reported
// by the tag reader. Read the movie header without loading the mdat payload.
export async function movieDuration(file: string) {
  const handle = await open(file, 'r')
  try {
    let end = (await handle.stat()).size,
      offset = 0,
      movie = false
    const buf = Buffer.alloc(48)
    for (let i = 0; i < 1024 && offset + 8 <= end; i++) {
      const { bytesRead } = await handle.read(buf, 0, buf.length, offset)
      if (bytesRead < 8) break
      const size = buf.readUInt32BE(0),
        type = buf.toString('ascii', 4, 8)
      const header = size === 1 ? 16 : 8
      if (bytesRead < header) break
      const length = size === 1 ? Number(buf.readBigUInt64BE(8)) : size
      if (length < header || length > end - offset) break
      if (!movie && type === 'moov') {
        movie = true
        end = offset + length
        offset += header
        continue
      }
      if (movie && type === 'mvhd') {
        const version = buf[header],
          pos = header + (version === 1 ? 20 : 12)
        if (version > 1 || Math.min(length, bytesRead) < pos + (version === 1 ? 12 : 8)) break
        const scale = buf.readUInt32BE(pos)
        const duration = version === 1 ? Number(buf.readBigUInt64BE(pos + 4)) : buf.readUInt32BE(pos + 4)
        if (scale) return duration / scale
        break
      }
      offset += length
    }
    throw Error('incomplete')
  } finally {
    await handle.close()
  }
}

// Only the application fetches validated, clear VOD segments. The offline
// tool receives fixed local filenames, never a URL, manifest or remote options.
export async function remuxVideo(root: string, dir: string, signal: AbortSignal) {
  const { gstCommand, ffmpeg, env } = mediaRuntime(root, dir)
  const args = gstCommand
    ? [
        '-q',
        'filesrc',
        'location=stream.ts',
        '!',
        'tsdemux',
        'name=d',
        'd.',
        '!',
        'queue',
        '!',
        'h264parse',
        '!',
        'mux.',
        'd.',
        '!',
        'queue',
        '!',
        'aacparse',
        '!',
        'mux.',
        'mp4mux',
        'name=mux',
        '!',
        'filesink',
        'location=movie.mp4'
      ]
    : [
        '-nostdin',
        '-v',
        'error',
        '-protocol_whitelist',
        'file',
        '-f',
        'mpegts',
        '-i',
        'stream.ts',
        '-c',
        'copy',
        'movie.mp4'
      ]
  await promisify(execFile)(gstCommand || ffmpeg!, args, {
    cwd: dir,
    windowsHide: true,
    env,
    signal,
    timeout: 90000
  })
  return join(dir, 'movie.mp4')
}

export async function saveQiMovie(
  track: Local,
  quality: number,
  job: Job,
  temp: string,
  control: AbortSignal,
  owned: () => void,
  refresh: () => void,
  timeout: number,
  throttle?: (bytes: number, signal: AbortSignal) => Promise<void>,
  checkpoint?: TransferCheckpoint
) {
  job.bytes = job.total = 0
  job.actualSource = 'QI'
  const bounded = () => AbortSignal.any([control, AbortSignal.timeout(timeout * 1000)])
  const url = new URL(await resolveMedia(track, bounded(), quality, 'download'))
  if (url.pathname.endsWith('.mp4')) return false
  const { duration, parts, fingerprint } = await qiParts(track, url, bounded())
  const identity = quality + '-' + fingerprint
  const dir = await mkdtemp(join(tmpdir(), 'LightMusic-mv-'))
  try {
    const stream = join(dir, 'stream.ts')
    let index = (await checkpoint?.nextSegment(identity, parts.length)) ?? 0
    if (index && checkpoint) {
      job.bytes = job.resumedBytes = await checkpoint.restore(stream, () => {})
      delete job.restartReason
    } else if (job.checkpointBytes) job.restartReason = 'invalid'
    delete job.checkpointBytes
    let last = Date.now(),
      previous = job.bytes
    const file = await open(stream, index ? 'a' : 'wx')
    try {
      for (; index < parts.length; index++) {
        control.throwIfAborted()
        const bytes = await parts[index](bounded())
        job.phase = 'transfer'
        await throttle?.(bytes.length, control)
        control.throwIfAborted()
        // Only count fully written, validated MPEG-TS segments. A partial
        // final write must never be included in the resumable prefix.
        await file.writeFile(bytes)
        job.bytes += bytes.length
        const now = Date.now()
        if (now - last >= 400) {
          job.speed = Math.round(((job.bytes - previous) * 1000) / (now - last))
          previous = job.bytes
          last = now
          refresh()
        }
      }
    } finally {
      await file.close()
      if (checkpoint && index && index < parts.length) {
        job.checkpointBytes = await checkpoint
          .saveSegments(stream, identity, parts.length, index, job.bytes)
          .catch(() => undefined)
        if (job.checkpointBytes) delete job.restartReason
        else job.restartReason = 'save'
      }
    }
    delete job.speed
    refresh()
    const root = app.isPackaged
      ? join(process.resourcesPath, 'assets')
      : join(app.getAppPath(), 'resources')
    job.phase = 'verify'
    const movie = await remuxVideo(root, dir, control)
    const actual = await movieDuration(movie)
    if (!actual || Math.abs(actual - duration) > Math.max(2, duration * 0.01)) throw Error('incomplete')
    control.throwIfAborted()
    const size = (await stat(movie)).size
    allowed(size > 0)
    await copyFile(movie, temp, constants.COPYFILE_EXCL)
    owned()
    job.bytes = job.total = size
    return true
  } finally {
    delete job.speed
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}
