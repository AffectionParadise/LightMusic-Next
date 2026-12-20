import { BusyIcon } from '../../ui/BusyIcon'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'
import type { Shared } from '../../App'
import { useMotion } from '../../lib/useMotion'

type Settings = { frameRate: number | 'off'; scale: number; antialias: string }
type TestResult = {
  settings: Settings
  smooth: boolean
  withAnalysis: { fps: number; lowFps: number; droppedShare: number; targetFps: number }
}
type Report = { results: TestResult[]; best: number }
type Progress = { run: number; total: number; settings: Settings }

export function StageCheck({
  s,
  en,
  set,
  disabled,
  busy
}: Pick<Shared, 's' | 'en' | 'set'> & { disabled: boolean; busy: (value: boolean) => void }) {
  const [config, start] = useState<{ settings: Settings; quantize: boolean }>()
  const [report, finish] = useState<Report>()
  const [progress, advance] = useState<Progress>()
  const [failed, fail] = useState(false)
  const ref = useRef<HTMLIFrameElement>(null)
  const port = useRef<MessagePort | null>(null)
  const p = s.prefs,
    motion = useMotion(p)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const selected = report?.results[report.best].settings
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
      if (data.failed) {
        stop()
        fail(true)
      } else if (data.results) {
        stop()
        finish(data)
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
  return (
    <div className="graphics-compare">
      <div className="graphics-actions">
        <div>
          <strong>{cn('Folia 舞台对比', 'Folia stage comparison')}</strong>
          <p>
            {cn(
              '用「凝彩」示例依次测试当前画质与较轻的档位。最长约 1 分钟，仅测渲染，不影响播放。',
              'Compare the current quality with lighter settings using the Tempera demo. Rendering only, up to a minute. Playback continues.'
            )}
          </p>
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
              ? progress.run + ' / ' + progress.total + ' · ' + label(progress.settings)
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
      {failed && (
        <p role="alert" className="graphics-caption">
          {cn(
            '舞台未能完成采样。请保持窗口可见后重试。',
            'Sampling did not finish. Keep this window visible and retry.'
          )}
        </p>
      )}
      {report && selected && (
        <div className="graphics-results" aria-live="polite">
          {report.results.map(({ settings, withAnalysis: stats }, index) => (
            <div className="graphics-result" key={index} data-best={index === report.best}>
              <div>
                {index === report.best && <Check size={16} />} <b>{label(settings)}</b>
              </div>
              <span>
                {Math.round(stats.fps)} FPS · 1% Low {Math.round(stats.lowFps)} · {cn('慢帧 ', 'Late ')}
                {(stats.droppedShare * 100).toFixed(1)}%
              </span>
            </div>
          ))}
          <div className="graphics-actions">
            <p>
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
      )}
    </div>
  )
}
