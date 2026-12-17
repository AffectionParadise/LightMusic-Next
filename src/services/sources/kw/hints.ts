import { get } from '../../catalogue/catalogue'
import { rowsOf, clean } from '../../media/remote'
import { joinedHints } from '../../search/sourceSearch'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (kind, term, signal) => {
  const q = encodeURIComponent(term)
  let notes: string[]
  if (kind === 'trends') {
    const hot = async () => {
      const r = await get(
        'https://hotword.kuwo.cn/hotword.s?prod=kwplayer_ar_9.3.0.1&corp=kuwo&newver=2&vipver=9.3.0.1&source=kwplayer_ar_9.3.0.1_40.apk&p2p=1&notrace=0&uid=0&plat=kwplayer_ar&rformat=json&encoding=utf8&tabid=1',
        signal
      )
      return rowsOf(r.tagvalue).map((t) => clean(t.key))
    }
    const web = async () => {
      const r = await get('https://wapi.kuwo.cn/api/www/search/searchKey?key=&httpsStatus=1', signal)
      return Array.isArray(r.data) ? r.data.map(clean) : []
    }
    notes = await joinedHints([hot(), web()])
  } else {
    const r = await get(
      'https://wapi.kuwo.cn/openapi/v1/www/search/searchKey?key=' + q + '&httpsStatus=1',
      signal
    )
    notes = Array.isArray(r.data)
      ? r.data.map((t) => clean(String(t).match(/RELWORD=([^\r\n]+)/)?.[1]))
      : []
  }

  return notes
}
