import { describe, expect, it } from 'vitest'
import { empty } from '../../src/shared/model'
import { beatOnset, weightedBass } from '../../src/core/spectrumBeat'
import { ambientEnvelope } from '../../src/core/ambientMotion'
import { stagePulse } from '../../src/folia/playbackClock'
import { playbackAnalysis } from '../../src/renderer/src/lib/playbackAnalysis'

const data = { beatTimes: [1, 1.9, 4, 4.5] }
function song() {
  const s = empty()
  s.session = 7
  s.prefs.foliaAnalysis = true
  s.foliaScan = { session: 7, status: 'partial', data }
  return s
}

describe('可选的本曲节拍增强', () => {
  it('仅接受同会话可用结果，缓存模式只允许命中的本地摘要', () => {
    const s = song()
    expect(playbackAnalysis(s, true)).toBe(data)
    expect(playbackAnalysis(s, false)).toBeUndefined()
    s.prefs.foliaAnalysis = 'cached'
    expect(playbackAnalysis(s, true)).toBeUndefined()
    s.foliaScan!.cached = true
    expect(playbackAnalysis(s, true)).toBe(data)
    s.session++
    expect(playbackAnalysis(s, true)).toBeUndefined()
  })

  it.each(['failed', 'missing', 'unsupported', 'waiting', 'uncached', 'checking', 'analyzing'] as const)(
    '状态 %s 即使携带旧数据也不参与播放', status => {
      const s = song()
      s.foliaScan!.status = status
      expect(playbackAnalysis(s, true)).toBeUndefined()
    }
  )

  it('模型停用、超时、暂停任务、节能和隐私模式均回退', () => {
    for (const patch of [{ foliaAnalysis: false }, { powerSave: true }, { mixSuspend: true }, { historyPrivate: true }]) {
      const s = song()
      Object.assign(s.prefs, patch)
      expect(playbackAnalysis(s, true)).toBeUndefined()
    }
    const s = song()
    s.foliaScan!.timedOut = true
    expect(playbackAnalysis(s, true)).toBeUndefined()
  })

  it('整曲分析优先，独立拍点不依赖混音衔接是否成功，取消或重开同曲立即失效', () => {
    const s = song()
    s.prefs.transition = 'automix'
    s.prefs.foliaBeatPulse = true
    const mix = { beatTimes: [0.8] }
    s.autoMix = { session: 7, key: 'next', status: 'unavailable', analysis: mix }
    expect(playbackAnalysis(s, true)).toBe(data)
    s.prefs.foliaAnalysis = false
    expect(playbackAnalysis(s, true)).toBe(mix)
    s.prefs.foliaBeatPulse = false
    expect(playbackAnalysis(s, true)).toBeUndefined()
    s.prefs.foliaBeatPulse = true
    s.session++
    expect(playbackAnalysis(s, true)).toBeUndefined()
  })

  it('按媒体秒定位，不补播、不跨分析区间，不接受无效时间', () => {
    const ranges: [number, number][] = [[0, 2], [2.05, 6]]
    const read = (t: number) => beatOnset(data.beatTimes, t, ranges)
    expect(read(4.5)).toBe(1)
    expect(read(1.11)).toBeCloseTo(0.5)
    expect(read(0.9)).toBe(0)
    expect(read(2)).toBeUndefined()
    expect(read(2.06)).toBeUndefined()
    expect(read(4.25)).toBe(0)
    for (const invalid of [NaN, -1, Infinity, 6]) expect(read(invalid)).toBeUndefined()
    expect(beatOnset([], 1)).toBeUndefined()
    expect(beatOnset([-0.1], 0)).toBeUndefined()
  })

  it('限制单次增强幅度，静音不产生信号，关闭后平滑回到基础能量', () => {
    expect(weightedBass(0, 1)).toBe(0)
    expect(weightedBass(1, 1)).toBe(1)
    expect(weightedBass(0.5, Infinity)).toBe(0.5)
    expect(weightedBass(0.5, 4)).toBeCloseTo(0.58)
    const env = ambientEnvelope()
    const input = Object.freeze({ bass: 0.5, body: 0.42, air: 0.12 })
    const tuning = { linkResponse: 'balanced', linkAmount: 100, linkStyle: 'glow' } as const
    for (let i = 0; i < 100; i++) env.advance(input, 1 / 30, tuning, 1)
    expect(env.bands.bass).toBeCloseTo(0.58)
    env.advance(input, 1 / 30, tuning)
    expect(env.bands.bass).toBeGreaterThan(0.56)
    for (let i = 0; i < 100; i++) env.advance(input, 1 / 30, tuning)
    expect(env.bands).toEqual(input)
  })

  it('舞台卡顿与会话切换不追赶旧拍点，正常停用按时间平滑释放', () => {
    const pulse = stagePulse()
    expect(pulse(100, 2, 1, data)).toBe(0)
    const start = pulse(120, 2, 1.02, data)
    expect(start).toBeGreaterThan(0)
    expect(pulse(120, 2, 1.02, data)).toBe(start)
    expect(pulse(140, 2, 1.04)).toBeGreaterThan(0)
    expect(pulse(160, 3, 1, data)).toBe(0)
    expect(pulse(460, 3, 1, data)).toBe(0)
  })
})
