import { expect, it } from 'vitest'
import {
  numberedPitch,
  transposeMelody,
  chordLabel,
  ukuleleFrets
} from '../../src/renderer/src/features/tracks/scoreNotation'

it('keeps the original spelling and octave when changing tonic', () => {
  expect(numberedPitch('C', 0, 4, 0)).toEqual({ degree: 1, register: 0, accidental: '' })
  expect(numberedPitch('B', -1, 4, -1)).toEqual({ degree: 4, register: 0, accidental: '' })
  expect(numberedPitch('F', 1, 4, 1)).toEqual({ degree: 7, register: -1, accidental: '' })
  expect(numberedPitch('G', 0, 5, 1)).toEqual({ degree: 1, register: 1, accidental: '' })
  expect(numberedPitch('D', -1, 4, 0)).toEqual({ degree: 2, register: 0, accidental: '♭' })
  expect(numberedPitch('C', 1, 4, 0)).toEqual({ degree: 1, register: 0, accidental: '♯' })
  expect(numberedPitch('X', 1, 4, 0)).toBeUndefined()
  expect(numberedPitch('B', 0, 4, 8)).toBeUndefined()
  expect(numberedPitch('D', 0.5, 4, 1)).toBeUndefined()
})

it('transposes local harmony with its bass, keeps rests and does not rewrite the source', () => {
  const note = {
    degree: 1,
    register: 0,
    accidental: '',
    beats: 1,
    dots: 0,
    beams: 0,
    tied: false,
    tieEnd: false,
    lyric: '',
    chord: 'Bmaj7/D#'
  }
  const original = [{ number: 9, key: 'B', meter: '4/4', notes: [note, { ...note, degree: 0, chord: '' }] }]
  const raised = transposeMelody(original, 1)
  expect(raised[0].key).toBe('C')
  expect(raised[0].notes[0]).toMatchObject({ degree: 1, register: 1, chord: 'Cmaj7/E' })
  expect(raised[0].notes[1]).toMatchObject({ degree: 0, register: 0, chord: '' })
  expect(transposeMelody(raised, -1)).toEqual(original)
  expect(transposeMelody(original, 0)).toBe(original)
  expect(note.chord).toBe('Bmaj7/D#')
})
it('voices every required chord tone on GCEA and never invents a slash bass', () => {
  expect(ukuleleFrets('C:maj')).toEqual([0, 0, 0, 3])
  expect(ukuleleFrets('A:min7')).toEqual([0, 0, 0, 0])
  expect(ukuleleFrets('G')).toEqual([0, 2, 3, 2])
  expect(chordLabel('C:maj7')).toBe('Cmaj7')
  for (const name of ['G/5', 'D/F#', 'G9', 'Cconstructor', 'C#unknown', 'C:__proto__'])
    expect(ukuleleFrets(name)).toBeUndefined()
  const frets = ukuleleFrets('Bbmaj7')!
  expect(new Set(frets.map((f, i) => ([7, 0, 4, 9][i] + f) % 12))).toEqual(new Set([10, 2, 5, 9]))
})
