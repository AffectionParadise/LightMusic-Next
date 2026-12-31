import { expect, test } from 'vitest'
import { highlightKeywords, matchRanges, searchTerms } from '../../src/renderer/src/ui/searchHighlight'

function marked(text: string, terms: string[], compatibility = false) {
  return matchRanges(text, terms, compatibility).map(({ start, end }) => text.slice(start, end))
}

test('同一行重复命中、多词重叠和标点保留原始文本', () => {
  expect(marked('沙丘 / 沙丘 · live', ['沙', '沙丘', '丘', 'Live'])).toEqual(['沙丘', '沙丘', 'live'])
  expect(marked('a+b [x] (c)', ['+', '[x]', '(c)'])).toEqual(['+', '[x]', '(c)'])
  expect(marked('abc', ['abc', 'bc', 'ab', 'abc'])).toEqual(['abc'])
  expect(marked('无结果', ['', '另外'])).toEqual([])
  expect(marked('', ['关键词'])).toEqual([])
})

test('在线建议与目录共用分词，保留大小写、全角和标点原文，空草稿不生成标记', () => {
  const terms = searchTerms('　周深　 Ｌｉｖｅ  + ')
  expect(marked('周深 + Live (ＬＩＶＥ)', terms, true)).toEqual(['周深', '+', 'Live', 'ＬＩＶＥ'])
  expect(highlightKeywords('周深', searchTerms(' 　'))).toBe('周深')
  expect(highlightKeywords('周深')).toBe('周深')
  expect(highlightKeywords('关联推荐', terms)).toBe('关联推荐')
})

test('歌词按原句匹配，队列按规范化关键字匹配，不能切断组合字形', () => {
  expect(marked('ａｂ / AB', ['ab'])).toEqual(['AB'])
  expect(marked('ａｂ / AB', ['ab'], true)).toEqual(['ａｂ', 'AB'])
  expect(marked('ﬀ e\u0301 ﬃ 末尾', ['ff', 'é', 'fi', '末尾'], true)).toEqual(['ﬀ', 'e\u0301', 'ﬃ', '末尾'])
  expect(marked('İ / e\u0301 / 👩‍💻', ['i', 'e', '💻'])).toEqual(['İ', 'e\u0301', '👩‍💻'])
})

test('同一串文字中连字展开和浊音合并抵消长度变化时仍按原文字形定位', () => {
  expect(marked('ﬀXｶﾞ', ['x'], true)).toEqual(['X'])
  expect(marked('ﬀXｶﾞ', ['ガ'], true)).toEqual(['ｶﾞ'])
  expect(marked('ﬀXｶﾞ', ['ff'], true)).toEqual(['ﬀ'])
})
