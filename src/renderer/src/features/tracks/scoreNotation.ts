// Pitch spelling matters for movable-do. A written flat second is not a sharp first.
const letters = 'CDEFGAB'
const scale = [0, 2, 4, 5, 7, 9, 11]
const keys = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']
const modulo = (n: number, base: number) => ((n % base) + base) % base
function pitchClass(name: string) {
  return scale[letters.indexOf(name[0])] + (name[1] === '#' ? 1 : name[1] === 'b' ? -1 : 0)
}
export function numberedPitch(step: string, alter: number, octave: number, fifths: number) {
  const key = keys[fifths + 7]
  if (!key || !Number.isInteger(octave) || !Number.isInteger(alter) || !/^[A-G]$/.test(step)) return
  const relative = letters.indexOf(step) - letters.indexOf(key[0])
  const degree = modulo(relative, 7)
  const register = octave - 4 + Math.floor(relative / 7)
  const difference =
    pitchClass(step) + alter - pitchClass(key) - scale[degree] - 12 * Math.floor(relative / 7)
  if (Math.abs(difference) > 2 || Math.abs(register) > 4) return
  return { degree: degree + 1, register, accidental: ['♭♭', '♭', '', '♯', '𝄪'][difference + 2] }
}

const chordKinds: Record<string, string> = {
  major: '',
  minor: 'm',
  'major-seventh': 'maj7',
  'minor-seventh': 'm7',
  dominant: '7',
  'major-sixth': '6',
  'minor-sixth': 'm6',
  'suspended-fourth': 'sus4',
  'suspended-second': 'sus2',
  diminished: 'dim',
  'diminished-seventh': 'dim7',
  augmented: 'aug',
  'half-diminished': 'm7b5',
  'dominant-ninth': '9',
  'major-ninth': 'maj9',
  'minor-ninth': 'm9',
  power: '5'
}
const value = (el: Element, selector: string) => el.querySelector(selector)?.textContent?.trim() || ''
function harmonyName(harmony: Element) {
  const kind = value(harmony, 'kind')
  if (!Object.hasOwn(chordKinds, kind)) return ''
  const extension = harmony.querySelectorAll('degree')
  if (
    extension.length &&
    !(
      extension.length === 1 &&
      kind === 'major' &&
      value(harmony, 'degree-value') === '9' &&
      value(harmony, 'degree-type') === 'add' &&
      Number(value(harmony, 'degree-alter')) === 0
    )
  )
    return ''
  const name = (k: string) => {
    const step = value(harmony, k + '-step'),
      alt = Number(value(harmony, k + '-alter'))
    return /^[A-G]$/.test(step) && [-1, 0, 1].includes(alt) ? step + ['b', '', '#'][alt + 1] : ''
  }
  const root = name('root'),
    bass = name('bass')
  if (!root || (harmony.querySelector('bass') && !bass)) return ''
  return root + chordKinds[kind] + (extension.length ? 'add9' : '') + (bass ? '/' + bass : '')
}

export type MelodyNote = {
  degree: number
  register: number
  accidental: string
  beams: number
  beats: number
  dots: number
  tied: boolean
  tieEnd: boolean
  lyric: string
  chord: string
}
export type MelodyBar = { number: number; key: string; meter: string; notes: MelodyNote[] }
const beatsByType: Record<string, number> = {
  whole: 4,
  half: 2,
  quarter: 1,
  eighth: 0.5,
  '16th': 0.25,
  '32nd': 0.125,
  '64th': 0.0625
}
function harmonies(measure: Element) {
  const symbols = new Map<number, string>()
  let position = 0
  for (const el of measure.children) {
    const duration = Number(value(el, 'duration'))
    if (el.tagName === 'harmony') {
      const text = harmonyName(el)
      if (text) symbols.set(position + Number(value(el, 'offset')), text)
    }
    if (el.tagName === 'backup') position -= duration
    if (el.tagName === 'forward' || (el.tagName === 'note' && !el.querySelector('chord')))
      position += duration
  }
  return symbols
}

