import { expect, it, vi } from 'vitest'

const { explainParameter } = await vi.importActual<{
  explainParameter(name: string, note: string | null, param: object | null, en: boolean): string
}>('../../src/folia/parameterHelp.js')

it('同名英文项按原始大小写区分用途，只有确认语义一致的标题才共用说明', () => {
  const help = (label: string) => explainParameter(label, null, null, true)
  expect(help('Color Blocks')).toContain('broad blocks')
  expect(help('Color blocks')).toContain('behind letters')
  expect(help('Guide Lines')).toContain('reading order')
  expect(help('Guide lines')).toContain('paths')
  expect(help('Film Grain')).toEqual(help('Film grain'))
  expect(help('Lens Distortion')).toEqual(help('Lens distortion'))
})

it('保留场景特有说明，区分选择框和编号池，并为动态曲线控制点解释坐标', () => {
  const label = { 'zh-CN': '配色', en: 'Palette' }
  const field = { type: 'text', key: 'paletteIds', label }
  expect(explainParameter('配色', '限定条件', field, false)).toBe('限定条件')
  expect(explainParameter('配色', '', field, false)).toContain('0–5')
  expect(explainParameter('Palette', '', { ...field, type: 'select' }, true)).toContain('palette')
  expect(explainParameter('入场曲线 · 控制点 2 X', null, { type: 'number' }, false)).toContain('收尾阶段的时间坐标')
  expect(explainParameter('已唱连线透明度', '百分比。', { label: { 'zh-CN': '已唱连线透明度' } }, false)).toContain('旧路径')
})
