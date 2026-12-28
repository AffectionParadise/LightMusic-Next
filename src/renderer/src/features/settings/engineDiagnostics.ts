import { correctionFor } from '../../audio/ddcLibrary'
import { engine } from '../../audio/dsp'
import { stageFailed } from '../../audio/listeningNode'
import type { State } from '../../../../shared/model'
import type { OutputReopen } from '../../../../shared/output'
import { channels } from '../../../../shared/sources'

export type Metrics = { peak: number; budget: number; hits: number; outputReopens?: OutputReopen[] }
export type Sample = { history: number[]; metrics?: Metrics }

export const reopenReasons: Record<OutputReopen['reason'], [string, string]> = {
  default: ['默认输出变化', 'Default output changed'],
  missing: ['首选设备断开', 'Preferred device lost'],
  restored: ['首选设备恢复', 'Preferred device restored'],
  retry: ['重试原生输出', 'Retry native output'],
  playback: ['恢复播放', 'Playback resumed'],
  settings: ['输出设置变化', 'Output settings changed'],
  format: ['音频格式或路由变化', 'Audio format or route changed'],
  timeout: ['格式协商超时', 'Format negotiation timed out'],
  failure: ['原生输出中断', 'Native output interrupted'],
  backpressure: ['输出缓冲积压', 'Output backlog']
}

export function probe(en: boolean) {
  const player = document.createElement('video')
  return Object.entries({
    MP3: 'audio/mpeg',
    AAC: 'audio/mp4; codecs="mp4a.40.2"',
    FLAC: 'audio/flac',
    WAV: 'audio/wav; codecs="1"',
    Opus: 'audio/ogg; codecs="opus"',
    Vorbis: 'audio/ogg; codecs="vorbis"',
    H264: 'video/mp4; codecs="avc1.42E01E"',
    VP9: 'video/webm; codecs="vp9"',
    AV1: 'video/mp4; codecs="av01.0.05M.08"'
  }).map(([name, mime]) => {
    const verdict = player.canPlayType(mime)
    const result =
      verdict === 'probably'
        ? en
          ? 'likely'
          : '支持'
        : verdict === 'maybe'
          ? en
            ? 'possible'
            : '可能支持'
          : en
            ? 'unknown'
            : '未报告支持'
    return { name, result, verdict, mse: !!window.MediaSource?.isTypeSupported(mime) }
  })
}

const transitions: Record<string, string[]> = {
  gapless: ['无缝', 'Gapless'],
  automix:['智能混音','AutoMix'],
  crossfade: ['交叉淡化', 'Crossfade'],
  live: ['普通切歌 · 直播流', 'Normal · live stream'],
  decode: ['普通切歌 · 下一首解码失败', 'Normal · decoder error'],
  buffer: ['普通切歌 · 下一首缓冲不足', 'Normal · insufficient buffer'],
  unavailable: ['普通切歌 · 未能预加载', 'Normal · preload unavailable'],
  stale: ['普通切歌 · 预加载已失效', 'Normal · expired preload']
}

