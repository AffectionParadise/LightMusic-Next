import { get, tiles, type Results } from './catalogue'
import { clean, rowsOf, obj } from '../media/remote'

const base = 'https://www.ximalaya.com/revision/'
type RadioGroup = { category: string; sub: string; rank: boolean }
let cache: { until: number; groups: Map<string, RadioGroup> } | undefined
export function clearRadioGroups() {
  cache = undefined
}
export async function radioGroups(signal: AbortSignal) {
  if (cache && cache.until > Date.now()) return cache.groups
  const groups = new Map<string, RadioGroup>()
  const limit = AbortSignal.any([signal, AbortSignal.timeout(2600)])
  const [categories, ranks] = await Promise.allSettled(
    ['category/allCategoryInfo', 'rank/v3/cluster'].map((path) => get(base + path, limit))
  )
  signal.throwIfAborted()
  function add(label: string, category: string, sub: string, rank = false) {
    if (
      !label ||
      label.length > 90 ||
      groups.size >= 900 ||
      !/^[a-z0-9_-]{1,80}$/i.test(category) ||
      !/^[a-z0-9_-]{0,80}$/i.test(sub)
    )
      return
    if (rank && (!/^\d+$/.test(category) || !/^\d+$/.test(sub))) return
    groups.set(label, { category, sub, rank })
  }
  if (ranks.status === 'fulfilled' && ranks.value.ret === 200) {
    for (const type of rowsOf(obj(ranks.value.data).clusterType)) {
      if (Number(type.rankType) !== 2) continue
      for (const t of rowsOf(type.rankClusterCategories)) {
        if (!clean(t.rankClusterTitle)) continue
        add(
          clean(type.rankClusterTypeTitle) + ' - ' + clean(t.rankClusterTitle),
          clean(type.rankClusterTypeId),
          clean(t.rankClusterId),
          true
        )
      }
    }
  }
  if (categories.status === 'fulfilled' && categories.value.ret === 200) {
    for (const outer of rowsOf(categories.value.data)) {
      for (const t of rowsOf(outer.categories)) {
        const name = clean(t.displayName),
          category = clean(t.pinyin)
        if (!name) continue
        add('分类 - ' + name, category, '')
        for (const sub of rowsOf(t.subcategories)) {
          if (clean(sub.displayValue))
            add(name + ' - ' + clean(sub.displayValue), category, clean(sub.code))
        }
      }
    }
  }
  if (groups.size) cache = { until: Date.now() + 600000, groups }
  return groups
}
export function radioCover(value: unknown) {
  const cover = clean(value)
  return cover && !/^https?:/i.test(cover) ? 'https://imagev2.xmcdn.com/' + cover.replace(/^\/+/, '') : cover
}
export async function rankedRadio(
  { category, sub, rank }: RadioGroup,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const path = rank
    ? 'rank/v3/element?typeId=' + category + '&clusterId=' + sub
    : 'category/queryCategoryPageAlbums?category=' +
      category +
      '&subcategory=' +
      sub +
      '&meta=&sort=0&page=' +
      page +
      '&perPage=30&useCache=false'
  const response = await get(base + path, signal)
  const data = obj(response.data)
  if (response.ret !== 200 || data.riskLevel) throw Error('restricted')
  if (!rank) return tiles('XM', 'radio', data.albums, (t) => [t.albumId, t.title, t.nickname, t.coverPath])
  const list = rowsOf(data.rankList)[0]?.albums
  if (!Array.isArray(list)) throw Error('schema')
  const result = tiles('XM', 'radio', list.slice((page - 1) * 30, page * 30), (t) => [
    t.id, t.albumTitle, t.anchorName, radioCover(t.cover)
  ])
  return { ...result, total: list.length, more: page * 30 < list.length }
}
