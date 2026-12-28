import { sceneDefaults, seatDefaults } from '../../../../shared/listening'
import { viperDefaults } from '../../../../shared/viper'
import type { State } from '../../../../shared/model'

// 保存的均衡配置不能覆盖当前场景、音高或设备处理。
export function presetSettings(preset: State['presets'][number]) {
  if (!preset.eqOnly) return Object.assign({}, sceneDefaults, seatDefaults, viperDefaults, preset.values)
  const { parametric, eq, peaks, widths, centers } = preset.values
  return { parametric, eq, peaks, widths, centers }
}
