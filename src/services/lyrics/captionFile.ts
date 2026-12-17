import { assTrack } from './ass'
import { stat, readFile, readdir, lstat } from 'node:fs/promises'
import { extname, dirname, join, basename } from 'node:path'
import { decodeLyrics } from './localLyrics'
import { parseLyric } from '../../core/lyrics'
import { subtitles } from '../../core/subtitles'
import { bitmapFormats, containers, subtitleExtensions } from '../../shared/lyricFiles'
import { encodedCaptions, convert, type CaptionTrack } from './captionEngine'
import { extraText } from './extraText'

import { captionEncodings as charsets } from '../../shared/lyricFiles'
export { charsets }
function decode(buf: Buffer, encoding: string) {
  if (encoding !== 'auto' && charsets.includes(encoding)) return new TextDecoder(encoding).decode(buf)
  if (buf[0] === 255 && buf[1] === 254) return new TextDecoder('utf-16le').decode(buf)
  if (buf[0] === 254 && buf[1] === 255) return new TextDecoder('utf-16be').decode(buf)
  try {
    return new TextDecoder('utf8', { fatal: true }).decode(buf)
  } catch {
    return new TextDecoder('gb18030').decode(buf)
  }
}
type Timing = { holdSeconds?: number; anchorEnd?: boolean }
export async function captionFile(
  file: string,
  fps = 25,
  encoding = 'auto',
  signal?: AbortSignal,
  pjsFrames = false,
  options: Timing = {}
): Promise<CaptionTrack[]> {
  const tracks = await readOriginal(file, fps, encoding, signal, pjsFrames)
  const hold = options.holdSeconds
  if (!hold || !Number.isFinite(hold) || hold < 0.05 || hold > 600) return tracks
  // This explicit import setting is only applied to new files. Keep originals on disk.
  return tracks.map((track) => ({
    ...track,
    cues: track.cues
      .map((row) =>
        options.anchorEnd
          ? { ...row, start: Math.max(0, row.end - hold) }
          : { ...row, end: row.start + hold }
      )
      .sort((a, b) => a.start - b.start)
  }))
}
async function readOriginal(
  file: string,
  fps = 25,
  encoding = 'auto',
  signal?: AbortSignal,
  pjsFrames = false
): Promise<CaptionTrack[]> {
  signal?.throwIfAborted()
  const ext = extname(file).slice(1).toLowerCase()
  if (containers.includes(ext) || bitmapFormats.includes(ext)) return convert(file, fps, signal)
  const info = await stat(file)
  if (!subtitleExtensions.includes(ext) || !info.isFile() || !info.size || info.size > 16000000)
    throw Error('Invalid captions')
  if (info.size > 4000000 && !['ass', 'ssa'].includes(ext)) return convert(file, fps, signal)
  const buffer = await readFile(file, { signal })
  if (encodedCaptions(ext, buffer)) return convert(file, fps, signal)
  const label = basename(file)
  const text = decode(buffer, encoding).replace(/\r\n?/g, '\n').trim()
  if (!text.includes('\0')) {
    if (pjsFrames && ['txt', 'mpl2'].includes(ext) && /^\[\d+\]\[\d+\]/.test(text)) {
      const cues = Array.from(text.matchAll(/^\[(\d+)\]\[(\d+)\](.+)$/gm), (m) => ({
        start: +m[1] / fps,
        end: +m[2] / fps,
        text: m[3].replace(/\|/g, '\n')
      }))
        .filter((c) => c.start >= 0 && c.end > c.start && c.end <= 604800)
        .sort((a, b) => a.start - b.start)
      if (cues.length) return [{ label, cues }]
    }
    if (['ass', 'ssa'].includes(ext) || /^\[Script Info\]/i.test(text)) {
      const script = assTrack(text, label)
      if (script) return [script]
    }
    if (['srt', 'vtt', 'webvtt', 'wsrt', 'sbv'].includes(ext) || text.startsWith('WEBVTT')) {
      try {
        const cues = subtitles(text.replace(/^([\d:.]+),([\d:.]+)$/gm, '$1 --> $2'))
        return [{ label, cues }]
      } catch {
        /* test additional dialects */
      }
    }
    if (
      [
        'sub',
        'txt',
        'mpl2',
        'mpsub',
        'json',
        'json3',
        'jsonl',
        'atpj',
        'clqtt',
        'ctm',
        'tsv',
        'xml',
        'csv',
        'smi',
        'sami',
        'trs',
        'fcpxml',
        'caption',
        'stl',
        'asc',
        'utx',
        'edl',
        'ffmeta',
        'exb',
        'tei',
        'cha',
        'chat',
        'rtf',
        'spc',
        'subtitle',
        'tts',
        'pjs',
        'html',
        'htm',
        'ttxt'
      ].includes(ext)
    ) {
      try {
        const rows = extraText(text, ext, fps, pjsFrames)
        if (rows.length)
          return [
            {
              label,
              cues: rows
                .map((c) => ({ ...c, text: c.text.replace(/<[-\d]+,[-\d]+>/g, '') }))
                .sort((a, b) => a.start - b.start)
            }
          ]
      } catch {
        /* try the original representation */
      }
    }
  }
  try {
    const data = await decodeLyrics(encoding === 'auto' ? buffer : Buffer.from(text), ext)
    const rows = parseLyric(data.lyric, data.translation, data.roman, data.voices).filter(
      (l) => l.time >= 0 && l.text
    )
    const cues = rows.map((r, i) => ({
      start: r.time,
      end: r.endTime ?? (rows[i + 1]?.time > r.time ? rows[i + 1].time : r.time + 4),
      text: [r.text, r.sub, r.roman, ...(r.backing?.map((b) => b.text) || [])].filter(Boolean).join('\n')
    }))
    if (cues.length) return [{ label, cues }]
  } catch {
    /* fall back only for a file selected as a subtitle */
  }
  return convert(file, fps, signal)
}

export async function matchingCaptions(file: string, signal: AbortSignal) {
  const dir = dirname(file),
    stem = basename(file, extname(file)).toLowerCase() + '.'
  const types = ['srt', 'vtt', 'ass', 'ssa', 'ttml', 'smi', 'sbv', 'lrc', 'sub', 'sami', 'webvtt']
  const found = (await readdir(dir))
    .filter((n) => {
      const end = n.toLowerCase().slice(stem.length).split('.')
      return (
        n.toLowerCase().startsWith(stem) &&
        types.includes(end.at(-1)!) &&
        (end.length === 1 || (end.length === 2 && /^[a-z0-9_-]{2,16}$/.test(end[0])))
      )
    })
    .sort(
      (a, b) =>
        a.split('.').length - b.split('.').length ||
        types.indexOf(extname(a).slice(1)) - types.indexOf(extname(b).slice(1))
    )
  const tracks: CaptionTrack[] = []
  for (const name of found.slice(0, 6)) {
    signal.throwIfAborted()
    const path = join(dir, name)
    try {
      const info = await lstat(path)
      if (!info.isFile() || info.size > 4000000) continue
      tracks.push(...(await captionFile(path, 25, 'auto', signal)))
    } catch {
      /* a broken sidecar must not interrupt playback */
    }
  }
  return tracks
}
