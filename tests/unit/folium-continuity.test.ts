import { expect, it } from 'vitest'

const observer = '../helpers/folium-observer.mjs'
const { compareFoliumStalls } = await import(observer)

it('收包间隔只计入实际交叠的部分，区分两侧主帧时钟和画布绘制', () => {
  const rows = [
    { tickStalls: [{ at: 105, gap: 352 }], stalls: [{ at: 105, gap: 120 }] },
    { stalls: [{ at: 225, gap: 220 }] }
  ]
  const arrivals = [95, 106, 155, 225, 375, 421, 457, 598]
  expect(compareFoliumStalls(rows, arrivals)).toEqual({
    blocks: 8, max: 150, over100: 2,
    rows: [
      { side: 0, key: 'tickStalls', at: 105, gap: 352, covered: true, blocks: 5, max: 150, overlapMs: 150 },
      { side: 0, key: 'stalls', at: 105, gap: 120, covered: true, blocks: 2, max: 70, overlapMs: 0 },
      { side: 1, key: 'stalls', at: 225, gap: 220, covered: true, blocks: 3, max: 150, overlapMs: 150 }
    ]
  })
})

it('收包空洞横跨停绘时段时不能漏计，无头尾采样不推定覆盖', () => {
  const draws = [{ stalls: [{ at: 45, gap: 115 }] }]
  expect(compareFoliumStalls(draws, [20, 200]).rows[0]).toMatchObject({
    covered: true, blocks: 0, max: 180, overlapMs: 115
  })
  expect(compareFoliumStalls(draws, [45, 145]).rows[0]).toMatchObject({
    covered: false, blocks: 2, max: 100, overlapMs: 0
  })
  expect(compareFoliumStalls(draws, []).rows[0]).toMatchObject({ covered: false, blocks: 0 })
  expect(compareFoliumStalls([{}], [80, 80, 237])).toEqual({ blocks: 3, max: 157, over100: 1, rows: [] })
})