export function diagnostics(s: State, en: boolean, metrics?: Metrics) {
  const p = s.prefs
  const cn = (zh: string, english: string) => (en ? english : zh)
  const t = s.actualRecording || s.tracks[s.queue.find((e) => e.key === s.current)?.id || '']
  const protectedTrack = !!s.mePlayback
  const advanced = engine.state === 'active'
  const listening = !stageFailed()
  const route =
    protectedTrack || s.outputFallback || p.output === 'browser'
      ? cn('系统共享', 'System mixer')
      : p.output === 'exclusive'
        ? cn('WASAPI 独占', 'WASAPI exclusive')
        : cn('WASAPI 共享', 'WASAPI shared')
  const source = s.actualSource || t?.source
  const src =
    channels[source as keyof typeof channels] || source || (t ? cn('本地文件', 'Local file') : '—')
  const state = !t
    ? cn('待机', 'Idle')
    : s.error
      ? cn('播放异常', 'Error')
      : !s.playing
        ? cn('已暂停', 'Paused')
        : engine.waiting
          ? cn('缓冲中', 'Buffering')
          : cn('播放中', 'Playing')
  const dsp =
    (
      {
        active: cn('就绪', 'Ready'),
        loading: cn('载入中', 'Loading'),
        failed: cn('处理异常', 'Failed'),
        unavailable: cn('不可用', 'Unavailable')
      } as Record<string, string>
    )[engine.state] || '—'
  const rate = (v?: number) =>
    v ? (v / 1000).toLocaleString(en ? 'en' : 'zh-CN', { maximumFractionDigits: 3 }) + ' kHz' : '—'
  const fmt = [
    t?.sampleRate && rate(t.sampleRate),
    t?.bitDepth && t.bitDepth + ' bit',
    t?.channels && t.channels + ' ch'
  ]
    .filter(Boolean)
    .join(' · ')
  const latency = !protectedTrack && engine.sampleRate ? (engine.latency * 1000).toFixed(1) + ' ms' : '—'
  const buffer = !protectedTrack && t ? engine.buffered.toFixed(1) + ' s' : '—'
  const quality =
    s.actualQuality || (t?.bitrate ? Math.round(t.bitrate / 1000) + ' kbps' : t?.format) || '—'
  const prefetch = metrics?.budget
    ? Math.ceil(metrics.peak / 1024) + ' / ' + Math.ceil(metrics.budget / 1024) + ' KiB'
    : '—'
  const transition = transitions[engine.lastTransition]?.[en ? 1 : 0] || cn('暂无记录', 'No data')
  const fallback = [
    !protectedTrack && !listening && p.effectsOn && cn('场景和声学适配不可用', 'Scenes and acoustic tuning unavailable'),
    !protectedTrack && p.effectsOn && !advanced && engine.state !== 'loading' &&
      cn('仅基础音效可用，变调、声场和 FIR 已旁路', 'Basic effects only. Pitch, stereo processing and FIR bypassed.'),
    !protectedTrack && s.outputFallback && cn('WASAPI 不可用，已回退到系统共享', 'WASAPI unavailable. Using system mixer.'),
    s.deviceMissing && cn('所选设备已断开，临时使用默认设备', 'Device disconnected. Using default device.')
  ]
    .filter(Boolean)
    .join(' · ')
  const selected = p.effectsOn
    ? [
        listening && (p.soundScene !== 'off' || p.fidelity || p.subBass || p.surround || p.punch) && cn('音效场景', 'Scenes'),
        listening && p.deviceVoice !== 'flat' && cn('设备调音', 'Device tuning'),
        listening && p.earEnabled && p.earCurve.some(Boolean) && cn('个人耳纹', 'Personal curve'),
        !p.parametric && p.eq.some(Boolean) && 'EQ',
        p.parametric && (en ? 'Parametric EQ' : '参数均衡'),
        p.replay && (t?.replayGain != null || (p.albumGain && t?.albumGain != null)) && 'ReplayGain',
        advanced && p.fir && 'FIR',
        advanced && !protectedTrack && p.ddcEnabled && correctionFor(p, engine.sampleRate) && 'ViPER-DDC',
        p.viperEnabled && engine.state === 'active' && (en ? 'ViPER style' : 'ViPER 风格'),
        p.compress && (en ? 'Compressor' : '压缩'),
        p.limiter && (en ? 'Limiter' : '限幅'),
        p.echo && (en ? 'Echo' : '回声'),
        p.reverb && (en ? 'Reverb' : '混响'),
        p.mono && (en ? 'Mono' : '单声道'),
        advanced && !p.tape && p.pitch && (en ? 'Pitch' : '变调'),
        p.tape && (en ? 'Tape' : '磁带模式'),
        advanced && (p.tapeDrive || p.tapeCrush) && (en ? 'Distortion' : '失真'),
        advanced && (p.tapeWow || p.tapeNoise) && (en ? 'Wow & hiss' : '磁带抖晃与底噪'),
        advanced && p.karaoke && (en ? 'Karaoke' : '人声消除'),
        advanced && p.stereo && (en ? 'Stereo' : '立体声'),
        p.pan && (en ? 'Balance' : '平衡'),
        (p.high !== 20 || p.low !== 20000) && (en ? 'Filter' : '滤波')
      ]
        .filter(Boolean)
        .join(' · ') || (en ? 'Default' : '默认参数')
    : en
      ? 'Bypassed'
      : '已旁路'

  const run = protectedTrack ? cn('受保护音轨不经过本地音效', 'Protected audio bypasses local effects') : selected
  const chain = protectedTrack
    ? cn('官方播放器', 'Provider player') + ' → ' + route
    : 'Chromium → Web Audio · ' + rate(engine.sampleRate) + ' → ' + route

  return {
    cn,
    t,
    rate,
    route,
    src,
    state,
    dsp,
    fmt,
    latency,
    buffer,
    quality,
    prefetch,
    transition,
    fallback,
    run,
    chain
  }
}
