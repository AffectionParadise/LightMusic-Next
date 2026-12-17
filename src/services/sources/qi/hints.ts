import { qiDirectory } from '../../catalogue/qiDirectory'
import { clean } from '../../media/remote'
import type { SourceAdapter } from '../contract'
export const hints: NonNullable<SourceAdapter['hints']> = async (_kind, term, signal) => {
  const r = await qiDirectory('search/sug', { type: '', word: term }, signal)
  if (!Array.isArray(r.data)) throw Error('schema')
  return r.data.filter((t) => typeof t === 'string').map(clean)
}
