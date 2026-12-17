import { it, expect } from 'vitest'
import { subtitles } from '../../src/core/subtitles'
import { fileStem } from '../../src/core/naming'
import { commandSchema } from '../../src/main/commands'
import { artwork } from '../../src/services/catalogue/discover'
it('reads UTF-8 SRT and VTT and strips markup', () => {
  const cues = subtitles(
    '1\r\n00:00:01,500 --> 00:00:02,600\r\n<i>一</i>\r\n\r\n2\r\n00:00:05,500 --> 00:00:06,500\r\n二'
  )
  expect(cues).toEqual([
    { start: 1.5, end: 2.6, text: '一' },
    { start: 5.5, end: 6.5, text: '二' }
  ])
  expect(subtitles('WEBVTT\n\n00:12.000 --> 00:14.123\nfirst')[0].end).toBe(14.123)
  expect(() => subtitles('a'.repeat(2049))).toThrow()
})
it('sanitizes names after formatting', () => {
  const fields = { title: 'aux', artist: '测试/a', id: '5' }
  expect(fileStem('{title}', fields)).toBe('_aux')
  expect(fileStem('{artist} - {title} [{id}]', fields)).toBe('测试_a - aux [5]')
  expect(() => fileStem('{artist}', fields)).toThrow()
})
it('rejects unexpected commands and parameters', () => {
  expect(commandSchema.safeParse({ type: 'run' }).success).toBe(false)
  expect(commandSchema.safeParse({ type: 'seek', time: NaN, session: 3 }).success).toBe(false)
  expect(commandSchema.parse({ type: 'files', path: 'untrusted' })).toEqual({ type: 'files' })
})
it('only accepts images on the expected provider host', () => {
  expect(artwork('http://p1.music.126.net/qAZ==/12.jpg')).toBe(
    'https://p1.music.126.net/qAZ==/12.jpg?param=320y320'
  )
  expect(artwork('https://p1.music.126.net/mv.jpg?param=80y80', true)).toBe(
    'https://p1.music.126.net/mv.jpg?param=640y360'
  )
  expect(artwork('https://other.site/p1.music.126.net/12.jpg')).toBeUndefined()
})
