export async function graphics(app, page) {
  const info = await app.evaluate(async ({ app }) => {
    const gpu = await app.getGPUInfo('complete').catch(() => ({}))
    const status = app.getGPUFeatureStatus()
    return {
      arch: process.arch, electron: process.versions.electron, os: process.getSystemVersion(),
      gl: gpu.auxAttributes?.glRenderer, software: gpu.auxAttributes?.softwareRendering,
      webgl: status.webgl2 ?? status.webgl, compositing: status.gpu_compositing
    }
  })
  const result = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 4
    let reason
    canvas.addEventListener('webglcontextcreationerror', e => { reason = e.statusMessage.slice(0, 330) })
    const gl = canvas.getContext('webgl2')
    if (!gl) return { pixels: false, reason }
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const renderer = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)
    const data = new Uint8Array(4)
    gl.clearColor(1, 0, 1, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, data)
    const pixels = data.join() === '255,0,255,255' && gl.getError() === gl.NO_ERROR
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return { renderer, pixels }
  })
  const hardware = result.pixels && !!result.renderer && !info.software &&
    !/software|swiftshader|llvmpipe|softpipe|microsoft basic/i.test(result.renderer) &&
    info.webgl === 'enabled' && info.compositing === 'enabled' && (process.platform !== 'darwin' || process.env.METAL_DEVICES !== '')
  return { ...info, ...result, hardware }
}

// 只监测新挂载的预览文档。主页面上下文正常不能证明嵌套效果已提交绘制。
export function monitor() {
  const log = { gl1: 0, gl2: 0, lost: 0, failed: 0, renderers: [] }
  window.__foliaDraws = log
  const painted = new WeakMap()
  window.__foliaPainted = painted
  const seen = new WeakSet()
  for (const [api, key] of [[WebGLRenderingContext, 'gl1'], [WebGL2RenderingContext, 'gl2']]) {
    const query = api.prototype.getProgramParameter
    api.prototype.getProgramParameter = function (program, key) {
      const result = query.call(this, program, key)
      if (key === this.LINK_STATUS && result === false) log.failed++
      return result
    }
    for (const op of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const draw = api.prototype[op]
      if (!draw) continue
      api.prototype[op] = function (...args) {
        if (!seen.has(this)) {
          seen.add(this)
          const ext = this.getExtension('WEBGL_debug_renderer_info')
          log.renderers.push(ext && this.getParameter(ext.UNMASKED_RENDERER_WEBGL))
          this.canvas.addEventListener('webglcontextlost', () => {
            log.lost++
            painted.delete(this.canvas)
          })
        }
        const result = draw.apply(this, args)
        log[key]++
        // 丢失上下文后的绘制会静默返回。每次首次登记才查询驱动，恢复后必须重新绘制。
        if (key === 'gl2' && !painted.has(this.canvas) && !this.isContextLost()) painted.set(this.canvas, this)
        return result
      }
    }
  }
}

// 只在测试的内嵌文档里发出一次性的时间标记。宿主看门狗可能先于测试超时重建沙箱，
// 因此不依赖失败后仍能访问原文档，也不记录消息内容、音乐信息或着色器源码。
export function traceEmbeddedStartup() {
  const mark = name => console.debug('lm-stage-event ' + name + ' ' + Date.now())
  if (location.href !== 'about:srcdoc') {
    if (location.hostname !== 'folia') return
    // 只记录顶级舞台的固定阶段，不保留 URL、载入脚本或消息内容。
    window.addEventListener('message', e => {
      if (e.data?.type === 'lm-painted') mark('painted')
      if (e.data?.lmEmbeddedGL2 === true) mark('liveGL')
    })
    const canvas = HTMLCanvasElement.prototype
    const get = canvas.getContext
    canvas.getContext = function (...args) {
      if (args[0] !== 'webgl2' || this.width !== 1 || this.height !== 1) return get.apply(this, args)
      mark('glOpen')
      const gl = get.apply(this, args)
      mark('glDone')
      return gl
    }
    // 只记录场景切换中内嵌文档的生命周期，不传页面内容和地址。
    const create = Document.prototype.createElement
    Document.prototype.createElement = function (tag, ...rest) {
      if (tag === 'iframe') mark('mount')
      return create.call(this, tag, ...rest)
    }
    const remove = Node.prototype.removeChild
    Node.prototype.removeChild = function (node) {
      if (node?.nodeType !== Node.ELEMENT_NODE ||
          !(node.matches('iframe[data-folia-clock]') || node.querySelector('iframe[data-folia-clock]')))
        return remove.call(this, node)
      mark('unmount')
      try { return remove.call(this, node) }
      finally { mark('detached') }
    }
    const srcdoc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, 'srcdoc')
    Object.defineProperty(HTMLIFrameElement.prototype, 'srcdoc', {
      ...srcdoc,
      set(html) {
        mark('html')
        srcdoc.set.call(this, html)
        mark('parsed')
      }
    })
    new PerformanceObserver(e => {
      for (const entry of e.getEntries()) if (entry.name.includes('client-')) {
        for(const [type, value] of [['request', entry.startTime], ['loaded', entry.responseEnd]]) {
          console.debug('lm-stage-event ' + type + ' ' + Math.round(performance.timeOrigin + value))
        }
      }
    }).observe({ type: 'resource', buffered: true })
    return
  }
  mark('created')
  window.addEventListener('pagehide', () => mark('hidden'), { once: true })
  const receive = ({ source, data }) => {
    if (source !== parent || data?.__c100 !== 1 || data.type !== 'init') return
    mark('lyrics')
    window.removeEventListener('message', receive)
  }
  window.addEventListener('message', receive)
  for (const method of ['linkProgram', 'drawArrays', 'drawElements', 'drawElementsInstanced']) {
    const prototype = WebGL2RenderingContext.prototype
    const saved = prototype[method]
    prototype[method] = function (...args) {
      prototype[method] = saved
      mark(method)
      return saved.apply(this, args)
    }
  }
}

