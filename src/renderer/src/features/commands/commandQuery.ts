import { searchModes } from './commandSyntax'
const prefixes = {
  pitch: ['音调', 'pitch', '变调'],
  offset: ['歌词偏移', 'offset', '偏移'],
  settingsFind: ['设置', 'settings', '搜索设置'],
  filter: ['筛选', 'filter'],
  localSearch: ['本地', 'local', '本地搜索'],
  addToPlaylist: ['加入歌单', 'add', '加入'],
  mark: ['书签', 'mark', '标记'],
  execute: ['单键执行', 'execute'],
  volume: ['音量', 'volume', 'vol', 'yl'],
  speed: ['速度', '倍速', '播放速度', 'speed', 'rate', 'bs'],
  seek: ['跳转', '进度', '跳转到', '定位', 'seek', 'jd'],
  forward: ['快进', 'forward', 'ff', 'kj'],
  rewind: ['快退', '后退', 'rewind', 'rw', 'kt'],
  sleep: ['定时停止', '定时', 'sleep', 'ds'],
  search: ['搜索', '搜索歌曲', '搜歌', 'search', 'ss'],
  queue: ['队列', '播放队列', 'queue', 'dl']
}
export type Parameter = keyof typeof prefixes | keyof typeof searchModes
export type NumericParameter =
  'volume' | 'speed' | 'pitch' | 'offset' | 'sleep' | 'seek' | 'forward' | 'rewind'

export function parameterName(id: Parameter, en: boolean) {
  if (Object.hasOwn(searchModes, id)) {
    const item = searchModes[id as keyof typeof searchModes]
    return en ? item[3] : item[1]
  }
  const names = prefixes[id as keyof typeof prefixes]
  return en ? names.find((x) => /^[a-z]+$/.test(x))! : names[0]
}

// An explicit separator distinguishes a command argument from a keyword.
// Keep the trailing space while editing a parameter or browsing the queue.
export function parseQuery(input: string) {
  const text = input.trimStart().replace(/^[>＞]\s*/, '')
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
  return commands
    .map((command) => {
      const { zh, en, id, aliases } = command
      const names = [zh, en, id, ...(aliases?.split(' ') ?? [])].map(normalize)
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
