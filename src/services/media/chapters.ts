import { productionText } from '../lyrics/productionText'
import { subtitles } from '../../core/subtitles'
import { basename, extname } from 'node:path'
import { lstat, readFile } from 'node:fs/promises'
import type { Mark } from '../../shared/playbackTools'
import type { IAudioMetadata } from 'music-metadata'

export function chapterList(items: Mark[], duration = 0) {
  const seen = new Set<number>()
  return items
    .filter((m) => {
      if (
        !Number.isFinite(m.time) ||
        m.time < 0 ||
        (duration > 0 && m.time >= duration) ||
        seen.has(m.time)
      )
        return false
      seen.add(m.time)
      return true
    })
    .sort((a, b) => a.time - b.time)
    .slice(0, 5000)
    .map((m, i) => ({ ...m, label: m.label?.trim().slice(0, 160) || '#' + (i + 1) }))
}

export function cueChapters(raw: string, track?: string) {
  const result: Mark[] = []
  let file = '',
    title = '',
    audio = false
  let pregap: number | undefined
  const files = new Set<string>()
  for (const line of raw.split(/\r?\n/)) {
    const f = line.match(/^\s*FILE\s+(?:"([^"]+)"|(\S+))/i)
    if (f) {
      file = (f[1] || f[2]).split(/[\\/]/).at(-1)!.toLowerCase()
      files.add(file)
      audio = false
      continue
    }
    if (/^\s*TRACK\s+/i.test(line)) {
      audio = /\sAUDIO\s*$/i.test(line)
      title = ''
      pregap = undefined
      continue
    }
    const name = line.match(/^\s*TITLE\s+"?(.+?)"?\s*$/i)
    if (name && audio) title = name[1]
    const before = line.match(/^\s*INDEX\s+00\s+(\d+):([0-5]\d):(\d\d)\s*$/i)
    if (audio && before && +before[3] < 75) pregap = +before[1] * 60 + +before[2] + +before[3] / 75
    const index = line.match(/^\s*INDEX\s+01\s+(\d+):([0-5]\d):(\d\d)\s*$/i)
    if (audio && index && +index[3] < 75 && (!file || !track || file === basename(track).toLowerCase())) {
      const time = +index[1] * 60 + +index[2] + +index[3] / 75
      result.push({ time, label: title, ...(pregap != null && pregap < time ? { pregap } : {}) })
    }
    const ch = line.match(/^CHAPTER(\d+)=(\d+):(\d+):([\d.]+)/i)
    if (ch) result.push({ time: +ch[2] * 3600 + +ch[3] * 60 + +ch[4], label: 'CHAPTER' + ch[1] })
    const titleRow = line.match(/^CHAPTER(\d+)NAME=(.*)/i)
    if (titleRow && result.at(-1)?.label === 'CHAPTER' + titleRow[1]) result.at(-1)!.label = titleRow[2]
  }
  return !track && files.size > 1 ? [] : chapterList(result)
}
export async function readChapterFile(file: string, track?: string) {
  const info = await lstat(file)
  if (!info.isFile() || info.size > 2000000) return []
  const buf = await readFile(file)
  let raw = buf.toString()
  if (raw.includes('\ufffd')) raw = new TextDecoder('gb18030').decode(buf)
  const ext = extname(file).slice(1).toLowerCase()
  if (['vtt', 'xml', 'ffmeta'].includes(ext)) {
    const rows = ext === 'vtt' ? subtitles(raw) : productionText(raw, ext, 25)
    return chapterList(rows.map((c) => ({ time: c.start, label: c.text })))
  }
  return cueChapters(raw.replace(/^\uFEFF/, ''), track)
}
export async function embeddedChapters(path: string, format: IAudioMetadata['format']) {
  const cue = path.slice(0, -extname(path).length) + '.cue'
  const chapters = await readChapterFile(cue, path).catch(() => [])
  return chapters.length
    ? chapters
    : chapterList(
        (format.chapters || []).map((c) => ({
          time:
            c.sampleOffset != null && format.sampleRate
              ? c.sampleOffset / format.sampleRate
              : c.start / (c.timeScale || 1000),
          label: c.title
        })),
        format.duration
      )
}
