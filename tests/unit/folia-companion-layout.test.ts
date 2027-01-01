import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, it, vi } from 'vitest'

// 使用实际注入舞台的函数，记录每次读布局前是否还在写样式。
function scene() {
  const source = readFileSync('tests/e2e/folia-companions.mjs', 'utf8')
  const code = source.slice(source.indexOf('function inspectStage('), source.indexOf('function inspectLong('))
  const box = { x: 0, y: 0, left: 0, top: 0, width: 40, height: 20, right: 40, bottom: 20 }
  const visible = () => true
  const image = {
    checkVisibility: visible, matches: () => false, closest: () => null,
    getBoundingClientRect: () => box
  }
  let dirty = false, flushes = 0
  function readLayout() {
    if (dirty) flushes++
    dirty = false
  }
  const parts = ['天', '空'].map((textContent, index) => ({
    textContent, checkVisibility: visible,
    contains(node: unknown) { return this === node },
    getBoundingClientRect() { readLayout(); return { ...box, x: index * 20, width: 20 } },
    style: {
      value: index === 0 ? 'none' : '',
      get pointerEvents() { return this.value },
      set pointerEvents(value) { dirty = true; this.value = value; this.priority = '' },
      priority: index === 0 ? 'important' : '',
      getPropertyValue: () => index === 0 ? '50%' : '0%',
      getPropertyPriority() { return this.priority },
      setProperty(name: string, value: string, priority = '') {
        expect(name).toBe('pointer-events')
        this.pointerEvents = value
        this.priority = priority
      }
    }
  }))
  const row = {
    checkVisibility: visible, textContent: '天空', dataset: { companion: 'translation' },
    hasAttribute: () => false, querySelectorAll: () => parts, clientWidth: 40, scrollWidth: 40
  }
  const stage = {
    dataset: { mode: 'tune' }, checkVisibility: visible, querySelector: () => null,
    querySelectorAll: vi.fn(() => [image])
  }
  const cap = {
    dataset: { mode: 'tune', requested: 'tune', line: '0', original: '空', progress: '37.5' },
    checkVisibility: visible, querySelectorAll: () => [row]
  }
  const hit = vi.fn((x: number): typeof parts[number] | null => {
    readLayout()
    return parts[Math.floor(x / 20)]
  })
  const inspect = runInNewContext(code + '\ninspectStage', {
    innerWidth: 500, innerHeight: 400,
    document: {
      querySelector: (name: string) => name === '#stage' ? stage : cap,
      createRange: () => ({ selectNodeContents() {}, getBoundingClientRect: () => box }),
      elementFromPoint: hit
    }
  })
  const run = () => inspect({
    id: 'tune', requested: 'tune', time: 2.5, input: { roles: { translation: ['天', '空', 4] } }
  })
  return { stage, cap, hit, run, flushes: () => flushes,
    styles: () => parts.map(({ style }) => [style.pointerEvents, style.priority]) }
}

it('同一帧集中测量全部音节，只触发一次样式刷新，命中后恢复原有优先级', () => {
  const view = scene()
  const saved = view.styles()
  expect(view.run().error).toBeUndefined()
  expect(view.hit).toHaveBeenCalledTimes(2)
  expect(view.flushes()).toBe(1)
  expect(view.styles()).toEqual(saved)
})

it('音节遮挡和命中异常都必须恢复所有节点，主词尚未就位不扫描背景', () => {
  const view = scene()
  const saved = view.styles()
  view.cap.dataset.original = '旧'
  expect(view.run().error).toContain('主词未同步')
  expect(view.stage.querySelectorAll).not.toHaveBeenCalled()
  view.cap.dataset.original = '空'
  view.hit.mockImplementationOnce(() => null)
  expect(view.run().error).toContain('音节被遮挡')
  expect(view.styles()).toEqual(saved)
  view.hit.mockImplementationOnce(() => { throw Error('已卸载') })
  expect(view.run).toThrow('已卸载')
  expect(view.styles()).toEqual(saved)
})
