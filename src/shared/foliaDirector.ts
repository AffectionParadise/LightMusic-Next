// Host adaptations of Random Pool+, Lyric Style Switcher and BPM Style Director.
// Credits, source versions and MIT notices are in third-party/folia/mods/extensions.
import catalog from './catalog.json'
import type { Prefs, Track } from './model'

export type StyleRule = { min: number; max: number; mode: string }
export const tempoDefaults = {
  detect: true, online: false, respectManual: true, restore: true,
  threshold: 0.45, seconds: 60, limit: 96, fallback: ''
}
export type TempoSettings = typeof tempoDefaults
export const tempoOutcomes = ['estimate', 'limit', 'offline', 'noBeat', 'failed'] as const
export type TempoSource = 'manual' | 'tag' | 'analysis' | 'cache' | 'unknown' | 'low' | 'pending' | typeof tempoOutcomes[number]
export type TempoState = { session: number; source: TempoSource; bpm?: number; confidence?: number; job?: number; held?: boolean }
export type TempoResult = { type: 'styleEstimate'; session: number; job: number; result: typeof tempoOutcomes[number]; bpm?: number; confidence?: number }
export type StyleDirector = {
  emptyPool?: boolean
  detection?: TempoSettings
  estimates?: [string, number, number][]
  strategy: 'random' | 'bag' | 'fixed' | 'bpm'
  rules: StyleRule[]
  pins: [string, string][]
  memory: [string, string][]
  corrections: [string, number][]
}
export const directorDefaults: StyleDirector = {
  strategy: 'random',
  rules: [
    { min: 30, max: 90, mode: 'fume' }, { min: 90, max: 120, mode: 'classic' },
    { min: 120, max: 150, mode: 'sonnet' }, { min: 150, max: 361, mode: 'tempera' }
  ],
  pins: [], memory: [], corrections: []
}
const styles = new Set(catalog.styles.map(item => item.id).filter(id => id !== 'normal'))
const known = (id: unknown) => typeof id === 'string' && styles.has(id)
const tempo = (bpm: unknown): bpm is number => typeof bpm === 'number' && bpm >= 30 && bpm <= 360
export const memoryLimit = 2000

