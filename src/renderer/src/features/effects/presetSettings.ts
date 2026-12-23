import { sceneDefaults, seatDefaults } from '../../../../shared/listening'
import { viperDefaults } from '../../../../shared/viper'
import type { State } from '../../../../shared/model'

// A saved EQ must not overwrite the current scene, pitch or device processing.
export function presetSettings(preset: State['presets'][number]) {
  if (!preset.eqOnly) return Object.assign({}, sceneDefaults, seatDefaults, viperDefaults, preset.values)
  const { parametric, eq, peaks, widths, centers } = preset.values
  return { parametric, eq, peaks, widths, centers }
}
