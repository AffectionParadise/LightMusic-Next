import { app } from 'electron'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import type { TransferCheckpoint } from './transferCheckpoint'
import type { LivePauses } from './livePauses'
import { copyFile, mkdtemp, open, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { biliLevel } from '../../shared/bili'
import type { Job, Local } from '../../shared/model'
import { sourceAdapter } from '../../services/sources/registry'
import { dashRange, openDash } from '../../services/media/biliDash'
import { movieDuration, remuxVideo } from './qiMovie'

export async function saveBiliMovie(
  track: Local,
  quality: number,
  job: Job,
  temp: string,
  control: AbortSignal,
  owned: () => void,
  refresh: (progressOnly?: boolean) => void,
  timeout: number,
  throttle: (bytes: number, signal: AbortSignal) => Promise<void>,
  checkpoint?: TransferCheckpoint,
  live?: LivePauses
) {
  const bounded = () => AbortSignal.any([control, AbortSignal.timeout(timeout * 1000)])
  const plan = await sourceAdapter('BI')?.dash?.(track, quality, 'download', bounded())
  if (!plan) return false
  const tracks = await Promise.all(
    [plan.video[0], plan.audio].map((t) => openDash(t, plan.seconds, bounded()))
  )
  const [video] = tracks
  const identity = createHash('sha256')
    .update(
      JSON.stringify([
        'BI',
        track.remote?.id,
        quality,
        plan.seconds,
        video.track.qn,
        video.track.codec,
        video.track.width,
        video.track.height,
        new URL(video.track.urls[0]).pathname
      ])
    )
    .update(video.bytes)
    .digest('hex')
  const dir = await mkdtemp(join(tmpdir(), 'LightMusic-dash-'))
  const videoPath = join(dir, 'video.mp4')
  let written = 0
  let detach: (() => void) | undefined
  let writing = Promise.resolve()
  const waitForResume = async () => {
    while (live?.waiting(job)) await live.waiting(job)
    control.throwIfAborted()
  }
  try {
    job.actualSource = 'BI'
    job.actualQuality = 'MP4 · ' + biliLevel(plan.video[0].qn)
    job.phase = 'transfer'
    job.total = video.size + tracks[1].size
    job.bytes = 0
    refresh()
    if (process.env.LIGHTMUSIC_TAG_TEST === '1')
      console.error('LM_CHECK dash.' + (video.tag ? 'strong' : 'live'))
    if (checkpoint && video.tag && (await checkpoint.dashOffset(identity, video.size, video.tag))) {
      written = job.bytes = job.resumedBytes = await checkpoint.restore(videoPath, () => {})
      if (process.env.LIGHTMUSIC_TAG_TEST === '1') console.error('LM_CHECK restore.' + written)
      delete job.restartReason
    } else {
      delete job.resumedBytes
      if (job.checkpointBytes) job.restartReason = 'invalid'
      if (!video.tag) {
        await checkpoint?.clear()
        detach = live?.attachSink(
          job,
          {
            get bytesWritten() {
              return job.bytes
            },
            destroyed: false,
            writableEnded: false,
            flush: (ack) => {
              void writing.then(() => ack(), ack)
            }
          },
          control
        )
      }
    }
    delete job.checkpointBytes
    let last = Date.now(),
      previous = job.bytes
    for (const index of tracks) {
      const resumed = index.track.video ? written : 0
      const file = await open(
        join(dir, index.track.video ? 'video.mp4' : 'audio.mp4'),
        resumed ? 'a' : 'wx'
      )
      try {
        // Preserve the original initialization, sidx and all trailing metadata.
        for (let start = resumed; start < index.size;) {
          await waitForResume()
          const end = Math.min(index.size, start + 2 * 1048576) - 1
          const bytes =
            start === 0
              ? index.bytes
              : (await dashRange(index.track, start, end, bounded(), index.size, index.tag)).bytes
          await throttle(bytes.length, control)
          await waitForResume()
          writing = file.writeFile(bytes).then(() => {
            start += bytes.length
            job.bytes += bytes.length
            if (index.track.video) written = start
          })
          await writing
          const now = Date.now()
          if (now - last >= 400) {
            job.speed = Math.round(((job.bytes - previous) * 1000) / (now - last))
            last = now
            previous = job.bytes
            refresh(true)
          }
        }
      } finally {
        await file.close()
      }
    }
    detach?.()
    job.phase = 'verify'
    delete job.speed
    refresh()
    control.throwIfAborted()
    const root = app.isPackaged
      ? join(process.resourcesPath, 'assets')
      : join(app.getAppPath(), 'resources')
    const movie = await remuxVideo(root, dir, control, true)
    const duration = await movieDuration(movie, plan.seconds)
    if (!duration || Math.abs(duration - plan.seconds) > Math.max(2, plan.seconds * 0.01))
      throw Error('incomplete')
    control.throwIfAborted()
    await copyFile(movie, temp, constants.COPYFILE_EXCL)
    owned()
    job.bytes = job.total = (await stat(movie)).size
    delete job.restartReason
    return true
  } catch (error) {
    if (checkpoint && written && video.tag && job.phase === 'transfer') {
      job.checkpointBytes = await checkpoint
        .saveDash(videoPath, identity, video.size, video.tag, written)
        .catch(() => undefined)
      if (job.checkpointBytes && process.env.LIGHTMUSIC_TAG_TEST === '1')
        console.error('LM_CHECK save.' + written)
      if (!job.checkpointBytes) job.restartReason = 'save'
    } else if (!video.tag && job.bytes && job.phase === 'transfer') job.restartReason = 'segments'
    throw error
  } finally {
    detach?.()
    delete job.speed
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}
