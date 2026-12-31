import type { State, Track } from './model'

type Session = Pick<State,'outputInfo'|'outputFallback'|'deviceMissing'|'mePlayback'|'actualSource'|'embeddedSource'|'error'> &
  {prefs: Pick<State['prefs'],'output'> & Partial<Pick<State['prefs'], 'autoRate' | 'rate' | 'depth'>>}

// 端点丢失时 WASAPI 可以继续在系统默认设备上协商，只有管线失败才回到系统共享。
function usesWasapi(s: Session) {
  return !s.mePlayback && !s.outputFallback && s.prefs.output !== 'browser'
}

export function outputPresentation(s: Session, en: boolean) {
  const native = usesWasapi(s)
  const mode = !native ? (en ? 'System shared' : '系统共享')
    : s.prefs.output === 'exclusive' ? (en ? 'WASAPI exclusive' : 'WASAPI 独占')
      : (en ? 'WASAPI shared' : 'WASAPI 共享')
  const caps = native && !s.error ? readCaps(s.outputInfo) : undefined
  const info = caps ? s.outputInfo : undefined
  // 兼容格式仍走原来的 WASAPI 模式。自动项没有指定目标，不能拿隐藏的手动值比较。
  const { autoRate, rate, depth } = s.prefs
  const changes: string[] = []
  if (caps && autoRate === false && rate && caps.rate !== rate) changes.push(`${rate} Hz → ${caps.rate} Hz`)
  if (caps && depth && depth !== 'auto' && depth !== caps.format)
    changes.push(depth + ' → ' + caps.format)
  const adjusted = changes.length ? (en ? 'Compatible format · ' : '已协商兼容格式 · ') + changes.join(' · ') : ''
  const warning = s.mePlayback ? '' : [
    s.deviceMissing && (en ? 'Selected device disconnected. Using the system default.' : '所选设备已断开，临时使用系统默认设备。'),
    s.outputFallback && (en ? 'WASAPI unavailable. Using shared playback temporarily.' : 'WASAPI 暂不可用，临时使用系统共享输出。'),
    adjusted
  ].filter(Boolean).join(en ? ' ' : '')
  const provider = s.mePlayback ? (en ? 'Managed by provider' : '由官方播放器输出') : ''
  return { native, mode, warning, provider, info }
}

// WASAPI 当前报告接收端协商的 audio/x-raw 能力。渲染端输入 F32LE PCM，即使 176400 Hz S24 也不能视作 DoP 握手。32 位容器存放 24 位流时，容器宽度不代表有效位数。
function readCaps(info?: string) {
  const caps = /^WASAPI · ([1-9]\d{3,5}) Hz · (S16|S24|S24_32|S32|F32|F64)LE$/.exec(info ?? '')
  if (caps) return { rate: Number(caps[1]), format: caps[2] + 'LE', sample: caps[2] }
}

export function negotiatedPcm(info?:string) {
  const caps = readCaps(info)
  if (!caps) return
  const { rate, sample } = caps
  const [bits,container=bits] = sample.slice(1).split('_').map(Number)
  return {rate, bits, container, floating:sample.startsWith('F')}
}

export function streamFormat(s:Session, track:Pick<Track,'format'|'source'>|undefined, en:boolean) {
  if (!usesWasapi(s) || s.error || !track) return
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
