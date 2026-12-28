import { get } from '../../catalogue/catalogue'
import { body, clean, field, json, obj, rowsOf } from '../../media/remote'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (kind, term, signal) => {
  if (kind === 'trends') {
    const data = obj(json(await body('https://api.qishui.com/luna/search-block', signal, {})))
    const status = field(data, 'status_info', 'status_code') ?? data.status_code
    if (status != null && Number(status) !== 0) throw Error('汽水热搜暂不可用')
    // suggest_words 还含个性推荐，须与正式排名分开。
    const charts = rowsOf(field(data, 'search_chart_block', 'charts'))
    const hot =
      charts.find((chart) => clean(chart.title) === '热搜榜') ??
      charts.find((chart) => !chart.title && String(chart.id) === '2')
    const words = rowsOf(hot?.content).map(({ keyword }) =>
      typeof keyword === 'string' ? clean(keyword) : ''
    )
    return [...new Set(words.filter(Boolean))]
  }
  const q = encodeURIComponent(term)
  const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
  return rowsOf(r.sugs).map((t) => clean(t.suggestion))
}
