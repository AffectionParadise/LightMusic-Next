export const lyricProviders = ['QQ', 'NC', 'KG', 'KW', 'MG']
export const companionTypes = ['ttml', 'lrc', 'qrc', 'krc', 'yrc', 'srt', 'vtt', 'ass']
export const barActions = ['quality', 'speed', 'volume', 'lyrics', 'covers', 'queue']
export const playerChoices = {
  filteredQueue: true,
  startupPlayer: false,
  clickView: 'stay',
  lyricPreference: '',
  crossLyrics: 'off',
  preferredLyrics: '',
  keepWordLyrics: true,
  hideLyricCredits: false,
  lyricKeywords: '',
  lyricPattern: '',
  cursorMode: 'visible',
  hideAudioProgress: false,
  hideAudioTools: false,
  persistentTransport: false,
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
  wallFollow: true,
  wallBleed: false,
  wallSquare: false,
  wallMinSize: 100,
  wallMinOpacity: 100,
  wallShortcut: false,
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
    case 'lyricPreference':
      return !value || permutation(String(value), companionTypes)
    case 'lyricPattern':
      return !value || !!linePattern(String(value))
    case 'lyricKeywords':
      return String(value).length <= 180 && !/[\u0000-\u001f]/.test(String(value))
    case 'barLayout':
      return !value || permutation(String(value), [...barActions, 'float'])
    case 'cardMode':
      return ['off', 'timed', 'always'].includes(String(value))
    case 'tipsMode':
      return ['off', 'new', 'always'].includes(String(value))
    case 'wallGesture':
      return ['off', 'search', 'commands'].includes(String(value))
    case 'songThemeMode':
      return ['off', 'manual', 'auto'].includes(String(value))
    case 'songThemes':
      return validBindings(value)
    case 'cardSeconds':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 30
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
      return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 96
    default:
      return true
  }
}