// Extract one actual melody line only. Polyphonic passages and unsupported
// rhythms stay available in the engraving instead of guessing note lengths.
export function readMelody(doc: Document): MelodyBar[] {
  const parts = Array.from(doc.querySelectorAll('score-partwise > part')).map((part) => ({
    part,
    lyrics: part.querySelectorAll('lyric').length,
    harmony: part.querySelectorAll('harmony').length
  }))
  const mostLyrics = Math.max(...parts.map((p) => p.lyrics))
  const melody = parts.find((p) => p.lyrics === mostLyrics)?.part
  if (!melody || melody.querySelector('grace, time-modification, transpose, unpitched')) return []
  const harmony = parts.find((p) => p.part === melody && p.harmony) || parts.find((p) => p.harmony)
  const harmonyBars = harmony?.part.querySelectorAll('measure')
  const bars: MelodyBar[] = []
  let fifths = NaN,
    beats = 0,
    unit = 0,
    division = 0
  for (const [index, m] of Array.from(melody.querySelectorAll('measure')).entries()) {
    // KuGou also places key and time directly under measure in piano and numbered clips.
    const signature = value(m, 'key > fifths')
    if (signature) fifths = Number(signature)
    beats = Number(value(m, 'time > beats') || beats)
    unit = Number(value(m, 'time > beat-type') || unit)
    division = Number(value(m, 'divisions') || division)
    const key = keys[fifths + 7]
    if (!key || beats < 1 || !Number.isInteger(beats) || beats > 32 || ![2, 4, 8, 16].includes(unit))
      return []
    const chordBar = harmonyBars?.[index]
    const chords =
      chordBar && chordBar.getAttribute('number') === m.getAttribute('number')
        ? harmonies(chordBar)
        : undefined
    const notes: MelodyNote[] = []
    let cursor = 0,
      end = 0
    for (const n of m.children) {
      const length = Number(value(n, 'duration'))
      if (n.tagName === 'backup') cursor -= length
      if (n.tagName === 'forward') cursor += length
      if (n.tagName !== 'note') continue
      // Some piano excerpts double a syllable in another octave.
      if (n.querySelector('chord')) continue
      if (cursor !== end || !Number.isSafeInteger(length) || length <= 0) return []
      const rest = !!n.querySelector('rest')
      const pitch = rest
        ? { degree: 0, register: 0, accidental: '' }
        : numberedPitch(
            value(n, 'pitch > step'),
            Number(value(n, 'pitch > alter')),
            Number(value(n, 'pitch > octave')),
            fifths
          )
      if (!pitch || (!rest && !value(n, 'pitch > octave'))) return []
      const duration = beatsByType[value(n, 'type')]
      const dots = n.querySelectorAll(':scope > dot').length
      if (!duration || dots > 1) return []
      const ticks = length / (duration * (dots ? 1.5 : 1))
      if (!division) division = ticks
      if (!Number.isFinite(ticks) || ticks !== division) return []
      const tie = (type: string) => !!n.querySelector('tie[type="' + type + '"],tied[type="' + type + '"]')
      notes.push({
        ...pitch,
        beats: duration,
        beams: Math.max(0, -Math.log2(duration)),
        dots,
        lyric: value(n, 'lyric > text')
          .replace(/^s\d+:/, '')
          .slice(0, 24),
        chord: chords?.get(cursor) || '',
        tied: tie('start'),
        tieEnd: tie('stop')
      })
      cursor += length
      end = cursor
    }
    if (
      !notes.length ||
      notes.length > 64 ||
      end > (division * beats * 4) / unit ||
      Array.from(chords?.keys() || []).some((t) => t < 0 || t >= end)
    )
      return []
    const sourceNumber = m.getAttribute('number') || ''
    bars.push({
      number: /^\d{1,6}$/.test(sourceNumber) ? Number(sourceNumber) : index + 1,
      key,
      meter: beats + '/' + unit,
      notes
    })
  }
  // A partial chord progression can imply the wrong harmony through a sustained
  // note. Leave it to the engraving if any symbol cannot be placed exactly.
  if (
    harmony &&
    bars.reduce((sum, bar) => sum + bar.notes.filter((n) => n.chord).length, 0) !== harmony.harmony
  )
    for (const bar of bars) for (const note of bar.notes) note.chord = ''
  return bars
}

const flatNames = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
const sharpNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
export function shiftedKey(key: string, steps: number) {
  if (!steps) return key
  const pitch = modulo(pitchClass(key) + steps, 12)
  return pitch === 6 ? 'F#' : flatNames[pitch]
}

// Only the local score changes. Preserve movable-do intervals across key
// changes, and move both the root and inversion bass of each chord.
export function transposeMelody(bars: MelodyBar[], steps: number): MelodyBar[] {
  if (!steps || !Number.isInteger(steps) || Math.abs(steps) > 6) return bars
  return bars.map((bar) => {
    const key = shiftedKey(bar.key, steps)
    const names = keys.indexOf(key) > 7 ? sharpNames : flatNames
    const octaves = Math.floor((pitchClass(bar.key) + steps) / 12)
    return {
      ...bar,
      key,
      notes: bar.notes.map((n) => ({
        ...n,
        register: n.degree ? n.register + octaves : 0,
        chord: n.chord.replace(
          /(^|\/)([A-G][b#]?)/g,
          (_, prefix: string, name: string) => prefix + names[modulo(pitchClass(name) + steps, 12)]
        )
      }))
    }
  })
}

const tones: Record<string, number[]> = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  dim: [0, 3, 6],
  dim7: [0, 3, 6, 9],
  aug: [0, 4, 8],
  m7b5: [0, 3, 6, 10],
  '5': [0, 7],
  add9: [0, 2, 4, 7]
}
export function chordLabel(raw: string) {
  return raw
    .replace(':min', 'm')
    .replace(/:maj(?=$|\/)/, '')
    .replace(':', '')
}

// Standard re-entrant G4 C4 E4 A4. Search compact voicings containing every
// chord tone. Do not imply a bass inversion or omit extensions to force a shape.
export function ukuleleFrets(name: string) {
  const match = /^([A-G][b#]?)(.*)$/.exec(chordLabel(name))
  if (!match || !Object.hasOwn(tones, match[2])) return
  const notes = tones[match[2]].map((n) => modulo(pitchClass(match[1]) + n, 12))
  const open = [7, 0, 4, 9]
  let best: number[] | undefined,
    lowest = Infinity
  function choose(frets: number[]) {
    if (frets.length === 4) {
      const played = new Set(frets.map((f, i) => (open[i] + f) % 12))
      if (played.size !== notes.length) return
      const stopped = frets.filter(Boolean),
        max = Math.max(...frets),
        min = Math.min(...stopped)
      if (max - min > 3) return
      const cost = max * 2 + stopped.length * 2 + frets.reduce((a, b) => a + b, 0)
      if (cost < lowest) {
        lowest = cost
        best = frets
      }
      return
    }
    for (const tone of notes) {
      const fret = modulo(tone - open[frets.length], 12)
      if (fret <= 7) choose([...frets, fret])
    }
  }
  choose([])
  return best
}
