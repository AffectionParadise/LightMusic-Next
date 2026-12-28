import { ListViewport } from '../../ui/ListViewport'
import { PipeWire } from './PipeWire'
import { BusyIcon } from '../../ui/BusyIcon'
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
import type { State } from '../../../../shared/model'
import { streamFormat } from '../../../../shared/streamFormat'
import './engine-report.css'
import { type Sample, type Metrics, diagnostics, probe, reopenReasons } from './engineDiagnostics'

// 只保留当前曲目最近 30 次观测。仅在设置面板挂载时轮询，跨进程请求不重叠排队。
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
        /* 音频会话可能早于视图关闭。 */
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
    // 只使用允许的字段，排除设备名、标题、路径、网址及原始错误。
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
      <ListViewport
        en={en}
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
      </ListViewport>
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
