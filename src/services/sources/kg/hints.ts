import { get } from '../../catalogue/catalogue'
import { rowsOf, clean, field } from '../../media/remote'
import { joinedHints } from '../../search/sourceSearch'
import { kgCatalogue } from '../../catalogue/kgCatalogue'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (kind, term, signal) => {
  const q = encodeURIComponent(term)
  let notes: string[]
  if (kind === 'trends') {
    // MakcRe/KuGouMusicApi module/search_hot.js. The main chart can move between tabs.
    const hot = await kgCatalogue(
      '/api/v3/search/hot_tab',
      signal,
      { navid: '1', plat: '2' },
      undefined,
      'msearch.kugou.com'
    ).catch(() => undefined)
    signal.throwIfAborted()
    const tabs = rowsOf(hot?.list)
    const main = tabs.find((tab) => clean(tab.name) === '热搜榜') ?? tabs[0]
    const words = rowsOf(main?.keywords)
      .map((item) => (typeof item.keyword === 'string' ? clean(item.keyword) : ''))
      .filter(Boolean)
    if (words.length) return [...new Set(words)]
    const r = await get('https://mobiles.kugou.com/api/v3/search/hot?plat=0&count=20', signal)
    return rowsOf(field(r, 'data', 'info')).map((t) => clean(t.keyword || t.keyword_name))
  } else {
    const legacy = async () => {
      const r = await get('https://msearchcdn.kugou.com/new/app/i/search.php?cmd=302&keyword=' + q, signal)
      return rowsOf(r.data).map((t) => clean(t.keyword))
    }
    const tip = async () => {
      const r = await kgCatalogue(
        '/v2/getSearchTip',
        signal,
        {
          keyword: term,
          AlbumTipCount: '10',
          CorrectTipCount: '10',
          MVTipCount: '10',
          MusicTipCount: '10',
          radiotip: '1'
        },
        undefined,
        'searchtip.kugou.com'
      )
      return rowsOf(r.list)
        .flatMap((t) => rowsOf(t.RecordDatas))
        .map((t) => clean(t.HintInfo))
    }
    notes = await joinedHints([legacy(), tip()]).catch(() => [])
    if (!notes.length) {
      const r = await get(
        'https://searchtip.kugou.com/getSearchTip?keyword=' +
          q +
          '&MusicTipCount=10&AlbumTipCount=10&MVTipCount=10&CorrectTipCount=10&radiotip=1',
        signal
      )
      notes = rowsOf(r.data)
        .flatMap((t) => rowsOf(t.RecordDatas))
        .map((t) => clean(t.HintInfo))
    }
  }

  return notes
}
