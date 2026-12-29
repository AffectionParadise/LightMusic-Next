import { repairTags } from '../media/tagText'
import { fileLyricTracks } from '../lyrics/embeddedLyrics'
import { localHlsInfo } from '../media/localHlsInfo'
import { fileInfo, localTrackId } from '../../core/fileInfo'
import { compileRules, excluded, readIgnore } from '../library/folderRules'
import { emptyFolder, type FolderOptions, type ScanStats } from '../../shared/localLibrary'
import { parentPort, workerData } from 'node:worker_threads'
import {fingerprint} from '../library/fileMatch'
import { embeddedChapters } from '../media/chapters'
import { audioHeaderBytes, audioOverride, localMetadata } from '../media/localAudio'
import { songExtensions, legacyLyric } from '../../shared/lyricFiles'
import { embeddedCover,folderArtwork } from '../media/embeddedCover'
import { readdir, stat, realpath } from 'node:fs/promises'
import { join, extname, basename, dirname } from 'node:path'
import type { Local } from '../../shared/model'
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
const pause = workerData.pause ? new Int32Array(workerData.pause as SharedArrayBuffer) : undefined
const issues: string[]=[]
let scanned=0, failed=0, last=0
function notify(current='',force=false){
  if (!workerData.progress || (!force && Date.now()-last<120)) return
  last=Date.now()
  parentPort!.postMessage({progress:{scanned,failed,current,issues}})
}
const artwork=new Map<string,string|undefined>()
const companions=new Map<string,Map<string,string>>()
const lyrics=new Set([...songExtensions, legacyLyric, 'amll.ttml', 'amll.json'])
async function sideFiles(folder:string){
  let files=companions.get(folder)
  if(!files){
    files=new Map<string,string>()
    for(const file of await readdir(folder,{withFileTypes:true})){
      if(file.isFile())files.set(file.name.toLowerCase(),file.name)
    }
    if(companions.size>=32)companions.clear()
    companions.set(folder,files)
  }
  return files
}
let rootDir=''
let config: FolderOptions, stats: ScanStats, appRules: ReturnType<typeof compileRules>
async function visit(path: string, name = '', inherited: ReturnType<typeof compileRules>[] = []) {
  try {
    if(pause) while (Atomics.load(pause,0)===1) Atomics.wait(pause,0,1)
    path = await realpath(path)
    if (seen.has(path)) return
    seen.add(path)
    const rulesForRoot = workerData.progress ? undefined : config.scan
    const cutoff = rulesForRoot?.minimum ?? minimum
    const info = await stat(path)
    if (info.isDirectory()) {
      const text = await readIgnore(path)
      const layers = text == null ? inherited : [...inherited, compileRules(text,name)]
      if(text!=null && stats.files.length<100) stats.files.push((name?name+'/':'')+'.foliaignore')
      const rules = [...layers,appRules]
      const entries=await readdir(path,{withFileTypes:true})
      if(companions.size>=32)companions.clear()
      companions.set(path,new Map(entries.filter(f=>f.isFile()&&!excluded(name?name+'/'+f.name:f.name,false,config.ignored,rules)).map(f=>[f.name.toLowerCase(),f.name])))
      for (const f of entries) {
        if (!f.isFile() && !((rulesForRoot?.recursive??recursive) && f.isDirectory())) continue
        const child = name ? name+'/'+f.name : f.name
        if (excluded(child,f.isDirectory(),config.ignored,rules)) {stats.ignored++;continue}
        await visit(join(path, f.name),child,layers)
      }
      return
    }
    if (!/\.(aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(path)) return
    scanned++
    notify(basename(path))
    if((workerData.audioOnly??rulesForRoot?.audioOnly) && /\.(mp4|m4v|webm|mkv|mov|flv|m3u8)$/i.test(path))return
    const id = localTrackId(path)
    stats.scanned++
    const saved = known?.[id]
    if (saved && saved[0] === info.size && saved[1] === info.mtimeMs) return
    const t: Local = {
      id,
      path,
      folderId:localTrackId(dirname(path)),
      folderRoot:localTrackId(name?rootDir:dirname(path)),
      folder:name?[basename(rootDir),...name.split('/').slice(0,-1)].join('/'):basename(dirname(path)),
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
      if (t.duration >= cutoff) result.push(t)
      return
    }
    const header = Buffer.alloc(audioHeaderBytes)
    t.fingerprint = await fingerprint(path, header).catch(() => undefined)
    let pictures: Parameters<typeof embeddedCover>[2]
    try {
      const detected = audioOverride(path, header.subarray(0, info.size))
      const metadata = await localMetadata(path, detected, { duration: true, includeChapters: true })
      if (detected) t.format = detected.ext.toUpperCase()
      const { format, common } = metadata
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
      t.albumArtist=common.albumartist
      t.artists=common.artists?.filter(Boolean).slice(0,64)
      t.trackNo=common.track.no??undefined
      t.trackTotal=common.track.of??undefined
      t.discNo=common.disk.no??undefined
      t.discTotal=common.disk.of??undefined
      t.composer=common.composer?.join(' / ')
      t.version=common.subtitle?.[0]
      t.rating=common.rating?.[0]?.rating
      t.year=common.year
      t.tagTitle = common.title || ''
      t.title = common.title || t.title
      t.artist = common.artist || common.albumartist || ''
      t.album = common.album || ''
      repairTags(t)
      t.duration = Number.isFinite(format.duration) ? format.duration! : 0
      if (t.duration < 1) t.containerChecked = true
      if (t.duration < cutoff) return
      Object.assign(t, await fileLyricTracks(path, metadata))
      pictures = common.picture
    } catch {
      failed++
      if(issues.length<40)issues.push(basename(path))
      if (cutoff > 0) return
    }
    try {
      t.cover = await embeddedCover(path, dir, pictures)
      if(t.cover)t.coverSource='embedded'
      const folder=dirname(path),stem=basename(path,extname(path)).toLowerCase()
      const files=await sideFiles(folder)
      const side=files.has(stem+'_qm.qrc') || [...lyrics].some(ext=>files.has(stem+'.'+ext))
      if(t.qualityChecked)t.lyricKind=side?(t.lyric?'both':'sidecar'):t.lyric?'embedded':'none'
      if(!t.cover){
        for(const name of [stem,'cover','folder','front']){
          const filename=['jpg','jpeg','png','webp'].map(ext=>files.get(name+'.'+ext)).find(Boolean)
          if(!filename)continue
          const image=join(folder,filename)
          if(!artwork.has(image))artwork.set(image,await folderArtwork(image,dir).catch(()=>undefined))
          t.cover=artwork.get(image)
          if(t.cover){t.coverSource=name===stem?'file':'folder';break}
        }
      }
      if (/\.m4a$/i.test(path)) t.coverChecked = true
    } catch {
      // 封面缓存写入失败仍保留曲目。
    }
    result.push(t)
  } catch {
    stats.unreadable++
    failed++
    if(issues.length<40)issues.push(basename(path))
  }
}
for (const path of roots) {
  rootDir=path
  config = folders?.[path] ?? emptyFolder()
  stats = reports[path] = { scanned: 0, ignored: 0, unreadable: 0, files: [], checked: 0 }
  appRules = compileRules(config.rules)
  await visit(path)
  stats.checked = Date.now()
}
notify('',true)
parentPort!.postMessage(detailed ? { result, reports } : result)
