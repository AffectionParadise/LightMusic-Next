import { sceneDefaults, seatDefaults } from '../../../../shared/listening'
import { viperDefaults } from '../../../../shared/viper'
import { sound } from '../../../../shared/effects'
import type { State } from '../../../../shared/model'

// 旧预设与输出设置共用了保存格式。应用和重置仅处理音效，避免重新打开输出设备或改写切歌淡化。
const studioKeys = Object.keys(sound).filter(key => !['autoRate', 'rate', 'fade'].includes(key))
export function studioSettings(values: typeof sound): Partial<typeof sound> {
  return Object.fromEntries(studioKeys.filter(key => Object.hasOwn(values, key)).map(key => [key, Reflect.get(values, key)]))
}

// 保存的均衡配置不能覆盖当前场景、音高或设备处理。
export function presetSettings(preset: State['presets'][number]) {
  if (!preset.eqOnly) return { ...sceneDefaults, ...seatDefaults, ...viperDefaults, ...studioSettings(preset.values) }
  const { parametric, eq, peaks, widths, centers } = preset.values
  return { parametric, eq, peaks, widths, centers }
}
