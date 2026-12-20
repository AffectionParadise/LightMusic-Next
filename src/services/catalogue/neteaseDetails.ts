import type { Local } from '../../shared/model'
import type { NetEaseInfo } from '../../shared/netease'
import { ncEapi, ncWeapi } from '../integrations/neteaseApi'
import { ncRead, optional } from '../integrations/neteaseRead'
import { clean, field, obj, rowsOf } from '../media/remote'
import { sourceAdapter } from '../sources/registry'
import { resultCount } from './catalogue'

const numeric = (value: unknown) => /^[1-9]\d{0,22}$/.test(String(value))
const words = (value: unknown) => (typeof value === 'string' ? clean(value) : '')
const unique = (values: string[]) => [...new Set(values.filter(Boolean))].slice(0, 32)

function decode(rows: unknown) {
  const adapter = sourceAdapter('NC')
  if (!adapter?.decode) throw Error('source')
  return adapter.decode({ result: { songs: rows } })
}

export async function matchNetEase(
  ref: { title: string; artist: string; album: string; duration: number },
  persistId: string,
  signal: AbortSignal
) {
  if (!/^[a-f0-9]{32}$/.test(persistId)) throw Error('digest')
  const { title, artist, duration } = ref
  const album = /[\\/:\r\n]/.test(ref.album) ? '' : ref.album.slice(0, 160)
  const query = JSON.stringify([{ title, artist, duration, album, persistId }])
  const r = await ncRead('search/match/new?songs=' + encodeURIComponent(query), signal)
  const songs = decode(
    rowsOf(obj(r.result).songs)
      .filter((t) => numeric(t.id))
      .slice(0, 10)
  )
  await sourceAdapter('NC')?.enrich?.(songs, signal)
  signal.throwIfAborted()
  return songs
}

function wiki(info: NetEaseInfo, data: unknown) {
  const block = rowsOf(obj(data).blocks).find((b) => b.code === 'SONG_PLAY_ABOUT_SONG_BASIC')
  const tags: string[] = []
  for (const part of rowsOf(block?.creatives)) {
    const kind = part.creativeType
    const text = words(rowsOf(obj(part.uiElement).textLinks)[0]?.text)
    if (kind === 'language' && text) info.language = text
    if (kind === 'bpm' && Number(text) > 0 && Number(text) < 1000) info.bpm = Number(text)
    const labels = rowsOf(part.resources)
      .slice(0, 32)
      .map((t) => words(field(t, 'uiElement', 'mainTitle', 'title')))
    if (kind === 'songAward') info.awards = unique(labels)
    if (kind === 'songTag' || kind === 'songBizTag' || kind === 'entertainment') tags.push(...labels)
  }
  if (tags.length) info.tags = unique(tags)
}

async function songIntro(t: Local, id: string, signal: AbortSignal) {
  const r = await ncEapi(
    '/api/link/page/parent/relation/construct/info',
    {
      extJson: JSON.stringify({ states: { playingResource: { current: id, scene: 'songWiki' } } }),
      positionCode: 'songWikiMainPosition'
    },
    signal
  )
  if (r.code !== 200) throw Error('schema')
  const wiki = rowsOf(obj(r.data).blocks).find((b) => b.positionCode === 'songDetailNewSongWiki')
  const data = obj(wiki?.rnData)
  if (
    words(data.songName) !== t.title ||
    (t.remote?.releaseId && String(data.albumId) !== String(t.remote.releaseId))
  )
    return
  const block = rowsOf(data.blocks).find((b) => b.blockCode === 'wikiSubBlockSongInfoVo')
  return words(obj(block?.blockInfo).desc)
}

async function alternate(id: string, signal: AbortSignal) {
  const reply = await ncEapi('/api/song/copyright/rcmd', { songid: id }, signal)
  if (reply.code !== 200) throw Error('schema')
  const data = obj(reply.data),
    other = obj(data.rcmd)
  if (
    String(obj(data.originSong).id) !== id ||
    !numeric(other.id) ||
    String(other.id) === id ||
    !words(other.name)
  )
    return
  return decode([other])[0]
}

