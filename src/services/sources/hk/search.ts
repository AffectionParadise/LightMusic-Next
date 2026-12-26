import { haokanVideoId } from '../../../shared/haokan'
import { offFlag, setFlag } from '../../../shared/access'
import { directoryHits } from '../../search/sourceSearch'
import { get, metadata, seconds, tracks } from '../../catalogue/catalogue'
import { type Local } from '../../../shared/model'
import { body, field, json, obj, remoteTrack } from '../../media/remote'

async function directVideo(id: string, signal: AbortSignal) {
  // Rebuild the fixed metadata URL. Never persist or follow pasted parameters.
  const reply = await get('https://haokan.baidu.com/v?vid=' + id + '&_format=json', signal)
  const meta = obj(field(reply, 'data', 'apiData', 'curVideoMeta'))
  const ids = [meta.id, meta.vid].filter((value) => value != null)
  if (
    Number(reply.errno || 0) ||
    !ids.length ||
    ids.some((value) => String(value) !== id) ||
    typeof meta.title !== 'string' ||
    !meta.title.trim()
  )
    throw Error('schema')
  const rows = remoteTrack('HK', id, meta.title, meta.source_name || meta.author, 'MV', meta.duration, true)
  for (const row of rows) {
    if (setFlag(meta.is_pay_column) || setFlag(meta.is_preview) || setFlag(meta.video_status))
      row.restricted = true
    if (row.restricted || offFlag(meta.canDownload)) row.noDownload = true
  }
  return {
    items: [],
    songs: metadata(rows, meta.poster_big || meta.poster || meta.poster_pc, {
      isPay: meta.is_pay_column,
      canDownload: meta.canDownload
    }),
    more: false
  }
}

// The public video index includes a canonical destination before each card.
// Ignore redirect links, ambiguous markup and results from other services.
async function indexedVideos(term: string, signal: AbortSignal) {
  const { load } = await import('cheerio')
  const html = await body(
    'https://www.baidu.com/sf/vsearch?pd=video&tn=vsearch&ie=utf-8&wd=' + encodeURIComponent(term),
    signal
  )
  const $ = load(html, {}, false)
  if (/百度安全验证|访问验证|captcha/i.test($('title').text())) throw Error('restricted')
  const seen = new Set<string>()
  const songs: Local[] = []
  for (const el of $('.video_list').toArray().slice(0, 30)) {
    let node = el.prev
    while (node?.type === 'text' && !node.data.trim()) node = node.prev
    if (node?.type !== 'comment') continue
    const id = haokanVideoId(node.data.trim())
    if (!id || seen.has(id)) continue
    const card = $(el)
    const title = card.find('.video-title').first().text().trim()
    if (!title) continue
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
  signal.throwIfAborted()
  const input = q.trim()
  if (/^(?:https?:|vid:)/i.test(input)) {
    const id = /^vid:\s*([1-9]\d{0,22})$/i.exec(input)?.[1] || haokanVideoId(input)
    if (!id) throw Error('id')
    return page === 1 ? directVideo(id, signal) : { items: [], songs: [], more: false }
  }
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
