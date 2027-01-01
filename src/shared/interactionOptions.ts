import { listeningOptions, validListeningOption } from './listeningOptions'
import { visualOptions, validVisualOption } from './visualOptions'
import { searchOptions, validSearchOption } from './searchOptions'

export const interactionOptions = {
  ...listeningOptions,
  ...visualOptions,
  ...searchOptions,
  newFolderAudioOnly: false,
  embedDownloadCover: true,
  metadataIntervalMs: 500 as 500 | 1500,
  homeRefreshSeconds: 0 as 0 | 15 | 30 | 60
}

// IPC、旧配置和设置会话还原共用白名单。单位各异，不走旧百分比的通用裁剪。
export function validInteractionOption(key: string, value: unknown) {
  if (!Object.hasOwn(interactionOptions, key)) return true
  if (key === 'newFolderAudioOnly' || key === 'embedDownloadCover') return typeof value === 'boolean'
  if (key === 'metadataIntervalMs') return value === 500 || value === 1500
  if (key === 'homeRefreshSeconds') return value === 0 || value === 15 || value === 30 || value === 60
  return validListeningOption(key, value) && validVisualOption(key, value) && validSearchOption(key, value)
}
