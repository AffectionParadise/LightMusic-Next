import { describe, expect, it } from 'vitest'
import {
  isTrackTool,
  optionsPanelKey,
  parseAppPanel
} from '../../src/renderer/src/features/shell/appPanelModel'

describe('应用面板模型', () => {
  it('识别酷狗曲谱乐器编号并保留曲谱键', () => {
    expect(parseAppPanel('sheets:2:KG-123')).toEqual({
      tool: 'sheets',
      scoreInstrument: 2,
      toolId: 'KG-123'
    })
    expect(parseAppPanel('sheets:KG-123')).toEqual({ tool: 'sheets', scoreInstrument: 0, toolId: 'KG-123' })
  })

  it('保留普通工具的完整标识并限制曲目工具集合', () => {
    expect(parseAppPanel('comments:track:1')).toEqual({
      tool: 'comments',
      scoreInstrument: 0,
      toolId: 'track:1'
    })
    expect(isTrackTool('comments')).toBe(true)
    expect(isTrackTool('settings')).toBe(false)
  })

  it('为设置分组提供稳定的面板键', () => {
    expect(optionsPanelKey('settings:playback')).toBe('settings:playback')
    expect(optionsPanelKey('theme')).toBe('theme')
    expect(optionsPanelKey('sourceConfig')).toBe('options')
  })
})