// 超时后只读取子文档的阶段与计数。内置自检口还包含歌词和错误原文，不能直接写进报告。
export function liziLoadState() {
  const stage = window.__stage?.()
  if (!stage || typeof stage !== 'object') return
  const draws = window.__foliaDraws
  return {
    init: Number(stage.lines) > 0, gl: !!stage.gl, frames: Number(stage.frames) || 0,
    draws: draws?.gl2 ?? 0, lost: draws?.lost ?? 0, failed: draws?.failed ?? 0, error: !!stage.err
  }
}

// 只认当前舞台可见的画布。已移除的旧画布、过渡快照、页面背景和测试探针都不计入。
export async function hasStageDraw(host) {
  async function painted(frame, main) {
    const present = await frame.evaluate(isStage => {
      const root = isStage ? document.getElementById('stage') : document.body
      if (!root) return false
      const visible = el => el.clientWidth && el.clientHeight && !el.closest('[inert]') &&
        el.checkVisibility({ visibilityProperty: true, opacityProperty: true })
      function visit(node) {
        for (const canvas of node.querySelectorAll('canvas')) {
          const gl = window.__foliaPainted?.get(canvas)
          if (gl && !gl.isContextLost() && visible(canvas)) return true
        }
        for (const el of node.querySelectorAll('*')) {
          if (el.shadowRoot && !el.closest('[inert]') && visit(el.shadowRoot)) return true
        }
        return false
      }
      return visit(root)
    }, main)
    if (present) return true
    for (const child of frame.childFrames()) {
      if (child.isDetached()) continue
      let el
      try {
        el = await child.frameElement()
        if (await el.evaluate((node, main) =>
          (!main || !!node.closest('#stage')) && !node.closest('[inert]') &&
          node.checkVisibility({ visibilityProperty: true, opacityProperty: true }), main) &&
          await painted(child, false) && !child.isDetached()) return true
      } catch (error) {
        // 浏览器可能先报告旧子帧已脱离，稍后才通知本地帧树。此轮不给它记绘制，
        // 留给调用方在原期限内重新枚举。其他读取异常仍视为测试失败。
        const navigating = /^frame\.evaluate: Execution context was destroyed\b/.test(error.message)
        const removed = !el && /^frame\.frameElement: Frame has been detached\.?$/.test(error.message)
        if (!child.isDetached() && !removed && !navigating) throw error
      } finally {
        await el?.dispose()
      }
    }
    return false
  }
  return painted(host, true)
}

export async function readFrame(win, clip, save) {
  return win.evaluate(async (main, { clip, save }) => {
    const scale = main.webContents.getZoomFactor()
    const rect = Object.fromEntries(Object.entries(clip).map(([k, v]) => [k, Math.round(v * scale)]))
    const image = await main.webContents.capturePage(rect, { stayHidden: true })
    if (image.isEmpty()) throw new Error('empty capture')
    const resized = image.resize({ width: 160, height: 96, quality: 'good' })
    return {
      bytes: resized.toBitmap({ scaleFactor: 1 }).toString('base64'),
      png: save ? image.resize({ width: 480 }).toPNG().toString('base64') : ''
    }
  }, { clip, save })
}

export function changed(a, b) {
  if (!a.length || b.length !== a.length) throw new Error('inconsistent frame size')
  let pixels = 0
  for (let i = 0; i < a.length; i += 4) {
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) >= 24) pixels++
  }
  return pixels
}
