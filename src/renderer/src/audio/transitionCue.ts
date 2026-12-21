import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'
import { sample } from '../lib/artwork'
import { beamMotion } from './beamMotion'

export type MixCovers = readonly [outgoing?: string, incoming?: string]

// A neutral border can occupy most of an album cover. Prefer the dominant
// colour, then a substantial chromatic region from the same artwork.
async function beamColor(src?: string) {
  if (!src) return
  try {
    const { colors, pair } = await sample(src)
    const rgb = [colors[0], ...(pair ?? [])].find((c) => Math.max(...c) - Math.min(...c) >= 16)
    if (rgb) return 'rgb(' + rgb.join(' ') + ')'
  } catch {
    // Artwork is optional and must never interrupt the audio handoff.
  }
}

// Nested dashes fade by arc length along one closed centreline. A rotating
// ellipse clipped to a rectangle also lights the opposite edge at a corner.
function rim() {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  const steps = 28
  for (let i = 0; i < steps; i++) {
    const stroke = document.createElementNS(ns, 'rect')
    const t = i / steps
    stroke.setAttribute('pathLength', '1000')
    stroke.style.setProperty('--span', (1 - t).toFixed(4))
    stroke.style.stroke = t < 0.48 ? 'var(--beam-tail)' : t < 0.86 ? 'var(--beam-body)' : 'var(--beam-head)'
    stroke.style.strokeOpacity = (0.025 + 0.15 * t + 0.23 * t ** 6).toFixed(3)
    svg.append(stroke)
  }
  return svg
}

export function transitionCue(
  source: AudioNode,
  elapsed: () => number,
  seconds: number,
  prefs: Prefs,
  covers: MixCovers = []
) {
  if (!prefs.mixRing && !prefs.mixCard) return
  const motion = motionPlan(prefs, matchMedia('(prefers-reduced-motion: reduce)').matches)
  if (motion.feedback) return
  const duration = seconds * 1000
  const layers: { layer: HTMLElement; animation: Animation }[] = []
  let frame = 0, last = 0, connected = false
  function disconnect() {
    cancelAnimationFrame(frame)
    if (connected) source.disconnect(analyser)
    connected = false
  }
  function finish() {
    if (!layers.length) return
    off()
    disconnect()
    window.removeEventListener('keydown', finish, true)
    for (const { layer, animation } of layers) {
      animation.cancel()
      layer.remove()
    }
    layers.length = 0
  }
  function outline(host: Element | null, shape: 'ring' | 'card') {
    if (!host) return
    const layer = document.createElement('div')
    layer.className = 'playback-mix-cue playback-mix-' + shape
    layer.setAttribute('aria-hidden', 'true')
    layer.append(rim())
    host.append(layer)
    const animation = layer.animate(
      [
        { opacity: 0, '--mix-progress': '0%', easing: 'ease-out' },
        { opacity: 1, '--mix-progress': '0%', offset: Math.min(0.1, 360 / duration), easing: 'ease-in-out' },
        { opacity: 1, '--mix-progress': '100%', offset: 0.8 },
        { opacity: 1, '--mix-progress': '100%', offset: 1 - Math.min(0.15, 540 / duration), easing: 'ease-in-out' },
        { opacity: 0, '--mix-progress': '100%' }
      ],
      duration
    )
    animation.pause()
    layers.push({ layer, animation })
  }
  if (prefs.mixRing) outline(document.querySelector('main'), 'ring')
  if (prefs.mixCard) outline(document.querySelector('.dock-card .openSong'), 'card')
  if (!layers.length) return
  // Tap the combined decks without touching the clock/spectrum analysers,
  // playback gains or the output device. Read just once for both outlines.
  const analyser = source.context.createAnalyser()
  const rate = source.context.sampleRate
  analyser.fftSize = rate > 96000 ? 8192 : rate > 48000 ? 4096 : 2048
  analyser.smoothingTimeConstant = 0
  analyser.minDecibels = -78
  analyser.maxDecibels = -6
  const bins = new Uint8Array(analyser.frequencyBinCount)
  const step = beamMotion(rate / analyser.fftSize)
  const interval = 1000 / Math.min(60, motion.fps || 60)
  function paint(time: number) {
    const position = Math.max(0, elapsed())
    if (position >= seconds) return finish()
    frame = requestAnimationFrame(paint)
    if (time - last < interval - 1) return
    analyser.getByteFrequencyData(bins)
    const light = step(bins, (time - last) / 1000, position / seconds)
    last = time
    for (const { layer, animation } of layers) {
      animation.currentTime = position * 1000
      layer.style.setProperty('--beam-travel', light.travel.toFixed(5))
      layer.style.setProperty('--beam-length', light.length.toFixed(2))
      layer.style.setProperty('--beam-light', light.brightness.toFixed(3))
    }
  }
  const off = window.light.onMainVisible((shown) => {
    if (!shown) return disconnect()
    if (connected) return
    source.connect(analyser)
    connected = true
    last = performance.now() - interval
    frame = requestAnimationFrame(paint)
  })
  // The two handoff modes publish the new track at different times. Keep
  // both colours bound to this overlap, even if the queue changes mid-fade.
  const outgoing = beamColor(covers[0])
  const incoming = covers[0] === covers[1] ? outgoing : beamColor(covers[1])
  for (const [name, task] of [['--mix-from', outgoing], ['--mix-to', incoming]] as const) {
    void task.then((color) => {
      if (color) for (const { layer } of layers) layer.style.setProperty(name, color)
    })
  }
  window.addEventListener('keydown', finish, true)
  return finish
}
