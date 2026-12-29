import type { State } from '../../../../shared/model'

export type LxItem = NonNullable<State['lxSources']>[number]
export type LxFilter = { search: string; scope: number }

export function usable(x: LxItem) {
  return !!x.providers.length || !!(x.extension?.search && x.extension.resolver)
}

// 普通列表和批量选择使用同一套分类与搜索字段，切换管理方式时保留原结果。
export function lxLibrary(sources: LxItem[], { search, scope }: LxFilter, en: boolean) {
  const names: Record<string, string> = en
    ? { wy: 'NetEase', tx: 'QQ Music', kg: 'Kugou', kw: 'Kuwo', mg: 'Migu', qs: 'Soda Music' }
    : { wy: '网易云', tx: 'QQ 音乐', kg: '酷狗', kw: '酷我', mg: '咪咕', qs: '汽水音乐' }
  const providers = (keys: string[]) => keys.map((k) => names[k] || k).join(' · ')
  const group = (x: LxItem) => (x.providers.length ? 1 : usable(x) ? 2 : 3)
  const counts = [sources.length, 0, 0, 0]
  for (const x of sources) counts[group(x)]++
  const categories = en
    ? ['All', 'Resolvers', 'Catalogs', 'Manage only']
    : ['全部', '平台解析', '独立曲库', '仅管理']
  const scopes =
    counts[1] === sources.length ? [] : categories.map((name, i) => (i ? name + ' ' + counts[i] : name))
  const term = search.trim().toLowerCase()
  const items = sources.filter((x) => {
    if (scope && scopes.length && scope !== group(x)) return false
    return (
      !term ||
      [
        x.name,
        x.author,
        x.version,
        x.id,
        x.extension?.format || 'LX',
        x.extension?.identity,
        providers(x.providers),
        ...x.providers
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    )
  })
  return { names, providers, scopes, items }
}

// 只改动当前结果中的标识，搜索或切换分类不撤销其他选择。
export function selectLx(previous: Set<string>, items: LxItem[], mode: 'all' | 'none' | 'invert') {
  const next = new Set(previous)
  for (const { id } of items) {
    if (mode === 'none' || (mode === 'invert' && next.has(id))) next.delete(id)
    else next.add(id)
  }
  return next
}
