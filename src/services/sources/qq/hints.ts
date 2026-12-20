import { qqRequest, get } from '../../catalogue/catalogue'
import { field, rowsOf, clean } from '../../media/remote'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (kind, term, signal) => {
  const q = encodeURIComponent(term)
  let notes: string[]
  if (kind === 'trends') {
    const r = await qqRequest(
      'tencent_musicsoso_hotkey.HotkeyService',
      'GetHotkeyForQQMusicPC',
      { search_id: '', uin: 0 },
      signal
    )
    notes = rowsOf(r.vec_hotkey).map((t) => clean(t.title))
  } else {
    const smart = await qqRequest(
      'music.smartboxCgi.SmartBoxCgi',
      'GetSmartBoxResult',
      {
        search_id: String(Date.now()),
        query: term,
        num_per_page: 0,
        page_idx: 0
      },
      signal
    ).catch(() => undefined)
    signal.throwIfAborted()
    const suggestions = rowsOf(smart?.items)
      .map((t) => clean(t.hint))
      .filter(Boolean)
    if (suggestions.length) return suggestions
    const r = await get(
      'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg?key=' +
        q +
        '&format=json&is_xml=0&loginUin=0&hostUin=0&inCharset=utf8&outCharset=utf-8&notice=0&platform=yqq&needNewCode=0',
      signal
    )
    notes = ['song', 'singer', 'album', 'mv'].flatMap((k) =>
      rowsOf(field(r, 'data', k, 'itemlist')).map((t) => clean(t.name))
    )
  }

  return notes
}
