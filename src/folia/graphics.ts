// These renderers lose the current line without WebGL2. Other GPU styles
// already draw readable lyrics through their own Canvas or DOM paths.
export const needsWebGL2 = new Set([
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
