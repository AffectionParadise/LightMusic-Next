import { nextFoliaStyle } from '../../shared/folia'
import { stageModes } from '../../shared/foliaPresentation'
import { atTempo, directorDefaults, remember, StyleBag, tempoDefaults,
  type TempoState, type TempoResult, type StyleDirector as Config } from '../../shared/foliaDirector'
import type { Prefs, Local, Track } from '../../shared/model'

type Run = { session: number; style: string; id: string; privateSession: boolean; job?: number; apply: boolean }
const byTempo = (p: Prefs) => p.foliaRandom && p.style !== 'normal' && p.foliaDisplay.director?.strategy === 'bpm'
const known = (bpm?: number): bpm is number => bpm != null && bpm >= 30 && bpm <= 360

// One owner for playback, manual commands, desktop lyrics and PiP. No timers
// or decoder handles are retained in the main process.
export class StyleDirector {
  private bag = new StyleBag()
  private pending?: Run
  private revision = 0
  private before?: string
  private held = false
  status?: TempoState

  cancel() {
    this.pending = undefined
    this.status = undefined
  }
  // Only for reopening the same queue entry. Preserve a manual choice or
  // completed result. In-flight probes get a fresh token for the new decoder.
  reopen(session: number) {
    const status = this.status
    if (!status || status.session !== session - 1) return this.cancel()
    this.status = { ...status, session }
    if (this.pending) {
      this.pending.session = session
      if (status.job) this.status.job = this.pending.job = ++this.revision
    }
  }
  draw(prefs: Prefs) {
    const { director, pool } = prefs.foliaDisplay
    if (director?.emptyPool) return
    const choices = pool.length ? pool : stageModes
    prefs.style = director?.strategy === 'bag' ? this.bag.draw(choices,prefs.style)
      : nextFoliaStyle(prefs.style === 'normal' ? '' : prefs.style, Math.random, choices)
  }
  // The style picker enables shuffle and chooses for this song in one command.
  // Its choice must follow the same pin and memory rules as a track change.
  activate(prefs: Prefs, track: Track | undefined, session: number, privateSession: boolean) {
    const display = prefs.foliaDisplay
    const config = display.director ?? directorDefaults
    prefs.foliaRandom = true
    prefs.foliaDisplay = { ...display, director: { ...config, emptyPool: false,
      strategy: config.strategy === 'fixed' ? 'fixed' : 'random' } }
    this.before = undefined
    if (track && !track.video) this.begin(prefs, track, session, privateSession, undefined, true)
    else {
      this.cancel()
      this.draw(prefs)
    }
  }
  begin(prefs: Prefs, track: Track, session: number, privateSession: boolean, analysis?: number, activate = false) {
    this.cancel()
    this.held = false
    if (!prefs.foliaRandom || track.video || (!activate && prefs.style === 'normal')) return
    const display = prefs.foliaDisplay
    const config = display.director ?? directorDefaults
    const pin = config.pins.find(([id]) => id === track.id)?.[1]
    if (pin) {
      prefs.style = pin
      return
    }
    if (config.strategy === 'bpm') {
      this.tempo(prefs, track, session, privateSession, false, analysis)
      return
    }
    if (config.emptyPool) return
    if (config.strategy === 'fixed') {
      const saved = config.memory.find(([id]) => id === track.id)?.[1]
      if (saved && (!display.pool.length || display.pool.includes(saved))) {
        prefs.style = saved
        return
      }
    }
    this.draw(prefs)
    if (config.strategy === 'fixed' && !privateSession && track.id.length <= 520)
      prefs.foliaDisplay = { ...display, director: { ...config, memory: remember(config.memory, track.id, prefs.style) } }
  }

