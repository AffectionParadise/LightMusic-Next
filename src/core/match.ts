import { Converter } from 'opencc-js'
import type { Track } from '../shared/model'

// Each row has a marker for a version label and optional aliases valid only as the entire label.
const versions = [
  ['RADIO_EDIT', 'radio edit', ''],
  ['EXTENDED', 'extended[ -]+mix', 'extended'],
  ['SHORT', 'short version', ''],
  ['SLOWED_REVERB', 'slowed[ &+\\-]+(?:and\\s+)?reverb', ''],
  ['SPED_UP', 'sped[ -]+up|speed[ -]+up|加速', ''],
  ['SLOWED', 'slowed|慢速', ''],
  ['NIGHTCORE', 'nightcore|ナイトコア', ''],
  ['SPEED_CHANGED', '变速|變速', ''],
  [
    'LIVE',
    'live|concert|现场|現場|演唱会|演唱會|ライブ|라이브',
    'tour|festival|stage|session|巡演|音乐会|音樂會|공연'
  ],
  [
    'INSTRUMENTAL',
    'instrumental|inst|karaoke|backing[ -]+track|minus[ -]+one|minus[ -]+vocal|no[ -]+vocal|off[ -]?vocal|vocal[ -]+removed|[纯純]?伴奏|卡拉\\s*ok|无人声|無人聲|去人声|去人聲|オフボーカル|インスト|반주|노래방',
    '伴唱|纯音乐|純音樂|消音'
  ],
  ['COVER', 'cover(?:ed)?|翻唱|カバー|커버', 'tribute|rendition|remake|致敬|改编|改編'],
  [
    'REMIX',
    'remix(?:ed)?|混音|重混|リミックス|리믹스',
    'mix|(?:club|dance|house|edm|dj|dub|trap)(?:[ -]+mix)?|电音|電音'
  ],
  ['REMASTER', 'remaster(?:ed)?|重[制製]|リマスター', ''],
  ['RERECORDING', 're[- ]?record(?:ed|ing)|重新[录錄][制製]?|重[录錄]|再録', ''],
  ['ACOUSTIC', 'acoustic|unplugged|不插[电電]|アコースティック|어쿠스틱', 'stripped|原声|原聲'],
  ['DEMO', 'demo|小样|小樣|デモ|데모', '试听|試聽'],
  ['PIANO', '', 'piano|钢琴|鋼琴|ピアノ|피아노'],
  ['GUITAR', '', 'guitar|吉他|ギター|기타'],
  ['ORCHESTRAL', '', 'orchestra|symphony|管弦乐|管弦樂'],
  ['VIOLIN', '', 'violin|小提琴']
] as const
const markers = versions
  .map(([, m]) => m)
  .filter(Boolean)
  .join('|')
const aliases = versions
  .map(([, , a]) => a)
  .filter(Boolean)
  .join('|')
const ending = '(?:\\s+(?:version|ver\\.?)|\\s*版本?)'
const suffix = new RegExp(
  '\\s+((?:\\d{4}\\s+)?(?:(?:' +
    markers +
    '|(?:club|dance|house|edm|dj|dub|trap)[ -]+mix)' +
    ending +
    '?|(?:' +
    aliases +
    ')' +
    ending +
    '))$' +
    '|(?=[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Hangul}])((?:' +
    markers +
    '|' +
    aliases +
    ')\\s*版本?|[纯純]伴奏)$',
  'u'
)
const rules = versions.map(([id, marker, alias]) => ({
  id,
  marker: marker ? new RegExp('(?<![a-z0-9])(?:' + marker + ')(?![a-z0-9])', 'g') : undefined,
  alias: alias ? new RegExp('^(?:' + alias + ')$') : undefined
}))
const normalize = (s: string) => s.slice(0, 1024).normalize('NFKC').toLowerCase().trim()
// Imported and older local entries can lack an album. Missing metadata
// must not abort title/artist matching or count as an album match.
const key = (s: string) => typeof s === 'string' ? normalize(s).replace(/[\p{Z}\p{P}\p{S}\s]+/gu, '') : ''
const subset = (a: Set<string>, b: Set<string>) => [...a].every((v) => b.has(v))
const same = (a: Set<string>, b: Set<string>) => a.size === b.size && subset(a, b)
export function splitArtists(s: string) {
  return normalize(s).split(/[、,;]|\s+[/&+]\s+|\s+(?:feat\.?|ft\.?)\s+/).map((name) => name.trim())
}
export const knownArtist = (x: string) =>
  !!x && !/^(?:null|unknown|unknownartist|variousartists|未知歌手|未知艺[术術]家|未知藝術家|群星)$/.test(key(x))
