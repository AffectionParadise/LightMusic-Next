import { web, uniqueRows } from './web'
import { onFlag, offFlag } from '../../../shared/access'
import { playCount } from '../../../shared/playCount'
import { parseItems } from '../../search/sourceSearch'
import { metadata } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, clean, field, json, obj, remoteTrack } from '../../media/remote'

type Core = 'track' | 'album' | 'user'

// Keep the Java catalogue when it supplies a page. Its web shell may instead
// return a status object without documents. The public index has its own schema.
export async function searchPage(core: Core, term: string, page: number, signal: AbortSignal) {
  const query = 'kw=' + encodeURIComponent(term) + '&core=' + core
  const web = await body(
    'https://www.ximalaya.com/revision/search/main?' +
      query +
      '&condition=relation&spellchecker=true&device=iPhone' +
      (core === 'user' ? '' : '&fq=&paidFilter=false') +
      '&rows=30&page=' +
      page,
    signal
  )
  const data = obj(obj(json(web)).data)
  const legacy = obj(data[core])
  if (!data.riskLevel && Array.isArray(legacy.docs)) return { docs: legacy.docs, total: legacy.numFound }

  signal.throwIfAborted()
  return publicPage(core, term, page, signal)
}

async function publicPage(core: Core, term: string, page: number, signal: AbortSignal) {
  const query = 'kw=' + encodeURIComponent(term) + '&core=' + core
  const raw = await body('https://search.ximalaya.com/front/v1?' + query + '&rows=30&page=' + page, signal)
  const { docs, start, numFound } = obj(obj(json(raw)).response)
  if (!Array.isArray(docs) || Number(start) !== (page - 1) * 30 || docs.length > 30)
    throw Error('schema page')
  return { docs, total: numFound }
}

export async function sitePage(core: Core, term: string, page: number, signal: AbortSignal) {
  const data = await web('search/seo?kw=' + encodeURIComponent(term) + '&core=' + core + '&page=' + page + '&rows=30&condition=relation&spellchecker=true&device=iPhone', signal)
  const group = obj(data[core])
  if (Number(group.currentPage) !== page || Number(group.pageSize) !== 30 || !Array.isArray(group.docs) || group.docs.length > 30) throw Error('schema page')
  const docs = uniqueRows(group.docs, t => core === 'user' ? t.uid : t.id ?? t.albumId ?? t.trackId)
  return {docs, total:group.total, received:group.docs.length}
}

export function decode(data: unknown): Local[] {
  const items = field(data, 'data', 'track', 'docs')
  if (field(data, 'data', 'riskLevel')) throw Error('restricted')
  return parseItems(data, items, (t) => {
    const trailer = [t.is_trailer, t.is_trailer_bool, t.isTrailer, t.isTrailerBool].some(onFlag)
    const songs = metadata(
      remoteTrack(
        'XM',
        t.id || t.trackId,
        t.title || t.trackName || t.trackTitle,
        t.nickname || t.nickName || t.anchorName,
        t.albumTitle || t.album_title,
        t.duration ?? t.length
      ),
      t.coverLarge ||
        t.coverPath ||
        t.cover_path ||
        t.cover ||
        t.coverMiddle ||
        t.albumCoverPath ||
        t.album_cover_path ||
        t.coverSmall,
      {
        playCount: playCount(t.count_play ?? t.playCount),
        credits: [{ id: t.uid || t.anchorId || t.anchorUid, name: clean(t.nickname || t.nickName || t.anchorName) }],
        releaseId: t.albumId ?? t.album_id
      }
    )
    if (trailer) for (const song of songs) song.remote!.isPreview = true
    return songs
  })
}
// Two hosts can publish programmes with the same name. Show only exact
// membership in the public index, never treat it as a complete album.
export async function albumSelection(id: string, signal: AbortSignal) {
  const info = obj(
    json(await body('https://www.ximalaya.com/revision/album/v1/simple?albumId=' + id, signal))
  )
  const album = obj(info.data)
  const detail = obj(album.albumPageMainInfo)
  const title = clean(detail.albumTitle)
  const uid = clean(detail.anchorUid)
  if (
    info.ret !== 200 ||
    String(album.albumId) !== id ||
    !title ||
    !uid ||
    !onFlag(detail.isPublic) ||
    !offFlag(detail.isPaid)
  )
    throw Error('restricted')
  const { docs } = await publicPage('track', title, 1, signal)
  const matches = docs.filter((row) => String(obj(row).album_id) === id && String(obj(row).uid) === uid)
  const songs = decode({ data: { track: { docs: matches } } })
  if (!songs.length) throw Error('restricted')
  for (const song of songs) song.remote!.catalogueMatch = true
  return { items: [], songs, more: false }
}

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  const track = await searchPage('track', q, page, signal)
  return decode({ data: { track } })
}
