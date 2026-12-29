import { describe, expect, it } from 'vitest'
import { nextPanels } from '../../src/renderer/src/lib/usePanelStack'

const path = (...names: string[]) =>
  names.reduce<ReturnType<typeof nextPanels>>((stack, name) => nextPanels(stack, name), [])
const labels = (stack: ReturnType<typeof nextPanels>) => stack.map((item) => item.name)

describe('播放器弹窗层级', () => {
  it('逐层返回，保留编辑窗口身份，跳回祖先不会循环叠放', () => {
    const stack = path('foliaTools', 'foliaSegmentation', 'settings:connections:foliaAi', 'effects')
    expect(stack).toHaveLength(4)
    const back = nextPanels(stack, '', stack.at(-1))
    expect(back.at(-1)).toBe(stack[2])
    expect(nextPanels(back, 'foliaSegmentation')).toEqual(stack.slice(0, 2))
    expect(nextPanels(back, 'foliaTools')[0]).toBe(stack[0])
    expect(nextPanels([], '')).toEqual([])
  })

  it('退出中的旧弹窗或被遮挡的父窗口不能关闭或覆盖新的顶层', () => {
    const stack = path('settings:output', 'effects')
    const again = nextPanels(nextPanels(stack, ''), 'effects')
    expect(again[1]).not.toBe(stack[1])
    expect(nextPanels(again, '', stack[1])).toBe(again)
    expect(nextPanels(again, 'theme', stack[0])).toBe(again)
    expect(nextPanels(again, 'effects')).toBe(again)
    expect(nextPanels(again, '', again[1])).toEqual([stack[0]])
  })

  it('工具内部切页沿用同一层，命令面板只作为一次性入口', () => {
    expect(labels(path('commands', 'settings:lyrics', 'style:normal:font', 'style'))).toEqual([
      'settings:lyrics',
      'style'
    ])
    expect(labels(path('guide', 'settings:guide-general', 'settings:output'))).toEqual([
      'guide',
      'settings:output'
    ])
  })

  it('手动换源返回实际入口，独立换源仍能转到音频信息', () => {
    expect(labels(path('queue', 'sourceChoice', 'info'))).toEqual(['queue'])
    expect(labels(path('queue', 'info', 'sourceChoice', 'info'))).toEqual(['queue', 'info'])
    expect(labels(path('sourceChoice', 'info'))).toEqual(['info'])
  })
})
