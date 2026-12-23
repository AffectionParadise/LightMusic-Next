export const cacheScopes = ['pcm', 'streams', 'images', 'web', 'queries', 'analysis', 'all'] as const
export type CacheScope = (typeof cacheScopes)[number]
export const mediaKinds = ['pcm', 'streams', 'images', 'other'] as const
export type MediaKind = (typeof mediaKinds)[number]
export type CacheStat = { bytes: number; count: number; available: number; removable: number }
export type MediaReport = Record<MediaKind, CacheStat> & { skipped: number }
export type LibraryCopy = { bytes: number; modified: number }
export type SourceMemory={source:string;active:boolean;browse:number;details:number;lyrics:number;bytes:number}
export type MemoryDetail={sources:SourceMemory[];mix:number;playlists:number;lyricCount:number;lyricBytes:number;shared:number}
export type StorageReport = {
  memory?:MemoryDetail
  replayBytes?: number
  media: MediaReport | null
  web: number | null
  queries: { browse: number; details: number; tags: number }
  analysis: { tracks: number; albums: number; removable: number }
  copies: Record<'library' | 'previous' | 'latest' | 'earlier', LibraryCopy | null>
  checked: number
}
export type CleanupResult = { bytes: number; files: number; records: number; failed: number; web: boolean }
export const storageLabels = {
  pcm: ['转码音频', 'Converted audio'],
  streams: ['在线音频', 'Online audio'],
  images: ['本地封面', 'Local artwork'],
  other: ['其他文件', 'Other files'],
  web: ['网络资源', 'Web resources'],
  queries: ['浏览与查询', 'Browse & search'],
  analysis: ['音频分析', 'Audio analysis'],
  all: ['可释放缓存', 'Reclaimable cache']
} as const
export const streamLimit = (prefs: { cacheLimit: number; streamCacheLimit?: number }) =>
  prefs.streamCacheLimit == null || prefs.streamCacheLimit < 0 ? prefs.cacheLimit : prefs.streamCacheLimit
