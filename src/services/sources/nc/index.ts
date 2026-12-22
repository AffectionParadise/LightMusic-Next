import { sectionFields } from '../../catalogue/songSections'
import { obj, rowsOf } from '../../media/remote'
import { request } from '../../search/sourceSearch'
import { programLink } from '../../../shared/radio'
import { program } from './program'
import { browse, ncDownloadPages } from './browse'
import { search, decode, enrich } from './search'
import { lyrics } from './lyrics'
import { link } from './playback'
import { account } from './account'
import type { SourceAdapter } from '../contract'

export default {
  account,
  async songSections(track, signal) {
    const id = String(track.remote?.id || '')
    if (!/^[1-9]\d{0,22}$/.test(id) || track.remote?.programId) return []
    const data = obj(
      await request(
        'https://music.163.com/api/song/chorus?ids=' + encodeURIComponent('[' + id + ']'),
        signal
      )
    )
    if (data.code !== 200) return []
    const chorus = rowsOf(data.chorus ?? data.data).filter((row) => String(row.id) === id)
    return sectionFields('NC', { chorus }, track.duration)
  },
  program,
  directBrowse: ['artistTopId', 'userWeekId', 'userAllId', 'programSearch', 'tags', 'byTag', 'suggest', 'trends'],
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
  downloadPages: ncDownloadPages,
  page(t, id) {
    if (t.remote?.programId && /^[1-9]\d{0,19}$/.test(String(t.remote.programId)))
      return programLink({ source: 'NC', id: String(t.remote.programId) })
    return (
      'https://music.163.com/#/' + (t.video ? (/^\d+$/.test(id) ? 'mv' : 'video') : 'song') + '?id=' + id
    )
  }
} satisfies SourceAdapter
