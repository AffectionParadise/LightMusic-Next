import { validArtistId } from './artist'
import { supports } from './catalogue'
import { artistNames, displayText } from './displayText'
import type { Job, Track } from './model'
import { programOnly, sourceIndex } from './sources'

export type CreditTrack = Pick<Track,
  'title' | 'artist' | 'album' | 'credits' | 'artists' | 'source' | 'programId' |
  'video' | 'commentId' | 'resourceId' | 'releaseId'>
type Credit = NonNullable<Track['credits']>[number]
export type CreditTarget = { source: string; kind: string; term: string; name: string }
export type VisitCredit = (target: CreditTarget) => void

function role(t: CreditTrack): 'artist' | 'host' | 'author' {
  if (t.programId || programOnly.some(key => key === t.source)) return 'host'
  if (['BI', 'FS', 'HK'].includes(t.source || '') ||
      (t.source === 'NC' && t.video && /^(clip|mlog)_/.test(t.commentId || ''))) return 'author'
  return 'artist'
}

function splitNames(name: string, source?: string) {
  if (source === 'KW') return name.split(/\s*[&＆、]\s*|\s+\/\s+/).filter(Boolean).slice(0, 30)
  return artistNames(name)
}

// 仅映射远端展示字段，保留来源原数据、文件标签、收听事件和下载记录。
export function catalogueLabels<T extends CreditTrack>(t: T): T {
  if (!t.source || sourceIndex(t.source) < 0) return t
  const raw = displayText(t.artist)
  const performer = role(t) === 'artist'
  let credits = t.credits?.flatMap(({ name, id }): Credit[] => {
    const label = displayText(name)
    if (!label) return []
    // 酷我旧记录可能将完整署名关联至主唱 ID，咪咕的组合 ID 则不能标识其中任一表演者。
    if (performer && (t.source === 'KW' || (t.source === 'MG' && label.includes('、'))))
      return splitNames(label, t.source).map((part, i, all) => ({
        name: part, id: all.length === 1 || (t.source === 'KW' && !i) ? id : undefined
      }))
    return [{ name: label, id }]
  }).slice(0, 30)
  const names = performer ? splitNames(raw, t.source) : [raw]
  // 来源可能只给部分署名提供 ID，保留所有名称，禁止按位置推断缺失 ID。
  if (credits?.length && names.length > credits.length &&
      credits.every(c => names.includes(c.name))) {
    credits = matchNames(names, credits)
  }
  const artist = credits?.length ? credits.map(c => c.name).join(' / ') : names.join(' / ')
  return { ...t, title: displayText(t.title), artist, album: displayText(t.album), ...(credits && { credits }) }
}

function matchNames(names: string[], credits: Credit[]) {
  return names.map(name => {
    const matches = credits.filter(c => c.name === name)
    return matches.length === 1 && names.indexOf(name) === names.lastIndexOf(name) ? matches[0] : { name }
  })
}

// 曲库编辑甚至移除后，历史和下载快照仍可能存在。逐一匹配姓名，禁止按索引或跨来源借用 ID。
export function savedCredits(row: CreditTrack & { id: string }, current?: Track): CreditTrack {
  const same = current?.id === row.id && (current.source || '') === (row.source || '')
  const saved = catalogueLabels({
    title: row.title, artist: row.artist, album: row.album, source: row.source, video: row.video,
    programId: same ? current.programId : undefined,
    commentId: same ? current.commentId : undefined
  })
  if (!same) return saved
  const album = saved.album && saved.album === current.album
  const exact = saved.artist === current.artist
  const credits = exact ? current.credits : current.credits?.length
    ? matchNames(creditNames(saved).map(c => c.name), current.credits)
    : undefined
  return {
    ...saved, credits, artists: exact ? current.artists : undefined,
    releaseId: album ? current.releaseId : undefined,
    resourceId: album && saved.title === current.title ? current.resourceId : undefined
  }
}

export function downloadCredits(job: Job, track?: Track) {
  return savedCredits({
    id: job.trackId || job.id, source: job.originalSource || track?.source || job.actualSource,
    title: job.title, artist: job.artist || track?.artist || '', album: job.album || track?.album || '',
    video: job.kind === 'video' || track?.video
  }, track)
}

export function creditNames(t: CreditTrack): Credit[] {
  if (t.credits?.length) return t.credits
  if (t.artists?.length) return t.artists.slice(0, 30).map(name => ({ name }))
  const names = role(t) !== 'artist' ? [t.artist] : t.source
    ? splitNames(t.artist, t.source) : t.artist.split(/\s+\/\s+|、/)
  return names.filter(Boolean).slice(0, 30).map(name => ({ name }))
}

export function creditLinks(t: CreditTrack) {
  const site = t.source || 'ALL'
  const person = role(t)
  function link(type: 'artist' | 'album' | 'user' | 'radio', name: string, id?: string) {
    const valid = id && id !== '0' && (type !== 'artist' || validArtistId(site, id) ||
      (site === 'YY' && /^[1-9]\d{0,23}$/.test(id)))
    const direct = !!valid && site !== 'ALL' && supports(site, type + 'Id')
    const target = {
      source: direct || supports(site, type) ? site : 'ALL',
      kind: direct ? type + 'Id' : type,
      term: direct ? id! : name.slice(0, 180),
      name
    }
    return { type, id: direct ? id : undefined, name, target }
  }
  const artists = creditNames(t).map(({ name, id }) =>
    link(person === 'artist' ? 'artist' : 'user', name, id))
  const albumOnly = t.album === '专辑' && ['LZ', 'DB', 'DT'].includes(site)
  const album = !t.album || (t.video && t.album === 'MV') ? undefined
    : albumOnly ? link('album', t.title, t.resourceId)
    : link(person === 'host' ? 'radio' : 'album', t.album, t.releaseId)
  return { artists, album, person }
}

// 迷你播放器和音乐岛只发送槽位，禁止发送网址或目录请求。
export function creditAt(t: CreditTrack, slot: number) {
  if (!Number.isSafeInteger(slot) || slot < -1 || slot >= 30) return
  const { artists, album } = creditLinks(t)
  const item = slot === -1 ? album : artists[slot]
  if (item?.name && !['—', '-'].includes(item.name)) return item.target
}

// 辅助窗口只需显示名称及点击能否搜索，无需来源 ID。
export function creditLabels(t: CreditTrack) {
  const { artists, person } = creditLinks(t)
  return artists.slice(0, 30).map(({ name, id }) => ({ name, direct: !!id, person }))
}

export function creditHint(person: 'artist' | 'host' | 'author' | 'album' | 'radio', name: string, direct: boolean, en: boolean) {
  const labels = en
    ? { artist: 'Artist', album: 'Album', author: 'Author', host: 'Host', radio: 'Radio' }
    : { artist: '歌手', album: '专辑', author: '作者', host: '主播', radio: '电台' }
  return (en ? (direct ? '' : 'Find ') : direct ? '查看' : '搜索') + labels[person] + ' · ' + name
}
