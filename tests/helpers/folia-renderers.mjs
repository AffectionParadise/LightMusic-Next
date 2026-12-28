import { needsWebGL2 } from '../../src/folia/graphics.ts'

// 其他样式使用画布、DOM 或两者结合。时间码变化和内置文字回退均不能代替 WebGL2 渲染器。
export const expectedGL = new Set([
  // Sandglint 将透明二维图层叠加在默认播放器表面上。
  ...[...needsWebGL2].filter(id => id !== 'mod:sandglint:sandglint'),
  'tune', 'sonnet', 'tempera', 'lumiere', 'hanabi', 'machi', 'nebbia', 'metaphor', 'pendolo',
  'mod:lizi-510-blockwall:stage', 'mod:lizi-542-thunderhead:stage',
  'mod:lizi-629-motionpath:stage', 'mod:lizi-631-startrack:stage',
  'mod:cocteau-dreams:lyric', 'mod:lizi-514-heavy-type:stage', 'mod:lizi-519-prism-euphoria:stage',
  'mod:lizi-660-mirror-tide:stage', 'mod:lizi-663-spring-verse:stage',
  'mod:lizi-686-slit-scan:stage', 'mod:lizi-720-signal-tear:stage',
  'mod:visualizer-prompt:prompt', 'mod:wenflash:wenflash', 'mod:huajian:stage'
])
