// 仅作用于本舞台文档。硬件渲染、预览与逐帧导出保留上游同步绘制。
let software = false

export function isSoftwarePlayback() {
  return software
}

export function setSoftwarePlayback(enabled: boolean) {
  software = enabled
}

type Driver = Pick<WebGL2RenderingContext,
  'fenceSync' | 'flush' | 'clientWaitSync' | 'deleteSync' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'TIMEOUT_EXPIRED'>

type Surface = Pick<HTMLCanvasElement, 'isConnected' | 'dataset'>

// 一个 Pixi 实例只保留最后一次暂停定位。读取绘制时的歌词、时间和尺寸，
// 避免一批已过期的全屏特效占住软件光栅队列，阻塞下一种动效创建上下文。
export function pausedFrames() {
  let frame: number | undefined
  let pending: { gl: Driver, fence: WebGLSync } | undefined
  let canvas: Surface | undefined

  function release() {
    if (pending) pending.gl.deleteSync(pending.fence)
    pending = undefined
  }

  function cancel() {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
    if (canvas) delete canvas.dataset.lmPending
    canvas = undefined
    release()
  }

  function request(view: Surface, gl: Driver | undefined, draw: () => void) {
    if (!software) {
      cancel()
      draw()
      return
    }
    if (frame !== undefined) return
    canvas = view
    view.dataset.lmPending = ''
    function tick() {
      // 零超时轮询，禁止在渲染线程上同步等显卡。丢失上下文或老驱动不支持时仍能提交新画面。
      if (pending && pending.gl.clientWaitSync(pending.fence, 0, 0) === pending.gl.TIMEOUT_EXPIRED) {
        frame = requestAnimationFrame(tick)
        return
      }
      cancel()
      if (!view.isConnected) return
      draw()
      const fence = gl?.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (gl && fence) {
        pending = { gl, fence }
        gl.flush()
      }
    }
    frame = requestAnimationFrame(tick)
  }
  return { request, cancel }
}
