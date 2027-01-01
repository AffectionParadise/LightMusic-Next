import { describe, expect, it } from 'vitest'
import { chapterLoopEnd } from '../../src/shared/playbackTools'
import { captionAlignment, chapterLoopActive, playbackActions, fmt, practiceDefaults } from '../../src/renderer/src/features/player/playbackToolsModel'

describe('播放工具模型', () => {
  it('优先用歌曲速度，修改拍数时不把速度标签当成缺省速度', () => {
    expect(practiceDefaults(127.5, 93)).toEqual({ initial: '127.5', valid: true, next: 93 })
    expect(practiceDefaults(undefined, 93)).toEqual({ initial: '93', valid: true, next: 93 })
    expect(practiceDefaults(Infinity, 93).initial).toBe('93')
    expect(practiceDefaults(130, 93, '300').next).toBe(300)
    for (const input of ['', 'NaN', '19', '301', '99.5']) {
      expect(practiceDefaults(100, 93, input).next).toBeUndefined()
    }
  })

  it('拒绝空值、非数字和超出范围的字幕秒数', () => {
    expect(captionAlignment(undefined, '', 10, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, 'abc', 10, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, '604801', 10, 0).validCue).toBe(false)
  })

  it('拒绝纯空格、失效的时钟与非法首点，仍允许重新标记当前点', () => {
    expect(captionAlignment(undefined, '  ', 10, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, '0', NaN, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, '0', -1, 0).validCue).toBe(false)
    expect(captionAlignment({ media: -1, caption: 0 }, '11', 10, 0)).toEqual({
      validCue: true, scale: 0, offset: 0, canAlign: false
    })
    expect(captionAlignment({ media: 0, caption: -1 }, '10', 10, 0).canAlign).toBe(false)
    expect(captionAlignment({ media: 0, caption: 0 }, '10', 10, Infinity).canAlign).toBe(false)
  })

  it('按两点计算可接受的倍率和偏移', () => {
    expect(captionAlignment({ media: 10, caption: 20 }, '40', 30, 0)).toEqual({
      validCue: true,
      scale: 1,
      offset: 10,
      canAlign: true
    })
    expect(captionAlignment({ media: 10, caption: 20 }, '20', 10.4, 0).canAlign).toBe(false)
  })

  it('把已有字幕偏移计入校准结果', () => {
    const result = captionAlignment({ media: 5, caption: 10 }, '20', 15, 3)
    expect(result.scale).toBe(1)
    expect(result.offset).toBe(2)
    expect(result.canAlign).toBe(true)
  })
})

describe('播放工具的会话和章节边界', () => {
  const first = { time: 0, label: '开头' }
  const last = { time: 25, label: '结尾' }
  const chapters = [first, last]

  it('同起点的局部循环不能被当成整章清除', () => {
    expect(chapterLoopActive({ chapters, a: 0 }, first, 30)).toBe(false)
    expect(chapterLoopActive({ chapters, a: 0, b: 12 }, first, 30)).toBe(false)
    expect(chapterLoopActive({ chapters, a: 0, b: 25 }, first, 30)).toBe(true)
    expect(chapterLoopActive({ chapters, a: 1, b: 25 }, first, 30)).toBe(false)
  })

  it('末章跟随当前媒体时长，未知、过短和无效时长不可循环', () => {
    const tools = { chapters, a: 25, b: 30 }
    expect(chapterLoopActive(tools, last, 30)).toBe(true)
    expect(chapterLoopActive(tools, last, 35)).toBe(false)
    for (const duration of [0, 25, 25.2, NaN, Infinity])
      expect(chapterLoopEnd(chapters, last, duration)).toBeUndefined()
    expect(chapterLoopEnd([first], first, 0.3)).toBe(0.3)
    expect(fmt(3661.25)).toBe('01:01:01.2')
    expect(fmt()).toBe('—')
  })

  it('迟到的动作保留原会话，不丢弃零秒、空标签或无参命令', () => {
    const sent: unknown[] = []
    const previous = playbackActions(c => sent.push(c), 4)
    const current = playbackActions(c => sent.push(c), 5)
    current('clearLoop')
    previous('mark', 0, '')
    expect(sent).toEqual([
      { type: 'playbackTools', session: 5, action: 'clearLoop' },
      { type: 'playbackTools', session: 4, action: 'mark', value: 0, label: '' }
    ])
    expect(() => playbackActions(() => { throw new Error('断开') }, 5)('clearLoop')).toThrow('断开')
  })
})
