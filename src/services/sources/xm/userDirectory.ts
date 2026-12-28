import { resultCount, tiles, type Context, type Mapping, type Results } from '../../catalogue/catalogue'
import { obj } from '../../media/remote'
import { numeric, web } from './web'

type Directory = { path: string; rows: string; kind: 'radio' | 'user' }
export const userDirectories: ReadonlyMap<Context['kind'], Directory> = new Map([
  ['userRadiosId', { path: 'pub', rows: 'albumList', kind: 'radio' }],
  ['userSubscriptionsId', { path: 'sub', rows: 'albumsInfo', kind: 'radio' }],
  ['userFansId', { path: 'fans', rows: 'fansPageInfo', kind: 'user' }],
  ['userFollowsId', { path: 'following', rows: 'followingsPageInfo', kind: 'user' }]
])

const album: Mapping = (t) => [
  t.id,
  t.title,
  t.anchorNickName || obj(t.anchor).anchorNickName,
  t.coverPath,
  { trackCount: resultCount(t.trackCount) }
]
const host: Mapping = (t) => [
  t.uid,
  t.anchorNickName,
  t.personalSignature || t.description || t.ptitle,
  t.coverPath,
  {
    trackCount: resultCount(t.trackCount),
    albumCount: resultCount(t.albumCount),
    userStats: { fans: resultCount(t.followerCount), following: resultCount(t.followingCount) }
  }
]

export async function userDirectory(
  { term, page, signal }: Context,
  directory: Directory
): Promise<Results> {
  if (!numeric.test(term)) throw Error('id')
  const data = await web(`user/${directory.path}?uid=${term}&page=${page}&pageSize=30&keyWord=`, signal)
  if (directory.path === 'sub' && data.privateSub) throw Error('restricted')
  if ((data.uid != null && String(data.uid) !== term) || (data.page != null && Number(data.page) !== page))
    throw Error('schema page')
  const rows = data[directory.rows]
  if (!Array.isArray(rows)) throw Error('schema')
  const result = tiles('XM', directory.kind, rows, directory.kind === 'radio' ? album : host)
  const total = resultCount(data.totalCount)
  const limit = Math.min(total ?? Infinity, resultCount(data.maxCount) ?? Infinity)
  const size = resultCount(data.pageSize) || 30
  // 总数用于展示，翻页另受平台上限约束。无总数时按原始行数判断满页，避免去重后丢失后页。
  const more =
    result.items.length > 0 && (Number.isFinite(limit) ? page * size < limit : rows.length === size)
  return { ...result, total, more }
}
