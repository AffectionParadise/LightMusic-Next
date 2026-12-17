import { browse } from './browse'
import { search, decode, enrich } from './search'
import { lyrics } from './lyrics'
import { link } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  directBrowse: ['userWeekId', 'userAllId', 'programSearch', 'tags', 'byTag', 'suggest', 'trends'],
  async resolvePage(t, signal, page) {
    if (t.video) {
      const key =
        t.remote?.mlogId || (Number(t.remote?.videoType ?? t.remote?.type) === 2 ? t.remote?.id : undefined)
      if (key) {
        const { ncWeapi } = await import('../../integrations/neteaseApi')
        if (!/^[\w-]{1,120}$/.test(String(key))) return
        const result = await ncWeapi('mlog/video/convert/id', { mlogId: String(key) }, signal)
        const id = String(result.data || '')
        if (/^[\w-]{1,120}$/.test(id)) return 'https://music.163.com/#/video?id=' + id
        return
      }
      if (
        Number(t.remote?.videoType ?? t.remote?.type) === 1 &&
        /^[\w-]{1,120}$/.test(String(t.remote?.id || ''))
      )
        return 'https://music.163.com/#/video?id=' + t.remote?.id
    }
    return page
  },
  search,
  decode,
  enrich,
  lyrics,
  link,
  browse,
  page(t, id) {
    return (
      'https://music.163.com/#/' + (t.video ? (/^\d+$/.test(id) ? 'mv' : 'video') : 'song') + '?id=' + id
    )
  }
} satisfies SourceAdapter
