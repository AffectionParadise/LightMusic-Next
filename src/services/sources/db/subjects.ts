import { load } from 'cheerio'
import { picture } from '../../../shared/picture'
import { radioLink } from '../../../shared/radio'
import type { Entity, GalleryPhoto } from '../../../shared/model'
import { get, type Results } from '../../catalogue/catalogue'
import { body, clean, field, json, obj, responseBytes, rowsOf } from '../../media/remote'
import { mobilePage, mobileTotal } from './mobile'

export function dbImage(value: unknown) {
  const src = picture(value)
  return src && /(^|\.)doubanio\.com$/i.test(new URL(src).hostname) ? src : undefined
}

export function dbDocument(html: string) {
  if (/captcha|access denied|安全验证|检测到有异常请求/i.test(html)) throw Error('restricted')
  return load(html)
}

export function subjectFailure(error: unknown): never {
  if (error instanceof Error && /^HTTP (404|410)$/.test(error.message)) throw Error('catalogue missing')
  throw error
}

export async function subjectCard(id: string, url: string, kind: 'artist' | 'radio', signal: AbortSignal) {
  const $ = dbDocument(await body(url, signal).catch(subjectFailure))
  const meta = (key: string) =>
    $('meta[property="' + key + '"]')
      .attr('content')
      ?.trim()
  const name = clean(meta('og:title'))
  if (!name || meta('og:url') !== url || (kind === 'radio' && meta('og:type') !== 'book'))
    throw Error('schema')
  const item: Entity = {
    id,
    source: 'DB',
    kind,
    name,
    by: kind === 'radio' ? clean(meta('book:author')) : '',
    image: dbImage(meta('og:image'))
  }
  return { item, tags: [], description: clean(meta('og:description')) }
}

export async function bookPictures(id: string, page: number, signal: AbortSignal): Promise<Results> {
  const url = radioLink('DB', id)
  if (!url) throw Error('id')
  if (page > 1) return { items: [], songs: [], photos: [], more: false }
  const album = await subjectCard(id, url, 'radio', signal)
  const { image, name } = album.item
  const photos = image ? [{ src: image, title: name }] : []
  return { items: [], songs: [], album, photos, total: photos.length, more: false }
}

export async function gamePictures(id: string, page: number, signal: AbortSignal): Promise<Results> {
  const url = radioLink('DB', id)
  if (!url) throw Error('id')
  const start = (page - 1) * 24
  const $ = dbDocument(
    await body(url + 'photos/?type=1&start=' + start + '&sortby=like', signal).catch(subjectFailure)
  )
  const link = $('.side-nav a[href="' + url + '"]')
  const name = clean(link.text().replace(/^\s*>\s*返回\s*/, ''))
  if (!name || !$('.photitle .tabs a.on[href="?type=1"]').length) throw Error('schema')
  const count = Number(
    $('.photitle .tabs a.on')
      .text()
      .match(/\((\d+)\)/)?.[1]
  )
  const total = Number.isSafeInteger(count) ? count : undefined
  const photos: GalleryPhoto[] = []
  const seen = new Set<string>()
  for (const el of $('.pholist li > a').toArray().slice(0, 24)) {
    const href = $(el).attr('href')
    const photo = href?.startsWith(url) && href.slice(url.length).match(/^photo\/(\d+)\/$/)?.[1]
    if (!photo || seen.has(photo)) continue
    const src = dbImage($(el).find('img').attr('src'))
    if (!src || !new URL(src).pathname.endsWith('/p' + photo + '.jpg')) continue
    seen.add(photo)
    photos.push({
      src: src.replace('/view/photo/thumb/', '/view/photo/l/'),
      title: clean($(el).siblings('p').text()) || name
    })
  }
  if (!photos.length && (total === undefined || start < total)) throw Error('schema')
  return {
    items: [],
    songs: [],
    photos,
    album: { item: { source: 'DB', kind: 'radio', id, name, by: '', image: photos[0]?.src }, tags: [] },
    total,
    more: total === undefined ? !!$('.paginator .next a').length : start + 24 < total
  }
}

// 影片摘要没有图片。标题仅用于检索候选，必须再次校验类型、编号和条目链接。
async function posterFor(id: string, title: string, signal: AbortSignal) {
  const query = title.replace(/\s+\(\d{4}\)$/, '').replace(/([\p{Script=Han}])\s+[A-Za-z].*/u, '$1')
  const text = await body(
    'https://movie.douban.com/j/subject_suggest?q=' + encodeURIComponent(query),
    signal
  )
  for (const hit of rowsOf(json(text))) {
    if (hit.type !== 'movie' || String(hit.id) !== id || typeof hit.url !== 'string') continue
    if (hit.url.split('?')[0] === radioLink('DB', id)) return dbImage(hit.img)
  }
}

