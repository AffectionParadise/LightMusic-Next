import { embeddedLyrics } from './lyrics/embeddedLyrics'
import { localHlsInfo } from './media/localHlsInfo'
import { fileInfo } from '../core/fileInfo'
import { parentPort, workerData } from 'node:worker_threads'
import {fingerprint} from './library/fileMatch'
import { embeddedChapters } from './media/chapters'
import { parseFile } from 'music-metadata'
import { embeddedCover } from './media/embeddedCover'
import { readdir, stat, realpath } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import { createHash } from 'node:crypto'
import type { Local } from '../shared/model'
const { roots, recursive, minimum, dir } = workerData as {
  roots: string[]
  recursive: boolean
  minimum: number
  dir: string
}
const seen = new Set<string>(),
  result: Local[] = []
async function visit(path: string, root = false) {
  try {
    path = await realpath(path)
    if (seen.has(path)) return
    seen.add(path)
    const info = await stat(path)
    if (info.isDirectory()) {
      if (!root && !recursive) return
      for (const f of await readdir(path, { withFileTypes: true }))
        if (f.isFile() || (recursive && f.isDirectory())) await visit(join(path, f.name))
      return
    }
    if (!/\.(aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(path)) return
    const id = createHash('sha256')
      .update(process.platform === 'win32' ? path.toLowerCase() : path)
      .digest('hex')
    const t: Local = {
      id,
      path,
      ...fileInfo(path, info),
      tagTitle: '',
      title: basename(path, extname(path)),
      artist: '',
      album: '',
      format: extname(path).slice(1).toUpperCase(),
      duration: 0,
      video: /\.(mp4|m4v|webm|mkv|mov|flv|m3u8)$/i.test(path)
    }
    if (t.format === 'M3U8') {
      const info = await localHlsInfo(path).catch(() => undefined)
      if (info) Object.assign(t, info)
      if (t.duration >= minimum) result.push(t)
      return
    }
    t.fingerprint=await fingerprint(path).catch(()=>undefined)
    let pictures: Parameters<typeof embeddedCover>[2]
    try {
      const { format, common } = await parseFile(path, { duration: true, includeChapters:true })
      const chapters=await embeddedChapters(path,format).catch(()=>[])
      if(chapters.length)t.chapters=chapters
      t.sampleRate = format.sampleRate
      t.bitDepth = format.bitsPerSample
      t.lossless = format.lossless
      t.qualityChecked = true
      t.bitrate = format.bitrate
      t.channels = format.numberOfChannels
      t.replayGain = common.replaygain_track_gain?.dB
      t.albumGain = common.replaygain_album_gain?.dB
      t.trackPeak = common.replaygain_track_peak?.ratio ?? common.replaygain_track_peak_ratio
      t.albumPeak = common.replaygain_album_peak?.ratio
      t.bpm = common.bpm
      t.musicalKey = common.key
      t.genre = common.genre?.[0]
      t.tagTitle = common.title || ''
      t.title = common.title || t.title
      t.artist = common.artist || common.albumartist || ''
      t.album = common.album || ''
      t.duration = Number.isFinite(format.duration) ? format.duration! : 0
      if (t.duration < minimum) return
      t.lyric = embeddedLyrics(common.lyrics, format.sampleRate, format.codec)
      pictures = common.picture
    } catch {
      if (minimum > 0) return
    }
    try {
      t.cover = await embeddedCover(path, dir, pictures)
      if (/\.m4a$/i.test(path)) t.coverChecked = true
    } catch {
      // Keep the track even when its cover cache cannot be written.
    }
    result.push(t)
  } catch {
    /* Unreadable files are skipped independently. */
  }
}
for (const path of roots) await visit(path, true)
parentPort!.postMessage(result)
