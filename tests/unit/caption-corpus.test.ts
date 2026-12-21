import { it, expect } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { captionFile } from '../../src/services/lyrics/captionFile'
import { readLyrics } from '../../src/services/lyrics/localLyrics'
import { available } from '../../src/services/lyrics/captionEngine'
import { subtitleExtensions } from '../../src/shared/lyricFiles'
const root = resolve('.scratch/runs/format-corpus')
const run = process.env.LIGHTMUSIC_CAPTION_CORPUS === '1'
it.runIf(run)(
  'reports both detected and mismatched caption families from the local corpus',
  async () => {
    expect(available() && existsSync(join(root, 'index.json'))).toBe(true)
    const { written, missing } = JSON.parse(readFileSync(join(root, 'index.json'), 'utf8')) as {
      written: { name: string; file: string }[]
      missing: string[]
    }
    const result: Record<string, string[]> = {
      matched: [],
      text: [],
      timing: [],
      missing: [],
      unsupported: []
    }
    // Keep direct and user-assisted results separate. No adjusted timings
    // from this second pass are used for the first-pass compatibility count.
    const assisted: Record<string, string[]> = { frames: [], fromEnd: [], fromStart: [], unresolved: [] }
    const check = (rows: Awaited<ReturnType<typeof captionFile>>[number]['cues']) => {
      if (rows.length !== 5) return 'missing'
      if (
        rows.some(
          (r, j) => r.text.replace(/\s+/g, ' ').trim().toLowerCase() !== 'line ' + (j + 1) + ' orange'
        )
      )
        return 'text'
      if (
        rows.some(
          (r, j) => Math.abs(r.start - (2 + j * 4)) > 0.055 || Math.abs(r.end - (4.5 + j * 4)) > 0.055
        )
      )
        return 'timing'
      return 'matched'
    }
    let i = 0
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        while (i < written.length) {
          const { name, file } = written[i++]
          if (!subtitleExtensions.includes(file.split('.').at(-1)!)) {
            result.unsupported.push(file)
            continue
          }
          // The Phoenix writer uses frame numbers. The import dialog also offers tenths.
          const tracks = await captionFile(
            join(root, file),
            25,
            'auto',
            undefined,
            file.endsWith('.pjs')
          ).catch(() => [])
          const rows = tracks[0]?.cues || []
          const status = check(rows)
          result[status].push(status === 'matched' ? name : file)
          if (status === 'timing') {
            // The generator changes its global frame rate midway through
            // iteration. UTX and the bracketed dialect have no embedded rate.
            const frames = ['UnknownSubtitle70', 'UtxFrames'].includes(name)
            const fromEnd = name.startsWith('F4')
            const adjusted = await captionFile(
              join(root, file),
              frames ? 24 : 25,
              'auto',
              undefined,
              frames,
              frames ? {} : { holdSeconds: 2.5, anchorEnd: fromEnd }
            ).catch(() => [])
            const kind = frames ? 'frames' : fromEnd ? 'fromEnd' : 'fromStart'
            assisted[check(adjusted[0]?.cues || []) === 'matched' ? kind : 'unresolved'].push(file)
          }
        }
      })
    )
    for (const [key, list] of Object.entries(result)) {
      list.sort()
      console.log(key, list.length)
    }
    for (const [key, list] of Object.entries(assisted)) {
      list.sort()
      console.log('assisted', key, list.length)
    }
    writeFileSync(join(root, 'assisted.json'), JSON.stringify(assisted, null, 2))
    writeFileSync(join(root, 'report.json'), JSON.stringify({ ...result, noSample: missing }, null, 2))
    expect(result.matched.length).toBeGreaterThanOrEqual(295)
    expect(result.text).toEqual([])
    expect(result.missing).toEqual([])
    expect(result.unsupported).toEqual([])
    expect(assisted.unresolved).toEqual([])
    expect(written.length).toBeGreaterThanOrEqual(349)
  },
  240000
)
it.runIf(run).each([
  ['broadcast/Ebu.stl', 25],
  ['broadcast/DvbTeletext.dvbttx', 25],
  ['broadcast/MacCaption10.mcc', 30000 / 1001],
  ['broadcast/ScenaristClosedCaptions.scc', 30000 / 1001],
  ['broadcast/ScenaristClosedCaptionsDropFrame.scc', 30000 / 1001],
  ['binary/CaptionsInc.cin', 25],
  ['binary/Ultech130.ult', 25],
  ['binary/Ultech130.uld', 25],
  ['binary/Pac.pac', 25],
  ['binary/PacUnicode.fpc', 25],
  ['binary/Cavena890.890', 25],
  ['binary/Ayato.aya', 25]
] as const)(
  'reads encoded sample %s with its project frame rate',
  async (file, hz) => {
    const path = join(root, file)
    const [track] = await captionFile(path, hz)
    expect(track.cues.map((c) => c.text)).toEqual(['Sky', 'Water'])
    const { lyric } = await readLyrics(path)
    expect(lyric).toContain('Sky')
    expect(lyric).toContain('Water')
    for (const [i, c] of track.cues.entries()) {
      expect(Math.abs(c.start - [3, 7.6][i])).toBeLessThanOrEqual(0.055)
      expect(Math.abs(c.end - [6.3, 9.1][i])).toBeLessThanOrEqual(0.055)
    }
  },
  15000
)
