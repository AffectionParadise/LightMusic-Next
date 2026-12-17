import { get } from '../../catalogue/catalogue'
import { field, rowsOf, clean, obj } from '../../media/remote'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (kind, term, signal) => {
  const q = encodeURIComponent(term)
  let notes: string[]
  if (kind === 'trends') {
    const data = obj((await get('https://jadeite.migu.cn/music_search/v3/search/hotword', signal)).data)
    notes = [...rowsOf(rowsOf(data.hotwords)[0]?.hotwordList), ...rowsOf(data.discovery)].map((t) =>
      clean(t.word)
    )
  } else {
    const r = await get(
      'https://app.u.nf.migu.cn/pc/resource/content/tone_search_suggest/v1.0?text=' + q,
      signal
    )
    notes = rowsOf(field(r, 'data', 'songList')).map((t) => clean(t.songName))
  }

  return notes
}
