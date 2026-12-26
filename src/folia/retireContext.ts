// Teardown runs inside React's commit. Asking the driver to lose a context
// there can wait for unfinished draws or shader work on the previous scene.
// Only call this for a renderer that has been disposed and will never resume.
export function retireContext(gl: WebGL2RenderingContext) {
  if (gl.isContextLost()) return
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  const deadline = performance.now() + 5000
  const finish = () => {
    if (gl.isContextLost()) return
    if (fence) {
      const result = gl.clientWaitSync(fence, 0, 0)
      if (result === gl.TIMEOUT_EXPIRED && performance.now() < deadline) {
        setTimeout(finish, 64)
        return
      }
      gl.deleteSync(fence)
      // Leave an unresponsive driver to collect the detached canvas.
      if (result === gl.TIMEOUT_EXPIRED || result === gl.WAIT_FAILED) return
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
  setTimeout(finish, 64)
}

// The Pixi copy bundled with Huajian keeps its WebGL1 precision probe in
// module scope. It recreates the probe lazily after a context loss. Never
// destroy Pixi's shared batch pools or the probe of an overlapping mount.
let active = 0
let pending: ReturnType<typeof setTimeout> | undefined
export function usePrecisionProbe(getProbe: () => WebGLRenderingContext | null) {
  active++
  clearTimeout(pending)
  let closed = false
  return () => {
    if (closed) return
    closed = true
    if (--active) return
    pending = setTimeout(() => {
      const probe = getProbe()
      if (probe && !probe.isContextLost()) probe.getExtension('WEBGL_lose_context')?.loseContext()
    }, 400)
  }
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
