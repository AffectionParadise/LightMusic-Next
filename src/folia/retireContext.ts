import { isSoftwarePlayback } from './pixiPausedFrames'

// 仅回收永久停绘的渲染器。Machi 可能在并行编译时卸载，需等链接完成再由 Three 删除程序，以便检查。
type RetiringScene = {
  programs: readonly { isReady(): boolean }[]
  dispose: () => void
}

export function retireContext(gl: WebGL2RenderingContext, scene?: RetiringScene) {
  drain(gl, performance.now() + 5000, scene)
}

// 首个栅栏只覆盖绘制。释放 Machi 阴影贴图、帧缓冲、程序和纹理后还有一批命令，避免同步销毁上下文。
// 二次等待共用原截止时间，不持有场景引用。
function drain(gl: WebGL2RenderingContext, deadline: number, scene?: RetiringScene) {
  if (gl.isContextLost()) {
    scene?.dispose()
    return
  }
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  const finish = () => {
    if (gl.isContextLost()) {
      scene?.dispose()
      return
    }
    const status = fence ? gl.clientWaitSync(fence, 0, 0) : gl.WAIT_FAILED
    const pending = status === gl.TIMEOUT_EXPIRED || scene?.programs.some((program) => !program.isReady())
    if (pending && performance.now() < deadline) {
      setTimeout(finish, 64)
      return
    }
    if (fence) gl.deleteSync(fence)
    const safe = !pending && status !== gl.WAIT_FAILED && performance.now() < deadline
    if (scene) {
      try {
        scene.dispose()
      } finally {
        if (safe) drain(gl, deadline)
      }
    } else if (safe && !gl.isContextLost()) {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }
  setTimeout(finish, 64)
}

// 画间内置 Pixi 在模块级保留 WebGL1 精度探针，丢失上下文后按需重建。
// 保留共享批次池和重叠挂载实例的探针。
let active = 0
let pending: ReturnType<typeof setTimeout> | undefined
export function huajianResources(getProbe: () => WebGLRenderingContext | null) {
  const resources = new DisposableStack()
  active++
  clearTimeout(pending)
  resources.defer(() => {
    if (--active) return
    pending = setTimeout(() => {
      const probe = getProbe()
      if (probe && !probe.isContextLost()) probe.getExtension('WEBGL_lose_context')?.loseContext()
    }, 400)
  })
  return resources
}

// 画间多轮排版会重复查询同一行的分词。仅在本次挂载期间缓存，不保留旧时间轴。
export function cachedSegments<T extends { fullText?: string; wordSegments?: unknown }, R>(
  split: (line: T) => R
) {
  const cache = new WeakMap<T, { text?: string; segments?: unknown; result: R }>()
  return (line: T) => {
    if (!line || typeof line !== 'object') return split(line)
    const item = cache.get(line)
    if (item && item.text === line.fullText && item.segments === line.wordSegments) return item.result
    const result = split(line)
    cache.set(line, { text: line.fullText, segments: line.wordSegments, result })
    return result
  }
}

// 虚拟 GPU 上 Machi 首次多重采样和后处理可能长于整段过渡。仅播放启动时沿用自适应分级，
// 不改设置和预览画质。
type MachiStart = {
  previewMode?: boolean
  staticMode?: boolean
  paused?: boolean
  tuning: { quality: { adaptive: boolean } }
}
function adaptive(options: MachiStart) {
  return !options.previewMode && !options.staticMode && !options.paused && options.tuning.quality.adaptive
}

// 浏览效果时保留原分辨率和后期抗锯齿，避免频繁分配短时使用的多重采样 HDR 目标。
export function deferMultisampling(options: MachiStart, samples: number, browsing: boolean) {
  return browsing && samples > 0 && adaptive(options)
}

export function virtualMachiStart(gl: WebGL2RenderingContext, options: MachiStart) {
  if (!adaptive(options)) return false
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  if (!ext) return false
  const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  return typeof renderer === 'string' && /paravirtual|virtualbox|vmware|virgl/i.test(renderer)
}

// 仅创建时使用。虚拟显卡等首帧稳定再分配阴影目标和编译镜像场景，由 applyQuality() 恢复实时配置。
export function initialMachiQuality<T extends { shadowMapSize: number; reflectionScale: number }>(
  quality: T, warmup: number
) {
  return warmup ? { ...quality, shadowMapSize: 0, reflectionScale: 0 } : quality
}

// WebGL 无法取消已提交给驱动的程序。待 Machi 轮询链接时再提交下一组。多个网格共享材质，
// 故按新程序计数。
export function shaderBatches<T>(
  objects: T[],
  programs: () => number,
  submit: (traverse: (visit: (object: T) => void) => void) => void,
  finish: () => void
) {
  let index = 0
  let done = false
  return (flush: boolean) => {
    if (done) return false
    const limit = programs() + 6
    if (index < objects.length) {
      submit((visit) => {
        do {
          visit(objects[index++])
        } while (index < objects.length && (flush || programs() < limit))
      })
    }
    if (index === objects.length) {
      done = true
      finish()
    }
    return true
  }
}

// 软件光栅化与解码、字幕、合成共用少量核心时，只限制离屏和场景颜色缓冲，
// 不改视口坐标、正文排版、用户保存的档位和正在导出的帧。
export function softwareSceneRatio(ratio: number, cores = globalThis.navigator?.hardwareConcurrency) {
  return isSoftwarePlayback() && cores > 0 && cores <= 4 ? Math.min(ratio, 0.375) : ratio
}

// 町景的景深是额外的离屏绘制，独立于辉光开关。仅软件播放采用该限制。
export function machiPlaybackQuality<T extends {
  dof: boolean
  pixelRatio?: number
  samples?: number
  shadowMapSize?: number
}>(
  quality: T, cores = globalThis.navigator?.hardwareConcurrency,
  area = globalThis.innerWidth * globalThis.innerHeight
) {
  if (!isSoftwarePlayback()) return quality
  // 暂停定位不参与上游自动降档，四核软件光栅仍需同时合成三维场景、氛围和镜头。
  // 离屏绘制保留约八万像素，倍率最低降至 1/4，保留用户更低的设定。
  // 四核及以下的软件设备共用一条绘图队列，暂停时上游不会自动降档。
  // 保留后期抗锯齿，避免每个场景像素再次做四重采样。阴影尺寸单独限制，不影响招牌与正文。
  const compact = cores > 0 && cores <= 4
  const limit = compact && area > 0 ? Math.max(0.25, Math.sqrt(80000 / area)) : Infinity
  const pixelRatio = quality.pixelRatio === undefined ? undefined :
    Math.min(softwareSceneRatio(quality.pixelRatio, cores), limit)
  const samples = compact && quality.samples ? 0 : quality.samples
  const shadowMapSize = compact && quality.shadowMapSize ? Math.min(quality.shadowMapSize, 512) : quality.shadowMapSize
  if (!quality.dof && quality.pixelRatio === pixelRatio && quality.samples === samples &&
      quality.shadowMapSize === shadowMapSize) return quality
  const adjusted = { ...quality, dof: false }
  if (pixelRatio !== undefined) adjusted.pixelRatio = pixelRatio
  if (samples !== undefined) adjusted.samples = samples
  if (shadowMapSize !== undefined) adjusted.shadowMapSize = shadowMapSize
  return adjusted
}

// 镜台持续请求帧，雾窗暂停时只会按需唤醒。各自只持有一张在途画面，
// 由原调度器再次读取最新歌词和进度。换上下文、导出或卸载时，原栅栏只能交回原上下文。
export class SoftwareFrames {
  private readonly pacer = new ScenePacer()
  private owner?: WebGL2RenderingContext

  begin(gl: WebGL2RenderingContext, urgent = false) {
    if (!isSoftwarePlayback()) {
      this.dispose()
      return true
    }
    if (this.owner !== gl) {
      this.dispose()
      this.owner = gl
    }
    if (urgent) this.pacer.refresh(gl)
    return this.pacer.readyForScene(gl, performance.now())
  }

  end() {
    if (this.owner) this.pacer.submitted(this.owner, performance.now())
  }

  dispose() {
    if (this.owner) this.pacer.clear(this.owner)
    this.owner = undefined
  }
}

// 首帧直接绘制。后续沿用町景自己的帧循环，每次绘制都读取最新的歌词和时间。
export class ScenePacer {
  private pending: WebGLSync | null = null
  private submittedAt = 0
  private firstCanvas?: Pick<HTMLCanvasElement, 'dataset'>
  private restoreAt = 0
  private blocked = false
  private urgent = false

  private restUntil = 0

  // 町景、雾笺、镜台等软件场景完成重帧后，先留时间给宿主时钟和字幕。帧回调可能带着排队前的时间戳，
  // 用实际轮询时刻计算间隔，不让恢复播放后的过期回调连续提交场景。首帧不额外等待。
  readyForScene(gl: WebGL2RenderingContext, now: number, cores = globalThis.navigator?.hardwareConcurrency) {
    if (!isSoftwarePlayback() || !(cores > 0 && cores <= 4)) {
      this.restUntil = 0
      return this.ready(gl, now)
    }
    if (gl.isContextLost()) {
      this.clear(gl)
      return false
    }
    if (now < this.restUntil) return false
    const pending = this.pending && !this.firstCanvas && this.blocked
    const cost = now - this.submittedAt
    const ready = this.ready(gl, now)
    if (pending && !this.pending && cost >= 100) {
      this.restUntil = now + Math.min(100, cost / 3)
      return false
    }
    return ready
  }

  startWarmup(degrade: number) {
    if (degrade > 0) this.restoreAt = performance.now() + 2000
  }

  finishWarmup(now: number, degrade: number) {
    if (!this.restoreAt) return false
    if (degrade && now < this.restoreAt) return false
    this.restoreAt = 0
    return degrade > 0
  }

  ready(gl: WebGL2RenderingContext, now: number) {
    if (gl.isContextLost()) {
      this.clear(gl)
      return false
    }
    if (!this.pending) return true
    const status = gl.clientWaitSync(this.pending, 0, 0)
    // 软件首帧可能仍在编译着色器。由舞台原有的加载时限兜底，不能在 500 毫秒后
    // 把尚未完成的首帧当成已绘制，并在同一队列继续堆积定位请求。
    if (status === gl.TIMEOUT_EXPIRED) {
      this.blocked = true
      if (this.firstCanvas || now - this.submittedAt < 500) return false
      // 仍有效但排队中的软件绘制可能跨过多次定位。超时只表示尚未完成，
      // 不能在上一帧后面继续排入已过时的场景。失效栅栏和驱动错误仍正常回收。
      if (isSoftwarePlayback() && gl.isSync(this.pending)) return false
    }
    // 确认实际阻塞过的重帧结束后，让一次调度机会给积压的时钟与字幕。
    // 初次等待首绘、暂停后首次唤醒和异常栅栏仍沿用原路径。
    const yieldFrame = this.blocked && !this.urgent && !this.firstCanvas && isSoftwarePlayback() &&
      status !== gl.WAIT_FAILED && status !== gl.TIMEOUT_EXPIRED && now - this.submittedAt >= 120
    this.clear(gl)
    return !yieldFrame
  }

  submitted(gl: WebGL2RenderingContext, now: number, first?: Pick<HTMLCanvasElement, 'dataset'>) {
    if (gl.isContextLost()) return
    this.pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    this.submittedAt = now
    // 软件渲染在暂停时可能不再合成新帧，主动提交栅栏，查询仍采用零超时。
    if (this.pending && isSoftwarePlayback()) {
      if (first) {
        this.firstCanvas = first
        first.dataset.lmPending = 'machi'
      }
      gl.flush()
    }
  }

  refresh(gl: WebGL2RenderingContext) {
    // renderOnce 只负责唤醒，不会取消已交给驱动的绘制。软件渲染保留栅栏，
    // 等当前帧完成再合并补绘。硬件、预览和导出仍允许立即刷新。
    if (!isSoftwarePlayback()) this.clear(gl)
    else if (this.pending) this.urgent = true
  }

  clear(gl: WebGL2RenderingContext) {
    this.restUntil = 0
    this.blocked = false
    this.urgent = false
    if (this.firstCanvas) {
      delete this.firstCanvas.dataset.lmPending
      this.firstCanvas = undefined
    }
    if (this.pending && !gl.isContextLost()) gl.deleteSync(this.pending)
    this.pending = null
  }
}
