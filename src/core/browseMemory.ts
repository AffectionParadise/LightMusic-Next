import type { Prefs, State } from '../shared/model'
import { privateMode } from '../shared/playHistory'
import { libraryPage, type LibraryPage } from './libraryPage'
import { sourceSectionOwner } from '../shared/sourceSections'
import { selectableSources, sourceChoice } from '../shared/sources'

export const memorySwitches = {
  tab: 'rememberTabs', source: 'rememberSources', filter: 'rememberFilters', sort: 'rememberSort',
  scroll: 'rememberScroll', detail: 'rememberDetails', settings: 'rememberSettings',
  command: 'rememberCommandGroup', search: 'rememberSearchText', text: 'rememberFilterText'
} as const
export type MemoryKind = keyof typeof memorySwitches
export type MemoryRow = { kind: MemoryKind; key: string; value: string; at: number }
export const memoryCutoff = (days: Prefs['browseRetentionDays'], now = Date.now()) => now - days * 86400000
export const maxEntries = 360

export function readMemory(raw: string | null, now = Date.now(), days: Prefs['browseRetentionDays'] = 90) {
  const rows = new Map<string, MemoryRow>()
  if (!raw || raw.length > 750000) return rows
  try {
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) return rows
    for (const row of data.slice(-maxEntries)) {
      if (!row || typeof row.kind !== 'string' || !Object.hasOwn(memorySwitches, row.kind) ||
        typeof row.key !== 'string' || !row.key || row.key.length > 220 ||
        typeof row.value !== 'string' || row.value.length > 1024 ||
        !Number.isSafeInteger(row.at) || row.at <= memoryCutoff(days, now) || row.at > now + 60000) continue
      const { key, kind, value, at } = row
      rows.set(kind + ':' + key, { kind, key, value, at })
    }
  } catch { /* 存储损坏也要允许启动。 */ }
  return rows
}

// 历史记录可仅暂停本次会话，也可暂停全部会话。
export function browsePaused(s: {
  prefs: Pick<Prefs, 'privateBrowsing'> & { historyPrivate?: boolean }
  privateSession?: boolean
}) {
  return s.prefs.privateBrowsing && !!(s.privateSession || s.prefs.historyPrivate)
}

// 即使慢请求结束前已退出私密模式，也不补写期间受到保护的搜索。
const privacyEpoch = new WeakMap<State, number>()
export function noteSearchPrivacy(s: State) {
  if (s.prefs.pauseSearchHistoryInPrivate && privateMode(s))
    privacyEpoch.set(s, (privacyEpoch.get(s) ?? 0) + 1)
}

export function searchHistoryTicket(s: State) {
  return s.prefs.pauseSearchHistoryInPrivate && privateMode(s) ? -1 : privacyEpoch.get(s) ?? 0
}

// 三个搜索入口只在首屏成功时调用。浏览记忆与搜索历史的开关相互独立。
export function rememberSearch(s: State, kind: string, source: string, term: string, ticket = searchHistoryTicket(s)) {
  if (s.prefs.rememberSources && !browsePaused(s) && sourceChoice(source)) s.sourceMemory[kind] = source
  if (ticket < 0 || ticket !== searchHistoryTicket(s)) return
  const music = kind === 'music'
  const history = music ? s.searches : s.catalogSearches[kind] || []
  const next = [term, ...history.filter(x => x !== term)].slice(0, s.prefs.searchLimit)
  if (music) s.searches = next
  else s.catalogSearches[kind] = next
}

// 旧版可能在本地浏览记忆和曲库中各存了一份来源。启动页预览与实际推荐页按同一顺序恢复。
export function discoverSource(preferred: string | undefined, remembered: string | undefined) {
  return sourceChoice(preferred) ?? sourceChoice(remembered) ?? selectableSources[0] ?? 'ALL'
}

export function listMemoryKey(page: string) {
  return page === 'local' ? 'local.list' : page === 'liked' ? 'favorites.list' : 'list.' + viewId(page)
}

const visibility: Partial<Record<string, keyof Prefs>> = {
  annual: 'annualTabEnabled', discover: 'recommendTabEnabled', 'discover:rank': 'rankTabEnabled',
  'discover:hot': 'playlistTabEnabled', 'discover:newAlbum': 'albumTabEnabled',
  'discover:singers': 'artistTabEnabled', 'discover:hotRadio': 'radioTabEnabled',
  'discover:mvTop': 'mvTabEnabled', 'find-user': 'userTabEnabled'
}
export function visiblePage(page: string, p: Prefs) {
  const flag = Object.hasOwn(visibility, page) ? visibility[page] : undefined
  return !flag || !!p[flag]
}

export function launchPage(s: Pick<State, 'navigation' | 'lists' | 'prefs'>): LibraryPage {
  const p = s.prefs
  const previous = p.rememberLibraryPage
  const saved = libraryPage(previous ? s.navigation : {
    page: p.fixedPage, section: p.fixedSection, favorite: p.fixedSection
  }, s.lists)
  if (!saved || !visiblePage(saved.page, p)) return { page: 'local', favorite: 'song' }
  if (previous && !p.rememberTabs) return { page: saved.page, favorite: 'song' }
  const owner = saved.section && sourceSectionOwner(saved.section)
  if (saved.page !== 'discover' && !saved.page.startsWith('discover:') ||
      owner && (previous ? !p.rememberSources : owner !== p.fixedSource)) saved.section = undefined
  return saved
}

// 存储键不含路径或过长的资源标识。
export function viewId(name: string) {
  let a = 2166136261, b = 5381
  for (let i = 0; i < name.length; i++) {
    a = Math.imul(a ^ name.charCodeAt(i), 16777619)
    b = Math.imul(b, 33) ^ name.charCodeAt(i)
  }
  return (a >>> 0).toString(36) + '-' + (b >>> 0).toString(36)
}
