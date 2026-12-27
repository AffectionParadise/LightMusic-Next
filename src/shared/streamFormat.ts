import type { State, Track } from './model'

type Session = Pick<State,'outputInfo'|'outputFallback'|'mePlayback'|'actualSource'|'embeddedSource'|'error'> &
  {prefs: Pick<State['prefs'],'output'>}

// WASAPI currently reports the sink pad's negotiated audio/x-raw caps. The
// renderer feeds F32LE PCM, so even 176400 Hz S24 is not a DoP handshake.
// Container width is not the number of significant bits in a 24-in-32 stream.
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
