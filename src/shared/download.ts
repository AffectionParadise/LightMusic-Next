import { isLyricFormat, lyricExtensions } from './lyricFiles'
import type { Job, Local, TagPatch, Track } from './model'
import { firstParty, sourceManifest } from './sources'

// Tag the requested release. A matched recording can fill gaps but must not
// rename the song or clear tags already embedded in the downloaded audio.
export function downloadFields(track: Local, recording = track): TagPatch {
  const result: TagPatch = {}
  for (const field of ['title', 'artist', 'album'] as const) {
    const tag = field === 'title' ? 'name' : field === 'album' ? 'albumName' : 'artist'
    for (const item of [track, recording]) {
      const value = [item[field], item.remote?.[tag]].find(
        (v): v is string =>
          typeof v === 'string' &&
          !!v.trim() &&
          !/^(?:未知(?:专辑|歌手|艺术家)?|unknown(?: artist| album)?|\[object Object\]|null|undefined)$/i.test(
            v.trim()
          )
      )
      if (value) {
        result[field] = value.trim()
        break
      }
    }
  }
  return result
}

export function canDownload(track?: Track) {
  return !!track?.source && firstParty.includes(track.source) && !track.noDownload
}

// On-demand episodes can recover through another programme catalogue.
// The manual song chooser and live radio keep their original scope.
export function canMatchDownload(track?: Track, mode: 'manual' | 'automatic' = 'manual') {
  return (
    !!track?.source &&
    firstParty.includes(track.source) &&
    !track.video &&
    (sourceManifest(track.source)?.group !== 'program' ||
      (mode === 'automatic' && !(track.source === 'XM' && track.format === 'M3U8'))) &&
    !track.suggestion &&
    !!track.title &&
    !!track.artist
  )
}

// An ordinary click always asks for this recording. The transfer manager
// rechecks provider permissions. Only the explicit alternate action skips it.
export function canRequestDownload(track?: Track) {
  return canDownload(track) || canMatchDownload(track, 'automatic')
}

export type JobAction = 'cancel' | 'retry' | 'remove'
export function acceptsJob(job: Job, action: JobAction) {
  if (job.busy) return false
  const active = job.state === '等待中' || job.state === '下载中' || job.state === '已暂停'
  if (action === 'cancel') return active && !job.fileName && job.phase !== 'publish'
  if (action === 'retry') return job.state === '失败' || job.state === '中断'
  return !active
}
export function describeBytes(n: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let i = 0
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024
    i++
  }
  return n.toFixed(i && n < 100 ? 1 : 0) + ' ' + units[i]
}
export function extensions(kind: Job['kind']) {
  if (kind === 'lyrics') return [...lyricExtensions]
  if (kind === 'video') return ['mp4', 'm4v', 'webm', 'mkv', 'mov', 'flv']
  return ['mp3', 'flac', 'm4a', 'aac', 'wav', 'ogg', 'opus', 'aif', 'aiff']
}
export function downloadName(value: string) {
  return value &&
    value.length <= 255 &&
    !/[<>:"/\\|?*]/.test(value) &&
    !/[\s.]$/.test(value) &&
    !/^(?:\.{1,2}|con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(value) &&
    !Array.from(value).some((ch) => ch.charCodeAt(0) < 32)
    ? value
    : undefined
}
export function legacyDownload(dest: unknown, format: unknown, lyricFormat: unknown, video: boolean) {
  const allowed = extensions(video ? 'video' : 'music')
  const name = typeof dest === 'string' ? downloadName(dest.split(/[\\/]/).at(-1) || '') : undefined
  const clean = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/^\./, '') : '')
  const ext = name?.includes('.') ? clean(name.split('.').at(-1)) : ''
  const type = allowed.includes(ext) ? ext : allowed.includes(clean(format)) ? clean(format) : undefined
  const lyric = clean(lyricFormat)
  return {
    previousName: name && type && type !== ext ? downloadName(name + '.' + type) : name,
    format: type,
    lyricFormat: !video && isLyricFormat(lyric) ? lyric : undefined
  }
}
