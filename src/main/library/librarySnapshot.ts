import { readMeta, favoriteKeys } from '../../core/favorites'
import { privateMode } from '../../shared/playHistory'
import type { Library } from './library'

type SnapshotSource = Pick<
  Library,
  | 's'
  | 'historyBook'
  | 'queueSave'
  | 'catalogs'
  | 'folderSettings'
  | 'excludedMusic'
  | 'readings'
  | 'bounds'
  | 'published'
  | 'deviceEffects'
  | 'listening'
  | 'folder'
  | 'videoFolder'
  | 'extra'
>

// 保留迭代器延后枚举大队列。写入期间的版本复核和提交仍由曲库负责。
export function librarySnapshot(lib: SnapshotSource) {
  const { lists, history, current, queue, prefs, time, jobs, searches } = lib.s
  const historyIds = lib.historyBook.trackIds()
  const slots = Object.values(lib.queueSave?.slots ?? {})
  function* retained() {
    yield* history
    yield* historyIds
    for (const job of jobs) yield job.trackId || job.id
    for (const list of lists) yield* list.ids
    for (const e of queue) yield e.id
    for (const slot of slots) for (const e of slot.queue) yield e.id
  }
  const fields = {
    version: 1,
    catalogs: [...lib.catalogs.values()],
    folderSettings: lib.folderSettings,
    excludedMusic: [...lib.excludedMusic],
    navigation: lib.s.prefs.rememberLibraryPage ? lib.s.navigation : undefined,
    readings: Object.fromEntries(lib.readings),
    readingDictionary: lib.s.readingDictionary,
    bounds: lib.bounds,
    published: Object.fromEntries(jobs.filter((j) => j.fileName).map((j) => [j.id, lib.published[j.id]])),
    favorites: lib.s.favorites,
    favoriteMeta: readMeta(lib.s.favoriteMeta, favoriteKeys(lib.s)),
    favoriteViews: lib.s.favoriteViews,
    newestFavoritesFirst: true,
    multiSourceFavorites: true,
    wallpaperEnabled: lib.s.wallpaperEnabled,
    desktop: lib.s.desktop,
    mini: lib.s.mini,
    scenes: lib.s.scenes,
    designs: lib.s.designs,
    wallpaper: lib.s.wallpaper,
    presets: lib.s.presets,
    deviceEffects: lib.deviceEffects.save(),
    themes: lib.s.themes,
    themeStars: lib.s.themeStars,
    catalogSearches: lib.s.catalogSearches,
    sourceMemory: lib.s.sourceMemory,
    styleStars: lib.s.styleStars,
    styleRecent: lib.s.styleRecent,
    themeRecent: lib.s.themeRecent,
    themeArchive: lib.s.themeArchive,
    lists,
    history,
    historyLog: lib.historyBook.snapshot(),
    historyRecent: lib.historyBook.recentSnapshot,
    historyLegacy: lib.historyBook.legacy,
    historyProgress: lib.historyBook.legacyPositions,
    listening: lib.listening.snapshot(),
    current,
    queue,
    queueSave: lib.queueSave && {
      plan: lib.queueSave.plan,
      slots: Object.fromEntries(
        Object.entries(lib.queueSave.slots).map(([name, v]) => [
          name,
          { ...v, time: prefs.savePosition ? v.time : 0 }
        ])
      )
    },
    prefs,
    time: prefs.savePosition && !lib.s.privateTrack && !privateMode(lib.s) ? time : 0,
    jobs: jobs.map((job) => (job.state === '下载中' ? { ...job } : job)),
    searches,
    folder: lib.folder,
    videoFolder: lib.videoFolder,
    extra: lib.extra
  }
  return { fields, retained: retained() }
}
