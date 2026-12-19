import { embeddedLyrics } from './lyrics/embeddedLyrics'
import { localHlsInfo } from './media/localHlsInfo'
import { fileInfo, localTrackId } from '../core/fileInfo'
import { compileRules, excluded, readIgnore } from './library/folderRules'
import { emptyFolder, type FolderOptions, type ScanStats } from '../shared/localLibrary'
import { parentPort, workerData } from 'node:worker_threads'
import {fingerprint} from './library/fileMatch'
import { embeddedChapters } from './media/chapters'
import { parseFile } from 'music-metadata'
import { embeddedCover } from './media/embeddedCover'
import { readdir, stat, realpath } from 'node:fs/promises'
import { join, extname, basename } from 'node:path'
import type { Local } from '../shared/model'
const { roots, recursive, minimum, dir, folders, known, detailed } = workerData as {
  roots: string[]
  recursive: boolean
  minimum: number
  dir: string
  folders?: Record<string, FolderOptions>
  known?: Record<string, [number, number]>
  detailed?: boolean
}
const seen = new Set<string>(),
  result: Local[] = []
const reports: Record<string, ScanStats> = {}
let config: FolderOptions, stats: ScanStats, appRules: ReturnType<typeof compileRules>
async function visit(path: string, name = '', inherited: ReturnType<typeof compileRules>[] = []) {
  try {
    path = await realpath(path)
    if (seen.has(path)) return
    seen.add(path)
    const info = await stat(path)
    if (info.isDirectory()) {
      const text = await readIgnore(path)
      const layers = text == null ? inherited : [...inherited, compileRules(text,name)]
      if(text!=null && stats.files.length<100) stats.files.push((name?name+'/':'')+'.foliaignore')
      const rules = [...layers,appRules]
      for (const f of await readdir(path, { withFileTypes: true })) {
        if (!f.isFile() && !(recursive && f.isDirectory())) continue
        const child = name ? name+'/'+f.name : f.name
        if (excluded(child,f.isDirectory(),config.ignored,rules)) {stats.ignored++;continue}
        await visit(join(path, f.name),child,layers)
      }
      return
    }
    if (!/\.(aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(path)) return
    const id = localTrackId(path)
    stats.scanned++
    const saved = known?.[id]
    if (saved && saved[0] === info.size && saved[1] === info.mtimeMs) return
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
    stats.unreadable++
  }
}
for (const path of roots) {
  config = folders?.[path] ?? emptyFolder()
  stats = reports[path] = { scanned: 0, ignored: 0, unreadable: 0, files: [], checked: 0 }
  appRules = compileRules(config.rules)
  await visit(path)
  stats.checked = Date.now()
}
parentPort!.postMessage(detailed ? { result, reports } : result)
