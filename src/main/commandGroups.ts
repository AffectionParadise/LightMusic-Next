import type { Command, LxCommand } from '../shared/model'

// 只对经过 IPC 校验的命令分组。路由和具体处理器共用登记，不能据此判断未校验的输入是否可信。
const pluginModes = {
  lxCancel: 'direct',
  lxBatchExport: 'direct',
  lxExport: 'direct',
  lxBatchDelete: 'refresh',
  lxBatchVerify: 'refresh',
  lxVerify: 'refresh',
  lxSelect: 'refresh',
  lxDelete: 'refresh',
  lxImportUrl: 'refresh',
  lxImport: 'refresh',
  lxRemove: 'refresh',
  lxToggle: 'refresh'
} as const satisfies Record<LxCommand['type'], 'direct' | 'refresh'>

export function isPluginConfiguration(c: Command): c is LxCommand {
  return Object.hasOwn(pluginModes, c.type)
}

export function pluginNeedsRefresh(c: LxCommand) {
  return pluginModes[c.type] === 'refresh'
}

const appearance = new Set<Command['type']>([
  'picture',
  'wallpaper',
  'themeFolder',
  'importTheme',
  'exportFolder',
  'exportTheme',
  'saveEffect',
  'dropEffect',
  'copyTheme',
  'starTheme',
  'deleteTheme',
  'archiveTheme'
])
export const isAppearanceAction = (c: Command) => appearance.has(c.type)

const foliaActions = [
  'foliaAiConfigure',
  'foliaAiClearKey',
  'foliaAiStatus',
  'foliaAiTest',
  'foliaAiModels',
  'foliaAiCancel',
  'saveLyricSegments',
  'foliaAiGenerate',
  'saveSongTheme'
] as const satisfies readonly Command['type'][]
const folia = new Set<Command['type']>(foliaActions)
export type FoliaCommand = Extract<Command, { type: (typeof foliaActions)[number] }>
export function isFoliaAction(c: Command): c is FoliaCommand {
  return folia.has(c.type)
}

// 已通过 IPC 的分支共用同一份分派表。交叉类型保留原命令的参数以及共享 type 联合中的具体名称。
function commandGroup<T extends Command['type']>(...types: T[]) {
  const group = new Set<Command['type']>(types)
  return (c: Command): c is Command & { type: T } => group.has(c.type)
}

export const isPlayerWindowAction = commandGroup(
  'videoPip', 'recenter', 'miniMenu', 'trackCredit', 'miniAction', 'islandPosition',
  'island', 'mini', 'desktop', 'unlock', 'musicAccounts', 'main', 'closeChoice',
  'close', 'quit', 'mainClickThrough', 'fullscreen', 'wallpaperMode', 'min', 'max'
)
export const isFavoriteAction = commandGroup(
  'favoriteCopy', 'favoritePin', 'favoriteReplay', 'favoriteUndo', 'favoriteSort', 'favoriteRemove', 'favoriteOrder'
)
export const isHistoryAction = commandGroup(
  'clearHistory', 'forgetSearch', 'clearSection', 'rememberSource', 'clearSearch', 'clearBrowsing'
)
export const isCatalogAction = commandGroup(
  'librarySettings', 'catalogDefaults', 'catalogFile', 'catalogRules', 'catalogIgnore', 'catalogWatch'
)
export const isMixAction = commandGroup(
  'mixFile', 'mixModels', 'openMixModels'
)
export const isStorageAction = commandGroup(
  'openCacheFolder', 'clearMemoryRecords', 'storageReport', 'clearStorage', 'cacheUsage', 'clearCache'
)

const downloadActions = [
  'queueDownloads', 'downloadCenter', 'manageJobs', 'clearJobs', 'retryJobs',
  'downloadLyric', 'playDownload', 'relinkFolder', 'relinkDownload', 'showDownload',
  'downloadAlternative', 'download', 'retry', 'cancel', 'defaultVideoFolder',
  'chooseVideoFolder', 'chooseFolder', 'videoFolder', 'downloadFolder'
] as const satisfies readonly Command['type'][]
export type DownloadAction = Command & { type: (typeof downloadActions)[number] }
export const isDownloadAction = commandGroup(...downloadActions)

// 播放目标一旦改变，未完成的目录读取、关联 MV 和本地扫描就不能接管新队列。
export const changesPlayback = commandGroup(
  'select', 'next', 'previous', 'play', 'stop', 'closeVideo', 'toggle', 'cancelProbe', 'clear', 'legacy', 'legacyFolder'
)
