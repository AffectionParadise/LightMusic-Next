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

function boxDuration(buf: Buffer, header: number, length: number) {
  const version = buf[header]
  const pos = header + (version === 1 ? 20 : 12)
  if (version > 1 || length < pos + (version === 1 ? 12 : 8)) throw Error('incomplete')
  const scale = buf.readUInt32BE(pos)
  if (!scale) throw Error('incomplete')
  return (version === 1 ? Number(buf.readBigUInt64BE(pos + 4)) : buf.readUInt32BE(pos + 4)) / scale
}

// Verify each track independently. The movie duration alone can hide a truncated audio track.
async function checkTracks(
  file: import('node:fs/promises').FileHandle,
  start: number,
  end: number,
  seconds: number
) {
  const types = new Set<string>()
  const buf = Buffer.alloc(48)
  let remaining = 1024
  async function scan(offset: number, until: number, depth: number) {
    let handler = '',
      duration = 0
    while (offset + 8 <= until) {
      if (--remaining < 0) throw Error('incomplete')
      const { bytesRead } = await file.read(buf, 0, buf.length, offset)
      if (bytesRead < 8) throw Error('incomplete')
      const length = buf.readUInt32BE(0),
        type = buf.toString('ascii', 4, 8)
      if (length < 8 || length > until - offset) throw Error('incomplete')
      if ((depth === 0 && type === 'trak') || (depth === 1 && type === 'mdia'))
        await scan(offset + 8, offset + length, depth + 1)
      if (depth === 2 && type === 'hdlr' && Math.min(length, bytesRead) >= 20)
        handler = buf.toString('ascii', 16, 20)
      if (depth === 2 && type === 'mdhd') duration = boxDuration(buf, 8, Math.min(length, bytesRead))
      offset += length
    }
    if (depth === 2 && duration > 0 && Math.abs(duration - seconds) <= Math.max(2, seconds * 0.01))
      types.add(handler)
  }
  await scan(start, end, 0)
  if (!types.has('vide') || !types.has('soun')) throw Error('incomplete')
}

// GStreamer's MP4s can have a final moov box and no duration reported
// by the tag reader. Read the movie header without loading the mdat payload.
export async function movieDuration(file: string, trackSeconds?: number) {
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
        if (trackSeconds != null) await checkTracks(handle, offset + header, offset + length, trackSeconds)
        movie = true
        end = offset + length
        offset += header
        continue
      }
      if (movie && type === 'mvhd') {
        return boxDuration(buf, header, Math.min(length, bytesRead))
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
export async function remuxVideo(root: string, dir: string, signal: AbortSignal, separate = false) {
  const { gstCommand, ffmpeg, env } = mediaRuntime(root, dir)
  const args = separate
    ? gstCommand
      ? [
          '-q',
          'filesrc',
          'location=video.mp4',
          '!',
          'qtdemux',
          '!',
          'queue',
          '!',
          'h264parse',
          '!',
          'mux.video_0',
          'filesrc',
          'location=audio.mp4',
          '!',
          'qtdemux',
          '!',
          'queue',
          '!',
          'aacparse',
          '!',
          'mux.audio_0',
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
          'mov',
          '-i',
          'video.mp4',
          '-protocol_whitelist',
          'file',
          '-f',
          'mov',
          '-i',
          'audio.mp4',
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c',
          'copy',
          'movie.mp4'
        ]
    : gstCommand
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
  refresh: (progressOnly?: boolean) => void,
  timeout: number,
  throttle?: (bytes: number, signal: AbortSignal) => Promise<void>,
  checkpoint?: TransferCheckpoint
) {
  job.bytes = job.total = 0
  job.actualSource = track.source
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
        if (job.phase !== 'transfer') {
          job.phase = 'transfer'
          refresh()
        }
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
          refresh(true)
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
    job.phase = 'verify'
    refresh()
    const root = app.isPackaged
      ? join(process.resourcesPath, 'assets')
      : join(app.getAppPath(), 'resources')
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
