import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'

// The outline follows its host as the dock changes size. CSS handles the orbit,
// while this envelope uses the actual audible overlap, including early exits.
export function transitionCue(seconds: number, prefs: Prefs) {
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
          { opacity: 0, easing: 'ease-out' },
          { opacity: 1, offset: Math.min(0.1, 360 / duration) },
          { opacity: 1, offset: 1 - Math.min(0.15, 540 / duration), easing: 'ease-in-out' },
          { opacity: 0 }
        ],
        duration
      )
    )
  }
  if (prefs.mixRing) outline(document.querySelector('main'), 'ring')
  if (prefs.mixCard) outline(document.querySelector('.dock-card .openSong'), 'card')
  if (!animations.length) return
  window.addEventListener('keydown', finish, true)
  animations[0].onfinish = finish
  return finish
}
