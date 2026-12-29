import { validArtistId } from '../../../shared/artist'
import { tiles, type Results } from '../../catalogue/catalogue'
import { body, clean, responseBytes } from '../../media/remote'
import { dbDocument, dbImage, subjectCard, subjectFailure } from './subjects'

const movie = 'https://movie.douban.com/'

async function partnerships(id: string, signal: AbortSignal) {
  const url = movie + 'celebrity/' + id + '/'
  const $ = dbDocument(await body(url + 'partners?start=0', signal))
  const owner = $('.aside .pl2 a[href="' + url + '"]')
  const name = clean(
    owner
      .text()
      .replace(/^\s*>\s*去\s*/, '')
      .replace(/影人页\s*$/, '')
  )
  if (!name) throw Error('schema')
  // 合作栏旁还有影人主页、推荐影片和评论，只取该影人合作记录中列出的影片链接。
  const rows = []
  for (const li of $('.partners.item .info > ul > li').toArray()) {
    if (!/^合作作品\s*[(（]\d+[)）]/.test($(li).text().trim())) continue
    for (const a of $(li).children('a').toArray()) {
      const film = $(a)
        .attr('href')
        ?.match(/^https:\/\/movie\.douban\.com\/subject\/([1-9]\d{0,21})\/$/)?.[1]
      if (film) rows.push({ id: film, name: clean($(a).text()) })
    }
  }
  const { items } = tiles('DB', 'radio', rows, (t) => [t.id, t.name])
  const item = { id, name, source: 'DB', kind: 'artist' as const, by: '' }
  return { items, item }
}

async function portrait(id: string, person: string, signal: AbortSignal) {
  return subjectCard(id, 'https://m.douban.com/personage/' + person + '/', 'artist', signal)
}

export async function filmography(id: string, page: number, signal: AbortSignal): Promise<Results> {
  if (!validArtistId('DB', id)) throw Error('id')
  if (id.startsWith('personage_')) {
    if (page > 1) return { items: [], songs: [], more: false }
    const album = await portrait(id, id.slice('personage_'.length), signal)
    return { items: [], songs: [], more: false, album: { ...album, partial: true } }
  }
  // 旧影人 ID 和新版人物 ID 不同。匿名读取官方迁移地址，只提取新编号，不跟随任意重定向。
  const url = movie + 'celebrity/' + id + '/movies?start=' + (page - 1) * 10 + '&format=pic&sortby=time'
  const response = await fetch(url, { signal, redirect: 'manual', credentials: 'omit' })
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel()
    signal.throwIfAborted()
    const target = URL.parse(response.headers.get('location') || '')
    const person = target?.pathname.match(/^\/personage\/([1-9]\d{0,23})\/creations\/?$/)?.[1]
    if (!person || target?.origin !== 'https://www.douban.com' || target.username || target.password)
      throw Error('restricted')
    if (page > 1) throw Error('restricted')
    const [bio, films] = await Promise.allSettled([portrait(id, person, signal), partnerships(id, signal)])
    signal.throwIfAborted()
    if (bio.status === 'fulfilled') {
      const items = films.status === 'fulfilled' ? films.value.items : []
      return { items, songs: [], more: false, album: { ...bio.value, partial: true } }
    }
    if (films.status === 'rejected') throw bio.reason
    return {
      items: films.value.items,
      songs: [],
      more: false,
      album: { item: films.value.item, tags: [], partial: true }
    }
  }
  const $ = dbDocument((await responseBytes(response).catch(subjectFailure)).toString('utf8'))
  const rows = $('.grid_view > ul > li > dl')
    .toArray()
    .map((el) => {
      const a = $(el).find('h6 a').first()
      return {
        id: a.attr('href')?.match(/^(?:https:\/\/movie\.douban\.com)?\/subject\/(\d+)\/?$/)?.[1],
        name: clean(a.text()),
        by: clean($(el).find('h6 span').first().text()),
        pic: dbImage($(el).find('img').first().attr('src'))
      }
    })
  const result = tiles('DB', 'radio', rows, (t) => [t.id, t.name, t.by, t.pic])
  if (!result.items.length && (rows.length || !$('.grid_view').length)) throw Error('schema')
  return { ...result, more: !!$('.paginator .next a').length }
}
