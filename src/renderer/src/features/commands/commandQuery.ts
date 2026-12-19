import { searchModes } from './commandSyntax'
const prefixes = {
  visualizer: ['可视化', 'visualizer', 'visualiser', 'style', '歌词样式'],
  colorTheme: ['配色', 'theme', '颜色主题', '主题'],
  note: ['笔记', 'note', '歌曲笔记'],
  openPlaylist: ['打开歌单', 'openplaylist'],
  playPlaylist: ['播放歌单', 'playplaylist'],
  enqueuePlaylist: ['追加歌单', 'enqueue'],
  insertPlaylist: ['插入歌单', 'insert'],
  presets: ['音效预设', 'preset', 'presets'],
  bookmarks: ['书签列表', 'bookmarks', 'marks', 'notes', '笔记列表'],
  chapters: ['章节', 'chapters', 'chapter'],
  pitch: ['音调', 'pitch', '变调'],
  offset: ['歌词偏移', 'offset', '偏移'],
  settingsFind: ['设置', 'settings', '搜索设置'],
  filter: ['筛选', 'filter'],
  localSearch: ['本地', 'local', '本地搜索'],
  addToPlaylist: ['加入歌单', 'add', '加入'],
  mark: ['书签', 'mark', '标记', 'bookmark'],
  execute: ['单键执行', 'execute'],
  volume: ['音量', 'volume', 'vol', 'yl'],
  speed: ['速度', '倍速', '播放速度', 'speed', 'tempo', 'rate', 'bs'],
  seek: ['跳转', '进度', '跳转到', '定位', 'seek', 'jump', 'goto', 'jd'],
  forward: ['快进', 'forward', 'ff', 'kj'],
  rewind: ['快退', '后退', 'rewind', 'rw', 'kt'],
  sleep: ['定时停止', '定时', 'sleep', 'timer', 'ds'],
  search: ['搜索', '搜索歌曲', '搜歌', 'search', 'song', 'music', 'ss'],
  queue: ['队列', '播放队列', 'queue', 'q', 'dl']
}
export type Parameter = keyof typeof prefixes | keyof typeof searchModes
export type NumericParameter =
  'volume' | 'speed' | 'pitch' | 'offset' | 'sleep' | 'seek' | 'forward' | 'rewind'

export function parameterName(id: Parameter, en: boolean) {
  if (Object.hasOwn(searchModes, id)) {
    const item = searchModes[id as keyof typeof searchModes]
    return en ? item[3] : item[1]
  }
  if (en && ['openPlaylist', 'playPlaylist', 'insertPlaylist', 'enqueuePlaylist'].includes(id))
    return englishCommand(id)
  const names = prefixes[id as keyof typeof prefixes]
  return en ? names.find((x) => /^[a-z]+$/.test(x))! : names[0]
}

// Stable English names remain available when the translated label or state changes.
export const englishCommand = (id: string) =>
  id === 'find' ? 'queue' : id.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())
