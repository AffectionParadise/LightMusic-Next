import { get } from '../../catalogue/catalogue'
import { rowsOf, clean } from '../../media/remote'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (_kind, term, signal) => {
  const q = encodeURIComponent(term)
  const r = await get('https://api.qishui.com/luna/pc/sug?q=' + q, signal)
  return rowsOf(r.sugs).map((t) => clean(t.suggestion))
}