async function videoDetails(t: Local, id: string, signal: AbortSignal): Promise<NetEaseInfo> {
  const type = Number(t.remote?.videoType ?? t.remote?.type)
  const mlog = t.remote?.mlogId || (type === 2 ? id : undefined)
  if (mlog) {
    if (!/^[\w-]{1,120}$/.test(String(mlog))) throw Error('id')
    id = String((await ncWeapi('mlog/video/convert/id', { mlogId: String(mlog) }, signal)).data || '')
  }
  if (!/^[\w-]{1,120}$/.test(id)) throw Error('id')
  const clip = !!mlog || type === 1 || !numeric(id)
  const thread = (clip ? 'R_VI_62_' : 'R_MV_5_') + id
  const [meta, counts] = await Promise.all([
    optional(signal, async (task) => {
      const result = clip
        ? await ncWeapi('cloudvideo/v1/video/detail', { id }, task)
        : await ncRead('v1/mv/detail?id=' + id, task)
      const video = obj(result.data)
      if (String(clip ? video.vid : video.id) !== id) throw Error('mismatch')
      return video
    }),
    optional(signal, (task) =>
      ncRead('comment/commentthread/info?threadid=' + thread + '&composeliked=true', task)
    )
  ])
  return {
    intro: words(meta?.desc || meta?.description || meta?.briefDesc),
    tags: unique(rowsOf(meta?.videoGroup).map((t) => words(t.name))),
    likes: resultCount(counts?.likedCount),
    shares: resultCount(counts?.shareCount),
    comments: resultCount(counts?.commentCount),
    partial: !meta || !counts
  }
}

export async function neteaseDetails(
  t: Local,
  signal: AbortSignal
): Promise<{ info: NetEaseInfo; other?: Local }> {
  if (t.source !== 'NC' || !t.remote || !sourceAdapter('NC')) throw Error('source')
  const id = String(t.remote.id || '')
  if (t.video) return { info: await videoDetails(t, id, signal) }
  if (!numeric(id)) throw Error('id')
  if (t.remote.programId != null) {
    const key = String(t.remote.programId)
    if (!numeric(key)) throw Error('id')
    const program = obj((await ncRead('dj/program/detail?id=' + key, signal)).program)
    if (String(program.id) !== key || String(obj(program.mainSong).id ?? program.mainSongId) !== id)
      throw Error('mismatch')
    return {
      info: {
        listeners: resultCount(program.listenerCount) ?? resultCount(t.remote.listenerCount),
        intro: words(program.description)
      }
    }
  }
  const read = (path: string) =>
    optional(signal, async (task) => {
      const data = obj((await ncRead(path + '?songId=' + id, task)).data)
      if (data.songId != null && String(data.songId) !== id) throw Error('mismatch')
      return data
    })
  const [people, about, music, red, other, intro] = await Promise.all([
    read('song/creators'),
    read('song/play/about/block/page'),
    read('song/music/detail/get'),
    read('song/red/count'),
    optional(signal, (task) => alternate(id, task)),
    optional(signal, (task) => songIntro(t, id, task))
  ])
  const info: NetEaseInfo = {
    creators: rowsOf(people?.songCreatorsRoleVos)
      .slice(0, 40)
      .map((role) => ({
        role: words(role.roleName),
        names: unique(rowsOf(role.creatorMetaVOS).map((m) => words(m.artistName)))
      }))
      .filter((group) => group.role && group.names.length),
    intro,
    hearts: resultCount(red?.count),
    partial: !people || !about || !music || !red
  }
  wiki(info, about)
  if (music && String(music.songId) === id) {
    info.levels = ['l', 'm', 'h', 'sq', 'hr', 'jm', 'db', 'je', 'sk', 'vi'].flatMap((key) => {
      const level = obj(music[key])
      const rate = resultCount(level.sr),
        bitrate = resultCount(level.br),
        bytes = resultCount(level.size)
      return rate || bitrate || bytes ? [{ name: key.toUpperCase(), rate, bitrate, bytes }] : []
    })
  }
  if (other)
    info.version = { id: other.id, title: other.title, artist: other.artist, duration: other.duration }
  return { info, other }
}
