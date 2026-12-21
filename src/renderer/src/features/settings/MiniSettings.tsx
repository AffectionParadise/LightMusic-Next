import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Scan } from 'lucide-react'
import { miniEdges, miniLimits, miniWidths } from '../../../../core/mini'
import type { Theme } from '../../../../core/theme'
import type { Send } from '../../App'
import { Ambient } from '../../ui/Ambient'
import { currentLine } from '../../../../core/lyrics'
import {
  active,
  duration,
  miniDefaults,
  timestamp,
  trackByline,
  type Prefs,
  type State
} from '../../../../shared/model'
import { rubyText } from '../lyrics/RubyText'
import { Icon, PlaybackToggleIcon, Segments } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import { SettingExplanation } from './SettingExplanation'
import type { SettingSection } from './SettingsPanel'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './miniSettings.css'

type Controls = {
  s: State
  send: Send
  en: boolean
  time: number
  theme: Theme
  set: (patch: Partial<Prefs>) => void
  check: (key: keyof Prefs, label: string) => ReactNode
}

function MiniPreview({ s, en, time, theme }: Pick<Controls, 's' | 'en' | 'time' | 'theme'>) {
  const p = s.prefs
  const track = active(s)
  const id = track?.id
  const liked = useMemo(
    () => !!id && !!s.lists.find((list) => list.id === 'liked')?.ids.includes(id),
    [s.lists, id]
  )
  const line = track && p.miniLyric && s.lines[s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)]
  const remaining = track?.video ? p.videoRemaining : p.remaining
  const total = s.duration || track?.duration || 0
  const volume = track?.video && p.separateVideoVolume ? p.videoVolume : p.volume
  const area = useRef<HTMLDivElement>(null)
  const [space, measure] = useState(0)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([item]) => measure(item.contentRect.width))
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [])
  // Keep the same container breakpoints as the actual strip, even when scaled down.
  return (
    <div className="mini-preview">
      <div className="mini-preview-heading">
        <Scan size={14} aria-hidden />
        {en ? 'Preview' : '窗口预览'}
        <span>{p.miniWidth} × 88 px</span>
        {p.miniTop && (
          <span>
            <Icon name="miniPin" size={15} />
            {en ? 'Always on top' : '已置顶'}
          </span>
        )}
      </div>
      <div ref={area} className="mini-preview-fit" aria-hidden="true" inert>
        <div
          className="mini mini-sample"
          style={{ width: p.miniWidth, zoom: Math.min(1, (space || 240) / p.miniWidth) }}
        >
          <div className="mini-strip">
            <Ambient s={s} theme={theme} scene="mini" preview />
            <div className="mini-art">
              <img
                className="cover"
                alt=""
                src={track?.cover || fallback}
                onError={(e) => {
                  if (e.currentTarget.src !== fallback) e.currentTarget.src = fallback
                }}
              />
            </div>
            <div className="grow song">
              <strong>{track?.title || 'LightMusic'}</strong>
              {line && line.text ? (
                <span className="mini-lyric" style={{ fontSize: p.miniLyricSize }}>
                  {rubyText(line)}
                </span>
              ) : (
                <span>{track ? trackByline(track) : en ? 'Select a track' : '选择一首歌曲'}</span>
              )}
            </div>
            <span className={liked ? 'btn on heart-button' : 'btn heart-button'}>
              <Icon name={liked ? 'favorited' : 'favorite'} />
            </span>
            <div className="mini-transport">
              <span className="btn">
                <Icon name="previousSolid" />
              </span>
              <span className="btn play">
                <PlaybackToggleIcon playing={s.playing} />
              </span>
              <span className="btn">
                <Icon name="nextSolid" />
              </span>
            </div>
            <span className="btn">
              <Icon name={p.mute || !volume ? 'mute' : 'volume'} />
            </span>
            <span className="btn">
              <Icon name="queue" />
            </span>
            <span className="btn">
              <Icon name="miniTools" />
            </span>
            <span className="btn mini-expand">
              <Icon name="mainWindow" />
            </span>
            <div className="progress">
              <small>{timestamp(time)}</small>
              <div className="mini-sample-time">
                <div style={{ width: (total ? Math.max(0, Math.min(1, time / total)) * 100 : 0) + '%' }} />
              </div>
              <small>
                {remaining && total ? '−' + timestamp(Math.max(0, total - time)) : duration(total)}
              </small>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function DockPreview({ p, en }: { p: Prefs; en: boolean }) {
  const edge = p.miniEdge
  const free = edge === 'free'
  const pos = p.miniPosition / 10
  const x = free ? 50 : edge === 'left' ? 0 : edge === 'right' ? 100 : pos
  const y = free ? 50 : edge === 'top' ? 0 : edge === 'bottom' ? 100 : pos
  return (
    <div className="mini-docking">
      <div className="mini-screen" aria-hidden>
        <div
          style={{
            width: p.miniWidth / 12 + '%',
            left: x + '%',
            top: y + '%',
            transform: 'translate(-' + x + '%, -' + y + '%)'
          }}
        />
      </div>
      <div>
        <strong>
          {free ? (en ? 'Free placement' : '自由摆放') : en ? 'Docked to screen' : '沿屏幕边缘停靠'}
        </strong>
        <p>
          {free
            ? en
              ? 'Drag the player to an edge or choose one below. Auto-hide only applies when docked.'
              : '将迷你窗口拖到屏幕边缘，或在下方选择停靠位置。自动收起仅在停靠时生效。'
            : en
              ? 'Drag away from the edge to undock. The player stays open where two displays meet.'
              : '拖离边缘即可恢复自由摆放。为避免移入相邻屏幕，窗口在两屏交界处会保持展开。'}
        </p>
      </div>
    </div>
  )
}

export function miniSections({ s, en, set, send, check, time, theme }: Controls): SettingSection[] {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.prefs
  const docked = p.miniEdge !== 'free'
  const vertical = p.miniEdge === 'left' || p.miniEdge === 'right'
  const dockTitle = cn('停靠位置', 'Dock position')
  const slider = (key: keyof typeof miniLimits, label: string, unit = '', step = 1) => {
    const [min, max] = miniLimits[key]
    const factor = key === 'miniPosition' ? 10 : 1
    return (
      <SettingExplanation pref={key} title={label} en={en}>
        <Slider
          label={label}
          min={min / factor}
          max={max / factor}
          value={p[key] / factor}
          step={step / factor}
          neutral={key === 'miniPosition' ? 50 : undefined}
          unit={unit}
          change={(value) => set({ [key]: Math.round(value * factor) })}
        />
      </SettingExplanation>
    )
  }
  return [
    {
      title: cn('窗口与显示', 'Window & display'),
      keywords:
        '迷你窗宽度 迷你窗口 歌词字号 置顶 预览 任务栏 透明 兼容显示 硬件加速 Mini player width size lyrics font pin always on top preview GPU compatibility',
      body: (
        <>
          <MiniPreview s={s} time={time} en={en} theme={theme} />
          <div className="mini-presets" role="group" aria-label={cn('预设宽度', 'Width presets')}>
            {miniWidths.map((width) => (
              <button
                key={width}
                aria-pressed={width === p.miniWidth}
                onClick={() => set({ miniWidth: width })}
              >
                {width} <span>px</span>
              </button>
            ))}
          </div>
          {slider('miniWidth', cn('窗口宽度', 'Window width'), ' px')}
          {check('miniTop', cn('窗口置顶', 'Always on top'))}
          {s.windowing?.platform === 'win32' && check('miniCompatibility', cn('迷你窗口兼容显示', 'Mini window compatibility mode'))}
          {check('miniLyric', cn('显示当前歌词', 'Show current lyrics'))}
          {p.miniLyric && slider('miniLyricSize', cn('迷你歌词字号', 'Mini lyric size'), ' px')}
        </>
      )
    },
    {
      title: cn('停靠与收起', 'Docking'),
      keywords:
        '迷你窗贴边收起 停靠位置 上下左右 居中 水平位置 垂直位置 延迟 边缘保留宽度 dock auto-hide edge position delay visible strip collapse',
      body: (
        <>
          <DockPreview p={p} en={en} />
          <SettingExplanation pref="miniEdge" title={dockTitle} en={en}>
            <div className="segment-setting mini-anchor">
              <span>{dockTitle}</span>
              <Segments
                label={dockTitle}
                items={
                  en ? ['Free', 'Top', 'Bottom', 'Left', 'Right'] : ['自由', '顶部', '底部', '左侧', '右侧']
                }
                value={miniEdges.findIndex((edge) => edge === p.miniEdge)}
                change={(index) =>
                  set({ miniEdge: miniEdges[index], miniPosition: docked ? p.miniPosition : 500 })
                }
              />
            </div>
          </SettingExplanation>
          {docked &&
            slider(
              'miniPosition',
              vertical ? cn('垂直位置', 'Vertical position') : cn('水平位置', 'Horizontal position'),
              '%'
            )}
          {check('miniHide', cn('贴边后自动收起', 'Auto-hide when docked'))}
          {p.miniHide && (
            <>
              {slider('miniHideDelay', cn('收起延迟', 'Hide delay'), ' ms', 50)}
              {slider('miniPeekSize', cn('边缘保留宽度', 'Visible strip'), ' px')}
            </>
          )}
        </>
      )
    },
    {
      title: cn('操作与队列', 'Interaction & queue'),
      keywords: '滚轮调音 音量 步长 播放队列 行数 恢复默认 mini volume wheel queue rows reset defaults',
      body: (
        <>
          {slider('miniVolumeStep', cn('滚轮音量步长', 'Volume per scroll'), '%')}
          {slider('miniQueueRows', cn('队列最多显示行数', 'Maximum queue rows'))}
          <p className="pref-note">
            {cn(
              '在播放条上滚动可调节音量，步长设为 0 即可关闭。单击封面或双击歌曲信息可返回主窗口。',
              'Scroll over the bar to adjust volume. Set the step to 0 to disable it. Click the cover or double-click track details to return to the main window.'
            )}
          </p>
          <button
            className="pill mini-reset"
            disabled={Object.entries(miniDefaults).every(
              ([key, value]) => p[key as keyof typeof miniDefaults] === value
            )}
            onClick={() => set({ ...miniDefaults })}
          >
            <Icon name="miniReset" size={15} />
            {cn('恢复迷你模式默认设置', 'Reset mini player settings')}
          </button>
        </>
      )
    },
    {
      title: cn('音乐岛', 'Music Island'),
      keywords: '任务栏 灵动岛 音乐卡片 专注模式 副屏 歌词 网易云音乐 QQ 音乐 系统媒体会话 Windows SMTC music island taskbar card focus lyrics display',
      body: (
        <>
          <p className="pref-note">
            {cn(
              '拖动圆形封面移动，点歌词展开卡片或进入专注模式。Windows 上点卡片顶部的 LightMusic，可切换到其他播放器并设置歌词匹配。退出轻音后自动关闭。',
              'Drag the cover to move the island. Click lyrics for the card and focus mode. On Windows, click LightMusic at the top of the card to choose a player and configure lyric matching. The island closes on quit.'
            )}
          </p>
          <button className="pill" aria-pressed={!!s.island} onClick={() => send({ type: 'island' })}>
            <Icon name="musicIsland" />
            {s.island ? cn('关闭音乐岛', 'Close Music Island') : cn('打开音乐岛', 'Open Music Island')}
          </button>
        </>
      )
    }
  ]
}
