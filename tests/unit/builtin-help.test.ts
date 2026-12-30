import { expect, it, vi } from 'vitest'

type Help = [string[], string, string][]

const { builtinHelp } = await vi.importActual<{ builtinHelp: Help }>('../../src/folia/builtinHelp.js')
const { motionHelp } = await vi.importActual<{ motionHelp: Help }>('../../src/folia/motionHelp.js')
const { styleHelp } = await vi.importActual<{ styleHelp: Help }>('../../src/folia/styleHelp.js')
const { layerHelp } = await vi.importActual<{ layerHelp: Help }>('../../src/folia/layerHelp.js')
const { explainParameter } = await vi.importActual<{
  explainParameter(name: string, note: string | null, param: object | null, en: boolean): string
}>('../../src/folia/parameterHelp.js')

it('同一来源的标题只登记一次，每行都有可读的中英文说明', () => {
  for (const rows of [builtinHelp, [...motionHelp, ...styleHelp, ...layerHelp]]) {
    const seen = new Set<string>()
    expect(rows.length).toBeGreaterThan(0)
    for (const [aliases, zh, en] of rows) {
      expect(aliases.length).toBeGreaterThan(0)
      expect(zh.trim()).not.toBe('')
      expect(en.trim()).not.toBe('')
      for (const key of aliases) {
        expect(key.trim()).not.toBe('')
        expect(seen.has(key), key).toBe(false)
        seen.add(key)
      }
    }
  }
})

it('内置别名均可从实际帮助入口查到本行两种说明，已有场景说明优先', () => {
  for (const [aliases, zh, en] of builtinHelp) {
    for (const key of aliases) {
      expect(explainParameter(key, null, null, false), key).toBe(zh)
      expect(explainParameter(key, key, null, true), key).toBe(en)
    }
  }
  expect(explainParameter('歌词字号', '此样式的说明', null, false)).toBe('此样式的说明')
})

it('只有对应同一行的别名可以忽略大小写，歧义与空标题沿用缺省说明', () => {
  const help = (name: string) => explainParameter(name, '', null, true)
  expect(help('FILM GRAIN')).toBe(help('Film grain'))
  expect(help('lEnS dIsToRtIoN')).toBe(help('Lens distortion'))
  for (const key of ['COLOR BLOCKS', 'GUIDE LINES', '']) expect(help(key)).toContain('Preview changes')
})

it('模组字段按原始标题查找，不借用同名内置说明或另一模组的噪点文案', () => {
  const field = (en: string) => explainParameter(en, null, { label: { en } }, true)
  expect(field('Film grain')).toContain('Overlay fine noise')
  expect(field('FILM GRAIN')).toBe(field('Film grain'))
  expect(field('Halftone')).toContain('fine grain or dots')
  expect(field('Film grain')).not.toBe(explainParameter('Film grain', null, null, true))
  expect(explainParameter('X', null, { type: 'number', min: 2, max: 9 }, true)).toContain('2–9')
})
