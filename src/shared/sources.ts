export const channels = {
  NC: '网易云',
  KG: '酷狗',
  QQ: 'QQ 音乐',
  KW: '酷我',
  MG: '咪咕',
  XM: '喜马拉雅',
  QI: '千千音乐',
  ME: '猫耳',
  HK: '好看视频',
  DB: '豆瓣',
  DT: '堆糖',
  BI: '哔哩哔哩',
  HF: 'HiFiTi',
  GG: '咕咕音乐',
  FS: '5sing',
  YY: '音悦台',
  FA: '发姐',
  LZ: '李志',
  QS: '汽水音乐'
}

// Persisted Java IDs use this order even in builds with a subset of providers.
export type SourceId = keyof typeof channels
export type SourceManifest = {
  group: 'song' | 'program' | 'other'
  playable: boolean
  lyrics: boolean
  video: boolean
  order: number
  browse: readonly import('./catalogue').BrowseKind[]
  hotChart?: string
}
const stableIds = Object.keys(channels) as SourceId[]
export const sourceIndex = (id: string) => stableIds.indexOf(id as SourceId)
// Only plain data may enter the renderer. Network code remains in the main process.
const manifests = import.meta.glob<SourceManifest>('../services/sources/*/manifest.ts', {
  eager: true,
  import: 'default'
})
export function sourceManifest(source?: string) {
  return source && Object.hasOwn(channels, source)
    ? manifests['../services/sources/' + source.toLowerCase() + '/manifest.ts']
    : undefined
}
export const installedSources = stableIds.filter((id) => sourceManifest(id))
const group = (name: SourceManifest['group']) =>
  installedSources.filter((id) => sourceManifest(id)?.group === name)
export const songChannels = group('song')
export const programOnly = group('program')
export const otherChannels = group('other')
// The Java preferences store an index in this original five-entry table.
export const videoHeights = [240, 480, 720, 1080, 1440]
export const videoLimits = [240, 360, 480, 720, 1080, 1440, 2160]
export const firstParty: string[] = installedSources.filter((id) => sourceManifest(id)?.playable)
// Availability is determined by the media request for the selected recording.
export function canAttemptPlayback(track?: Pick<import('./model').Track, 'source' | 'album'>) {
  return (
    !!track &&
    !(track.source === 'LZ' && track.album === '专辑') &&
    (!track.source || firstParty.includes(track.source))
  )
}
export const lyricSources: string[] = installedSources.filter((id) => sourceManifest(id)?.lyrics)