const phrases: Record<string, string> = {
  'playback-toggle': 'toggle',
  'playback-like': 'like',
  'playback-add-to-playlist': 'addToPlaylist',
  'playback-mute': 'mute',
  'playback-volume-up': 'volumeUp',
  'playback-volume-down': 'volumeDown',
  'song-notes-mark-moment': 'mark',
  'song-notes-write': 'note',
  'hifi-settings': 'settings-output',
  'hifi-exclusive-toggle': 'exclusiveToggle',
  'wasapi exclusive': 'outputExclusive',
  'wasapi shared': 'outputShared',
  'system mixer': 'outputSystem',
  'settings-local-library': 'settings-local',
  'settings-local-library-watch': 'settings-local',
  'settings-local-library-ignore': 'settings-local',
  'local-library-auto-match-lyrics-toggle': 'onlineLyrics',
  'spectrum bars': 'spectrum-ground',
  'spectrum floating': 'spectrum-above',
  'spectrum peaks': 'spectrum-hill',
  'spectrum twin peaks': 'spectrum-mirrorHill',
  'spectrum twin wave': 'spectrum-mirrorWave',
  'panel local': 'local',
  'local panel': 'local',
  'quality panel': 'quality',
  'lyrics panel': 'lyrics',
  'queue panel': 'queuePanel',
  'cover panel': 'player',
  'controls panel': 'playbackTools',
  'panel navi': 'homeLibrary',
  'scratchpad-collect-current': 'jot',
  'scratchpad-toggle': 'scratchpad',
  'directory-enqueue-selection': 'appendSelected',
  'directory-play-selection': 'playSelected',
  'directory-remove-selection': 'removeSelected',
  'directory-create-playlist': 'create',
  'directory-select-all': 'listAll',
  'directory-clear-selection': 'listClear',
  'grid-sort-file-name': 'sort-filename',
  'grid-sort-modified-date': 'sort-modified',
  'grid-sort-direction': 'sortDirection',
  'sort by file name': 'sort-filename',
  'sort by modified date': 'sort-modified',
  'sort date': 'sort-modified',
  'reverse sort order': 'sortDirection',
  'default order': 'sort-default',
  'select all': 'listAll',
  'select none': 'listClear',
  'play all': 'playVisible',
  'play results': 'playVisible',
  'enqueue results': 'enqueueVisible',
  'play selection': 'playSelected',
  'enqueue selection': 'appendSelected',
  'create playlist': 'create',
  'save for later': 'jot',
  'jot current': 'jot',
  'jot selection': 'jotSelected',
  'listen later': 'scratchpad',
  'open scratchpad': 'scratchpad',
  'play scratchpad': 'playLater',
  'remove from scratchpad': 'unjot',
  'song note': 'note',
  'add note': 'note',
  notes: 'bookmarks',
  'song notes': 'bookmarks',
  'mark this moment': 'mark',
  'open playlist': 'openPlaylist',
  playlist: 'searchPlaylist',
  'local lyrics first': 'localLyricsFirst',
  'play playlist': 'playPlaylist',
  'enqueue playlist': 'enqueuePlaylist',
  'insert playlist': 'insertPlaylist',
  'play playlist next': 'insertPlaylist',
  'next visualizer': 'visualizerNext',
  'previous visualizer': 'visualizerPrevious',
  'next theme': 'themeNext',
  'previous theme': 'themePrevious',
  'theme park': 'theme',
  'switch source': 'sourceChoice',
  'panel queue': 'queuePanel',
  'panel lyrics': 'lyrics',
  'panel cover': 'player',
  'panel controls': 'playbackTools',
  'panel quality': 'quality',
  'panel settings': 'settings',
  options: 'settings',
  'volume up': 'volumeUp',
  'vol up': 'volumeUp',
  'volume down': 'volumeDown',
  'vol down': 'volumeDown',
  'play pause': 'toggle',
  'play/pause': 'toggle',
  'toggle playback': 'toggle',
  'next song': 'next',
  skip: 'next',
  'previous song': 'previous',
  'back track': 'previous',
  'repeat one': 'repeatOne',
  'repeat all': 'repeat',
  'loop one': 'repeatOne',
  'loop all': 'repeat',
  'queue clear': 'clearQueue',
  'clear queue': 'clearQueue',
  'undo queue': 'undo',
  'shuffle queue': 'shuffleQueue',
  'reverse queue': 'reverse',
  'open queue': 'queuePanel',
  'keep queue open': 'queueKeepOpen',
  'queue keep open': 'queueKeepOpen',
  'add bookmark': 'mark',
  'sleep timer': 'sleepOptions',
  'cancel sleep timer': 'cancelTimer',
  'search settings': 'settingsFind',
  'go to artist': 'currentArtist',
  'go to album': 'currentAlbum',
  'sound bass': 'sound-deep',
  'sound vocal': 'sound-voice',
  'sound flat': 'eq-flat',
  'smart balance': 'replaygainAuto',
  'track gain': 'replaygainTrack',
  'album gain': 'replaygainAlbum',
  'signal path': 'signalPath',
  'audio path': 'signalPath',
  equalizer: 'effects',
  'dark mode': 'darkMode',
  'light mode': 'lightMode',
  'mini on top': 'miniTop',
  'switch quality': 'quality',
  'video crop': 'videoFit',
  'picture in picture': 'pip',
  'playback speed': 'speed',
  'set speed': 'speed',
  'set volume': 'volume',
  'seek to': 'seek',
  'jump to': 'seek',
  'fast forward': 'forward',
  'find in queue': 'find',
  'filter view': 'filter',
  'search local': 'localSearch',
  'playback setup': 'settings-output',
  'open settings': 'settings',
  'keyboard shortcuts': 'settings-shortcuts'
}
const phrase = (value: string) => value.trim().toLowerCase().replace(/\s+/g, ' ')
const argumentAliases = [
  ['open playlist', 'openplaylist'],
  ['open-playlist', 'openplaylist'],
  ['play playlist next', 'insert'],
  ['play playlist', 'playplaylist'],
  ['play-playlist', 'playplaylist'],
  ['enqueue playlist', 'enqueue'],
  ['enqueue-playlist', 'enqueue'],
  ['insert playlist', 'insert'],
  ['insert-playlist', 'insert'],
  ['song-notes-write', 'note'],
  ['playback-add-to-playlist', 'add'],
  ['song note', 'note'],
  ['song notes', 'notes'],
  ['add note', 'note'],
  ['color theme', 'theme'],
  ['color-theme', 'theme'],
  ['lyric style', 'visualizer'],
  ['set volume', 'volume'],
  ['playback speed', 'speed'],
  ['set speed', 'speed'],
  ['seek to', 'seek'],
  ['jump to', 'seek'],
  ['fast forward', 'forward'],
  ['lyric offset', 'offset'],
  ['sleep timer', 'sleep'],
  ['add bookmark', 'mark'],
  ['add to playlist', 'add'],
  ['find in queue', 'queue'],
  ['filter view', 'filter'],
  ['search local', 'local'],
  ['search settings', 'settings'],
  ['settings-find', 'settings'],
  ['local-search', 'local'],
  ['add-to-playlist', 'add'],
  ...Object.entries(searchModes).flatMap(([id, [, , label, keyword]]) => [
    [label.toLowerCase(), keyword],
    [englishCommand(id), keyword],
    [englishCommand(id).replaceAll('-', ' '), keyword]
  ])
].sort(([a], [b]) => b.length - a.length)
// An explicit separator distinguishes a command argument from a keyword.
// Keep the trailing space while editing a parameter or browsing the queue.
export function parseQuery(input: string) {
  let text = input.trimStart().replace(/^[>＞]\s*/, '')
  const lower = text.toLowerCase()
  if (
    (Object.hasOwn(phrases, phrase(text)) && !argumentAliases.some(([key]) => lower === key + ' ')) ||
    argumentAliases.some(([key]) => lower === key)
  )
    return { id: undefined, text: text.trim() }
  const alias = argumentAliases.find(([key]) => lower.startsWith(key + ' '))
  if (alias) text = alias[1] + text.slice(alias[0].length)
  if (/^[:：]/.test(text)) return { id: 'execute' as const, text: text.slice(1).trim().toLowerCase() }
  const match = /^([a-zA-Z\u4e00-\u9fff]+)(?:[\s:：]+|(?=[+-]?[\d０-９]))(.*)$/u.exec(text)
  if (match) {
    const name = match[1].toLowerCase()
    const id =
      (Object.keys(prefixes) as (keyof typeof prefixes)[]).find((key) => prefixes[key].includes(name)) ??
      (Object.keys(searchModes) as (keyof typeof searchModes)[]).find((key) =>
        [searchModes[key][1], searchModes[key][3], key.toLowerCase()].some((alias) => alias === name)
      )
    if (id) return { id, text: match[2].trim() }
  }
  return { id: undefined, text: text.trim() }
}

