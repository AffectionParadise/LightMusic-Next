// 这些渲染器缺少 WebGL2 时会丢失当前行，其他 GPU 样式可通过 Canvas 或 DOM 显示歌词。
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

// 仅复用当前舞台近期成功的检测结果。失败立即重试，画布丢失后缓存失效。
let validUntil = 0
let listening = false
// 场景编号取自 Machi 内置目录，仅记住最后绘制的场景，避免再次进入时逐组轮询。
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

// 运行中的 Three 渲染器即可证明 WebGL2 可用。只记时间戳，不持有画布和 GPU 资源。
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
  // Three 按渲染器缓存这两项查询。在编译和上传纹理前同步读取，避免排在首帧后等待，
  // 尤其是虚拟 Metal 环境。
  renderer.extensions.has('KHR_parallel_shader_compile')
  renderer.capabilities.getMaxAnisotropy()
}

type LinkedProgram = { program: WebGLProgram; getUniforms(): unknown }
const prepared = new WeakSet<LinkedProgram>()

// Three 首次使用常同步读取三份驱动日志。多个材质共享的程序只查一次，失败和后续绘制保留完整诊断。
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

// 不透明来源只能按发信窗口确认。旧窗口、空白页、背景帧均不得为当前场景背书。
// 能力只随宿主元素存活，不刷新通用十秒缓存，也不代替目标画布的实际绘制确认。
export function embeddedContext({ source, data }: Pick<MessageEvent, 'source' | 'data'>) {
  if (!source || typeof data?.lmEmbeddedGL2 !== 'boolean') return
  const frames = document.querySelectorAll<HTMLIFrameElement>('#stage iframe[data-folia-clock]')
  for (const frame of frames) {
    if (frame.contentWindow !== source) continue
    if (data.lmEmbeddedGL2) frame.dataset.lmGl2 = 'live'
    else delete frame.dataset.lmGl2
  }
}

export function stageMode(mode: string, software = false) {
  const now = performance.now()
  browsingUntil = now - changedAt < 2000 ? now + 2000 : -Infinity
  changedAt = now
  if (!needsWebGL2.has(mode)) return mode
  if (performance.now() < validUntil) return mode
  if (software && mode.startsWith('mod:lizi-')) {
    const frame = document.querySelector<HTMLIFrameElement>('#stage iframe[data-folia-clock][data-lm-gl2="live"]:not([inert] *)')
    if (frame?.contentWindow && frame.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return mode
  }
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const gl = canvas.getContext('webgl2')
  if (!gl || gl.isContextLost()) return 'partita'
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  verified()
  return mode
}
