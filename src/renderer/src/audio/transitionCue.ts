import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'
import { sample } from '../lib/artwork'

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

// The outline follows its host as the dock changes size. CSS handles the orbit,
// while this envelope uses the actual audible overlap, including early exits.
export function transitionCue(seconds: number, prefs: Prefs, covers: MixCovers = []) {
  if (!prefs.mixRing && !prefs.mixCard) return
  const motion = motionPlan(prefs, matchMedia('(prefers-reduced-motion: reduce)').matches)
  if (motion.feedback) return
  const duration = seconds * 1000
  const layers: HTMLElement[] = []
  const animations: Animation[] = []
  function finish() {
    window.removeEventListener('keydown', finish, true)
    for (const animation of animations) animation.cancel()
    for (const layer of layers) layer.remove()
    layers.length = animations.length = 0
  }
  function outline(host: Element | null, shape: 'ring' | 'card') {
    if (!host) return
    const layer = document.createElement('div')
    layer.className = 'playback-mix-cue playback-mix-' + shape
    layer.setAttribute('aria-hidden', 'true')
    layer.append(document.createElement('div'))
    host.append(layer)
    layers.push(layer)
    animations.push(
      layer.animate(
        [
          { opacity: 0, '--mix-progress': '0%', easing: 'ease-out' },
          { opacity: 1, '--mix-progress': '0%', offset: Math.min(0.1, 360 / duration), easing: 'ease-in-out' },
          { opacity: 1, '--mix-progress': '100%', offset: 0.8 },
          { opacity: 1, '--mix-progress': '100%', offset: 1 - Math.min(0.15, 540 / duration), easing: 'ease-in-out' },
          { opacity: 0, '--mix-progress': '100%' }
        ],
        duration
      )
    )
  }
  if (prefs.mixRing) outline(document.querySelector('main'), 'ring')
  if (prefs.mixCard) outline(document.querySelector('.dock-card .openSong'), 'card')
  if (!animations.length) return
  // The two handoff modes publish the new track at different times. Keep
  // both colours bound to this overlap, even if the queue changes mid-fade.
  const outgoing = beamColor(covers[0])
  const incoming = covers[0] === covers[1] ? outgoing : beamColor(covers[1])
  for (const [name, task] of [['--mix-from', outgoing], ['--mix-to', incoming]] as const) {
    void task.then((color) => {
      if (color) for (const layer of layers) layer.style.setProperty(name, color)
    })
  }
  window.addEventListener('keydown', finish, true)
  animations[0].onfinish = finish
  return finish
}
