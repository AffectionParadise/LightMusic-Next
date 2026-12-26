import { offFlag } from '../../../shared/access'
import { directoryHits } from '../../search/sourceSearch'
import { get, metadata, seconds, tracks } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, field, json, obj, remoteTrack } from '../../media/remote'

// The public video index includes a canonical destination before each card.
// Ignore redirect links, ambiguous markup and results from other services.
async function indexedVideos(term: string, signal: AbortSignal) {
  const { load } = await import('cheerio')
  const html = await body(
    'https://v.baidu.com/v?word=' + encodeURIComponent(term + ' site:haokan.baidu.com'),
    signal
  )
  const $ = load(html)
  const seen = new Set<string>()
  const songs: Local[] = []
  for (const el of $('.video_list').toArray().slice(0, 30)) {
    let node = el.prev
    while (node?.type === 'text' && !node.data.trim()) node = node.prev
    if (node?.type !== 'comment') continue
    const url = URL.parse(node.data.trim())
    if (url?.origin !== 'https://haokan.baidu.com' || url.pathname !== '/v' || url.username || url.password)
      continue
    const id = url.searchParams.get('vid')
    if (!id || !/^[1-9]\d{0,22}$/.test(id) || seen.has(id)) continue
    const card = $(el)
    const title = card.find('.video-title').first().text()
    const duration = seconds(card.find('.video_play_timer').first().text())
    songs.push(
      ...metadata(
        remoteTrack('HK', id, title, '', 'MV', duration, true),
        card.find('img').first().attr('src'),
        { catalogueMatch: true }
      )
    )
    seen.add(id)
  }
  if (!songs.length) throw Error('restricted')
  return { items: [], songs, more: false }
}

export async function publicTop(page: number, signal: AbortSignal) {
  const r = await get(
    'https://haokan.baidu.com/videoui/page/pc/toplist?type=hotvideo&sfrom=haokan_web_banner&page=' +
      page +
      '&pageSize=30&_format=json',
    signal
  )
  return tracks(field(r, 'apiData', 'response', 'video'), (t) =>
    metadata(
      remoteTrack('HK', t.vid, t.title, t.author, 'MV', t.duration, true),
      t.poster_big || t.poster || t.poster_pc || t.poster_small,
      { isPay: t.is_pay_column }
    )
  )
}

export async function publicFeed(param: string, signal: AbortSignal) {
  const r = await get(
    'https://haokan.baidu.com/web/video/feed?tab=' + encodeURIComponent(param) + '&act=pcFeed&pd=pc&num=30',
    signal
  )
  const list = field(r, 'data', 'response', 'videos')
  return {
    ...tracks(list, (t) =>
      metadata(
        remoteTrack('HK', t.id || t.vid, t.title, t.source_name || t.author, 'MV', t.duration, true),
        t.poster_big || t.poster_pc || t.poster || t.poster_small,
        { isPay: t.is_pay_column }
      )
    ),
    more: false
  }
}

async function publicMatches(q: string, signal: AbortSignal) {
  try {
    return await indexedVideos(q, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof Error) || !['restricted', 'HTTP 403'].includes(error.message)) throw error
    // A miss in these bounded catalogues is still a restricted search.
    const normalize = (s: string) => s.normalize('NFKC').toLowerCase().trim()
    const terms = normalize(q).split(/\s+/u).filter(Boolean)
    if (!terms.length) throw Error('restricted')
    // Do not forward the query to the feed or substitute unrelated suggestions.
    for (const read of [() => publicTop(1, signal), () => publicFeed('recommend', signal)]) {
      signal.throwIfAborted()
      const catalogue = await read().catch(() => undefined)
      signal.throwIfAborted()
      const seen = new Set<string>()
      const songs = (catalogue?.songs ?? [])
        .slice(0, 30)
        .filter((song) => {
          const text = normalize(song.title + ' ' + song.artist)
          if (
            !/^[1-9]\d{0,22}$/.test(String(song.remote?.id)) ||
            seen.has(song.id) ||
            !terms.every((term) => text.includes(term))
          )
            return false
          seen.add(song.id)
          return true
        })
        .map((t) => ({ ...t, remote: { ...t.remote, catalogueMatch: true } }))
      if (songs.length) return { items: [], songs, more: false }
    }
    throw Error('restricted')
  }
}

export async function videoPage(q: string, page: number, signal: AbortSignal) {
  const source = 'HK'
  const t = encodeURIComponent(q)
  const text = await body(
    'https://haokan.baidu.com/haokan/ui-search/pc/search/video?query=' + t + '&type=video&rn=30&pn=' + page,
    signal
  )
  const data = json(text)
  if (field(data, 'data', 'anti') && page === 1) {
    signal.throwIfAborted()
    return publicMatches(q, signal)
  }
  if (field(data, 'data', 'anti') || [-412, -352].includes(Number(obj(data).code)))
    throw Error('restricted')
  const list = field(data, 'data', 'list')
  const songs = directoryHits(source, list, true)
  return { items: [], songs, more: !offFlag(field(data, 'data', 'has_more')) && !!songs.length }
}

export async function search(q: string, page: number, signal: AbortSignal): Promise<Local[]> {
  return (await videoPage(q, page, signal)).songs
}
