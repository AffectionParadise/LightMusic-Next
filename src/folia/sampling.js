// Scoped adaptation of antialias-ssaa-msaa (ACUNGER, MIT). Called only in
// the isolated lyric document and its opaque child scenes. No Electron APIs.
// Keep this function self-contained for the srcdoc bootstrap.
export function installSampling(ssaa, msaa, scale) {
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
  resize()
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
  root.dataset.msaa = msaa ? 'requested' : 'off'
  return () => {
    window.removeEventListener('resize', resize, true)
    if (ssaa && ratio?.configurable) Object.defineProperty(window, 'devicePixelRatio', ratio)
    if (canvas.getContext === getContext) canvas.getContext = original
    delete root.dataset.ssaa
    delete root.dataset.msaa
  }
}

let release, key = '', embedded = ''
export function stageSampling(options, scale) {
  const ssaa = options?.ssaa === true
  const msaa = options?.msaa === true
  const factor = Number.isFinite(scale) && scale > 0 ? scale : 1
  const next = ssaa || msaa ? JSON.stringify([ssaa, msaa, factor]) : ''
  if (key !== next) {
    release?.()
    key = next
    release = key ? installSampling(ssaa, msaa, factor) : undefined
    embedded = key ? '(' + installSampling.toString() + ')(' + [ssaa, msaa, 1].join(',') + ');' : ''
  }
  return key
}

export const embeddedSampling = () => embedded
