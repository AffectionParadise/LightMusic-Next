import type { State, Track } from './model'

type Session = Pick<State,'outputInfo'|'outputFallback'|'mePlayback'|'actualSource'|'embeddedSource'|'error'> &
  {prefs: Pick<State['prefs'],'output'>}

// WASAPI 当前报告接收端协商的 audio/x-raw 能力。渲染端输入 F32LE PCM，即使 176400 Hz S24 也不能视作 DoP 握手。32 位容器存放 24 位流时，容器宽度不代表有效位数。
export function negotiatedPcm(info?:string) {
  const caps = /^WASAPI · ([1-9]\d{3,5}) Hz · (S16|S24|S24_32|S32|F32|F64)LE$/.exec(info ?? '')
  if (!caps) return
  const format = caps[2]
  const [bits,container=bits] = format.slice(1).split('_').map(Number)
  return {rate:Number(caps[1]), bits, container, floating:format.startsWith('F')}
}

export function streamFormat(s:Session, track:Pick<Track,'format'|'source'>|undefined, en:boolean) {
  if (s.mePlayback || s.outputFallback || s.prefs.output === 'browser' || s.error || !track) return
  const caps = negotiatedPcm(s.outputInfo)
  if (!caps) return
  const source = !s.actualSource && !s.embeddedSource && !track.source &&
    /^\.?(?:dsf|dff|dsdiff|dsd(?:64|128|256|512)?)$/i.test(track.format)
  const format = caps.floating ? en ? 'float' : '浮点' : en ? 'integer' : '整数'
  const prefix = source ? 'DSD → PCM' : 'PCM'
  const width = caps.bits === caps.container ? String(caps.bits)
    : en ? caps.bits + ' in ' + caps.container : caps.bits + ' 位装入 ' + caps.container
  return prefix + ' · ' + width + (en ? ' bit ' : ' 位') + format
}
