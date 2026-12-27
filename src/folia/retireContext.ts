// Only retire renderers which have stopped drawing and will never resume.
// Machi can be unmounted during parallel compilation. Keep the programs
// inspectable until linking finishes, before Three deletes them on dispose.
type RetiringScene = {
  programs: readonly { isReady(): boolean }[]
  dispose: () => void
}

export function retireContext(gl: WebGL2RenderingContext, scene?: RetiringScene) {
  if (gl.isContextLost()) {
    scene?.dispose()
    return
  }
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  const deadline = performance.now() + 5000
  const finish = () => {
    if (gl.isContextLost()) {
      scene?.dispose()
      return
    }
    const status = fence ? gl.clientWaitSync(fence, 0, 0) : gl.ALREADY_SIGNALED
    const pending = status === gl.TIMEOUT_EXPIRED || scene?.programs.some((program) => !program.isReady())
    if (pending && performance.now() < deadline) {
      setTimeout(finish, 64)
      return
    }
    if (fence) gl.deleteSync(fence)
    scene?.dispose()
    // Release application references even on timeout but don't force a
    // synchronous context loss if the driver didn't confirm completion.
    if (pending || status === gl.WAIT_FAILED || gl.isContextLost()) return
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  setTimeout(finish, 64)
}

// The Pixi copy bundled with Huajian keeps its WebGL1 precision probe in
// module scope. It recreates the probe lazily after a context loss. Never
// destroy Pixi's shared batch pools or the probe of an overlapping mount.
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

// Huajian asks for the same immutable line's words in multiple layout
// passes. Keep results only for this mount and never retain old timelines.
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

// On a virtual GPU Machi's cold MSAA render and post-processing can
// outlast the whole transition. Use its existing adaptive ladder only
// while starting playback. Never change saved settings or preview quality.
export function virtualMachiStart(gl: WebGL2RenderingContext, options: {
  previewMode?: boolean
  staticMode?: boolean
  paused?: boolean
  tuning: { quality: { adaptive: boolean } }
}) {
  if (options.previewMode || options.staticMode || options.paused || !options.tuning.quality.adaptive) return false
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  if (!ext) return false
  const renderer = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
  return typeof renderer === 'string' && /paravirtual|virtualbox|vmware|virgl/i.test(renderer)
}

// Keep a slow GPU from accumulating a queue of obsolete Machi scenes.
// Only the animation loop is gated. One-off updates (pause, seek, initial
// picture) are still handled by the original renderer.
export class ScenePacer {
  private pending: WebGLSync | null = null
  private submittedAt = 0
  private restoreAt = 0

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
      this.pending = null
      return false
    }
    if (!this.pending) return true
    const status = gl.clientWaitSync(this.pending, 0, 0)
    if (status === gl.TIMEOUT_EXPIRED && now - this.submittedAt < 500) return false
    this.clear(gl)
    return true
  }

  submitted(gl: WebGL2RenderingContext, now: number) {
    if (gl.isContextLost()) return
    this.pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    this.submittedAt = now
    // The next animation callback runs after the browser has flushed this frame.
  }

  clear(gl: WebGL2RenderingContext) {
    if (this.pending && !gl.isContextLost()) gl.deleteSync(this.pending)
    this.pending = null
  }
}
