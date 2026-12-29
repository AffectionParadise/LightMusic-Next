import { describe, expect, it } from 'vitest'
import { captionAlignment } from '../../src/renderer/src/features/player/playbackToolsModel'

describe('播放工具模型', () => {
  it('拒绝空值、非数字和超出范围的字幕秒数', () => {
    expect(captionAlignment(undefined, '', 10, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, 'abc', 10, 0).validCue).toBe(false)
    expect(captionAlignment(undefined, '604801', 10, 0).validCue).toBe(false)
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
