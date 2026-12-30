import { environment, composition, cityLights, roadAndRain } from './help/scene.js'
import { translation, reading, handwriting, lineLayouts, typography } from './help/lyrics.js'
import { singAlong, lightingAndColor } from './help/effects.js'
import { portraitCamera, dial, characters } from './help/portrait.js'

// 保留内置控件原有的展示顺序。每组依次为标题别名、中文说明和英文说明。
export const builtinHelp = [
  ...environment,
  ...translation,
  ...portraitCamera,
  ...singAlong,
  ...reading,
  ...composition,
  ...lightingAndColor,
  ...cityLights,
  ...handwriting,
  ...lineLayouts,
  ...roadAndRain,
  ...typography,
  ...dial,
  ...characters
]
