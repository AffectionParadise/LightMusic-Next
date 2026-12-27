import { validLyricSegmentStore } from './lyricSegmentation'
import { validFoliaAiDailyLimit, validFoliaAiEndpoint, validFoliaAiModel, validFoliaAiProvider } from './foliaAi'

export const lyricProviders = ['QQ', 'NC', 'KG', 'KW', 'MG']
export const companionTypes = ['ttml', 'lrc', 'qrc', 'krc', 'yrc', 'srt', 'vtt', 'ass']
export const barActions = ['quality', 'speed', 'volume', 'lyrics', 'covers', 'queue']
export const barExtras = ['like', 'sleep', 'mark', 'addToPlaylist', 'loopStart', 'loopEnd', 'desktop', 'mini', 'comments']
// The editor has one divider. Project it onto the tool row and the two
// shortcuts beside the title without moving either when the other changes.
export function barGroups(raw: string) {
  const tools: string[] = []
  const shortcuts: { id: string; hover: boolean }[] = []
  let hover = false
  for (const id of raw ? raw.split(',') : barActions) {
    if (id === 'float') hover = true
    if (barExtras.includes(id)) shortcuts.push({ id, hover })
    else tools.push(id)
  }
  return { tools, shortcuts }
}
export function barSlots(raw: string) {
  return barGroups(raw).shortcuts.map(slot => slot.id)
}
export function toggleBarSlot(raw:string, id:string) {
  const all = raw ? raw.split(',') : [...barActions, 'float']
  if (!barExtras.includes(id)) return raw
  if (all.includes(id)) return all.filter(item=>item!==id).join(',')
  if (barSlots(raw).length >= 2) return raw
  all.splice(all.indexOf('float'),0,id)
  return all.join(',')
}
export function barSuggestion(counts:Map<string,number>, raw:string, id:string) {
  if (!barExtras.includes(id) || id === 'like' || barSlots(raw).includes(id) || barSlots(raw).length >= 2) return false
  const n = (counts.get(id) ?? 0)+1
  counts.set(id,n)
  return n === 3
}
export const playerChoices = {
  filteredQueue: true,
  startupPlayer: false,
  clickView: 'stay',
  lyricPreference: '',
  fillOrder: '',
  crossLyrics: 'off',
  excludedLyrics: '',
  preferredLyrics: '',
  keepWordLyrics: true,
  lyricReadingFirst: false,
  lyricHideOriginal: false,
  hideLyricCredits: false,
  lyricRulesPaused: false,
  lyricKeywords: '',
  lyricPattern: '',
  cursorMode: 'visible',
  hideAudioProgress: false,
  hideAudioTools: false,
  persistentTransport: false,
  persistentBack: true,
  barLayout: '',
  barLift: 0,
  cardMode: 'off',
  cardSeconds: 5,
  cardX: 90,
  cardY: 12,
  cardOnHome: true,
  cardInPlayer: true,
  cardInObs: false,
  songThemeMode: 'off',
  songThemes: {} as Record<string, string>,
  lyricSegments: {} as import('./lyricSegmentation').LyricSegmentStore,
  foliaAiEndpoint: '',
  foliaAiModel: '',
  foliaAiEnabled: false,
  foliaAiProvider: 'openai',
  foliaAiAutoSegmentation: false,
  foliaAiAutoTheme: false,
  foliaAiDailyLimit: 0,
  wallFollow: true,
  wallRemember: true,
  wallFinite: true,
  wallCard: false,
  wallSuite: 'grid',
  wallRadioHide: true,
  wallLook: 'solid',
  wallWindows: 3,
  wallStack: false,
  wallWide: false,
  wallTilt: false,
  wallDirection: 'auto',
  wallClear: false,
  wallStyle: 'paper',
  wallLyrics: false,
  wallBlur: false,
  wallBadge: false,
  wallVignette: false,
  wallTint: 'accent',
  wallColor: '#161419',
  wallTintAmount: 24,
  wallBleed: false,
  wallSquare: false,
  wallMinSize: 100,
  wallMinOpacity: 100,
  wallShortcut: false,
  wallShortcutKey: 'S',
  wallAction: 'commands',
  wallGesture: 'off',
  tipsMode: 'off',
  tipsTouch: false
}
export type LyricLookup =
  | 'searching'
  | 'missing'
  | 'timeout'
  | 'error'
  | 'words'
  | 'timed'
  | 'plain'
  | 'retained'
  | 'excluded'
  | 'disabled'
  | 'local'
  | 'incomplete'
  | 'enough'
  | 'budget'
