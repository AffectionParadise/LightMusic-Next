import { expect, it } from 'vitest'
import { richComment } from '../../src/services/catalogue/richComment'

it('translates source markup to limited spans and keeps a plain-text representation', () => {
  const message = richComment(
    '<p>Hello &amp; <strong>music <em>fans</em></strong></p><blockquote>quoted</blockquote><u>line</u><br />end'
  )
  expect(message.text).toBe('Hello & music fans\nquoted\nline\nend')
  expect(message.runs).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: 'fans', marks: ['strong', 'em'] }),
      expect.objectContaining({ text: 'quoted', marks: ['quote'] }),
      expect.objectContaining({ text: 'line', marks: ['u'] })
    ])
  )
  expect(richComment('1 < 2，2 > 1').text).toBe('1 < 2，2 > 1')
})

it('preserves emphasis, mentions, topic tags, emoji and copyable web links', () => {
  const { runs } = richComment('**你好** @小夏 #夜晚# [爱心] [现场](https://example.org/live) ~~旧~~ `C7`')
  expect(runs?.filter((r) => r.marks).map((r) => r.marks?.[0])).toEqual([
    'strong',
    'mention',
    'topic',
    's',
    'code'
  ])
  expect(runs?.find((r) => r.emoji)?.emoji).toBe('❤️')
  expect(runs?.find((r) => r.link)?.link).toBe('https://example.org/live')
})

it('discards active content, attributes and non-web URLs and bounds long input', () => {
  const content = richComment(
    '<script>ignored</script><style>.abc{}</style><img src="https://example.org" onerror="ignored" alt="[赞]"><a href="javascript:alert(1)">text</a><a href="file:///tmp/">more</a><b onclick="ignored">bold</b>'
  )
  expect(content.text).toBe('[赞]textmorebold')
  expect(content.runs?.some((run) => run.link)).toBe(false)
  expect(JSON.stringify(content)).not.toMatch(/ignored|javascript|file:|example.org/)
  const long = richComment('[赞]'.repeat(9000))
  expect(long.text).toHaveLength(2500)
  expect(long.runs!.length).toBeLessThanOrEqual(301)
})
