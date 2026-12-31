import { afterEach, expect, it, vi } from 'vitest'
import { ownsStageBackground, stageBlendFrame, watchStageBlend } from '../../src/folia/stageBackground'

afterEach(() => vi.unstubAllGlobals())

it('共用背景看注册项和当前调参，禁用共用层时不强制场景透明', () => {
  expect(ownsStageBackground(undefined, {})).toBe(false)
  expect(ownsStageBackground({}, {})).toBe(false)
  expect(ownsStageBackground({ background: false }, {})).toBe(true)
  const entry = { showsBackground: (config: { transparent: boolean }) => config.transparent }
  expect(ownsStageBackground(entry, { transparent: false })).toBe(true)
  expect(ownsStageBackground(entry, { transparent: true })).toBe(false)
})

it('只有旧画面或新容器时仍需等待，已挂载的普通混合画面可以交接', () => {
  const plain = { style: { mixBlendMode: '' } }
  const querySelector = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce(plain)
  vi.stubGlobal('document', { getElementById: () => ({ querySelector }) })
  vi.stubGlobal('CSS', { escape: (value: string) => value })
  expect(stageBlendFrame('layer')).toBeNull()
  expect(querySelector).toHaveBeenCalledWith('[data-visualizer-style="layer"]:not([inert]) iframe')
  expect(stageBlendFrame('layer')).toBe(plain)
})

it('模组挂载、切换透明开关、替换和离场只同步内层声明的混合方式', () => {
  const listeners = new Map<object, () => void>()
  class Observer {
    private node?: object
    constructor(private callback: () => void) {}
    observe(node: object) {
      this.node = node
      listeners.set(node, this.callback)
    }
    disconnect() {
      if (this.node) listeners.delete(this.node)
    }
  }
  let frame: { style: { mixBlendMode: string } } | null = null
  const root = { querySelector: () => frame }
  vi.stubGlobal('MutationObserver', Observer)
  vi.stubGlobal('document', { getElementById: () => root })
  vi.stubGlobal('CSS', { escape: (value: string) => value })
  const modes: string[] = []
  const late = watchStageBlend('layer', mode => modes.push(mode))
  expect(late?.initial).toBe('')
  const first = { style: { mixBlendMode: 'screen' } }
  frame = first
  listeners.get(root)!()
  listeners.get(first)!()
  expect(modes).toEqual(['screen'])
  late?.stop()
  const mounted = watchStageBlend('layer', mode => modes.push(mode))
  expect(mounted?.initial).toBe('screen')
  expect(modes).toEqual(['screen'])
  first.style.mixBlendMode = 'normal'
  listeners.get(first)!()
  frame = { style: { mixBlendMode: 'multiply' } }
  listeners.get(root)!()
  expect(listeners.has(first)).toBe(false)
  frame = null
  listeners.get(root)!()
  frame = { style: { mixBlendMode: 'multiply' } }
  listeners.get(root)!()
  expect(modes).toEqual(['screen', '', 'multiply'])
  frame.style.mixBlendMode = 'unsupported'
  listeners.get(frame)!()
  frame = null
  listeners.get(root)!()
  mounted?.stop()
  expect(listeners.size).toBe(0)
  expect(modes).toEqual(['screen', '', 'multiply', ''])
})
