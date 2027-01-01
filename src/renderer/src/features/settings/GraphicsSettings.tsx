import { diagnoseSampling } from '../lyrics/useSampling'
import { reapplySampling, samplingDefaults } from '../../../../shared/foliaPresentation'
import { Reveal } from '../../ui/Disclosure'
import { Icon } from '../../ui/Controls'
import { useEffect, useRef, useState } from 'react'
import { Check, Gauge, Leaf, Sparkles } from 'lucide-react'
import { pixelScales, renderRates } from '../../../../shared/graphics'
import type { Prefs } from '../../../../shared/model'
import type { Shared } from '../../lib/appContract'
import { useMotion } from '../../lib/useMotion'
import type { SettingSection } from './SettingsPanel'
import { ChoiceSetting, SettingRow } from './SettingExplanation'
import { NavigationRow } from '../../ui/NavigationRow'
import { StageCheck } from './StageCheck'
import './graphics.css'

type Props = Pick<Shared, 's' | 'set' | 'en'>
type Sample = { fps: number; p95: number; slow: number }
const presets = [
  {
    zh: '节能',
    en: 'Eco',
    icon: Leaf,
    settings: { visualizerFps: 30, lyricRenderScale: 0.75, lyricAntialias: 'off', powerSave: true }
  },
  {
    zh: '均衡',
    en: 'Balanced',
    icon: Gauge,
    settings: { visualizerFps: 60, lyricRenderScale: 1, lyricAntialias: 'auto', powerSave: false }
  },
  {
    zh: '精细',
    en: 'Detail',
    icon: Sparkles,
    settings: { visualizerFps: 120, lyricRenderScale: 1.5, lyricAntialias: 'on', powerSave: false }
  }
]

