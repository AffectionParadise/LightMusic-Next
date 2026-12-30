import { BusyIcon } from '../../ui/BusyIcon'
import { Icon, Segments } from '../../ui/Controls'
import { Reveal } from '../../ui/Disclosure'
import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { Shared } from '../../lib/appContract'
import { useMotion } from '../../lib/useMotion'
import type { StageProbeResult } from '../../../../shared/model'
import { stageModels } from '../../../../shared/stageMeasurement'

type Settings = { frameRate: number | 'off'; scale: number; antialias: string }
type TestResult = {
  settings: Settings
  smooth: boolean
  withAnalysis: { fps: number; lowFps: number; droppedShare: number; targetFps: number }
  picture?: { fps: number; lowFps: number; droppedShare: number }
}
type Report = { results: TestResult[]; best: number; probe?: StageProbeResult }
type Progress = { run: number; total: number; settings: Settings; loaded: boolean }

export function StageCheck({
  s,
  en,
  set,
  disabled,
  busy
}: Pick<Shared, 's' | 'en' | 'set'> & { disabled: boolean; busy: (value: boolean) => void }) {
  const [analysis, compare] = useState(false)
  const [config, start] = useState<{ settings: Settings; quantize: boolean; analysis: boolean; token: string }>()
  const [report, finish] = useState<Report>()
  const [progress, advance] = useState<Progress>()
  const [failed, fail] = useState(false)
  const ref = useRef<HTMLIFrameElement>(null)
  const port = useRef<MessagePort | null>(null)
  const p = s.prefs,
    motion = useMotion(p)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const selected = report?.results[report.best].settings
  const modelNote = {
    paused: cn('外部模型已暂停，本次使用内置分析。', 'External models are paused. Using built-in analysis.'),
    off: cn('未启用外部模型，本次使用内置节拍与调性分析。', 'No external models enabled. Using built-in beat and key analysis.'),
    missing: cn('缺少所选模型或配套文件，本次使用内置分析。', 'Selected models or required files are missing. Using built-in analysis.'),
    partial: cn('部分模型文件缺失，仅加载可用项。', 'Some model files are missing. Only available models will run.'),
    ready: ''
  }[stageModels(s).reason]
  const memory = report?.probe?.memory
  const same =
    selected &&
    selected.scale === p.lyricRenderScale &&
    selected.antialias === p.lyricAntialias &&
    selected.frameRate === (motion.fps || 'off')
  function stop() {
    port.current?.close()
    port.current = null
    start(undefined)
    advance(undefined)
  }
  useEffect(() => {
    busy(!!config)
  }, [busy, config])
  useEffect(() => {
    if (!config) return
    ref.current?.scrollIntoView({ block: 'nearest' })
    const timer = setTimeout(() => {
      stop()
      fail(true)
    }, 70000)
    const hide = () => {
      if (document.hidden) stop()
    }
    document.addEventListener('visibilitychange', hide)
    const unsubscribe = window.light.onMainVisible((visible) => {
      if (!visible) stop()
    })
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
      unsubscribe()
      if (config.analysis) void window.light.stageProbe(config.token, false)
      port.current?.close()
      port.current = null
    }
  }, [config])
  function connect() {
    if (!config || !ref.current?.contentWindow) return
    const { port1, port2 } = new MessageChannel()
    port.current?.close()
    port.current = port1
    port1.onmessage = ({ data }) => {
      if (port.current !== port1) return
      if (data.startAnalysis && config.analysis) {
        void window.light.stageProbe(config.token, true).catch(() => false).then(ok => {
          if (port.current !== port1) return
          if (ok) port1.postMessage('ready')
          else { stop(); fail(true) }
        })
      } else if (data.failed) {
        stop()
        fail(true)
      } else if (data.results) {
        if (config.analysis) {
          void window.light.stageProbe(config.token, false).catch(() => undefined).then(probe => {
            if (port.current !== port1) return
            stop()
            if (probe && typeof probe === 'object' && !probe.failed) finish({ ...data, probe })
            else fail(true)
          })
        } else {
          stop()
          finish(data)
        }
      } else advance(data)
    }
    ref.current.contentWindow.postMessage('lightmusic-stage', 'light://folia', [port2])
    port1.postMessage(config)
  }
  function label(v: Settings) {
    const fps = v.frameRate === 'off' ? cn('不限帧', 'Uncapped') : v.frameRate + ' FPS'
    const aa =
      v.antialias === 'on' ? cn('开', 'On') : v.antialias === 'off' ? cn('关', 'Off') : cn('自动', 'Auto')
    return fps + ' · ' + v.scale + '× · ' + cn('抗锯齿', 'AA ') + aa
  }
  function reading({fps, lowFps, droppedShare}: NonNullable<TestResult['picture']>) {
    return <span>
      {Math.round(fps)} FPS · 1% Low {Math.round(lowFps)} · {cn('慢帧 ', 'Late ')}
      {(droppedShare * 100).toFixed(1)}%
    </span>
  }
  return (
    <div className="graphics-compare">
      <Segments label={cn('舞台测试负载', 'Stage workload')}
        items={[cn('仅渲染', 'Rendering'), cn('对照混音分析', 'Compare with AutoMix')]}
        value={Number(analysis)} change={i => { compare(i === 1); finish(undefined); fail(false) }}
        disabled={[!!config, !!config]} />
      <div className="graphics-actions">
        <div>
          <strong>{cn('Folia 舞台对比', 'Folia stage comparison')}</strong>
          <p>
            {analysis ? cn(
              '使用同一段「凝彩」动画，对照空载和分析合成音乐时的帧率。建议暂停播放后测试。',
              'Compare the same Tempera animation with and without AutoMix analysing synthetic audio. Pause playback for a cleaner test.'
            ) : cn(
              '用「凝彩」示例依次测试当前画质与较轻的档位。最长约 1 分钟，仅测渲染，不影响播放。',
              'Compare the current quality with lighter settings using the Tempera demo. Rendering only, up to a minute. Playback continues.'
            )}
          </p>
          {analysis && modelNote && <p>{modelNote}</p>}
        </div>
        <button
          className="pill"
          disabled={disabled}
          onClick={() => {
            if (config) {
              stop()
              return
            }
            fail(false)
            finish(undefined)
            start({
              analysis,
              token: crypto.randomUUID(),
              settings: {
                frameRate: motion.fps || 'off',
                scale: p.lyricRenderScale,
                antialias: p.lyricAntialias
              },
              quantize:
                p.glowQuantize === 'on' || (p.glowQuantize === 'auto' && /linux/i.test(navigator.userAgent))
            })
          }}
        >
          {config ? <Icon name="stopCompare" size={15} /> : <Icon name="startCompare" size={15} />}
          {config ? cn('停止对比', 'Stop comparison') : cn('开始对比', 'Compare')}
        </button>
      </div>
      {config && (
        <>
          <p className="graphics-caption" role="status">
            <BusyIcon />
            {progress
              ? (analysis ? progress.loaded ? 'AutoMix · ' : cn('仅渲染 · ', 'Render · ') : '') + progress.run + ' / ' + progress.total + ' · ' + label(progress.settings)
              : cn('正在准备歌词舞台…', 'Preparing stage…')}
          </p>
          <iframe
            ref={ref}
            aria-label={cn('歌词性能检测', 'Lyric performance test')}
            src="light://folia/index.html#benchmark"
            sandbox="allow-scripts allow-same-origin"
            tabIndex={-1}
            onLoad={connect}
          />
        </>
      )}
      <Reveal>{failed && (
        <p role="alert" className="graphics-caption">
          {cn(
            '舞台未能完成采样。请保持窗口可见后重试。',
            'Sampling did not finish. Keep this window visible and retry.'
          )}
        </p>
      )}</Reveal>
      <Reveal>{report && selected && (
        <div className="graphics-results" aria-live="polite">
          {report.probe && <p className="graphics-caption">
            {cn('完成分析 ', 'Completed passes ')}{report.probe.passes}
            {' · '}{report.probe.models.length
              ? [...report.probe.models, report.probe.backend].filter(Boolean).join(' · ')
              : cn('内置分析，未检测到模型结果', 'Built-in analysis, no model results')}
          </p>}
          {memory && <p className="graphics-caption">
            {cn('分析期间工作集峰值', 'Peak working sets during analysis')}
            {' · '}{cn('全部进程', 'All processes')} {Math.round(memory.total)} MiB
            {memory.gpu != null && <> · {cn('GPU 进程', 'GPU process')} {Math.round(memory.gpu)} MiB</>}
          </p>}
          {report.results.map(({ settings, picture, withAnalysis: stats }, index) => (
            <div className="graphics-result" key={index} data-best={index === report.best}>
              <div>
                {index === report.best && <Check size={16} />} <b>{label(settings)}</b>
              </div>
              {picture ? (
                <dl className="stage-readings">
                  <div><dt>{cn('仅渲染', 'Render')}</dt><dd>{reading(picture)}</dd></div>
                  <div>
                    <dt>AutoMix · {cn('帧率变化', 'FPS change')} {stats.fps > picture.fps ? '+' : ''}{(stats.fps - picture.fps).toFixed(1)}</dt>
                    <dd>{reading(stats)}</dd>
                  </div>
                </dl>
              ) : reading(stats)}
            </div>
          ))}
          <div className="graphics-actions">
            <p>
              <strong>{cn('建议画质', 'Recommended')} · {label(selected)}<br /></strong>
              {report.results[report.best].smooth
                ? cn(
                    '已标出达到流畅标准且最接近原画质的一档。',
                    'The closest smooth match to your current quality is marked.'
                  )
                : cn(
                    '没有达到流畅标准，已标出最接近目标帧率的一档。',
                    'No setting was fully smooth. The closest frame rate is marked.'
                  )}
            </p>
            <button
              className="pill"
              disabled={same}
              onClick={() =>
                set({
                  visualizerFps: selected.frameRate === 'off' ? 0 : selected.frameRate,
                  lyricAntialias: selected.antialias,
                  lyricRenderScale: selected.scale
                })
              }
            >
              <Icon name="applyPreset" size={15} />
              {same ? cn('当前已使用', 'In use') : cn('使用建议值', 'Apply suggestion')}
            </button>
          </div>
        </div>
      )}</Reveal>
    </div>
  )
}
