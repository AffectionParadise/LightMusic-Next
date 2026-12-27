import { describe, expect, it } from 'vitest'
import { StyleDirector } from '../../src/main/playback/styleDirector'
import { commandSchema } from '../../src/main/commands'
import { directorDefaults, StyleBag, tempoDefaults, togglePin, togglePool, validDirector } from '../../src/shared/foliaDirector'
import { reapplySampling, validFoliaDisplay } from '../../src/shared/foliaPresentation'
import { empty } from '../../src/shared/model'
import { estimateBpm } from '../../third-party/folia/mods/extensions/bpm-style-director/estimator.mjs'

const load = (path: string) => import(new URL('../../src/folia/' + path, import.meta.url).href)
const settings = await load('motion/motionSettings.mjs')
const { design, composition, place, carryWord } = await load('motion/motionDesign.mjs')
const { samplingState } = await load('sampling.js')
const song = { id: 'local', title: 'Song', artist: 'Voice', album: '', duration: 60, format: 'WAV' }
const l = { text: 'Wind,' }, r = { text: 'wind' }
function config() {
  const p = structuredClone(empty().prefs)
  p.style = 'classic'
  p.foliaRandom = true
  p.foliaDisplay.director = { ...structuredClone(directorDefaults), strategy: 'bpm', detection: { ...tempoDefaults } }
  return p
}

describe('Lyrics Motion public controls', () => {
  const controls = (custom: boolean) => settings.controls(custom) as { key: string; defaultValue: unknown; options?: { value: string }[] }[]
  const fields = controls(true)
  const values = Object.fromEntries(fields.map(f => [f.key,f.defaultValue]))
  it('uses the simple and custom defaults and independent previews', () => {
    expect(controls(false).find(f => f.key === 'camera')?.defaultValue).toBe('continuous')
    expect(values).toMatchObject({ smoothing: 50, travel: 65, variety: 35, camera: 'follow', zoom: 110, beat: 70, duration: 1 })
    expect(fields.find(f => f.key === 'camera')?.options).toHaveLength(6)
    expect(fields.find(f => f.key === 'preset')?.options).toHaveLength(5)
    expect(fields.find(f => f.key === 'face')?.options).toHaveLength(6)
    expect(settings.options({ ...values, preset: 'hype' }).camera).toBe('pulse')
    const calm = settings.options({ ...values, preset: 'calm' })
    expect([6,7,8,9]).toContain(design(calm,5,'Words').enter)
    expect(design({ ...calm, entrance: '3' },5,'Words').enter).toBe(3)
    expect(design({ ...values, poster: '8' },2,'中文').poster).toBe(-1)
    expect(values.camera).toBe('follow')
    expect(design({ ...values, entrance: '4' },2,'words')).toEqual({ layout: 0, enter: 4, poster: -1 })
    expect(design({ ...values, layout: '9', entrance: '1' },2,'words')).toEqual({ layout: 9, enter: 1, poster: -1 })
    expect(design({ ...values, poster: '7', poster7: false },2,'words').poster).toBe(7)
  })
  it.each([['layout',38],['poster',15],['entrance',22]] as const)('can isolate each %s without changing the preview', (key,count) => {
    const flags = fields.filter(f => new RegExp('^' + key + '[0-9]+$').test(f.key))
    expect(flags).toHaveLength(count)
    for (let i = 0; i < count; i++) {
      const pool = Object.fromEntries(fields.filter(f => /\d+$/.test(f.key)).map(f => [f.key,false]))
      pool[key+i] = true
      const chosen = design({ ...values, ...pool },i,'Timed lyric text')
      expect(chosen[key === 'entrance' ? 'enter' : key]).toBe(i)
      expect(values[key]).toBe('auto')
    }
  })
  it.each(Array.from({length:38},(_,i) => i))('keeps every word and finite geometry in layout %i', layout => {
    const words = Array.from({length:12},(_,i) => ({ row: i >> 2, width: i % 2 ? 35 : 71, text: i + 'a' }))
    const frame = place({ words },composition({ layout, poster: -1 }).id,33)
    expect(frame.cells).toHaveLength(words.length)
    for (const word of words) {
      const { x, y, scale, angle } = frame.byWord.get(word)
      expect([x,y,scale,angle].every(Number.isFinite)).toBe(true)
      expect(Math.abs(x) + scale * word.width / 2).toBeLessThanOrEqual(frame.width / 2 + 0.001)
      const cell = frame.byWord.get(word)
      expect(Math.abs(y) + cell.dy).toBeLessThanOrEqual(frame.height / 2 + 0.001)
      if (layout === 15 || layout === 18) continue
      for (const other of frame.cells) {
        if (cell === other) continue
        expect(Math.abs(x - other.x) + 0.001 >= cell.dx + other.dx ||
          Math.abs(y - other.y) + 0.001 >= cell.dy + other.dy).toBe(true)
      }
    }
  })
  it('carries a single word and prioritizes visible matches, ignoring punctuation and case', () => {
    const first = { text: 'WIND!' }, other = { text: 'rain' }
    expect(carryWord([l],[first,r],'edges').to).toBe(r)
    expect(carryWord([l],[first,r],'start').to).toBe(first)
    expect(carryWord([l],[first,other],'end')).toBeUndefined()
    expect(carryWord([other,l],[other,r],'any',(word: unknown) => word === other).to).toBe(other)
    expect(carryWord([{ text: '!' }],[{text: '?'}],'any')).toBeUndefined()
  })
})

