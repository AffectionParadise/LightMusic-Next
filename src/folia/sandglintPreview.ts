type Driver = Pick<WebGL2RenderingContext,
  'getParameter' | 'fenceSync' | 'clientWaitSync' | 'deleteSync' |
  'isContextLost' | 'flush' | 'SYNC_GPU_COMMANDS_COMPLETE' | 'TIMEOUT_EXPIRED'> & {
  getExtension(name: 'WEBGL_debug_renderer_info'): { UNMASKED_RENDERER_WEBGL: number } | null
}

// 流麻闪粉一次提交多次离屏绘制。软件光栅化时仅统计 JS 耗时会低估积压，连续提交还会阻塞检查器的指针命中。
export function sandglintPreview(gl: Driver, preview: () => boolean) {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const software = !!info && /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render driver/i.test(
    String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL))
  )
  let pending: WebGLSync | null = null
  const limited = () => software && preview()
  function release() {
    if (pending && !gl.isContextLost()) gl.deleteSync(pending)
    pending = null
  }
  return {
    // 仅限制预览中的离屏粒子纹理。最终字形画布、常规播放、静帧和导出均保留原始尺寸。
    pixels: (requested: number) => limited() ? Math.min(requested, 384 * 384) : requested,
    busy() {
      if (!pending) return false
      if (limited() && !gl.isContextLost() && gl.clientWaitSync(pending, 0, 0) === gl.TIMEOUT_EXPIRED)
        return true
      release()
      return false
    },
    presented() {
      release()
      if (!limited() || gl.isContextLost()) return
      pending = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (pending) gl.flush()
    },
    release
  }
}
