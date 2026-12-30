import { afterEach, expect, it, vi } from 'vitest'
import { ownsStageBackground, watchStageBlend } from '../../src/folia/stageBackground'

afterEach(() => vi.unstubAllGlobals())

it('共用背景看注册项和当前调参，禁用共用层时不强制场景透明', () => {
  expect(ownsStageBackground(undefined, {})).toBe(false)
  expect(ownsStageBackground({}, {})).toBe(false)
  expect(ownsStageBackground({ background: false }, {})).toBe(true)
  const entry = { showsBackground: (config: { transparent: boolean }) => config.transparent }
  expect(ownsStageBackground(entry, { transparent: false })).toBe(true)
  expect(ownsStageBackground(entry, { transparent: true })).toBe(false)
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
  const stop = watchStageBlend('layer', mode => modes.push(mode))
  const first = { style: { mixBlendMode: 'screen' } }
  frame = first
  listeners.get(root)!()
  listeners.get(first)!()
  first.style.mixBlendMode = 'normal'
  listeners.get(first)!()
  frame = { style: { mixBlendMode: 'multiply' } }
  listeners.get(root)!()
  expect(listeners.has(first)).toBe(false)
  frame.style.mixBlendMode = 'unsupported'
  listeners.get(frame)!()
  frame = null
  listeners.get(root)!()
  stop?.()
  expect(listeners.size).toBe(0)
  expect(modes).toEqual(['screen', '', 'multiply', ''])
})
