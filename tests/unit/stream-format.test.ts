import { expect, it } from 'vitest'
import { negotiatedPcm, streamFormat } from '../../src/shared/streamFormat'

const s = {prefs:{output:'shared'},outputInfo:'WASAPI · 176400 Hz · S24_32LE',error:''}
const dsd = {format:'DSF'}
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
