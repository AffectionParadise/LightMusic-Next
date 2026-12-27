import { nextFoliaStyle } from '../../shared/folia'
import { stageModes } from '../../shared/foliaPresentation'
import { atTempo, directorDefaults, remember, songTempo, StyleBag } from '../../shared/foliaDirector'
import type { Prefs, Track } from '../../shared/model'

// A single owner decides the concrete style for the player, desktop and PiP.
// An asynchronous tempo measurement may complete exactly one pending decision.
export class StyleDirector {
  private bag = new StyleBag()
  private pending?: { session: number; style: string }

  cancel() {
    this.pending = undefined
  }

  begin(prefs: Prefs, track: Track, session: number, privateSession: boolean) {
    this.cancel()
    if (!prefs.foliaRandom || track.video || prefs.style === 'normal') return
    const display = prefs.foliaDisplay
    const config = display.director ?? directorDefaults
    const pool = display.pool.length ? display.pool : stageModes
    const pin = config.pins.find(([id]) => id === track.id)?.[1]
    if (pin) {
      prefs.style = pin
      return
    }
    if (config.strategy === 'bpm') {
      const bpm = songTempo(config, track)
      if (bpm === undefined) this.pending = { session, style: prefs.style }
      else prefs.style = atTempo(config.rules, bpm) ?? prefs.style
      return
    }
    if (config.strategy === 'bag') {
      prefs.style = this.bag.draw(pool, prefs.style)
      return
    }
    if (config.strategy === 'fixed') {
      const saved = config.memory.find(([id]) => id === track.id)?.[1]
      if (saved && pool.includes(saved)) {
        prefs.style = saved
        return
      }
    }
    prefs.style = nextFoliaStyle(prefs.style, Math.random, pool)
    if (config.strategy === 'fixed' && !privateSession && track.id.length <= 520)
      prefs.foliaDisplay = { ...display, director: { ...config, memory: remember(config.memory, track.id, prefs.style) } }
  }

  measured(prefs: Prefs, session: number, bpm?: number) {
    const config = prefs.foliaDisplay.director
    if (!this.pending || this.pending.session !== session || !bpm || !prefs.foliaRandom ||
        config?.strategy !== 'bpm' || prefs.style !== this.pending.style) return
    this.cancel()
    prefs.style = atTempo(config.rules, bpm) ?? prefs.style
  }
}
