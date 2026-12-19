import { motionPlan } from '../../../shared/graphics'
import type { Prefs } from '../../../shared/model'

// Paint directly on the live dock. No React state or timer is needed per frame.
export function transitionCue(seconds: number, prefs: Prefs) {
  if (!prefs.mixRing && !prefs.mixCard) return
  const motion = motionPlan(prefs, matchMedia('(prefers-reduced-motion: reduce)').matches)
  if (motion.feedback) return
  const animations: Animation[] = []
  const ring = prefs.mixRing ? document.createElement('div') : null
  const duration = seconds * 1000
  function finish() {
    window.removeEventListener('keydown', finish, true)
    ring?.remove()
    for (const animation of animations) animation.cancel()
  }
  if (ring) {
    ring.className = 'playback-mix-ring'
    ring.setAttribute('aria-hidden', 'true')
    document.querySelector('main')?.appendChild(ring)
    animations.push(
      ring.animate(
        [
          { opacity: 0, transform: 'scale(.7) rotate(0)' },
          { opacity: 1, offset: 0.1 },
          { opacity: 1, offset: 0.85 },
          { opacity: 0, transform: 'scale(1.12) rotate(360deg)' }
        ],
        duration
      )
    )
  }
  const card = prefs.mixCard && document.querySelector('.dock-card')
  if (card) {
    const glow = 'inset 0 0 0 2px var(--accent)'
    animations.push(
      card.animate(
        [
          { boxShadow: 'none' },
          { boxShadow: glow, offset: 0.2 },
          { boxShadow: glow, offset: 0.72 },
          { boxShadow: 'none' }
        ],
        duration
      )
    )
  }
  if (!animations.length) return
  window.addEventListener('keydown', finish, true)
  animations[0].onfinish = finish
  return finish
}
