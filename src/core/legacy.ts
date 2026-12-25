import { javaDeskPlacement } from './desktop'
import { entityPlays } from '../shared/playCount'
import { audioLevels } from '../shared/quality'
import { videoHeights } from '../shared/sources'
import { legacyDownload } from '../shared/download'
import { inflateSync } from 'node:zlib'
import { basename, extname, isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'
import { readBehavior } from './behavior'
import { javaPage } from './libraryPage'
import { javaDesigns } from './javaDesigns'
import { javaBackground } from './javaBackground'
import { spectrumId } from './spectrum'
import { legacyEffects } from '../shared/effects'
import { avatarPicture, coverUrl, picture } from '../shared/picture'
import type { Job, Entity } from '../shared/model'
import { entries } from './queue'
import type { Local, List, Prefs } from '../shared/model'
type RecordData = Record<string, unknown>
const array = (a: unknown): unknown[] => (Array.isArray(a) ? a : [])
const obj = (a: unknown): a is RecordData => !!a && typeof a === 'object' && !Array.isArray(a)
const json = JSON.parse as (
  s: string,
  fn: (k: string, v: unknown, context?: { source: string }) => unknown
) => unknown
const parse = (s: string) =>
  json(s, (_, v, c) =>
    typeof v === 'number' && !Number.isSafeInteger(v) && Number.isInteger(v) ? (c?.source ?? String(v)) : v
  )
export const sources = 'NC KG QQ KW MG XM QI ME HK DB DT BI HF GG FS YY FA LZ QS'.split(' ')
function visibleResource(record: RecordData) {
  return (
    sources[Number(record.source)] &&
    typeof record.id !== 'undefined' &&
    record.id !== null &&
    /^[a-zA-Z0-9_-]{1,120}$/.test(String(record.id))
  )
}
export function resourceFavorites(raw: RecordData) {
  const favorites: Entity[] = []
  for (const kind of ['playlist', 'rank', 'album', 'artist', 'radio', 'user'] as const)
    for (const record of array(raw[kind + 'Collection'])) {
      if (!obj(record) || !visibleResource(record)) continue
      const source = sources[Number(record.source)]
      const image = (value: unknown) => (kind === 'user' ? avatarPicture : picture)(coverUrl(source, value))
      favorites.push({
        source,
        kind,
        id: String(record.id),
        name: String(record.name || record.nickname || record.id),
        plays: entityPlays(source, kind, record),
        by: String(record.artist || record.creator || ''),
        image:
          image(record.coverImgUrl) ||
          image(record.coverImgThumbUrl) ||
          image(record.avatarUrl) ||
          image(record.avatarThumbUrl) ||
          image(record.image)
      })
    }

  return favorites
}
export function decode(file: Buffer, packed: boolean) {
  const raw = parse(
    (packed ? inflateSync(file, { maxOutputLength: 32 * 1024 * 1024 }) : file)
      .toString('utf8')
      .replace(/^\uFEFF/, '')
  )
  if (
    !obj(raw) ||
    ![
      'tasks',
      'localPlaylists',
      'collectionPlaylists',
      'playQueue',
      'history',
      'playlistCollection',
      'albumCollection',
      'artistCollection',
      'mvCollection',
      'rankCollection',
      'radioCollection',
      'userCollection'
    ].some((k) => Array.isArray(raw[k]))
  )
    throw Error('没有可恢复的曲库、收藏或下载记录')
  const tracks: Record<string, Local> = {}
  let skipped = 0
  const convert = (items: unknown) =>
    array(items).flatMap((x) => {
      if (typeof x === 'string' && x.trim().startsWith('{'))
        try {
          x = parse(x)
        } catch {
          return (++skipped, [])
        }
      if (
        typeof x === 'string' &&
        isAbsolute(x) &&
        !x.startsWith('\\\\') &&
        /\.(aiff?|m4[av]|mp[34]|wav|flac|ogg|opus|aac|webm|mkv|mov|flv|m3u8)$/i.test(x)
      ) {
        const id = createHash('sha256')
          .update(process.platform === 'win32' ? x.toLowerCase() : x)
          .digest('hex')
        tracks[id] = {
          id,
          path: x,
          video: /\.(mp4|m4v|webm|mkv|mov|flv|m3u8)$/i.test(x),
          title: basename(x, extname(x)),
          artist: '',
          album: '',
          duration: 0,
          format: extname(x).slice(1).toUpperCase()
        }
        return [id]
      }
      if (obj(x) && typeof x.name === 'string' && sources[Number(x.source)]) {
        const source = sources[Number(x.source)]
        const id =
          source +
          '-' +
          createHash('sha256')
            .update(String(x.id || x.hash || JSON.stringify(x)))
            .digest('hex')
        tracks[id] = {
          id,
          remote: x,
          source,
          title: x.name,
          artist: String(x.artist ?? ''),
          album: String(x.albumName ?? ''),
          duration: Number(x.duration) || 0,
          format: source
        }
        return [id]
      }
      skipped++
      return []
    })
  const lists: List[] = []
  for (const kind of ['local', 'collection'] as const) {
    const p = kind + 'Playlist'
    for (const item of array(raw[p + 's'])) {
      if (!obj(item)) continue
      const title = String(item[p + 'Name'] || '导入歌单')
      const id = item[p + 'IsDefault']
        ? kind === 'local'
          ? 'local'
          : 'liked'
        : 'legacy-' +
          createHash('sha256')
            .update(p + title + lists.length)
            .digest('hex')
      lists.push({ kind, title, id, ids: convert(item[p + 'MusicList']) })
    }
  }
  function videoTrack(m: unknown) {
    if (
      !obj(m) ||
      typeof m.name !== 'string' ||
      !sources[Number(m.source)] ||
      (!m.id && !m.bvId && !m.bvid && !m.hash)
    )
      return
    const source = sources[Number(m.source)],
      key = String(m.bvid || m.bvId || m.id || m.hash)
    const id = source + '-MV-' + createHash('sha256').update(key).digest('hex')
    tracks[id] = {
      id,
      remote: { ...m, id: key },
      video: true,
      format: 'MV',
      source,
      title: m.name,
      artist: String(m.artist ?? ''),
      album: 'MV',
      duration: Math.max(0, Number(m.duration) || 0)
    }
    return id
  }
  const mvIds: string[] = []
  for (const m of array(raw.mvCollection)) {
    const id = videoTrack(m)
    if (id) mvIds.push(id)
    else skipped++
  }
  if (mvIds.length) {
    let liked = lists.find((l) => l.id === 'liked')
    if (!liked) {
      liked = { id: 'liked', kind: 'collection', title: '我的收藏', ids: [] }
      lists.push(liked)
    }
    liked.ids.push(...mvIds)
  }
  // Java stores an occurrence index, including records which may fail conversion.
  const selected =
    typeof raw.currSong === 'number' || (typeof raw.currSong === 'string' && /^\d+$/.test(raw.currSong))
      ? Number(raw.currSong)
      : -1
  let current = ''
  const queue = array(raw.playQueue).flatMap((item, index) => {
    const row = entries(convert([item]))
    if (index === selected && row.length) current = row[0].key
    return row
  })
  const history = convert(raw.history)
  const position = Number(raw.playbackPosition)
  const prefs: Partial<Prefs> = {}
  if (typeof raw.volume === 'number') prefs.volume = raw.volume / 100
  if (typeof raw.isMute === 'boolean') prefs.mute = raw.isMute
  if (typeof raw.playMode === 'number') prefs.mode = raw.playMode
  if (typeof raw.speed === 'number') prefs.speed = raw.speed
  if (typeof raw.recursive === 'boolean') prefs.recursive = raw.recursive
  if (typeof raw.lyricListStyle === 'string') prefs.style = raw.lyricListStyle
  if (raw.spectrumStyle !== undefined) prefs.spectrumType = spectrumId(raw.spectrumStyle)
  if (typeof raw.showSpectrum === 'boolean') prefs.spectrum = raw.showSpectrum
  const jobs: Job[] = []
  const favorites: Entity[] = []
  const designs = javaDesigns(raw)
  if (obj(raw.audioEffects)) {
    legacyEffects(raw.audioEffects, prefs)
    const preset = designs.presets.find((p) => p.name === designs.active)
    if (preset && !obj(raw.audioEffects.equalizer)) {
      const { parametric, eq, peaks, centers, widths } = preset.values
      Object.assign(prefs, { parametric, eq, peaks, centers, widths })
    }
  }
  const flags = {
    miniPin: 'miniTop',
    miniHide: 'miniHide',
    miniLyric: 'miniLyric',
    desktopLyricLocked: 'lock',
    desktopLyricOnTop: 'deskTop',
    autoDownloadLyric: 'downloadLyrics',
    spectrumPowerSaving: 'powerSave',
    spectrumPeakHold: 'spectrumPeak',
    resumeAfterVideo: 'resumeVideo'
  }
  for (const [k, dest] of Object.entries(flags))
    if (typeof raw[k] === 'boolean') Reflect.set(prefs, dest, raw[k])
  const numbers = {
    maxConcurrentTaskCount: 'concurrency',
    videoSpeed: 'videoSpeed',
    desktopLyricFontSize: 'deskSize',
    fobTime: 'seekStep',
    maxHistoryCount: 'historyLimit',
    maxSearchHistoryCount: 'searchLimit'
  }
  for (const [k, dest] of Object.entries(numbers))
    if (typeof raw[k] === 'number') Reflect.set(prefs, dest, raw[k])
  if (typeof raw.timeElapsedMode === 'boolean') prefs.remaining = !raw.timeElapsedMode
  if (typeof raw.spectrumOpacity === 'number') prefs.spectrumAlpha = Math.round(100 * raw.spectrumOpacity)
  if (typeof raw.desktopLyricOpacity === 'number') prefs.opacity = Math.round(100 * raw.desktopLyricOpacity)
  if (typeof raw.lyricOffset === 'number') prefs.offset = raw.lyricOffset
  for (const [k, dest] of Object.entries({
    audioPlayQuality: 'playQuality',
    audioDownQuality: 'downloadQuality',
    videoPlayQuality: 'mvQuality',
    videoDownQuality: 'mvDownloadQuality'
  })) {
    const x = raw[k]
    if (typeof x === 'number' && Number.isInteger(x) && x >= 0) {
      const value = k.startsWith('audio') ? audioLevels[x] : videoHeights[x]
      if (value !== undefined) Reflect.set(prefs, dest, value)
    }
  }
  for (const item of array(raw.tasks)) {
    if (!obj(item) || ![0, 1].includes(Number(item.type))) continue
    const video = Number(item.type) === 1
    const music = video ? item.mvInfo : item.musicInfo
    if (!obj(music)) continue
    const record = { ...music, name: music.name || music.mvName || item.name }
    const id = video ? videoTrack(record) : convert([record])[0]
    if (!id || !tracks[id]?.remote) continue
    if (jobs.some((j) => j.id === id)) continue
    jobs.push({
      id,
      trackId: id,
      kind: video ? 'video' : 'music',
      actualSource: tracks[id].source,
      ...legacyDownload(item.dest, item.format, item.lyricFormat, video),
      title: String(item.name || tracks[id].title).slice(0, 500),
      bytes: Math.max(0, Number(item.finished) || 0),
      total: Math.max(0, Number(item.total) || 0),
      state: ['中断', '已完成', '中断', '失败', '中断', '已跳过'][Number(item.status)] || '中断'
    })
  }
  const searches = array(raw.historySearch).filter(
    (v): v is string => typeof v === 'string' && v.length <= 200
  )
  const behavior = readBehavior(raw, prefs)
  const backgrounds = javaBackground(raw)
  if (backgrounds.scenes.home) {
    prefs.blur = backgrounds.scenes.home.blur
    prefs.shade = backgrounds.scenes.home.shade
  }
  const bounds: Partial<Record<'mini' | 'desktop', import('./layout').Rect>> = {}
  for (const key of ['mini', 'desktop'] as const) {
    const prefix = key === 'mini' ? 'mini' : 'desktopLyric',
      x = Number(raw[prefix + 'X']),
      y = Number(raw[prefix + 'Y'])
    if (Number.isInteger(x) && Number.isInteger(y) && Math.abs(x) < 100000 && Math.abs(y) < 100000)
      bounds[key] = {
        x,
        y,
        width:
          key === 'mini'
            ? Math.min(640, Math.max(340, Number(raw.miniWidth) || 460))
            : behavior.desktopWidth,
        height: key === 'mini' ? 88 : 136
      }
  }
  const deskPosition = javaDeskPlacement(raw.desktopLyricView, bounds.desktop)
  if (deskPosition) bounds.desktop = deskPosition
  else delete bounds.desktop
  favorites.push(...resourceFavorites(raw))
  const other = Object.fromEntries(
    Object.entries(raw).filter(
      ([k, v]) => /^(playlist|album|artist|radio|mv|rank|user)Collection$/.test(k) && Array.isArray(v)
    )
  )
  return {
    ...behavior,
    navigation: javaPage(raw,lists),
    catalogs: array(raw.catalogs),
    designs,
    backgrounds,
    tracks,
    jobs,
    bounds,
    searches,
    favorites,
    favoriteMeta: raw.lightMusicFavoriteMeta,
    lists,
    queue,
    current,
    history,
    time: current && Number.isFinite(position) ? Math.max(0, position) : 0,
    prefs,
    skipped,
    other
  }
}
export function backup(
  lists: List[],
  tracks: Record<string, Local>,
  extra: RecordData = {},
  favorites?: Entity[],
  prefs?: Prefs,
  favoriteMeta?: import('./favorites').FavoriteMeta
) {
  const out: RecordData = { ...extra }
  if (favoriteMeta && Object.keys(favoriteMeta).length) out.lightMusicFavoriteMeta = favoriteMeta
  if (prefs) {
    out.audioPlayQuality = audioLevels.indexOf(prefs.playQuality)
    out.audioDownQuality = audioLevels.indexOf(prefs.downloadQuality)
    const closest = (value: number) => videoHeights.findLastIndex(height => height <= value)
    out.videoPlayQuality = closest(prefs.mvQuality)
    out.videoDownQuality = closest(prefs.mvDownloadQuality)
    out.playbackPreferences = {
      ...(obj(extra.playbackPreferences) ? extra.playbackPreferences : {}),
      transition: prefs.transition === 'automix' ? 'CROSSFADE' : prefs.transition.toUpperCase(),
      fadeSeconds: prefs.crossfadeSeconds,
      preload: prefs.preload,
      smoothPause: prefs.smoothPause,
      fadeStop: prefs.fadeStop,
      rememberPosition: prefs.savePosition,
      autoResume: prefs.autoResume,
      keepEffects: prefs.keepEffects
    }
    out.behavior = {
      ...(obj(extra.behavior) ? extra.behavior : {}),
      pageSize: prefs.pageSize,
      comments: prefs.commentPageSize
    }
    out.mediaNetwork = {
      ...(obj(extra.mediaNetwork) ? extra.mediaNetwork : {}),
      retries: prefs.connectionRetries,
      timeout: prefs.mediaTimeout,
      bufferMiB: prefs.bufferMiB,
      bufferSeconds: prefs.bufferSeconds,
      diskCache: prefs.diskCache,
      preferLossless: prefs.preferLossless
    }
  }
  if (favorites) {
    for (const kind of ['playlist', 'rank', 'album', 'artist', 'radio', 'user']) {
      const key = kind + 'Collection'
      const records = array(extra[key]).filter(obj)
      const visible = favorites
        .filter((f) => f.kind === kind)
        .map((f) => {
          const source = sources.indexOf(f.source || 'NC')
          const old = records.find((v) => Number(v.source) === source && String(v.id) === f.id)
          const image = (f.kind === 'user' ? avatarPicture : picture)(coverUrl(f.source, f.image))
          if (old) return image ? { ...old, coverImgUrl: image } : old
          return {
            source,
            id: f.id,
            name: f.name,
            artist: f.by,
            creator: f.by,
            coverImgUrl: image,
            playCount: f.plays
          }
        })
      out[key] = [...visible, ...records.filter((r) => !visibleResource(r))]
    }
    out.mvCollection =
      lists
        .find((l) => l.id === 'liked')
        ?.ids.flatMap((id) =>
          tracks[id]?.remote && tracks[id]?.video
            ? [
                tracks[id].source === 'BI'
                  ? { ...tracks[id].remote, bvid: tracks[id].remote?.id }
                  : tracks[id].remote
              ]
            : []
        ) || []
  }
  for (const kind of ['local', 'collection']) {
    const p = kind + 'Playlist'
    out[p + 's'] = lists
      .filter((l) => l.kind === kind)
      .map((l) => ({
        [p + 'Name']: l.title,
        [p + 'IsDefault']: ['local', 'liked'].includes(l.id),
        [p + 'MusicList']: l.ids
          .filter((id) => !favorites || l.id !== 'liked' || !tracks[id]?.remote || !tracks[id]?.video)
          .map((id) => tracks[id]?.path || tracks[id]?.remote)
          .filter(Boolean)
      }))
  }
  return JSON.stringify(out, null, 2)
}