it('Random Pool+ favours mods on the fourth draw, keeps the whole bag, and distinguishes none from all', () => {
  const bag = new StyleBag()
  const pool = ['classic','sonnet','fume','partita','mod:lyrics-motion-picker:picker']
  const drawn = pool.map(() => bag.draw(pool,'',() => 0.999))
  expect(drawn[3]).toBe(pool[4])
  expect(new Set(drawn)).toEqual(new Set(pool))
  const p = config()
  Object.assign(p,togglePool(p))
  const player = new StyleDirector()
  p.foliaDisplay.director!.emptyPool = true
  player.begin(p,song,1,false)
  expect(p.style).toBe('classic')
  p.foliaDisplay.director!.emptyPool = false
  p.foliaDisplay.pool = ['sonnet']
  player.draw(p)
  expect(p.style).toBe('sonnet')
  expect(togglePool(p).foliaRandom).toBe(false)
})

it('uses the same pin and unpin action on the stage and settings panel', () => {
  const p = config()
  p.foliaDisplay.director!.strategy = 'fixed'
  Object.assign(p,togglePin(p,song.id))
  p.style = 'fume'
  new StyleDirector().begin(p,song,2,false)
  expect(p.style).toBe('classic')
  expect(togglePin(p,song.id).foliaDisplay.director.pins).toEqual([])
})

it('enables shuffle from the picker atomically without overriding pins or fixed draws', () => {
  const player = new StyleDirector()
  const p = config()
  p.style = 'normal'
  p.foliaRandom = false
  const cfg = p.foliaDisplay.director!
  Object.assign(cfg, { strategy: 'fixed', pins: [[song.id, 'fume']], memory: [[song.id, 'classic']], emptyPool: true })
  player.activate(p,song,1,false)
  expect(p.foliaRandom).toBe(true)
  expect(p.style).toBe('fume')
  expect(p.foliaDisplay.director!.emptyPool).toBe(false)
  p.foliaDisplay.director!.pins = []
  player.activate(p,song,1,false)
  expect(p.style).toBe('classic')
  expect(commandSchema.safeParse({ type: 'styleDirector', session: 1, action: 'activate' }).success).toBe(true)
})

it('calculates a synthetic 120 BPM pulse and rejects silence', () => {
  const samples = new Float32Array(11025 * 20)
  expect(estimateBpm(samples,11025).bpm).toBeNull()
  for (let i = 0; i < samples.length; i++) {
    const part = i % 5512
    samples[i] = part < 450 ? Math.sin(part * 0.4) * Math.exp(-part / 120) : 0
  }
  const estimate = estimateBpm(samples,11025)
  expect(estimate.bpm).toBeCloseTo(120,0)
  expect(estimate.confidence).toBeGreaterThan(0.45)
})

