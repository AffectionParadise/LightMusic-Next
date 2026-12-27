import { needsWebGL2 } from '../../src/folia/graphics.ts'

// The remaining styles use canvas, DOM or both. A moving timecode or a
// built-in text fallback cannot stand in for a WebGL2 renderer.
export const expectedGL = new Set([
  // Sandglint uses its transparent 2D layer over the default player surface.
  ...[...needsWebGL2].filter(id => id !== 'mod:sandglint:sandglint'),
  'tune', 'sonnet', 'tempera', 'lumiere', 'hanabi', 'machi', 'nebbia', 'metaphor', 'pendolo',
  'mod:lizi-510-blockwall:stage', 'mod:lizi-542-thunderhead:stage',
  'mod:lizi-629-motionpath:stage', 'mod:lizi-631-startrack:stage',
  'mod:cocteau-dreams:lyric', 'mod:lizi-514-heavy-type:stage', 'mod:lizi-519-prism-euphoria:stage',
  'mod:lizi-660-mirror-tide:stage', 'mod:lizi-663-spring-verse:stage',
  'mod:lizi-686-slit-scan:stage', 'mod:lizi-720-signal-tear:stage',
  'mod:visualizer-prompt:prompt', 'mod:wenflash:wenflash', 'mod:huajian:stage'
])