export type LookupReport = Partial<Record<string, LyricLookup | { pausedUntil: number }>>
export function permutation(order: string, options: string[]) {
  const items = order.split(',')
  return items.length === options.length && options.every((k) => items.includes(k))
}
// Fixed-width alternatives only. No repetition, assertions, groups or backreferences.
export function linePattern(input: string) {
  if (!input || input.length > 96 || /[\\*+?(){}[\]]/.test(input)) return
  const choices = input.split('|')
  if (choices.length > 8 || choices.some((c) => !c.replace(/^\^|\$$/g, '').trim())) return
  try {
    return new RegExp(input, 'iu')
  } catch {
    return
  }
}
export function validBindings(value: unknown): value is Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const pairs = Object.entries(value)
  return (
    pairs.length <= 256 &&
    pairs.every(
      ([key, id]) =>
        key.length > 0 &&
        key.length <= 520 &&
        !Object.hasOwn(Object.prototype, key) &&
        !/[\u0000-\u001f]/.test(key) &&
        typeof id === 'string' &&
        /^(?:#[\da-f]{6}|[a-z\d_-]{1,96})$/i.test(id)
    )
  )
}

// Only derived cover colours may be evicted. A user binding or an opt-out
// must never disappear merely because a different song started playing.
export function bindSongTheme(bindings: Record<string, string>, track: string, value: string) {
  if (!validBindings({[track]:value})) return
  const next = { ...bindings }
  if (!Object.hasOwn(next, track) && Object.keys(next).length >= 256) {
    const derived = Object.keys(next).find(id => next[id].startsWith('#'))
    if (!derived) return
    delete next[derived]
  }
  next[track] = value
  return next
}
export function validPlayerChoice(key: string, value: unknown) {
  if (!Object.hasOwn(playerChoices, key)) return true
  if (typeof value !== typeof Reflect.get(playerChoices, key)) return false
  switch (key) {
    case 'clickView':
      return ['stay', 'player', 'covers'].includes(String(value))
    case 'crossLyrics':
      return ['off', 'missing', 'best'].includes(String(value))
    case 'cursorMode':
      return ['visible', 'bar', 'idle'].includes(String(value))
    case 'preferredLyrics':
      return !value || lyricProviders.includes(String(value))
    case 'excludedLyrics': {
      if (!value) return true
      const sources = String(value).split(',')
      return sources.length <= lyricProviders.length && sources.every((id, i) =>
        lyricProviders.includes(id) && sources.indexOf(id) === i)
    }
    case 'lyricPreference':
      return !value || permutation(String(value), companionTypes)
    case 'lyricPattern':
      return !value || !!linePattern(String(value))
    case 'lyricKeywords':
      return String(value).length <= 180 && !/[\u0000-\u001f]/.test(String(value))
    case 'barLayout':
      return !value || (barSlots(String(value)).length <= 2 &&
        new Set(String(value).split(',')).size === String(value).split(',').length &&
        permutation(String(value), [...barActions, 'float', ...barSlots(String(value))]))
    case 'cardMode':
      return ['off', 'timed', 'always'].includes(String(value))
    case 'tipsMode':
      return ['off', 'new', 'always'].includes(String(value))
    case 'wallGesture':
      return ['off', 'search', 'commands'].includes(String(value))
    case 'wallSuite':
      return ['grid', 'bravais', 'poster', 'radio'].includes(String(value))
    case 'wallLook':
      return ['solid', 'partial', 'clear'].includes(String(value))
    case 'wallDirection':
      return ['auto', 'auto-reverse', 'horizontal', 'vertical'].includes(String(value))
    case 'wallStyle':
      return ['paper', 'white', 'black', 'frost', 'dots', 'hatch', 'contour', 'check'].includes(String(value))
    case 'wallTint':
      return ['accent', 'base', 'none', 'custom'].includes(String(value))
    case 'wallColor':
      return /^#[\da-f]{6}$/i.test(String(value))
    case 'wallWindows':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 6
    case 'wallTintAmount':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
    case 'wallAction':
      return ['search', 'commands'].includes(String(value))
    case 'wallShortcutKey':
      return /^[A-Z]$/.test(String(value))
    case 'songThemeMode':
      return ['off', 'manual', 'auto', 'custom'].includes(String(value))
    case 'songThemes':
      return validBindings(value)
    case 'lyricSegments':
      return validLyricSegmentStore(value)
    case 'foliaAiEndpoint':
      return value === '' || validFoliaAiEndpoint(value)
    case 'foliaAiModel':
      return value === '' || validFoliaAiModel(value)
    case 'foliaAiEnabled':
      return typeof value === 'boolean'
    case 'foliaAiProvider':
      return validFoliaAiProvider(value)
    case 'foliaAiAutoSegmentation':
    case 'foliaAiAutoTheme':
      return typeof value === 'boolean'
    case 'foliaAiDailyLimit':
      return validFoliaAiDailyLimit(value)
    case 'cardSeconds':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 60
    case 'cardX':
    case 'cardY':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100
    case 'wallMinSize':
    case 'wallMinOpacity':
      return (
        typeof value === 'number' &&
        Number.isInteger(value) &&
        value >= (key === 'wallMinSize' ? 65 : 30) &&
        value <= 100
      )
    case 'barLift':
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 2048
    default:
      return true
  }
}
