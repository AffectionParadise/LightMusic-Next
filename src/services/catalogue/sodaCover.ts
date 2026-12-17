import { picture } from '../../shared/picture'
import { obj } from '../media/remote'

// TrackCover.qishui: full URLs and the 160 px template used by albums and lists.
export function sodaCover(value: unknown): string | undefined {
  const row = obj(value)
  for (const key of [
    'cover_url',
    'url_cover',
    'cover',
    'album_cover_url',
    'cover_thumb',
    'cover_medium',
    'cover_large'
  ]) {
    const image = row[key]
    const direct = picture(image)
    if (direct) return direct
    const { uri, template_prefix: prefix, urls, url_list: list, url } = obj(image)
    for (const group of [list, urls, image, [url]]) {
      if (!Array.isArray(group)) continue
      for (const entry of group.slice(0, 10)) {
        const base = picture(typeof entry === 'string' ? entry : obj(entry).url)
        if (!base) continue
        if (!base.endsWith('/')) return base
        if (
          typeof uri === 'string' &&
          /^\/?[\w./-]{1,600}$/.test(uri) &&
          !uri.includes('..') &&
          typeof prefix === 'string' &&
          /^[\w-]{1,120}$/.test(prefix)
        )
          return picture(base + uri.replace(/^\//, '') + '~' + prefix + '-resize:160:160.jpg')
      }
    }
  }
}