// 移动版条目的公开预览混有预告片、解说和剧照，仅配对同一照片编号的图片和链接。
async function publicStills(id: string, signal: AbortSignal) {
  const url = 'https://m.douban.com/movie/subject/' + id + '/'
  const response = await fetch(url, {
    signal, redirect: 'manual', credentials: 'omit', headers: { 'User-Agent': 'LightMusic (Android; Mobile)' }
  })
  const $ = dbDocument((await responseBytes(response)).toString('utf8'))
  if ($('meta[property="og:url"]').attr('content') !== url) throw Error('schema id')
  const photos: GalleryPhoto[] = []
  const seen = new Set<string>()
  for (const link of $('.subject-pics .photo-list li.pic > a').toArray().slice(0, 12)) {
    // type、pos 是预览位置参数，取编号时只匹配站内照片路径。
    const key = $(link).attr('href')?.split('?')[0].match(/^\/photos\/photo\/([1-9]\d{0,21})\/?$/)?.[1]
    if (!key || seen.has(key)) continue
    const img = $(link).find('img').first()
    const src = dbImage(img.attr('data-src') || img.attr('src'))
    if (!src || new URL(src).pathname !== '/view/photo/s/public/p' + key + '.jpg') continue
    photos.push({ src: src.replace('/view/photo/s/', '/view/photo/l/'), title: clean(img.attr('alt')) })
    seen.add(key)
  }
  return photos
}

async function moviePhotos(id: string, page: number, signal: AbortSignal) {
  const size = 30
  const start = (page - 1) * size
  const data = await mobilePage(
    'movie/' + id + '/photos?start=' + start + '&count=' + size,
    'movie/subject/' + id + '/',
    signal
  )
  const rows = rowsOf(data.photos)
  const total = mobileTotal(data, rows.length, start, size)
  if (!rows.length) throw Error('schema')
  const seen = new Set<string>()
  const photos = rows.map(row => {
    const key = String(row.id)
    if (
      row.type !== 'photo' || !/^[1-9]\d{0,21}$/.test(key) || seen.has(key) ||
      row.owner_uri !== 'douban://douban.com/movie/' + id ||
      row.url !== 'https://movie.douban.com/photos/photo/' + key + '/'
    ) throw Error('schema')
    seen.add(key)
    // 签名大图不能去掉查询串再保存。只采用同一图片的公开规格，沿用剧照预览的尺寸映射。
    for (const size of ['large', 'normal', 'small']) {
      const address = field(row, 'image', size, 'url')
      if (typeof address !== 'string' || /[?#]/.test(address)) continue
      const src = dbImage(address)
      if (!src || !new URL(src).pathname.endsWith('/public/p' + key + '.jpg')) continue
      return { src: src.replace(/\/view\/photo\/[sm]\//, '/view/photo/l/'), title: clean(row.description) }
    }
    throw Error('schema')
  })
  return { photos, total, more: start + photos.length < total }
}

export async function mobileMoviePictures(
  id: string, page: number, poster: boolean, signal: AbortSignal
): Promise<Results> {
  if (page > 1) return { items: [], songs: [], ...await moviePhotos(id, page, signal) }
  const data = await get('https://movie.douban.com/j/subject_abstract?subject_id=' + id, signal)
  if (data.r === 'error') throw Error('catalogue missing')
  const row = obj(data.subject)
  const name = clean(row.title).replace(/[\u200e\u200f]/g, '')
  if (data.r !== 0 || !name || String(row.id) !== id || row.url !== radioLink('DB', id))
    throw Error('schema')
  if (row.blacklisted && row.blacklisted !== 'available') throw Error('restricted')
  signal.throwIfAborted()
  // 移动图集不区分海报和剧照。只用于默认图片页，不将混合图集返回给独立海报页。
  const gallery = poster ? undefined : await moviePhotos(id, page, signal).catch(error => {
    signal.throwIfAborted()
    if (error instanceof Error && /^HTTP (401|403|429)$/.test(error.message)) throw error
    return undefined
  })
  const [image, stills] = await Promise.all([
    posterFor(id, name, signal).catch(() => undefined),
    poster || gallery ? [] : publicStills(id, signal).catch(() => [])
  ])
  signal.throwIfAborted()
  const labels = (value: unknown): string[] =>
    Array.isArray(value)
      ? value
          .filter((v) => typeof v === 'string')
          .slice(0, 8)
          .map(clean)
          .filter(Boolean)
      : []
  const by = labels(row.directors).join(' / ')
  const tags = [...labels(row.types), clean(row.region), clean(row.duration)].filter(Boolean)
  return {
    items: [],
    songs: [],
    ...(gallery ?? { photos: poster && image ? [{ src: image, title: name }] : stills, more: false }),
    album: { item: { id, source: 'DB', kind: 'radio', name, image, by }, tags, partial: !gallery }
  }
}