export function numericArgument(id: NumericParameter, input: string, maxSpeed = 2, volume = 0) {
  if (id === 'sleep' && /^--(on|enable)\s+/i.test(input)) {
    const value = input.replace(/^--(on|enable)\s+/i, '')
    return /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= 1440 ? Number(value) : undefined
  }
  const raw = input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+(?=[a-z秒分×%])/g, '')
  if (id === 'sleep' && /^(off|--off|--disable|取消|关闭)$/.test(raw)) return 0
  if (id === 'seek' && raw.includes(':')) {
    if (!/^\d{1,4}(?::[0-5]\d){1,2}$/.test(raw)) return
    return raw.split(':').reduce((time, part) => time * 60 + Number(part), 0)
  }
  if (id === 'pitch' || id === 'offset') {
    if (!/^[+-]?\d+(?:\.\d{1,2})?$/.test(raw)) return
    const value = Number(raw)
    return (id === 'pitch' ? Number.isInteger(value) && Math.abs(value) <= 12 : Math.abs(value) <= 60)
      ? value
      : undefined
  }
  const units = {
    volume: /%$/,
    speed: /[x×倍]$/,
    sleep: /(?:分钟|min|m)$/,
    seek: /(?:秒|s)$/,
    forward: /(?:秒|s)$/,
    rewind: /(?:秒|s)$/
  }
  const value = raw.replace(units[id], '')
  if (id === 'volume' && /^[+-]\d+$/.test(value) && Math.abs(Number(value)) <= 100)
    return Math.min(100, Math.max(0, volume + Number(value)))
  if (!/^(?:\d+|\d*\.\d{1,2})$/.test(value)) return
  const n = Number(value)
  if (!Number.isFinite(n)) return
  if (id === 'sleep') return Number.isInteger(n) && n <= 1440 ? n : undefined
  if (id === 'volume') return n <= 100 ? n : undefined
  if (id === 'speed') return n >= 0.5 && n <= maxSpeed ? n : undefined
  return n <= 86400 && (id === 'seek' || n > 0) ? n : undefined
}

