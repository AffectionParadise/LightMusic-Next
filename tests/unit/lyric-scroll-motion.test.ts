import { expect, it } from 'vitest'
import { denseCreditEnd } from '../../src/core/lyricReading'
import { glide, glideSpeed } from '../../src/renderer/src/features/lyrics/lyricScrollMotion'

function sequence(texts: string[], step = 0.16) {
  return texts.map((text, i) => ({ text, time: i * step, endTime: (i + 1) * step, words: [] }))
}

it('limits compact credit layout to densely timed introductory roles', () => {
  const labels = ['测试录音', '作词：甲', '作曲：乙', '编曲/混音：丙', '视觉统筹：丁']
  const lines = sequence([...labels, '第一句', '第二句'])
  expect(denseCreditEnd(lines)).toBe(labels.length)
  expect(denseCreditEnd(sequence(labels, 1))).toBe(0)
  expect(denseCreditEnd(sequence(['合：', ...labels]))).toBe(0)
  expect(denseCreditEnd(sequence(['甲：起', '乙：落', '丙：停', '丁：再来']))).toBe(0)
  expect(denseCreditEnd(sequence(['标题', '作词：甲', '作曲：乙', '演唱开始']))).toBe(0)
  expect(denseCreditEnd(lines.map(l => ({ ...l, agent: 'lead' })))).toBe(0)
})

it('continues the velocity of an interrupted glide and never reverses or overshoots', () => {
  for (const distance of [89, -72]) {
    const speed = glideSpeed(distance, 0, 320, 150)
    const next = glide(distance, speed, 240)
    expect(glideSpeed(distance, next.slope, 240, 0)).toBeCloseTo(speed)
    for (const v of [0, -speed, speed, speed * 50]) {
      const { slope } = glide(distance, v, 240)
      for (let t = 0; t <= 240; t++) expect(glideSpeed(distance, slope, 240, t) * distance).toBeGreaterThanOrEqual(0)
      expect(glideSpeed(distance, slope, 240, 240)).toBe(0)
    }
  }
})