it('respects correction, cache, low confidence, fallback, handover, recheck and privacy', () => {
  const p = config()
  const player = new StyleDirector()
  p.foliaDisplay.director!.detection!.fallback = 'fume'
  player.begin(p,song,1,false)
  const old = player.status!.job!
  player.tempo(p,song,1,false,true)
  const event = { type: 'styleEstimate', job: old, session: 1, result: 'estimate', bpm: 140, confidence: 0.32 } as const
  expect(player.result(p,event)).toBe(false)
  expect(player.result(p,{ ...event, job: player.status!.job! })).toBe(true)
  expect(p.style).toBe('fume')
  expect(player.status!.source).toBe('low')
  const cfg = p.foliaDisplay.director!
  cfg.detection!.threshold = 0.25
  player.begin(p,song,2,false)
  expect(player.status!.source).toBe('cache')
  expect(p.style).toBe('sonnet')
  player.begin(p,{ ...song, bpm: 155 },3,false)
  expect(player.status!.source).toBe('tag')
  cfg.corrections = [[song.id,120]]
  player.begin(p,{ ...song,bpm: 180 },4,false)
  expect(player.status!.source).toBe('manual')
  expect(p.style).toBe('sonnet')
  cfg.corrections = []
  player.begin(p,{ ...song,id: 'private' },5,true)
  expect(player.status!.job).toBeUndefined()
  player.begin(p,{ ...song,id: 'new' },6,false)
  const current = player.status!.job!
  p.style = 'partita'
  player.changed(p,song,6,false,{ enabled: true, config: cfg, style: 'classic' },true)
  expect(player.result(p,{ ...event, session: 6, job: current })).toBe(false)
  expect(p.style).toBe('partita')
  expect(player.status!.held).toBe(true)
  expect(validDirector({ ...cfg, estimates: [['a',120,2]] })).toBe(false)
  expect(validDirector({ ...cfg, detection: { ...tempoDefaults, seconds: 121 } })).toBe(false)
  expect(commandSchema.safeParse({ ...event,confidence: 1.1 }).success).toBe(false)
  expect(commandSchema.safeParse({ ...event, result: 'failed' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...event, file: 'test' }).success).toBe(false)
})

it('retains the style on a decoder reopen and rejects results from the old session', () => {
  const p = config()
  const player = new StyleDirector()
  const cfg = p.foliaDisplay.director!
  cfg.detection!.fallback = 'fume'
  player.begin(p,song,1,false)
  const old = player.status!.job!
  player.reopen(2)
  const next = player.status!.job!
  expect(next).toBeGreaterThan(old)
  const event = { type:'styleEstimate', session:1, job:old, result:'estimate', bpm:120, confidence:0.9 } as const
  expect(player.result(p,event)).toBe(false)
  expect(player.result(p,{ ...event, session:2 })).toBe(false)
  expect(cfg.estimates).toBeUndefined()
  const offline = { type:'styleEstimate', session:2, job:next, result:'offline' } as const
  expect(player.result(p,offline)).toBe(true)
  expect(p.style).toBe('fume')
  player.reopen(3)
  expect(player.status).toMatchObject({ session:3, source:'offline' })
  player.measured(p,2,120)
  expect(p.style).toBe('fume')
  player.measured(p,3,120)
  expect(p.style).toBe('sonnet')
  p.style = 'classic'
  player.changed(p,song,3,false,{ enabled:true, style:'sonnet', config:cfg },true)
  player.reopen(4)
  expect(player.status).toMatchObject({ session:4, held:true })
  player.measured(p,4,160)
  expect(p.style).toBe('classic')
})

it.each(['noBeat','failed','limit','offline'] as const)('reports %s without caching a BPM', result => {
  const p = config()
  const player = new StyleDirector()
  p.foliaDisplay.director!.detection!.fallback = 'fume'
  player.begin(p,song,1,false)
  const event = { type:'styleEstimate', session:1, job:player.status!.job!, result } as const
  expect(commandSchema.safeParse(event).success).toBe(true)
  expect(commandSchema.safeParse({ ...event, bpm:120 }).success).toBe(false)
  expect(player.result(p,event)).toBe(true)
  expect(player.status?.source).toBe(result)
  expect(player.status?.job).toBeUndefined()
  expect(p.foliaDisplay.director?.estimates).toBeUndefined()
  expect(p.style).toBe('fume')
})

it('defers sampling until explicit reload and restores SSAA after export without modifying preferences', () => {
  const apply = samplingState()
  const p = config()
  p.foliaDisplay.sampling = { ssaa: false, msaa: true, autoReload: false, smooth: true, pauseExport: true }
  const first = apply(p.foliaDisplay.sampling, 'classic', false)
  p.foliaDisplay.sampling = { ...p.foliaDisplay.sampling, ssaa: true }
  expect(apply(p.foliaDisplay.sampling,'classic',false)).toEqual(first)
  const updated = reapplySampling(p.foliaDisplay).foliaDisplay
  expect(validFoliaDisplay(updated)).toBe(true)
  expect(apply(updated.sampling,'classic',false).ssaa).toBe(true)
  expect(apply(updated.sampling,'classic',true)).toMatchObject({ ssaa:false,msaa:true })
  expect(apply(updated.sampling,'classic',false).ssaa).toBe(true)
  expect(validFoliaDisplay({ ...updated, sampling: { ...updated.sampling, smooth: 1 } })).toBe(false)
  expect(validFoliaDisplay({ ...updated, sampling: { ...updated.sampling, revision: 65536 } })).toBe(false)
})
