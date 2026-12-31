// 局部适配 antialias-ssaa-msaa（ACUNGER，MIT），
// 仅在隔离歌词文档和不透明来源的子场景执行。函数须独立运行以便注入 srcdoc，不调用 Electron 接口。
export function installSampling(ssaa, msaa, scale, smooth, software = false) {
  const root = document.documentElement
  const ratio = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio')
  const canvas = HTMLCanvasElement.prototype
  const original = canvas.getContext
  const nativeRatio = () => ratio?.get?.call(window) ?? ratio?.value ?? 1
  const budget = msaa ? 1920 * 1080 * 4 : 3840 * 2160 * 4
  const floor = 2 / Math.max(1, scale)
  let promote = false
  function resize() {
    const pixels = innerWidth * innerHeight * 4
    promote = ssaa && pixels > 0 && pixels <= budget && nativeRatio() < floor
    root.dataset.ssaa = !ssaa ? 'off' : pixels > budget ? 'budget' : promote ? 'on' : 'native'
  }
  // 大型二维图层原地调整尺寸会重置上下文标志，仅绘制期间设置画质。保留最近邻图像、采样颜色、小图标和舞台状态。
  const two = window.CanvasRenderingContext2D?.prototype
  const originalDraw = two?.drawImage
  function drawImage(...args) {
    if (!this.imageSmoothingEnabled || this.canvas.width < 64 || this.canvas.height < 64)
      return originalDraw.apply(this, args)
    const before = this.imageSmoothingQuality
    this.imageSmoothingQuality = 'high'
    try { return originalDraw.apply(this, args) }
    finally { this.imageSmoothingQuality = before }
  }
  if (smooth && originalDraw) two.drawImage = drawImage
  if (ssaa || msaa) resize()
  // 高密度显示器下，软件后端按逻辑像素绘制场景。宿主和字幕仍按系统分辨率排版。
  if (software && ratio?.configurable) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true, enumerable: ratio.enumerable,
      get: () => Math.min(1, nativeRatio())
    })
  } else if (ssaa && ratio?.configurable) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true, enumerable: ratio.enumerable,
      get: () => promote ? Math.max(floor, nativeRatio()) : nativeRatio()
    })
    window.addEventListener('resize', resize, true)
  }
  // 已有上下文的属性不可改，选项变化时只重新挂载舞台并保留播放时钟。
  function getContext(kind, options) {
    if (!['webgl', 'webgl2', 'experimental-webgl'].includes(kind)) return original.apply(this, arguments)
    const gl = original.call(this, kind, { ...options, antialias: true }) ?? original.apply(this, arguments)
    if (gl) root.dataset.msaa = gl.getContextAttributes()?.antialias ? 'on' : 'unavailable'
    return gl
  }
  if (msaa) canvas.getContext = getContext
  if (ssaa || msaa) root.dataset.msaa = msaa ? 'requested' : 'off'
  return () => {
    window.removeEventListener('resize', resize, true)
    if ((software || ssaa) && ratio?.configurable) Object.defineProperty(window, 'devicePixelRatio', ratio)
    if (two?.drawImage === drawImage) two.drawImage = originalDraw
    if (canvas.getContext === getContext) canvas.getContext = original
    delete root.dataset.ssaa
    delete root.dataset.msaa
  }
}

let release, key = '', embedded = ''
// 关闭自动重载时编辑不干扰当前舞台。切换样式、手动重载和恢复默认均重读选项。
export function samplingState() {
  let current, mode, revision
  return (request, target, exporting) => {
    const next = request?.revision ?? 0
    if (!current || !request || request.autoReload !== false || mode !== target || revision !== next) {
      current = request ?? { ssaa: false, msaa: false }
      revision = next
      mode = target
    }
    return exporting && current.pauseExport !== false ? { ...current, ssaa: false } : current
  }
}
export function stageSampling(options, scale, software = false) {
  const ssaa = options?.ssaa === true
  const msaa = options?.msaa === true
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1
  const smooth = options?.smooth !== false
  const next = JSON.stringify([ssaa, msaa, factor, smooth, options?.revision ?? 0, software])
  if (key !== next) {
    release?.()
    key = next
    release = installSampling(ssaa, msaa, factor, smooth, software)
    embedded = '(' + installSampling.toString() + ')(' + [ssaa, msaa, 1, smooth, software].join(',') + ');'
  }
  return key
}

export const embeddedSampling = () => embedded
