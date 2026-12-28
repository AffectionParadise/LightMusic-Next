import { expect, it } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { assTrack, renderScript } from '../../src/services/lyrics/ass'
import { captionFile } from '../../src/services/lyrics/captionFile'
import { extraText } from '../../src/services/lyrics/extraText'
import { subtitles } from '../../src/core/subtitles'
import { projectJson } from '../../src/services/lyrics/projectJson'

it('keeps layered overrides, commas and drawings at original script positions after timing edits', () => {
  const raw = [
    '[Script Info]',
    'PlayResX: 640',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
    'Dialogue: 7,0:00:03.12,0:00:05.12,Hero,,0,0,0,,{\\pos(30,25)\\k45}a,b\\N日',
    'Dialogue: 1,0:00:01.04,0:00:04.34,Box,,0,0,0,,{\\p1}m 0 0 l 1 1{\\p0}'
  ].join('\n')
  const { ass, cues } = assTrack(raw, 'A')!
  expect(cues.map((c) => c.text)).toEqual(['', 'a,b\n日'])
  expect(renderScript(ass!, cues)).toBe(raw)
  const moved = renderScript(ass!, [{ ...cues[1], end: 9.44 }, cues[0]])
  expect(moved).toContain('0:00:09.44,Hero,,0,0,0,,{\\pos(30,25)\\k45}a,b')
  const fixed = renderScript(ass!, [{ ...cues[1], text: '{\\pos(40,2)}new' }])
  expect(fixed).toContain('{\\pos(30,25)}｛\\pos(40,2)｝new')
  expect(renderScript(ass!, cues)).toBe(raw)
})
it('keeps transcript voices and strips only a real sequence column', () => {
  expect(extraText('00:37\t嘉宾:\t真的？', 'txt')[0]).toMatchObject({
    speaker: '嘉宾',
    text: '真的？',
    start: 37
  })
  expect(extraText('[01:00:14] A [01:01:17] B', 'txt').map((c) => c.start)).toEqual([3614, 3677])
  expect(extraText('00:00:01  11  1984 年\n00:01:10  12  下一句', 'txt').map((c) => c.text)).toEqual([
    '1984 年',
    '下一句'
  ])
  expect(subtitles('WEBVTT\n\n00:01.000 --> 00:02.100\n<v.red Speaker A>Test</v>')[0]).toMatchObject({
    text: 'Test',
    speaker: 'Speaker A'
  })
})
it('uses explicit frame and hold controls while preserving source files and default timing', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-clock-'))
  try {
    const file = join(dir, 'project.txt')
    await writeFile(file, '[90][165]a\n[205][401]b')
    expect((await captionFile(file, 30, 'auto', undefined, true))[0].cues[0]).toEqual({
      start: 3,
      end: 5.5,
      text: 'a'
    })
    expect(
      (await captionFile(file, 30, 'auto', undefined, true, { holdSeconds: 0.91 }))[0].cues[0].end
    ).toBeCloseTo(3.91)
    expect(
      (await captionFile(file, 30, 'auto', undefined, true, { holdSeconds: 1.75, anchorEnd: true }))[0]
        .cues[0].start
    ).toBe(3.75)
    expect((await captionFile(file, 30, 'auto', undefined, true))[0].cues[0].end).toBe(5.5)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
it.each([
  ['atpj', { BLOCKS: [{ time_start: 1500, time_end: 3750, text: 'a%20b' }] }],
  [
    'clqtt',
    {
      meta: { timeFormat: 'FRAMES', fps: 'FPS_2400' },
      events: { one: { eventType: 'TIMED_TEXT_EVENT', start: 36, end: 90, txt: 'a b' } }
    }
  ],
  [
    'json',
    {
      materials: { texts: [{ id: 't', content: '{"text":"a b"}' }] },
      tracks: [
        {
          type: 'text',
          segments: [{ material_id: 't', target_timerange: { start: 1500000, duration: 2250000 } }]
        }
      ]
    }
  ],
  ['json', { captiondata: [{ data: [{ fromms: 1500, toms: 3750, caption: 'a b' }] }] }],
  ['json', { Paragraphs: [{ Start: 1.5, End: 3.75, Lines: [{ Text: 'a b' }] }] }],
  [
    'json',
    {
      subtitles: [{ tc_in: '00:00:01:12', tc_out: '00:00:03:18', content: [{ text: [{ value: 'a b' }] }] }]
    }
  ],
  ['json', { words: [{ time: 1.5, duration: 2.25, name: 'a b' }] }],
  [
    'json',
    {
      results: [
        {
          alternatives: [
            {
              timestamps: [
                ['a', 1.5, 2],
                ['b', 2.3, 3.75]
              ],
              transcript: 'a b'
            }
          ]
        }
      ]
    }
  ]
] as const)('loads %s as timed text', (ext, data) => {
  expect(extraText(JSON.stringify(data), ext, 24)).toEqual([{ start: 1.5, end: 3.75, text: 'a b' }])
})
it('keeps speech segment confidence and distinguishes turns from identities', () => {
  const rows = projectJson({
    transcription: [
      {
        offsets: { from: 30, to: 400 },
        speaker_turn_next: true,
        text: '你',
        tokens: [
          { text: '你', p: 0.69 },
          { text: '[_BEG_]', p: 1 }
        ]
      },
      { offsets: { from: 500, to: 710 }, speaker_turn_next: false, text: '我' }
    ]
  })
  expect(rows[0]).toMatchObject({ speaker: '#1', tokens: [{ word: '你', p: 0.69 }] })
  expect(rows[1].speaker).toBe('#2')
})
it('parses WebVTT vertical placement and in-cue karaoke timestamps without injecting markup', () => {
  const [cue] = subtitles(
    'WEBVTT\n\n00:00.000 --> 00:03.500 line:12% position:22% size:45% align:start vertical:rl\n<v Mei>来<00:01.200>吧</v>'
  )
  expect(cue).toMatchObject({
    speaker: 'Mei',
    text: '来吧',
    layout: { vertical: 'rl', position: 22, line: 12, size: 45, align: 'start' },
    runs: [
      { time: 0, text: '来' },
      { time: 1.2, text: '吧' }
    ]
  })
  expect(extraText('00:00:04.12,00:00:05.14,A\n00:00:08.77,00:00:10.12,B', 'csv')[0].start).toBe(4.12)
})
