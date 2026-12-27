import { picture } from '../../shared/picture'
import { sourceIndex } from '../../shared/sources'
import { sectionFields } from '../catalogue/songSections'
import { songFields } from '../catalogue/songFields'
import { metadata } from '../catalogue/catalogue'
import { createHash } from 'node:crypto'
import { displayText } from '../../shared/displayText'
import { type Local, type Track } from '../../shared/model'
import { body, json, obj, remoteTrack, rowsOf } from '../media/remote'
import { z } from 'zod'

export const str = z.union([z.string(), z.number()]).transform(String)
export function searchRows<T>(schema: z.ZodType<T>) {
  return z.array(z.unknown()).transform((rows) => {
    const valid = rows.flatMap((row) => {
      const parsed = schema.safeParse(row)
      return parsed.success ? [parsed.data] : []
    })
    if (rows.length && !valid.length) throw Error('schema')
    return valid
  })
}
export function make(
  source: string,
  s: {
    id: string
    hash?: string
    playCount?: number
    mvId?: string
    qualityType?: number
    hqHash?: string
    sqHash?: string
    hrHash?: string
    credits?: Track['credits']
    releaseId?: string
    albumThumbUrl?: string
    name: string
    artist: string
    duration: number
    albumName: string
  },
  row?: Record<string, unknown>
): Local {
  const sections = row && sectionFields(source, row, s.duration)
  const name = displayText(s.name)
  const artist = displayText(s.artist)
  const albumName = displayText(s.albumName)
  return {
    id: source + '-' + createHash('sha256').update(s.id).digest('hex'),
    title: name,
    artist,
    album: albumName,
    duration: s.duration,
    format: source,
    source,
    remote: { ...s, name, artist, albumName, source: sourceIndex(source), ...(sections?.length ? { songSections: sections } : {}) }
  }
}
export async function request(url: string, signal: AbortSignal) {
  return json(await body(url, signal))
}
export function parseItems(
  data: unknown,
  items: unknown,
  map: (t: Record<string, unknown>) => Local[]
): Local[] {
  if (!Array.isArray(items)) throw Error('schema ' + String(obj(data).code ?? ''))
  return items
    .flat(1)
    .slice(0, 100)
    .flatMap((v) => {
      const t = obj(v)
      return songFields(map(t), t)
    })
}
export function directoryCover(v: Record<string, unknown>) {
  const cover = Array.isArray(v.covers) ? v.covers[0] : undefined
  return [
    v.poster_big, v.poster_pc, v.poster, v.image, v.pic,
    typeof cover === 'string' ? cover : obj(cover).path,
    obj(v.cover).path, obj(v.photo).path, v.cover, v.poster_small
  ].map(picture).find(Boolean)
}
export function directoryHits(source: string, values: unknown, video: boolean) {
  if (!Array.isArray(values)) throw Error('schema')
  return rowsOf(values)
    .slice(0, 60)
    .flatMap((v) => {
      const image = directoryCover(v)
      return metadata(
        remoteTrack(
          source,
          v.bvid || v.vid || v.slug || v.id,
          v.name || v.title,
          v.author || obj(v.owner).name || v.artist || obj(v.user).username,
          video ? 'MV' : '专辑',
          0,
          video
        ),
        image
      )
    })
}
export function artwork(value: unknown, video = false) {
  const url = picture(value)
  if (!url) return
  if (/\.music\.126\.net\//.test(url)) return url + (video ? '?param=640y360' : '?param=320y320')
  return url
}

export async function joinedHints(jobs: Promise<string[]>[]) {
  const replies = await Promise.allSettled(jobs)
  const ok = replies.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
  if (!ok.length) throw (replies[0] as PromiseRejectedResult).reason
  const result = new Set<string>()
  for (let i = 0; i < Math.max(0, ...ok.map((t) => t.length)); i++)
    for (const words of ok) if (words[i]) result.add(words[i])
  return [...result]
}
