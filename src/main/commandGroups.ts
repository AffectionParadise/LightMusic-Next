import type { Command, LxCommand } from '../shared/model'

// 只对经过 IPC 校验的命令分组。路由和具体处理器共用登记，不能据此判断未校验的输入是否可信。
const pluginModes = {
  lxCancel: 'direct',
  lxExport: 'direct',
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
