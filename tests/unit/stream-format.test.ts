import { expect, it } from 'vitest'
import { negotiatedPcm, outputPresentation, streamFormat } from '../../src/shared/streamFormat'

const s = {prefs:{output:'shared'},outputInfo:'WASAPI · 176400 Hz · S24_32LE',error:''}
const dsd = {format:'DSF'}
it('独占和共享的兼容协商显示实际变化，不把自动项或陈旧格式报成回退', () => {
  const prefs = { output: 'exclusive', depth: 'F32LE', autoRate: false, rate: 44100 }
  const active = { ...s, prefs, outputInfo: 'WASAPI · 44100 Hz · S24LE' }
  expect(outputPresentation(active, false)).toMatchObject({
    mode: 'WASAPI 独占', info: active.outputInfo, warning: '已协商兼容格式 · F32LE → S24LE'
  })
  const mixed = { ...active, prefs: { ...prefs, output: 'shared', rate: 192000 }, outputInfo: 'WASAPI · 48000 Hz · S16LE' }
  expect(outputPresentation(mixed, true).warning).toBe('Compatible format · 192000 Hz → 48000 Hz · F32LE → S16LE')
  for (const overrides of [{ autoRate: true, depth: 'auto' }, { rate: 48000, depth: 'S16LE' }])
    expect(outputPresentation({ ...mixed, prefs: { ...mixed.prefs, ...overrides } }, false).warning).toBe('')
  expect(outputPresentation({ ...active, outputFallback: true }, false).warning).not.toContain('F32LE')
  expect(outputPresentation({ ...active, outputInfo: '旧格式' }, false)).toMatchObject({ warning: '', info: undefined })
})

it('断开首选设备只改变端点，默认设备仍能保留 WASAPI 独占或共享', () => {
  const lost = { ...s, deviceMissing: true, prefs: { output: 'exclusive' } }
  expect(outputPresentation(lost, false)).toMatchObject({
    native: true, mode: 'WASAPI 独占', info: s.outputInfo, warning: expect.stringContaining('系统默认设备')
  })
  expect(streamFormat(lost, dsd, true)).toContain('24 in 32')
  expect(outputPresentation({ ...s, deviceMissing: true }, true)).toMatchObject({
    native: true, mode: 'WASAPI shared', info: s.outputInfo, warning: expect.stringContaining('system default')
  })
  expect(outputPresentation({ ...lost, deviceMissing: false, outputInfo: '' }, false).warning).toBe('')
})

it('管线回退、切换系统共享、播放失败和官方播放器均不显示上次协商格式', () => {
  const failed = { ...s, outputFallback: true }
  expect(outputPresentation(failed, false)).toMatchObject({
    native: false, mode: '系统共享', info: undefined, warning: expect.stringContaining('WASAPI 暂不可用')
  })
  expect(outputPresentation({ ...failed, deviceMissing: true }, true).warning)
    .toMatch(/system default.*WASAPI unavailable/)
  expect(outputPresentation({ ...s, prefs: { output: 'browser' } }, true)).toMatchObject({
    native: false, mode: 'System shared', info: undefined, warning: ''
  })
  expect(outputPresentation({ ...s, error: 'failed' }, false).info).toBeUndefined()
  expect(outputPresentation({ ...failed, deviceMissing: true, mePlayback: 'ready' }, false)).toMatchObject({
    native: false, mode: '系统共享', info: undefined, warning: '', provider: '由官方播放器输出'
  })
})

it('reports negotiated valid bits and container width without guessing a DoP carrier',()=>{
  expect(negotiatedPcm(s.outputInfo)).toEqual({rate:176400,bits:24,container:32,floating:false})
  expect(streamFormat(s,dsd,true)).toBe('DSD → PCM · 24 in 32 bit integer')
  expect(streamFormat(s,{format:'.dff'},false)).toBe('DSD → PCM · 24 位装入 32 位整数')
  expect(streamFormat(s,{format:'flac'},false)).toBe('PCM · 24 位装入 32 位整数')
  expect(streamFormat({...s,actualSource:'QQ'},dsd,true)).toBe('PCM · 24 in 32 bit integer')
  expect(streamFormat({...s,outputInfo:'WASAPI · 192000 Hz · F32LE'},dsd,true)).toBe('DSD → PCM · 32 bit float')
  expect(streamFormat({...s,outputInfo:'WASAPI · 44100 Hz · S16LE'}, {format:'mp3'},true)).toBe('PCM · 16 bit integer')
})
it('leaves unnegotiated, unrecognized, stale or provider-managed output unspecified',()=>{
  for (const patch of [{outputFallback:true},{prefs:{output:'browser'}},{mePlayback:'ready' as const},
    {error:'reset'}, {outputInfo:'WASAPI · 176400 Hz · DoP'},{outputInfo:'WASAPI · 0 Hz · S24LE'},
    {outputInfo:'WASAPI · 176400 Hz · F32LE extra'}, {outputInfo:undefined}]) {
    expect(streamFormat({...s,...patch},dsd,true)).toBeUndefined()
  }
  expect(streamFormat(s,undefined,true)).toBeUndefined()
})
