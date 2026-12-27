import { PipeWire } from './PipeWire'
import { BusyIcon } from '../../ui/BusyIcon'
import { correctionFor } from '../../audio/ddcLibrary'
import { Reveal } from '../../ui/Disclosure'
import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowRight,
  AudioLines,
  Check,
  CircleHelp,
  Cpu,
  Database,
  Headphones,
  History,
  RefreshCw,
  ScanLine,
  TriangleAlert,
  Waves
} from 'lucide-react'
import { SettingExplanation } from './SettingExplanation'
import { engine } from '../../audio/dsp'
import { stageFailed } from '../../audio/listeningNode'
import type { State } from '../../../../shared/model'
import { streamFormat } from '../../../../shared/streamFormat'
import type { OutputReopen } from '../../../../shared/output'
import { channels } from '../../../../shared/sources'
import './engine-report.css'

type Metrics = { peak: number; budget: number; hits: number; outputReopens?: OutputReopen[] }
type Sample = { history: number[]; metrics?: Metrics }

const reopenReasons: Record<OutputReopen['reason'], [string, string]> = {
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

// Keep only the current track's last 30 observations. Poll only while the
// settings panel is mounted, and never queue overlapping IPC requests.
function useSamples(key: string) {
  const [sample, update] = useState<Sample>({ history: [] })
  useEffect(() => {
    let closed = false,
      timer: ReturnType<typeof setTimeout>
    let history: number[] = []
    async function poll() {
      let metrics: Metrics | undefined
      try {
        metrics = JSON.parse(await window.light.send({ type: 'streamMetrics' }))
      } catch {
        /* The audio session can close before the view. */
      }
      if (closed) return
      history = [...history.slice(-29), Math.max(0, engine.buffered)]
      update({ history, metrics })
      timer = setTimeout(poll, 1000)
    }
    void poll()
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [key])
  return sample
}

function BufferTrend({ values }: { values: number[] }) {
  const top = Math.max(1, ...values)
  const points = values.map((v, i) => [290 - (values.length - i - 1) * 10, 48 - (43 * v) / top])
  const last = points.at(-1)
  if (!last) return null
  const path = 'M' + points.join(' ')
  return (
    <svg className="engine-trend" aria-hidden="true" viewBox="0 0 300 54" preserveAspectRatio="none">
      <path
        d="M0 5H300 M0 26H300 M0 48H300"
        stroke="currentColor"
        strokeOpacity=".22"
        strokeDasharray="3 4"
      />
      <path d={path + ' L290 49 H' + points[0][0] + ' Z'} fill="currentColor" fillOpacity=".12" />
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={last[0]} cy={last[1]} r="3.5" fill="currentColor" />
    </svg>
  )
}
function probe(en: boolean) {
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

function diagnostics(s: State, en: boolean, metrics?: Metrics) {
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
export function EngineReport({ s, en }: { s: State; en: boolean }) {
  const { history, metrics } = useSamples(s.current)
  const p = s.prefs
  const {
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
    run
  } = diagnostics(s, en, metrics)
  const outputDetail =
    [s.outputInfo, streamFormat(s, t, en)].filter(Boolean).join(' · ') ||
    (s.outputFallback || p.output === 'browser'
      ? cn('硬件格式未知', 'Hardware format unknown')
      : cn('尚未协商', 'Not negotiated'))
  return (
    <div className="engine-report">
      <div className="engine-route">
        <div className="engine-head">
          <strong>
            <Activity />
            {cn('音频链路', 'Signal path')}
          </strong>
          <span
            data-tone={s.error || fallback || engine.waiting ? 'warning' : s.playing ? 'active' : 'idle'}
          >
            {state}
          </span>
        </div>
        <div className="engine-flow">
          <div>
            <span>
              <AudioLines />
              {cn('音源', 'Source')}
            </span>
            <strong>{src}</strong>
            <small>{[quality, fmt].filter(Boolean).join(' · ')}</small>
          </div>
          <ArrowRight />
          <div>
            <span>
              <Cpu />
              {cn('信号处理', 'Processing')}
            </span>
            <strong>{s.mePlayback ? cn('官方播放器', 'Provider player') : rate(engine.sampleRate)}</strong>
            <small>{!s.mePlayback && p.effectsOn && engine.state === 'loading' && <BusyIcon />}{s.mePlayback ? cn('本地处理已旁路', 'Local DSP bypassed') : 'Web Audio · DSP ' + (p.effectsOn ? dsp : cn('旁路', 'Bypass'))}</small>
          </div>
          <ArrowRight />
          <div>
            <span>
              <Headphones />
              {cn('输出', 'Output')}
            </span>
            <strong>{route}</strong>
            <small>{s.mePlayback ? cn('由官方播放器输出', 'Managed by provider') : outputDetail}</small>
          </div>
        </div>
        <Reveal>
          {fallback && (
            <div className="engine-warning" role="status">
              <TriangleAlert />
              {fallback}
            </div>
          )}
        </Reveal>
        <div className="engine-fx">
          <Waves />
          <span>{run}</span>
          <small>
            ReplayGain · {t?.replayGain != null ? t.replayGain + ' dB' : cn('无标签', 'No tag')}
          </small>
        </div>
      </div>
      <div className="engine-stats">
        <div className="engine-buffer">
          <span>{cn('已缓冲', 'Buffered')}</span>
          <strong>{buffer}</strong>
          <BufferTrend values={history} />
          <small>{cn('最近 30 秒 · 每秒采样', 'Last 30 s · 1 Hz')}</small>
        </div>
        <div>
          <span>{cn('基础延迟', 'Base latency')}</span>
          <strong>{latency}</strong>
        </div>
        <div>
          <span>{cn('重试次数', 'Retries')}</span>
          <strong>{engine.attempt}</strong>
        </div>
        <div>
          <span>{cn('缓存命中', 'Cache hits')}</span>
          <strong>{metrics?.hits ?? '—'}</strong>
        </div>
        <div>
          <span>{cn('最近一次衔接', 'Last transition')}</span>
          <strong>{transition}</strong>
        </div>
      </div>
      <div className="engine-read">
        <Database />
        {cn('直连预读峰值 / 目标', 'Peak read-ahead / target')}
        <b>{prefetch}</b>
      </div>
      {s.windowing?.platform === 'linux' && (
        <PipeWire key={s.session + ':' + s.playing} en={en} session={s.session} playing={s.playing} />
      )}
      <SettingExplanation
        pref="diagnostics"
        title={cn('如何看懂播放参数', 'Reading playback metrics')}
        en={en}
      />
    </div>
  )
}
export function EngineChecks({ s, en }: { s: State; en: boolean }) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [formats, scan] = useState<ReturnType<typeof probe>>([])
  const scanned = formats.length > 0
  const [scanId, setScanId] = useState(0)
  const [report, showReport] = useState('')
  const version = navigator.userAgent.match(/(?:Chrome|Electron)\/[\d.]+/g)?.join(' · ') || 'Chromium'
  const labels = {
    started: '开始播放',
    ended: '播放结束',
    failed: '播放失败',
    waiting: '等待缓冲',
    retry: '重试'
  }
  const events = engine.events.map(({ time, event }) => ({ time, event, name: en ? event : labels[event] }))
  async function diagnosticText() {
    const metrics = await window.light
      .send({ type: 'streamMetrics' })
      .then((v) => JSON.parse(v) as Metrics)
      .catch(() => undefined)
    const { chain, state, fallback, run, latency, buffer, prefetch, transition } = diagnostics(
      s,
      en,
      metrics
    )
    // Allowlisted fields only. Skip device labels, titles, paths, URLs and raw errors.
    showReport(
      [
        version,
        chain,
        state,
        fallback,
        'DSP · ' + (s.mePlayback ? 'bypass' : engine.state) + ' · ' + run,
        'Base latency · ' + latency,
        'Buffered · ' + buffer,
        'Retries · ' + engine.attempt,
        'Read ahead · ' + prefetch,
        'Cache hits · ' + (metrics?.hits ?? '—'),
        transition,
        ...(metrics?.outputReopens ?? []).map(({ at, reason }) =>
          new Date(at).toTimeString().slice(0, 8) + cn('  WASAPI 重开请求 · ', '  WASAPI reopen · ') +
          reopenReasons[reason][en ? 1 : 0]
        ),
        ...formats.map((v) => v.name + ' · ' + v.result + (v.mse ? ' + MSE' : '')),
        ...events.map((e) => e.time + '  ' + e.name)
      ]
        .filter(Boolean)
        .join('\n')
    )
  }

  return (
    <div className="engine-report">
      <div className="engine-checks">
        <SettingExplanation
          pref="decoderCheck"
          en={en}
          title={cn('解码能力', 'Codec support')}
          action={
            <button
              className="pill"
              onClick={() => {
                scan(probe(en))
                setScanId((id) => id + 1)
              }}
            >
              {scanned ? <RefreshCw /> : <ScanLine />}
              {scanned ? cn('重新检测', 'Rescan') : cn('检测', 'Check')}
            </button>
          }
        />
        <div className="engine-version">{version}</div>
        {scanned && (
          <ul>
            {formats.map(({ name, mse, verdict, result }) => (
              <li key={name}>
                <b>{name}</b>
                {mse && <small>MSE</small>}
                <span data-verdict={verdict}>
                  {verdict === 'probably' ? <Check /> : <CircleHelp />}
                  {result}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <SettingExplanation pref="engineLog" en={en} title={cn('最近播放日志', 'Recent events')} />
      <div
        className="engine-events"
        tabIndex={events.length ? 0 : undefined}
        role="region"
        aria-label={cn('播放事件', 'Playback events')}
      >
        {events.length ? (
          events.map(({ time, event, name }, i) => (
            <div key={i} data-event={event}>
              <time>{time}</time>
              {name}
            </div>
          ))
        ) : (
          <div>
            <History />
            {cn('暂无播放事件', 'No playback events yet')}
          </div>
        )}
      </div>
      <details
        className="engine-diagnostics"
        key={scanId + ':' + en}
        onToggle={(e) => {
          if (e.currentTarget.open) void diagnosticText()
        }}
      >
        <summary>{cn('诊断详情', 'Diagnostic details')}</summary>
        <textarea readOnly aria-label={cn('诊断报告', 'Diagnostic report')} value={report} />
      </details>
    </div>
  )
}
