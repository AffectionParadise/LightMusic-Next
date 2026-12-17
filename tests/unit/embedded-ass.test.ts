import { it, expect } from 'vitest'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { available, convert } from '../../src/services/lyrics/captionEngine'
import { renderScript } from '../../src/services/lyrics/ass'

// Minimal self-contained Matroska file with a real CodecPrivate and a block.
// This goes through the native demuxer, not a mock of its JSON output.
function element(tag: string, ...parts: (Buffer | string | number)[]) {
  const buf = Buffer.concat(
    parts.map((p) =>
      typeof p === 'string' ? Buffer.from(p) : typeof p === 'number' ? Buffer.from([p]) : p
    )
  )
  const len = buf.length
  if (len >= 16383) throw Error()
  return Buffer.concat([
    Buffer.from(tag, 'hex'),
    len < 127 ? Buffer.from([128 + len]) : Buffer.from([64 + (len >> 8), len % 256]),
    buf
  ])
}
it.runIf(available())('preserves timed ASS movement and layout in an embedded text track', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-embedded-'))
  try {
    const file = join(dir, 'styled.mkv')
    const header = element(
      '1a45dfa3',
      element('4286', 1),
      element('42f7', 1),
      element('42f2', 4),
      element('42f3', 8),
      element('4282', 'matroska'),
      element('4287', 4),
      element('4285', 2)
    )
    const duration = Buffer.alloc(8)
    duration.writeDoubleBE(5100)
    const info = element(
      '1549a966',
      element('2ad7b1', 15, 66, 64),
      element('4489', duration),
      element('4d80', 'Test'),
      element('5741', 'Test')
    )
    const codec =
      '[Script Info]\nScriptType: v4.00+\nPlayResX: 640\nPlayResY: 360\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n'
    const tracks = element(
      '1654ae6b',
      element(
        'ae',
        element('d7', 1),
        element('73c5', 1),
        element('83', 17),
        element('86', 'S_TEXT/ASS'),
        element('63a2', codec)
      )
    )
    const block = element(
      'a1',
      129,
      3,
      232,
      0,
      '0,7,Default,Voice,0,0,0,,{\\move(10,10,50,25)}中,文\\N测试'
    )
    const cluster = element('1f43b675', element('e7', 0), element('a0', block, element('9b', 7, 208)))
    await writeFile(file, Buffer.concat([header, element('18538067', info, tracks, cluster)]))
    const [t] = await convert(file)
    expect(t.cues[0]).toMatchObject({ start: 1, end: 3, text: '中,文\n测试' })
    expect(renderScript(t.ass!, t.cues)).toContain(
      'Dialogue: 7,0:00:01.00,0:00:03.00,Default,Voice,0,0,0,,{\\move(10,10,50,25)}'
    )
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
