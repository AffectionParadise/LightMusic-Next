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
  'mod:lizi-621-overpass:stage'
])

// Reuse only a recent successful check within this stage. A failed check
// must be retried immediately, and losing a live canvas invalidates success.
let validUntil = 0
let listening = false
export function stageMode(mode: string) {
  if (!needsWebGL2.has(mode)) return mode
  if (performance.now() < validUntil) return mode
  if (!listening) {
    document.addEventListener('webglcontextlost', () => { validUntil = 0 }, true)
    listening = true
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const gl = canvas.getContext('webgl2')
  if (!gl || gl.isContextLost()) return 'partita'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  validUntil = performance.now() + 10000
  return mode
}
