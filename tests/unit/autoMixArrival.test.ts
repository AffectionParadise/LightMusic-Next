import { beforeEach, expect, it, vi } from 'vitest'
import { defaults, type Prefs } from '../../src/shared/model'
import { autoMixArrival } from '../../src/renderer/src/audio/autoMixArrival'
import { transitionCue } from '../../src/renderer/src/audio/transitionCue'

vi.mock('../../src/renderer/src/audio/transitionCue', () => ({ transitionCue: vi.fn() }))

const prefs: Prefs = { ...defaults, transition: 'automix', mixRing: true, mixCard: true }
const state = { current: 'next', playing: true, autoAdvanceFrom: 8, session: 9, prefs, error: '' }
const plan = { key: 'next', covers: ['first', 'second'] as const }
const clock = { currentTime: 0 }
const output = { context: clock } as unknown as AudioNode
const finish = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(transitionCue).mockReturnValue(finish)
})

it('只在自动换曲的后曲可播时展示一次，并沿用前曲与本曲封面', () => {
  const cue = autoMixArrival(output)
  cue.update(state, 8, true, true, false, plan)
  const next = { ...prefs, mixRing: false }
  cue.update({ ...state, prefs: next }, 9, false, true, false)
  expect(transitionCue).not.toHaveBeenCalled()
  clock.currentTime = 12
  cue.ready()
  clock.currentTime = 12.5
  cue.ready()
  expect(transitionCue).toHaveBeenCalledTimes(1)
  const [, elapsed, seconds, settings, covers] = vi.mocked(transitionCue).mock.calls[0]
  expect([elapsed(), seconds, settings, covers]).toEqual([0.5, 2, next, plan.covers])
  cue.clear()
  cue.clear()
  expect(finish).toHaveBeenCalledTimes(1)
})

it('旧会话、手动切换、已有重叠动画和不参与混音的曲目均不补发', () => {
  const cue = autoMixArrival(output)
  cue.update(state, 6, true, true, false)
  cue.ready()
  cue.update({ ...state, autoAdvanceFrom: undefined }, 8, true, true, false)
  cue.ready()
  cue.update(state, 8, true, true, true)
  cue.ready()
  cue.update(state, 8, true, false, false)
  cue.ready()
  expect(transitionCue).not.toHaveBeenCalled()
})

it('取消等待时不补发，切歌时的过期计划不提供封面', () => {
  const cue = autoMixArrival(output)
  cue.update(state, 8, true, true, false, plan)
  cue.clear()
  cue.ready()
  expect(transitionCue).not.toHaveBeenCalled()
  cue.update(state, 8, true, true, false, { ...plan, key: 'stale' })
  cue.ready()
  expect(vi.mocked(transitionCue).mock.calls[0][4]).toBeUndefined()
  cue.update({ ...state, session: 10, autoAdvanceFrom: undefined }, 9, true, true, false)
  expect(finish).toHaveBeenCalledOnce()
})

it.each([{ playing: false }, { stopping: true }, { deferred: true }, { error: '无法播放' },
  { prefs: { ...prefs, mixRing: false, mixCard: false } }])('中断后恢复不会重放旧提示 %j', patch => {
  const cue = autoMixArrival(output)
  cue.update(state, 8, true, true, false)
  cue.update({ ...state, ...patch }, 9, false, true, false)
  cue.update(state, 9, false, true, false)
  cue.ready()
  expect(transitionCue).not.toHaveBeenCalled()
})
