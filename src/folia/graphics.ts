// These renderers lose the current line without WebGL2. Other GPU styles
// already draw readable lyrics through their own Canvas or DOM paths.
export const needsWebGL2 = new Set([
  'mod:lizi-558-tape-memory:stage',
  'mod:lizi-564-darkroom:stage',
  'mod:lizi-568-chainsaw-sparks:stage',
  'mod:lizi-570-bloodmoon-crows:stage',
  'mod:lizi-581-spatial-glass:stage',
  'mod:lizi-584-architectural-blueprint:stage',
  'mod:lizi-618-last-metro:stage',
  'mod:lizi-620-fireworks:stage',
  'mod:lizi-664-deep-specimen:stage',
  'mod:lizi-665-color-gazette:stage',
  'mod:lizi-666-perler-beads:stage',
  'mod:lizi-671-four-seasons:stage',
  'mod:lizi-674-neon-alley:stage',
  'mod:lizi-675-flipbook-theater:stage',
  'mod:lizi-678-kinetic-mobile:stage',
  'mod:lizi-702-pixel-odyssey:stage',
  'mod:signal-channel:signal-channel',
  'diorama',
  'mod:visualizer52hz:rings',
  'mod:zichao:zichao',
  'mod:lizi-552-rainpavilion:stage',
  'mod:lizi-559-highway:stage',
  'mod:lizi-561-popart:stage',
  'mod:lizi-563-arcade:stage',
  'mod:lizi-582-tunnel:stage',
  'mod:lizi-604-noir:stage',
  'mod:lizi-614-portal:stage',
  'mod:lizi-617-underwater:stage',
  'mod:lizi-621-overpass:stage',
  'mod:zhaixing:zhaixing',
  'mod:sandglint:sandglint',
  'mod:candy-flight:candy-flight'
])

// One capability check per selection in the stage's own document. Release
// the probe immediately so it can't compete with the real renderer.
export function stageMode(mode: string) {
  if (!needsWebGL2.has(mode)) return mode
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const gl = canvas.getContext('webgl2')
  if (!gl || gl.isContextLost()) return 'partita'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return mode
}
