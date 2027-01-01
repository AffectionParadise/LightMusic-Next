import { playbackHelp } from '../player/playbackHelp'
import type { SettingKey } from './help/keys'
import { playbackSettingsHelp } from './help/playbackSettingsHelp'
import { lyricsHelp } from './help/lyricsHelp'
import { interactionHelp } from './help/interactionHelp'
import { appearanceHelp } from './help/appearanceHelp'
import { libraryHelp } from './help/libraryHelp'
import { appHelp } from './help/appHelp'

import { effectsHelp } from './help/effectsHelp'

export type { SettingKey } from './help/keys'

export function settingHelp(key: SettingKey, en: boolean) {
  return explanations[key][en ? 1 : 0]
}

export function helpTip(key: SettingKey, en: boolean) {
  const text = settingHelp(key, en)
  return { 'data-tip': text, 'aria-description': text }
}

// 新增偏好须补齐帮助，每项依次为中文和英文。
export const explanations: Record<SettingKey, [string, string]> = {
  ...playbackHelp,
  ...playbackSettingsHelp,
  ...lyricsHelp,
  ...appearanceHelp,
  ...interactionHelp,
  ...libraryHelp,
  ...appHelp,
  ...effectsHelp
}