function pairs(value: unknown, valid: (entry: unknown) => boolean) {
  return Array.isArray(value) && value.length <= memoryLimit && value.every(pair =>
    Array.isArray(pair) && pair.length === 2 && typeof pair[0] === 'string' &&
    pair[0].length > 0 && pair[0].length <= 520 && !/[\u0000-\u001f]/.test(pair[0]) && valid(pair[1])
  ) && new Set(value.map(pair => pair[0])).size === value.length
}
export function validDirector(value: unknown): value is StyleDirector {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const d = value as StyleDirector
  if (Object.keys(d).some(k => !['strategy','pins','memory','corrections','rules','detection','estimates','emptyPool'].includes(k))) return false
  if ('emptyPool' in d && typeof d.emptyPool !== 'boolean') return false
  if ('detection' in d) {
    const options = d.detection
    if (!options || Object.keys(options).length !== Object.keys(tempoDefaults).length ||
      !Object.entries(tempoDefaults).every(([key,v]) => typeof options[key as keyof TempoSettings] === typeof v) ||
      !Number.isInteger(options.seconds) || options.seconds < 20 || options.seconds > 120 ||
      !Number.isInteger(options.limit) || options.limit < 16 || options.limit > 256 ||
      !(options.threshold >= 0 && options.threshold <= 1) || (options.fallback && !known(options.fallback))) return false
  }
  if ('estimates' in d) {
    const list = d.estimates
    if (!Array.isArray(list) || list.length > 500 || !list.every(item =>
      Array.isArray(item) && item.length === 3 && typeof item[0] === 'string' && item[0].length > 0 &&
      item[0].length <= 520 && !/[\u0000-\u001f]/.test(item[0]) && tempo(item[1]) &&
      typeof item[2] === 'number' && item[2] >= 0 && item[2] <= 1) || new Set(list.map(item => item[0])).size !== list.length) return false
  }
  return ['random', 'bag', 'fixed', 'bpm'].includes(d.strategy) &&
    pairs(d.pins, known) && pairs(d.memory, known) && pairs(d.corrections, tempo) &&
    Array.isArray(d.rules) && d.rules.length > 0 && d.rules.length <= 32 &&
    d.rules.every((rule, i) => rule && Object.keys(rule).length === 3 && known(rule.mode) &&
      Number.isInteger(rule.min) && Number.isInteger(rule.max) && rule.min >= 30 && rule.max <= 361 &&
      rule.min < rule.max && (!i || d.rules[i - 1].max <= rule.min))
}
export function remember<T>(pairs: [string, T][], key: string, value?: T): [string, T][] {
  const next = pairs.filter(pair => pair[0] !== key)
  if (value !== undefined) next.push([key, value])
  return next.slice(-memoryLimit)
}
export function togglePin(prefs: Prefs, id: string) {
  const display = prefs.foliaDisplay
  const config = display.director ?? directorDefaults
  const pinned = config.pins.some(pair => pair[0] === id)
  const pins = remember(config.pins, id, pinned ? undefined : prefs.style)
  return { foliaDisplay: { ...display, director: { ...config, pins } } }
}
export function togglePool(prefs: Prefs) {
  const display = prefs.foliaDisplay
  const director = display.director ?? directorDefaults
  const enabled = prefs.foliaRandom && director.strategy === 'bag'
  return { foliaRandom: !enabled, foliaDisplay: { ...display, director: { ...director, strategy: 'bag' as const } } }
}
export function songTempo(config: StyleDirector, song: Pick<Track, 'id' | 'bpm'>, detected?: number) {
  const value = config.corrections.find(([key]) => key === song.id)?.[1] ?? song.bpm
  return tempo(value) ? value : tempo(detected) ? detected : undefined
}
export function atTempo(rules: StyleRule[], bpm?: number) {
  return tempo(bpm) ? rules.find(rule => rule.min <= bpm && bpm < rule.max)?.mode : undefined
}

// Only use already decoded beats. Reject discontinuities, weak estimates and
// incomplete analyses. The device's tempo map is never fetched a second time.
export function estimateTempo(times: readonly number[]) {
  const gaps: number[] = []
  for (let i = 1; i < Math.min(times.length, 257); i++) {
    const gap = times[i] - times[i - 1]
    if (tempo(60 / gap)) gaps.push(gap)
  }
  if (gaps.length < 6) return
  const middle = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]
  if (gaps.filter(gap => Math.abs(gap / middle - 1) < 0.08).length < gaps.length * 0.6) return
  return Math.round(60 / middle)
}

// A bag lives for one player session. When fewer than four styles are enabled,
// exclude as many recent entries as possible without ever blocking a draw.
export class StyleBag {
  private pool = ''
  private remaining: string[] = []
  private recent: string[] = []
  private draws = 0
  draw(pool: string[], current: string, random = Math.random) {
    const key = pool.join('|')
    if (this.pool !== key) {
      this.pool = key
      this.remaining = []
      this.recent = []
      this.draws = 0
    }
    if (!this.remaining.length) {
      this.remaining = [...pool]
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        const swap = this.remaining[i]
        this.remaining[i] = this.remaining[j]
        this.remaining[j] = swap
      }
    }
    if (!this.remaining.length) return current
    const recent = [...this.recent.filter(id => id !== current), current].slice(-3)
    let index = -1
    while (index < 0) {
      index = this.remaining.findIndex(id => !recent.includes(id))
      recent.shift()
    }
    // Pool+ 1.1.2 favours a mod on every fourth mixed draw. Take it
    // from the remaining bag without dropping the displaced built-in.
    if (++this.draws % 4 === 0 && pool.some(id => !id.startsWith('mod:'))) {
      const mod = this.remaining.findIndex(id => id.startsWith('mod:') && !this.recent.includes(id) && id !== current)
      if (mod >= 0) index = mod
    }
    const [mode] = this.remaining.splice(index, 1)
    this.recent = [...this.recent, mode].slice(-3)
    return mode
  }
}
