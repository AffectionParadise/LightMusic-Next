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
// Scene ids are from Machi's built-in catalogue. Remember only the last
// one that drew, so warm entries don't pay a polling delay for every group.
let drawnMachi: string | undefined
export function coldMachi(scene: string) {
  return drawnMachi !== scene
}
export function markMachiDrawn(scene: string) {
  drawnMachi = scene
}

function verified() {
  if (!listening) {
    document.addEventListener('webglcontextlost', () => {
      validUntil = 0
      drawnMachi = undefined
    }, true)
    listening = true
  }
  validUntil = performance.now() + 10000
}

// A working Three renderer already proves WebGL2 is available. Remember
// just its timestamp, never the renderer, its canvas or its GPU resources.
type StageRenderer = {
  getContext(): WebGL2RenderingContext
  extensions: { has(name: string): boolean }
  capabilities: { getMaxAnisotropy(): number }
}

export function prepareScene(renderer: StageRenderer, mode: 'machi' | 'diorama') {
  const gl = renderer.getContext()
  if ('dataset' in gl.canvas) gl.canvas.dataset.foliaScene = mode
  if (gl.isContextLost()) {
    drawnMachi = undefined
    validUntil = 0
    return
  }
  verified()
  // Three caches both lookups per renderer. Ask before compiling programs
  // or uploading textures so these synchronous queries don't queue behind
  // the first render, particularly on virtual Metal.
  renderer.extensions.has('KHR_parallel_shader_compile')
  renderer.capabilities.getMaxAnisotropy()
}

type LinkedProgram = { program: WebGLProgram; getUniforms(): unknown }
const prepared = new WeakSet<LinkedProgram>()

// Three ordinarily reads three driver logs synchronously on first use.
// Check each linked program once, even if many materials share it. Keep
// Three's full diagnostics for failures and every draw after this lookup.
export function prepareUniforms(
  renderer: Pick<StageRenderer, 'getContext'> & { debug: { checkShaderErrors: boolean } },
  program: LinkedProgram
) {
  if (prepared.has(program)) return
  const gl = renderer.getContext()
  if (gl.isContextLost()) return
  const debug = renderer.debug
  const enabled = debug.checkShaderErrors
  try {
    if (enabled && gl.getProgramParameter(program.program, gl.LINK_STATUS)) debug.checkShaderErrors = false
    program.getUniforms()
    prepared.add(program)
  } finally {
    debug.checkShaderErrors = enabled
  }
}

let changedAt = -Infinity
let browsingUntil = -Infinity
export const browsingScenes = () => performance.now() < browsingUntil

export function stageMode(mode: string) {
  const now = performance.now()
  browsingUntil = now - changedAt < 2000 ? now + 2000 : -Infinity
  changedAt = now
  if (!needsWebGL2.has(mode)) return mode
  if (performance.now() < validUntil) return mode
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const gl = canvas.getContext('webgl2')
  if (!gl || gl.isContextLost()) return 'partita'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  verified()
  return mode
}