let phonetic: ((text: string) => string[]) | undefined
const spellings = new Map<string, string[]>()
export async function loadPhonetics() {
  if (phonetic) return
  const { pinyin } = await import('pinyin-pro')
  phonetic = (label: string) => {
    const key = label.replace(/[^\u4e00-\u9fff]+/g, '')
    if (!key) return []
    const cached = spellings.get(key)
    if (cached) return cached
    const parts = pinyin(key, { toneType: 'none', type: 'array' })
    const names = [parts.join(''), parts.map((x) => x[0]).join('')]
    spellings.set(key, names)
    return names
  }
}
export type Searchable = { id: string; zh: string; en: string; aliases?: string }
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().trim()

function fuzzy(name: string, word: string) {
  if (!/^[a-z]{3,}$/.test(word)) return Infinity
  let at = -1
  for (const c of word) {
    at = name.indexOf(c, at + 1)
    if (at < 0) return Infinity
  }
  return 4 + (at - word.length + 1) / Math.max(1, name.length)
}
export function matchCommands<T extends Searchable>(commands: T[], text: string) {
  const query = normalize(text)
  if (!query) return commands
  const words = query.split(/\s+/)
  const exact = Object.hasOwn(phrases, phrase(query)) ? phrases[phrase(query)] : undefined
  return commands
    .map((command) => {
      const { zh, en, id, aliases } = command
      const code = englishCommand(id)
      if (id === exact || code === query) return { command, score: -3 }
      const spoken = code.replaceAll('-', ' ')
      if (spoken === query || normalize(en) === query) return { command, score: -2 }
      const names = [zh, en, id, code, spoken, ...(aliases?.split(' ') ?? [])].map(normalize)
      if (phonetic && /[a-z]/.test(query)) names.push(...phonetic(zh))
      const score = words.reduce(
        (sum, word) =>
          sum +
          Math.min(
            ...names.map((name) =>
              name === word ? 0 : name.startsWith(word) ? 1 : name.includes(word) ? 2 : fuzzy(name, word)
            )
          ),
        0
      )
      return { command, score }
    })
    .filter((hit) => Number.isFinite(hit.score))
    .sort((a, b) => a.score - b.score)
    .map((hit) => hit.command)
}

export { queueMatches } from './commandSyntax'