  changed(p: Prefs, track: Local | undefined, session: number, privateSession: boolean,
    prior: { enabled: boolean; style: string; config?: Config }, manual: boolean) {
    const cfg = p.foliaDisplay.director
    const was = prior.enabled && prior.config?.strategy === 'bpm' && prior.style !== 'normal'
    if (!byTempo(p)) {
      if (!manual && was && this.before && !this.held && prior.config?.detection?.restore !== false) p.style = this.before
      this.before = undefined
      this.held = false
      this.cancel()
      return
    }
    if (!track || track.video) return
    if (manual && cfg?.detection?.respectManual !== false) {
      this.held = true
      this.pending = undefined
      this.status = { ...this.status, session, source: this.status?.job ? 'unknown' : this.status?.source ?? 'unknown', job: undefined, held: true }
      return
    }
    if (privateSession && this.pending) this.cancel()
    const correcting = prior.config?.corrections.find(item => item[0] === track.id)?.[1] !==
      cfg?.corrections.find(item => item[0] === track.id)?.[1]
    if (this.held && !correcting && cfg?.detection?.respectManual !== false) return
    if (manual || !was || correcting || JSON.stringify(prior.config?.detection) !== JSON.stringify(cfg?.detection) ||
        JSON.stringify(prior.config?.rules) !== JSON.stringify(cfg?.rules) ||
        prior.config?.pins.find(item => item[0] === track.id)?.[1] !== cfg?.pins.find(item => item[0] === track.id)?.[1]) {
      this.tempo(p,track,session,privateSession,false,track.playbackNotes?.measurement?.bpm)
    }
  }

  tempo(p: Prefs, track: Track, session: number, privateSession: boolean, retry = false, analysis?: number) {
    this.cancel()
    this.held = false
    if (track.video || p.style === 'normal') return
    const cfg = p.foliaDisplay.director ?? directorDefaults
    const settings = cfg.detection ?? tempoDefaults
    const id = track.id
    const correction = cfg.corrections.find(pair => pair[0] === id)?.[1]
    const cached = cfg.estimates?.find(pair => pair[0] === id)
    const pin = cfg.pins.find(pair => pair[0] === id)?.[1]
    const apply = byTempo(p) && !pin
    if (apply) this.before ??= p.style
    if (pin && byTempo(p)) p.style = pin
    this.pending = { id, session, style: p.style, privateSession, apply }
    if (correction) return this.finish(p, { session, source: 'manual', bpm: correction })
    if (!retry && known(track.bpm)) return this.finish(p, { session, source: 'tag', bpm: track.bpm })
    if (!retry && known(analysis)) return this.finish(p, { session, source: 'analysis', bpm: analysis })
    if (!retry && cached) return this.finish(p, { session, source: 'cache', bpm: cached[1], confidence: cached[2] })
    if (!privateSession && (settings.detect || retry)) {
      this.pending.job = ++this.revision
      this.status = { session, source: 'pending', job: this.revision }
    } else {
      this.status = { session, source: 'unknown' }
      if (apply && settings.fallback) p.style = this.pending.style = settings.fallback
    }
  }

  private finish(p: Prefs, state: TempoState) {
    const run = this.pending
    if (!run || state.session !== run.session || p.style !== run.style) return
    const cfg = p.foliaDisplay.director ?? directorDefaults
    const options = cfg.detection ?? tempoDefaults
    const low = state.confidence != null && state.confidence < options.threshold
    this.status = low ? { ...state, source: 'low' } : state
    if (run.apply && byTempo(p)) {
      const target = low || !state.bpm ? options.fallback : atTempo(cfg.rules,state.bpm)
      if (target) p.style = run.style = target
    }
    // A failed read does not disqualify a later host beat analysis.
    if (state.bpm && !low) this.pending = undefined
    else delete run.job
  }

  result(p: Prefs, event: TempoResult) {
    const run = this.pending
    if (!run || run.job !== event.job || run.session !== event.session || p.style !== run.style) return false
    const { bpm, confidence, result: source, session } = event
    if (known(bpm) && confidence != null && !run.privateSession && run.id.length <= 520) {
      const cfg = p.foliaDisplay.director ?? directorDefaults
      const estimates = (cfg.estimates ?? []).filter(([id]) => id !== run.id)
      estimates.push([run.id,bpm,confidence])
      p.foliaDisplay = { ...p.foliaDisplay, director: { ...cfg, estimates: estimates.slice(-500) } }
    }
    this.finish(p, { session, source, bpm, confidence })
    return true
  }
  measured(p: Prefs, session: number, bpm?: number) {
    if (known(bpm) && byTempo(p)) this.finish(p,{ session, source: 'analysis', bpm })
  }
}
