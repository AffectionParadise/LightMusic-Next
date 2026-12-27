// Scoped adaptation of antialias-ssaa-msaa (ACUNGER, MIT). Called only in
// the isolated lyric document and its opaque child scenes. No Electron APIs.
// Keep this function self-contained for the srcdoc bootstrap.
export function installSampling(ssaa, msaa, scale, smooth) {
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
  // Large 2D layers can be resized in-place, which resets context flags.
  // Set quality just for the draw. Preserve nearest-neighbour art, sampled
  // colors, small icons and any state owned by the stage.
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
  if (ssaa && ratio?.configurable) {
    Object.defineProperty(window, 'devicePixelRatio', {
      configurable: true, enumerable: ratio.enumerable,
      get: () => promote ? Math.max(floor, nativeRatio()) : nativeRatio()
    })
    window.addEventListener('resize', resize, true)
  }
  // Changing an existing context's attributes is impossible. The host
  // remounts just the stage on an option change, keeping the playback clock.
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
    if (ssaa && ratio?.configurable) Object.defineProperty(window, 'devicePixelRatio', ratio)
    if (two?.drawImage === drawImage) two.drawImage = originalDraw
    if (canvas.getContext === getContext) canvas.getContext = original
    delete root.dataset.ssaa
    delete root.dataset.msaa
  }
}

let release, key = '', embedded = ''
// Keep a running stage intact while the user is editing with auto reload off.
// Switching styles, explicit reapply and restoring defaults all reread options.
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
export function stageSampling(options, scale) {
  const ssaa = options?.ssaa === true
  const msaa = options?.msaa === true
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1
  const smooth = options?.smooth !== false
  const next = JSON.stringify([ssaa, msaa, factor, smooth, options?.revision ?? 0])
  if (key !== next) {
    release?.()
    key = next
    release = installSampling(ssaa, msaa, factor, smooth)
    embedded = '(' + installSampling.toString() + ')(' + [ssaa, msaa, 1, smooth].join(',') + ');'
  }
  return key
}

export const embeddedSampling = () => embedded