// 短时本地帧间隔测试，不启动第二个播放器，不在渲染路径常驻帧率观察器。
function FrameCheck({
  en,
  scale,
  running,
  run,
  disabled
}: {
  en: boolean
  scale: number
  running: boolean
  run: (next: boolean) => void
  disabled: boolean
}) {
  const [result, finish] = useState<Sample>()
  const ref = useRef<HTMLCanvasElement>(null)
  const cn = (zh: string, enText: string) => (en ? enText : zh)
  useEffect(() => {
    if (!running) return
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      run(false)
      return
    }
    const width = canvas.clientWidth,
      height = canvas.clientHeight
    const factor = Math.min(devicePixelRatio, 2) * scale
    canvas.width = Math.ceil(width * factor)
    canvas.height = Math.ceil(height * factor)
    ctx.scale(factor, factor)
    let id = 0,
      start = 0,
      last = 0
    const intervals: number[] = []
    function frame(now: number) {
      if (!start) start = now
      if (last) intervals.push(now - last)
      last = now
      const elapsed = now - start
      const g = ctx!.createLinearGradient(0, 0, width, height)
      g.addColorStop(0, '#284760')
      g.addColorStop(1, '#462f61')
      ctx!.fillStyle = g
      ctx!.fillRect(0, 0, width, height)
      for (let i = 0; i < 6; i++) {
        const x = width * (0.5 + 0.52 * Math.sin(elapsed / 840 + i * 1.9))
        const y = height * (0.5 + 0.5 * Math.cos(elapsed / 480 + i))
        const halo = ctx!.createRadialGradient(x, y, 0, x, y, height * 1.75)
        halo.addColorStop(0, i % 2 ? '#708af08a' : '#46ceb791')
        halo.addColorStop(1, '#652e8b00')
        ctx!.fillStyle = halo
        ctx!.fillRect(0, 0, width, height)
      }
      ctx!.fillStyle = '#fff'
      ctx!.font = '600 15px system-ui'
      ctx!.textAlign = 'center'
      ctx!.fillText(Math.round(Math.min(100, elapsed / 30)) + '%', width / 2, height / 2 + 5)
      ctx!.fillRect(0, height - 3, (width * elapsed) / 3000, 3)
      if (elapsed < 3000) {
        id = requestAnimationFrame(frame)
        return
      }
      intervals.sort((a, b) => a - b)
      finish({
        fps: Math.round((1000 * intervals.length) / elapsed),
        p95: Math.round(intervals[Math.ceil(intervals.length * 0.95) - 1]),
        slow: intervals.filter((t) => t > 1000 / 30).length
      })
      run(false)
    }
    function stop() {
      if (document.hidden) run(false)
    }
    document.addEventListener('visibilitychange', stop)
    const unsubscribe = window.light.onMainVisible((visible) => {
      if (!visible) run(false)
    })
    id = requestAnimationFrame(frame)
    return () => {
      unsubscribe()
      cancelAnimationFrame(id)
      document.removeEventListener('visibilitychange', stop)
    }
  }, [running, scale, run])
  return (
    <div className="graphics-check">
      <div className="graphics-actions">
        <div>
          <strong>{cn('流畅度检测', 'Frame pacing test')}</strong>
          <p>
            {cn(
              '用 3 秒渐变动画测量当前窗口，结果仅供本机对比。',
              'Compare this window using a three-second animation.'
            )}
          </p>
        </div>
        <button
          className="pill"
          disabled={disabled}
          onClick={() => {
            finish(undefined)
            run(!running)
          }}
        >
          {running ? <Icon name="gpuCancel" size={15} /> : <Icon name="gpuCheck" size={15} />}
          {running ? cn('停止', 'Stop') : result ? cn('重新检测', 'Run again') : cn('开始检测', 'Run test')}
        </button>
      </div>
      {running && <canvas ref={ref} aria-hidden="true" />}
      <div aria-live="polite">
        {result && (
          <div className="graphics-metrics">
            <div>
              <strong>{result.fps} FPS</strong>
              <small>{cn('平均帧率', 'Average')}</small>
            </div>
            <div>
              <strong>{result.p95} ms</strong>
              <small>{cn('帧间隔 P95', 'Frame time P95')}</small>
            </div>
            <div>
              <strong>{result.slow}</strong>
              <small>{cn('超过 33 ms', 'Over 33 ms')}</small>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Presets({ s, en, set }: Props) {
  const p = s.prefs,
    motion = useMotion(p)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [quick, run] = useState(false)
  const [testing, busy] = useState(false)
  const active = presets.find((item) =>
    Object.entries(item.settings).every(([key, value]) => p[key as keyof Prefs] === value)
  )
  return (
    <>
      <div className="graphics-presets">
        {presets.map(({ zh, en: english, icon: Icon, settings }) => (
          <button key={zh} type="button" aria-pressed={active?.zh === zh} onClick={() => set(settings)}>
            <span>
              <Icon size={17} />
              {cn(zh, english)}
              {active?.zh === zh && <Check size={15} />}
            </span>
            <small>
              {settings.visualizerFps} FPS · {settings.lyricRenderScale}×
            </small>
          </button>
        ))}
      </div>
      <p className="graphics-caption">
        {cn(
          '只调整节能模式、Folia 帧率、分辨率和抗锯齿。',
          'Changes power saving, Folia frame rate, resolution and antialiasing only.'
        )}
      </p>
      <div className="graphics-state" role="status">
        <span>{active ? cn(active.zh, active.en) : cn('自定义', 'Custom')}</span>
        {motion.lyrics
          ? cn('静态歌词', 'Static lyrics')
          : motion.fps
            ? cn('舞台上限 ', 'Stage cap ') + motion.fps + ' FPS'
            : cn('舞台跟随屏幕刷新率', 'Stage follows display')}
        {' · ' + p.lyricRenderScale + '×'}
      </div>
      <FrameCheck
        key={p.lyricRenderScale}
        en={en}
        scale={p.lyricRenderScale}
        running={quick}
        run={run}
        disabled={testing}
      />
      <StageCheck s={s} en={en} set={set} disabled={quick} busy={busy} />
    </>
  )
}

function SamplingReport({ s, en, set }: Props) {
  const [message, show] = useState('')
  const [query, refresh] = useState(0)
  const display = s.prefs.foliaDisplay
  const sampling = display.sampling ?? samplingDefaults
  // 设置更新可能重新挂载画布。丢弃旧探测，待新舞台就绪再查询渲染器实际采用的配置。
  const flags = JSON.stringify(sampling)
  useEffect(() => {
    show(en ? 'Checking the active stage…' : '正在检查当前舞台…')
    let cancel: (() => void) | undefined
    const timer = window.setTimeout(() => {
      cancel = diagnoseSampling(en, sampling, show)
    }, 240)
    return () => {
      window.clearTimeout(timer)
      cancel?.()
    }
  }, [flags, query, en, s.prefs.style, s.prefs.lyricRenderScale, s.session])
  return (
    <div className="sampling-report">
      <div className="row folia-pool-actions">
        <button className="pill" type="button" onClick={() => refresh(n => n + 1)}>
          <Icon name="samplingReport" size={16} />
          {en ? 'Check active stage' : '诊断当前舞台'}
        </button>
        <button className="pill" type="button" onClick={() => set(reapplySampling(display))}>
          <Icon name="samplingRestart" size={16} />
          {en ? 'Reapply sampling' : '重新应用采样'}
        </button>
      </div>
      <p role="status" className="graphics-caption">{message}</p>
      <Reveal>{sampling.autoReload === false && <p className="graphics-caption">
        {en ? 'Manual reload is on. Reapply or switch styles to use new settings.' :
          '当前为手动重载。修改后请重新应用采样，或切换歌词样式。'}
      </p>}</Reveal>
    </div>
  )
}

function SpectrumLimit({ s, en }: Pick<Props, 's' | 'en'>) {
  const { reduce } = useMotion(s.prefs)
  const { powerSave, spectrumFps } = s.prefs
  const reason = powerSave ? (en ? 'Power saving' : '节能模式') : (en ? 'Reduced motion' : '减少动画')
  return <p className="pref-note" role="status">{powerSave || reduce
    ? en ? `${reason} limits the spectrum to 12 fps. The saved rate is unchanged.` : `${reason}将频谱限制为每秒 12 帧，原有设置保留。`
    : spectrumFps ? `${en ? 'Spectrum limit' : '频谱帧率上限'} · ${spectrumFps} FPS` : en ? 'Spectrum follows the display' : '频谱跟随屏幕刷新率'}</p>
}

export function graphicsSections({ s, en, set, open }: Props & Pick<Shared, 'open'>): SettingSection[] {
  const p = s.prefs
  const sampling = { ...samplingDefaults, ...p.foliaDisplay.sampling }
  const help = { ssaa: 'foliaSSAA', msaa: 'foliaMSAA', smooth: 'foliaSmooth',
    pauseExport: 'foliaPauseExport', autoReload: 'foliaAutoReload' } as const
  const sample = (key: keyof typeof help, title: string) => (
    <SettingRow pref={help[key]} title={title} en={en}>
      <input type="checkbox" checked={sampling[key]} onChange={e => set({
        foliaDisplay: { ...p.foliaDisplay, sampling: { ...p.foliaDisplay.sampling,
          ssaa: sampling.ssaa, msaa: sampling.msaa, [key]: e.target.checked } }
      })} />
    </SettingRow>
  )
  const cn = (zh: string, english: string) => (en ? english : zh)
  const windows = !!s.nativeOutput
  const flag = (pref: keyof Prefs, zh: string, english: string) => (
    <SettingRow pref={pref} title={cn(zh, english)} en={en}>
      <input type="checkbox" checked={!!p[pref]} onChange={(e) => set({ [pref]: e.target.checked })} />
    </SettingRow>
  )
  function choice(pref: keyof Prefs, zh: string, english: string, values: [string | number, string][]) {
    const title = cn(zh, english)
    if (values.length <= 5)
      return (
        <ChoiceSetting
          pref={pref}
          title={title}
          en={en}
          value={p[pref] as string | number}
          options={values}
          change={(value) => set({ [pref]: value })}
        />
      )
    return (
      <SettingRow pref={pref} title={title} en={en}>
        <select
          aria-label={title}
          value={String(p[pref])}
          onChange={(e) =>
            set({ [pref]: typeof p[pref] === 'number' ? Number(e.target.value) : e.target.value })
          }
        >
          {values.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </SettingRow>
    )
  }
  const auto: [string, string][] = [
    ['auto', cn('自动', 'Auto')],
    ['on', cn('开启', 'On')],
    ['off', cn('关闭', 'Off')]
  ]
  return [
    {
      title: cn('性能概览', 'Performance'),
      keywords:
        'Folia 舞台对比 凝彩 性能建议 comparison 流畅度检测 性能检测 快速预设 节能 均衡 精细 帧率 Performance check benchmark presets FPS',
      body: <Presets s={s} en={en} set={set} />
    },
    {
      title: cn('渲染质量', 'Rendering'),
      entries: [{ label: cn('频谱设置', 'Spectrum settings'), aliases: '频谱帧率 刷新率 节能 上限 spectrum fps' }],
      keywords:
        'Folia 分辨率 清晰度 帧率上限 抗锯齿 超采样 多重采样 SSAA MSAA Linux 卡死 光辉 画质 静态模式 FPS quality antialias resolution',
      body: (
        <>
          {flag('powerSave', '节能模式', 'Power saving')}
          <NavigationRow icon="spectrum" label={cn('频谱设置', 'Spectrum settings')} onClick={() => open('spectrum')} />
          <SpectrumLimit s={s} en={en} />
          {flag('staticLyrics', '静态歌词模式', 'Static lyrics')}
          {choice(
            'visualizerFps',
            'Folia 帧率上限',
            'Folia frame rate',
            renderRates.map((n) => [n, n ? n + ' FPS' : cn('跟随屏幕', 'Display rate')])
          )}
          {choice(
            'lyricRenderScale',
            '歌词画布分辨率',
            'Lyric resolution',
            pixelScales.map((n) => [n, n + '×'])
          )}
          {choice('lyricAntialias', '歌词抗锯齿', 'Lyric antialiasing', auto)}
          {sample('ssaa', cn('歌词画布 2× 超采样（SSAA）', '2× lyric supersampling (SSAA)'))}
          {sample('msaa', cn('歌词画布多重采样（MSAA）', 'Lyric multisampling (MSAA)'))}
          {sample('smooth', cn('2D 画布高质量缩放', 'High quality 2D scaling'))}
          {sample('pauseExport', cn('导出视频时暂停超采样', 'Suspend SSAA during video export'))}
          {sample('autoReload', cn('更改采样后自动重载舞台', 'Reload the stage when sampling changes'))}
          <SamplingReport s={s} en={en} set={set} />
          <p className="graphics-caption">{cn(
            '仅作用于歌词舞台。高分辨率或同时启用两项时可能暂停超采样，避免占用过多显存。',
            'Applies to the lyric stage only. High resolutions or combined sampling can exceed the supersampling budget.'
          )}</p>
          {choice('glowQuantize', '歌词发光兼容模式', 'Glow compatibility', auto)}
          <p className="graphics-caption">
            {cn(
              '画布选项适用于支持它们的 Folia 样式。样式内单独指定的画质优先。',
              'Compatible Folia styles can override these canvas defaults.'
            )}
          </p>
        </>
      )
    },
    {
      title: cn('降低动态效果', 'Reduce motion'),
      keywords: '系统 跟随系统 减少动画 弹窗 封面 过渡 列表 交互 motion accessibility scroll cover',
      body: (
        <>
          {flag('followSystemMotion', '跟随系统减少动画', 'Follow system motion')}
          {flag('reduce', '减少动画', 'Reduce motion')}
          <MotionNote p={p} en={en} />
          {flag('reduceListMotion', '减少列表动画', 'Reduce list motion')}
          {flag('reduceOverlays', '减少页面与弹窗过渡', 'Reduce page and popup motion')}
          {flag('reduceCollections', '减少封面切换动画', 'Reduce cover motion')}
          {flag('reduceBackground', '停止动态背景', 'Freeze all backgrounds')}
          {flag('stillHome', '仅停用主页动态背景', 'Freeze home background')}
          {flag('reduceFeedback', '减少控件反馈动画', 'Reduce control motion')}
          {flag('reduceSettingsScroll', '设置页即时定位', 'Jump to settings instantly')}
        </>
      )
    },
    {
      title: cn('系统与后台', 'System & background'),
      keywords: 'GPU 显卡 集成 独立 背景节流 后台 限速 Windows GPU throttling',
      body: (
        <>
          {flag('backgroundThrottling', '允许后台节流', 'Allow background throttling')}
          {windows &&
            choice('gpuPreference', '渲染显卡', 'Graphics processor', [
              ['auto', cn('系统默认', 'System default')],
              ['low-power', cn('节能优先', 'Power saving')],
              ['high-performance', cn('高性能优先', 'High performance')]
            ])}
          {windows && <AdapterStatus en={en} request={s.startupGpu} override={s.startupGpuOverride} />}
          <Reveal>
            {windows && (s.gpuSaveFailed || (!s.startupGpuOverride && p.gpuPreference !== s.startupGpu)) && (
              <p className="graphics-caption" role="status">
                {s.gpuSaveFailed
                  ? cn(
                      '显卡偏好未写入启动配置，请检查本机资料目录。',
                      'Unable to save GPU selection. Check your profile folder.'
                    )
                  : cn(
                      '退出应用并重新打开后生效。系统显卡设置可能优先。',
                      'Quit and reopen to apply. System settings may take priority.'
                    )}
              </p>
            )}
          </Reveal>
        </>
      )
    }
  ]
}
function AdapterStatus({ en, request, override }: { en: boolean; request?: string; override?: boolean }) {
  const [adapter, setAdapter] = useState<string>()
  const [busy, setBusy] = useState(false)
  const tr = (zh: string, english: string) => en ? english : zh
  const name = request === 'high-performance' ? tr('高性能优先', 'High performance')
    : request === 'low-power' ? tr('节能优先', 'Power saving') : tr('系统默认', 'System default')
  return <div className="graphics-adapter">
    <div className="graphics-actions">
      <div>
        <strong>{tr('本次启动请求', 'Startup request')} · {name}</strong>
        <p>{override ? tr('命令行已覆盖保存的偏好。', 'A command-line option overrides your preference.')
          : tr('系统可能分配其他显卡。首次读取时画面可能短暂停顿。', 'Windows may select another adapter. The first check may briefly pause rendering.')}</p>
      </div>
      <button className="pill" disabled={busy} onClick={async () => {
        setBusy(true)
        const value = await window.light.send({ type:'graphicsAdapter' }).catch(() => '')
        setAdapter(value)
        setBusy(false)
      }}>{busy ? tr('正在读取', 'Reading') : tr('查看活动显卡', 'Check active GPU')}</button>
    </div>
    <Reveal>{adapter !== undefined && <p className="graphics-caption" role="status">
      {adapter ? tr('活动显卡', 'Active GPU') + ' · ' + adapter
        : tr('系统未报告活动显卡，可稍后重试。', 'No active adapter reported. Try again later.')}
    </p>}</Reveal>
  </div>
}

function MotionNote({ p, en }: { p: Prefs; en: boolean }) {
  const m = useMotion(p)
  return (
    <p className="graphics-caption" role="status">
      {m.forced
        ? en
          ? 'The system is reducing motion. Your choices below are saved.'
          : '系统正在减少动画。下方的个别偏好仍会保存。'
        : m.reduce
          ? en
            ? 'Reduce motion overrides individual switches.'
            : '已全局减少动画，下方偏好在关闭全局开关后生效。'
          : en
            ? 'Choose which parts of the interface move less.'
            : '可单独选择需要减少动画的区域。'}
    </p>
  )
}