const artists = (s: string) => new Set(splitArtists(s).map(key).filter(knownArtist))
let simplify: ReturnType<typeof Converter> | undefined
export function simplifyChinese(text: string) {
  simplify ??= Converter({ from: 'tw', to: 'cn' })
  return simplify(text)
}
function simplified(names: Set<string>) {
  return new Set([...names].map(simplifyChinese))
}
const bracket = /\([^()]+\)|\[[^\[\]]+\]|【[^【】]+】/g
const subtitle = /(?:\([^()]+\)\s*|\[[^\[\]]+\]\s*|【[^【】]+】\s*)+$/
const kana = /[\p{Script=Hiragana}\p{Script=Katakana}]/u
const han = /^\p{Script=Han}{2,}$/u
function title(raw: string) {
  const labels = new Map<string, string>(),
    credits = new Set<string>()
  function addVersion(label: string) {
    const types: string[] = []
    let detail = label
    for (const { id, marker } of rules) {
      if (!marker) continue
      const rest = detail.replace(marker, ' ')
      if (rest !== detail) {
        types.push(id)
        detail = rest
      }
    }
    detail = detail
      .replace(/\b(?:version|ver\.?|at|in|from)\b|版本?/g, ' ')
      .replace(/^[\s.,、/&+–—-]+|[\s.,、/&+–—-]+$/g, '')
    for (const { id, alias } of rules)
      if (alias?.test(detail)) {
        types.push(id)
        detail = id === 'REMIX' ? detail.replace(/(?:^|[\s-]+)mix$/, '') : ''
        break
      }
    const qualifier = key(detail)
    for (const id of types) if (qualifier || !labels.has(id)) labels.set(id, qualifier)
    return !!types.length
  }
  let base = normalize(raw)
    .replace(bracket, (b) => {
      const value = b.slice(1, -1).trim()
      const credit = value.match(/^from\s+("[^"]+"|“[^”]+”|'[^']+'|‘[^’]+’)$/)
      if (credit) {
        credits.add(key(credit[1]))
        return ' '
      }
      return addVersion(value) ? ' ' : b
    })
    .trim()
  const sep = [...base.matchAll(/\s+[-–—]\s*|\s*[-–—:]\s+|:/g)].at(-1)
  if (sep?.index && addVersion(base.slice(sep.index + sep[0].length))) base = base.slice(0, sep.index)
  else {
    const bare = suffix.exec(base)
    if (bare?.index && addVersion(bare[1] || bare[2])) base = base.slice(0, bare.index)
  }
  base = base.trim()
  const name = key(base),
    sub = subtitle.exec(base)
  let primary = base,
    alternate = '',
    main = name,
    japanese = '',
    other = ''
  if (sub && !/[\p{Nd}]|\b(?:ver|version|mix|edit|part|pt)\b|版本?|[上中下]篇/u.test(sub[0])) {
    primary = base.slice(0, sub.index).trim()
    main = key(primary)
    if (sub[0].match(bracket)?.length === 1) {
      alternate = sub[0].trim().slice(1, -1).trim()
      other = key(alternate)
      if (kana.test(primary) && han.test(other)) japanese = primary
      else if (kana.test(alternate) && han.test(main)) japanese = alternate
    }
  }
  return {
    name,
    base,
    primary,
    alternate,
    labels,
    credits,
    main,
    japanese,
    other,
    search: japanese || (credits.size && name ? base : '')
  }
}
export { title as recordingTitle }
function similarity(a: string, b: string) {
  const digits = (s: string) => s.match(/\p{Nd}+/gu)?.join(' ')
  if (digits(a) !== digits(b)) return 0
  const left = [...a],
    right = [...b],
    length = Math.max(left.length, right.length)
  if (Math.min(left.length, right.length) < 0.85 * length) return 0
  const row = Array.from({ length: right.length + 1 }, (_, i) => i)
  for (let i = 1; i <= left.length; i++) {
    let previous = row[0],
      best = i
    row[0] = i
    for (let j = 1; j <= right.length; j++) {
      const old = row[j]
      row[j] = Math.min(old + 1, row[j - 1] + 1, previous + Number(left[i - 1] !== right[j - 1]))
      previous = old
      best = Math.min(best, row[j])
    }
    if (best > length * 0.15) return 0
  }
  return 1 - row[right.length] / length
}
// A single can carry a lyric subtitle on one service and only the release
// name on another. Require the full alternate title in BOTH album fields.
// Never strip a version, soundtrack, part number, or arbitrary parenthesis.
function releaseAlias(a: ReturnType<typeof title>, b: ReturnType<typeof title>, album: string) {
  if (!album || a.labels.size || b.labels.size || a.credits.size || b.credits.size) return false
  return !!(
    (b.other && a.name === b.main && b.name === album) ||
    (a.other && b.name === a.main && a.name === album)
  )
}
export function alternateKeywords(ref: Track) {
  const parsed = title(ref.title)
  const alt = parsed.search || (parsed.other && parsed.name === key(ref.album) ? parsed.main : '')
  return alt
    ? [alt.replace(/[~〜～∼\s]+/g, ' ').trim(), ref.artist.replaceAll('、', ' ')].join(' ').trim()
    : ''
}
// Only verify an ambiguous catalogue flag automatically for an exact recording.
// Allow for providers rounding the same duration to different whole seconds.
type Recording = Pick<Track, 'title' | 'artist' | 'album' | 'duration'>
export function sameRecordingCredits(ref: Recording, candidate: Recording) {
  const names = artists(ref.artist)
  return !!(
    key(ref.title) &&
    (key(ref.title) === key(candidate.title) ||
      releaseAlias(title(ref.title), title(candidate.title), key(ref.album))) &&
    names.size &&
    same(names, artists(candidate.artist)) &&
    key(ref.album) &&
    key(ref.album) === key(candidate.album)
  )
}
export function sameRecording(ref: Recording, candidate: Recording) {
  return (
    sameRecordingCredits(ref, candidate) &&
    ref.duration > 0 &&
    candidate.duration > 0 &&
    Math.abs(ref.duration - candidate.duration) <= 1
  )
}
// Automatic switching requires evidence for both performer and duration or an exact album match.
export function rankSources<T extends Track>(
  ref: Track,
  candidates: T[],
  options: { pending?: boolean; manual?: boolean } = {}
) {
  const a = title(ref.title),
    names = artists(ref.artist),
    album = key(ref.album)
  if (!a.name || (!names.size && !options.manual)) return []
  function score(t: T) {
    if (t.video || t.source === ref.source) return -1
    const b = title(t.title)
    if (!b.name || a.labels.size !== b.labels.size) return -1
    for (const [type, detail] of a.labels) {
      if (!b.labels.has(type) || (detail && b.labels.get(type) && detail !== b.labels.get(type))) return -1
    }
    const credits = same(a.credits, b.credits)
    if (!credits && a.credits.size && b.credits.size) return -1
    const sameAlbum = !!album && album === key(t.album)
    const exactTitle = credits && (a.name === b.name ||
      (sameAlbum && ref.duration > 0 && t.duration > 0 && Math.abs(t.duration - ref.duration) <= 1 &&
        releaseAlias(a, b, album)))
    const members = artists(t.artist),
      missing = !names.size || !members.size
    const exactArtists = !missing && same(names, members)
    const bilingual =
      a.japanese && b.japanese
        ? key(a.japanese) === key(b.japanese)
        : a.japanese
          ? b.name === a.main || b.name === a.other
          : !!b.japanese && (a.name === b.main || a.name === b.other)
    const compatible =
      a.name === b.name || bilingual || (sameAlbum && (a.name === b.main || b.name === a.main))
    const converted =
      !missing && !exactArtists && compatible && same(simplified(names), simplified(members))
    if (!exactArtists && !converted) {
      if (!exactTitle) return -1
      if (missing ? !(sameAlbum && options.manual) : !subset(names, members) && !subset(members, names))
        return -1
    }
    const subtitleMatch = !exactTitle && (exactArtists || converted) && compatible
    const ratio = exactTitle || subtitleMatch ? 1 : similarity(a.name, b.name)
    if (ratio < 0.85) return -1
    const known = ref.duration > 0 && t.duration > 0
    const diff = known ? Math.abs(t.duration - ref.duration) : Infinity
    const pending = options.pending && ref.duration > 0 && !t.duration
    if (known && diff > 3) return -1
    if ((!exactTitle || !exactArtists) && diff > 2 && !pending) return -1
    if (!known && !options.manual && !pending && !sameAlbum) return -1
    return (
      (exactTitle ? 4 : subtitleMatch ? 3.25 : 2 + ratio) +
      (exactArtists ? 2 : converted ? 1.5 : missing ? 0 : 1) +
      (known ? 0.5 * (1 - diff / 3) : 0) +
      (sameAlbum ? (exactTitle && exactArtists && diff <= 1 ? 0.25 : 0.1) : 0)
    )
  }
  return candidates
    .map((t) => ({ t, score: score(t) }))
    .filter((x) => x.score >= 0)
    .sort((x, y) => y.score - x.score)
}
export function matchSources<T extends Track>(
  ref: Track,
  candidates: T[],
  options: { pending?: boolean; manual?: boolean } = {}
) {
  return rankSources(ref, candidates, options).map(({ t }) => t)
}
