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
  QS: '汽水音乐',
  WM: '维基共享'
}

// 即使构建只包含部分来源，持久化的 Java ID 也沿用此顺序。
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
// 仅向渲染进程发送纯数据，网络逻辑留在主进程。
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
// 独立曲库只接受用户明确选择的搜索，聚合搜索与自动匹配仍使用原来的歌曲来源。
export const musicSearchChannels = [
  ...songChannels,
  ...otherChannels.filter((id) => id === 'LZ' || id === 'FA' || id === 'WM')
]
// Java 偏好中保存原始五项表的索引。
export const videoHeights = [240, 480, 720, 1080, 1440]
export const videoLimits = [240, 360, 480, 720, 1080, 1440, 2160]
export const firstParty: string[] = installedSources.filter((id) => sourceManifest(id)?.playable)
// 可用性由所选录音的实际媒体请求决定。
export function canAttemptPlayback(track?: Pick<import('./model').Track, 'source' | 'album'>) {
  return (
    !!track &&
    !(track.source === 'LZ' && track.album === '专辑') &&
    (!track.source || firstParty.includes(track.source))
  )
}
export const lyricSources: string[] = installedSources.filter((id) => sourceManifest(id)?.lyrics)
