import { DisclosureLabel, Reveal } from '../../ui/Disclosure'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Scan } from 'lucide-react'
import { miniEdges, miniLimits, miniRadius, miniWidths } from '../../../../core/mini'
import type { Theme } from '../../../../core/theme'
import type { Send } from '../../App'
import { Ambient } from '../../ui/Ambient'
import { currentLine } from '../../../../core/lyrics'
import {
  active,
  duration,
  timestamp,
  trackByline,
  type Prefs,
  type State
} from '../../../../shared/model'
import { miniLayout, MiniLines } from '../mini/MiniLines'
import { Icon, PlaybackToggleIcon, Segments, SegmentSetting } from '../../ui/Controls'
import { Slider } from '../../ui/Inputs'
import { SettingExplanation, SettingRow } from './SettingExplanation'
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
  check: (key: keyof Prefs, label: string, disabled?: boolean) => ReactNode
}

function IslandSettings({ s, send, set, en }: Pick<Controls, 's' | 'send' | 'set' | 'en'>) {
  const cn = (zh: string, english: string) => (en ? english : zh)
  const p = s.islandPosition
  const change = (action: import('../../../../shared/island').IslandSetting) =>
    send({ type: 'islandPosition', action })
  const [confirm, ask] = useState(false)
  const remember = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (confirm) cancel.current?.focus()
  }, [confirm])
  const finish = (clear = false) => {
    ask(false)
    if (clear) change('forget')
    remember.current?.focus()
  }
  return (
    <>
      <SettingRow title={cn('记住位置', 'Remember position')} pref="islandRemember" en={en}>
        <input
          type="checkbox"
          ref={remember}
          checked={p?.remember !== false}
          onChange={(e) => (e.target.checked ? change('remember') : ask(true))}
        />
      </SettingRow>
      {confirm && (
        <div
          className="row wrap"
          role="group"
          aria-labelledby="island-forget"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault()
              e.stopPropagation()
              finish()
            }
          }}
        >
          <p id="island-forget" className="pref-note">
            {cn(
              '关闭后会清除已保存的位置，本次窗口保持原位。',
              'Clear saved positions? Open windows will stay in place until closed.'
            )}
          </p>
          <button className="pill" onClick={() => finish(true)}>
            {cn('关闭并清除', 'Turn off and clear')}
          </button>
          <button className="pill" ref={cancel} onClick={() => finish()}>
            {cn('取消', 'Cancel')}
          </button>
        </div>
      )}
      <SettingRow title={cn('锁定位置', 'Lock position')} pref="islandLock" en={en}>
        <input
          type="checkbox"
          disabled={!p?.remember && !s.island}
          checked={!!p?.locked}
          onChange={(e) => change(e.target.checked ? 'lock' : 'unlock')}
        />
      </SettingRow>
      <SettingRow title={cn('任务栏仅显示歌词', 'Lyrics only in taskbar')} pref="islandLyricOnly" en={en}>
        <input
          type="checkbox"
          checked={s.prefs.islandLyricOnly}
          onChange={(e) => set({ islandLyricOnly: e.target.checked })}
        />
      </SettingRow>
      <p className="pref-note">
        {cn(
          '仅在音乐岛贴靠任务栏时生效。开启后可设置歌词对齐、字号和背景显示，保留歌词点击展开和拖动操作，展开后的音乐卡片不受影响。',
          'Applies only when Music Island is docked to the taskbar. You can set lyric alignment, size and background visibility. The lyric strip can still expand and be dragged, and the expanded card is unchanged.'
        )}
      </p>
      <Reveal className="island-lyric-options">
        {s.prefs.islandLyricOnly && (
          <>
            <SettingExplanation
              pref="islandLyricAlign"
              title={cn('歌词文字对齐', 'Lyric text alignment')}
              en={en}
            >
              <SegmentSetting
                title={cn('歌词文字对齐', 'Lyric text alignment')}
                value={s.prefs.islandLyricAlign}
                options={[
                  ['left', cn('左对齐', 'Left')],
                  ['center', cn('居中', 'Center')],
                  ['right', cn('右对齐', 'Right')]
                ]}
                change={(value) => set({ islandLyricAlign: value as Prefs['islandLyricAlign'] })}
              />
            </SettingExplanation>
            <SettingRow
              title={cn('显示歌词背景', 'Show lyric background')}
              pref="islandLyricBackground"
              en={en}
            >
              <input
                type="checkbox"
                checked={s.prefs.islandLyricBackground !== false}
                onChange={(e) => set({ islandLyricBackground: e.target.checked })}
              />
            </SettingRow>
            <SettingExplanation
              pref="islandLyricSize"
              title={cn('歌词文字字号', 'Lyric text size')}
              en={en}
            >
              <Slider
                label={cn('歌词文字字号', 'Lyric text size')}
                min={miniLimits.islandLyricSize[0]}
                max={miniLimits.islandLyricSize[1]}
                value={s.prefs.islandLyricSize}
                step={1}
                unit=" px"
                change={(value) => set({ islandLyricSize: Math.round(value) })}
              />
            </SettingExplanation>
          </>
        )}
      </Reveal>
      <div className="row wrap">
        <button className="pill" onClick={() => change('find')}>
          <Icon name="findIsland" />
          {cn('找回音乐岛', 'Move to this display')}
        </button>
        <button className="pill" onClick={() => change('reset')}>
          {cn('重置位置', 'Reset position')}
        </button>
        {p?.undo && (
          <button className="pill" onClick={() => change('undo')}>
            {cn('撤销定位', 'Undo positioning')}
          </button>
        )}
        {p?.back && (
          <button className="pill" onClick={() => change('return')}>
            {cn('返回原屏', 'Return to display')}
          </button>
        )}
        {p?.found && (
          <>
            <button className="pill" onClick={() => change('keep')}>
              {cn('保留此位置', 'Keep position')}
            </button>
            <button className="pill" onClick={() => change('revert')}>
              {cn('还原', 'Restore')}
            </button>
          </>
        )}
        {p?.failed && (
          <button className="pill" onClick={() => change('retry')}>
            {cn('位置保存失败，重试', 'Position not saved. Retry')}
          </button>
        )}
      </div>
    </>
  )
}

function IslandStripPreview({ s, en, time }: Pick<Controls, 's' | 'en' | 'time'>) {
  const p = s.prefs
  const track = active(s)
  const index = track && s.lines.length ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)) : -1
  const lyric = index >= 0 ? s.lines[index]?.text.trim() : ''
  const cn = (zh: string, english: string) => (en ? english : zh)
  const displayLyric = lyric || (p.islandLyricOnly ? '' : cn('暂无同步歌词', 'No synced lyrics'))
  return (
    <div className="island-setting-preview" aria-hidden="true">
      <div className="island-setting-preview-heading">
        <Scan size={14} />
        {cn('任务栏音乐岛预览', 'Taskbar Music Island preview')}
        <span>348 × 40 px</span>
      </div>
      <div
        className={
          'island-setting-strip' +
          (p.islandLyricOnly ? ' only' : '') +
          (p.islandLyricOnly && p.islandLyricBackground === false ? ' no-background' : '')
        }
        data-align={p.islandLyricOnly ? p.islandLyricAlign : undefined}
        data-lyric-size={p.islandLyricOnly ? p.islandLyricSize : undefined}
      >
        <div className="island-setting-art">
          <img src={track?.cover || fallback} alt="" />
        </div>
        <span
          className="island-setting-lyric"
          dir="auto"
          style={{ fontSize: p.islandLyricOnly ? p.islandLyricSize : undefined }}
        >
          {displayLyric}
        </span>
        <div className="island-setting-controls">
          <Icon name="previousSolid" />
          <PlaybackToggleIcon playing={s.playing} />
          <Icon name="nextSolid" />
        </div>
      </div>
    </div>
  )
}

function MiniPreview({ s, en, time, theme }: Pick<Controls, 's' | 'en' | 'time' | 'theme'>) {
  const p = s.prefs
  const track = active(s)
  const id = track?.id
  const liked = useMemo(
    () => !!id && !!s.lists.find((list) => list.id === 'liked')?.ids.includes(id),
    [s.lists, id]
  )
  const index = track && p.miniLyric ? (s.lines[0]?.time < 0 ? 0 : currentLine(s.lines, time + p.offset)) : -1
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
          style={{ width: p.miniWidth, borderRadius: miniRadius, zoom: Math.min(1, (space || 240) / p.miniWidth) }}
        >
          <div className={'mini-strip' + miniLayout(s)}>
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
              <MiniLines s={s} index={index}>{track ? trackByline(track) : en ? 'Select a track' : '选择一首歌曲'}</MiniLines>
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
          <DisclosureLabel
            expanded={!free}
            more={en ? 'Free placement' : '自由摆放'}
            less={en ? 'Docked to screen' : '沿屏幕边缘停靠'}
          />
        </strong>
        <p>
          <DisclosureLabel
            expanded={!free}
            more={en
              ? 'Drag the player to an edge or choose one below. Auto-hide only applies when docked.'
              : '将迷你窗口拖到屏幕边缘，或在下方选择停靠位置。自动收起仅在停靠时生效。'}
            less={en
              ? 'Drag away from the edge to undock. The player stays open where two displays meet.'
              : '拖离边缘即可恢复自由摆放。为避免移入相邻屏幕，窗口在两屏交界处会保持展开。'}
          />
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
  function source(key: 'miniCurrentRow' | 'miniCurrentExtra' | 'miniNextRow' | 'miniNextExtra', title: string) {
    const choices = [['text', cn('原文', 'Original')], ['sub', cn('翻译', 'Translation')], ['roman', cn('音译', 'Romaji')]]
    if (key.endsWith('Extra')) choices.unshift(['off', cn('关闭', 'Off')], ['auto', cn('自动', 'Auto')])
    return (
      <SettingExplanation pref={key} title={title} en={en}>
        <SegmentSetting title={title} value={p[key]} options={choices} change={value => set({ [key]: value })} />
      </SettingExplanation>
    )
  }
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
          {check('miniClickThrough', cn('锁定并穿透鼠标', 'Lock and click through'), !s.windowing?.tray && !p.miniClickThrough)}
          {s.windowing?.platform !== 'darwin' && check('miniSkipTaskbar', cn('隐藏迷你窗口任务栏图标', 'Hide mini taskbar icon'), !s.windowing?.tray && !p.miniSkipTaskbar)}
          <Reveal>
            {!s.windowing?.tray ? <p>{cn('托盘不可用，保留窗口入口和鼠标操作。', 'No tray available. The window stays accessible and clickable.')}</p>
              : p.miniClickThrough && <p>{cn('从托盘选择「解锁小窗」，或在命令面板中搜索「解锁迷你窗口」。', 'Choose Unlock mini in the tray or Unlock mini player in the command palette.')}</p>}
          </Reveal>
          {s.windowing?.platform === 'win32' && check('miniCompatibility', cn('迷你窗口兼容显示', 'Mini window compatibility mode'))}
          {check('miniLyric', cn('显示当前歌词', 'Show current lyrics'))}
          <Reveal>{p.miniLyric && <>
            {slider('miniLyricSize', cn('迷你歌词字号', 'Mini lyric size'), ' px')}
            {source('miniCurrentRow', cn('当前句', 'Current line'))}
            {source('miniCurrentExtra', cn('当前句副行', 'Current secondary'))}
            {check('miniNext', cn('闲置时显示下一句', 'Show upcoming line when idle'))}
            <Reveal>{p.miniNext && <>
              {source('miniNextRow', cn('下一句', 'Upcoming line'))}
              {source('miniNextExtra', cn('下一句副行', 'Upcoming secondary'))}
            </>}</Reveal>
            {check('miniTextShade', cn('闲置文字底衬', 'Idle text backing'))}
          </>}</Reveal>
          {check('miniExpandCover', cn('闲置时放大封面', 'Enlarge cover when idle'))}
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
          <Reveal>
            {docked &&
              slider(
                'miniPosition',
                vertical ? cn('垂直位置', 'Vertical position') : cn('水平位置', 'Horizontal position'),
                '%'
              )}
          </Reveal>
          {check('miniHide', cn('贴边后自动收起', 'Auto-hide when docked'))}
          <Reveal>
            {p.miniHide && (
              <>
                {slider('miniHideDelay', cn('收起延迟', 'Hide delay'), ' ms', 50)}
                {slider('miniPeekSize', cn('边缘保留宽度', 'Visible strip'), ' px')}
              </>
            )}
          </Reveal>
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
        </>
      )
    },
    {
      title: cn('音乐岛', 'Music Island'),
      keywords: '找回 窗口不见了 重置位置 锁定位置 记住位置 remember lock reset position 任务栏 灵动岛 音乐卡片 专注模式 副屏 歌词 网易云音乐 QQ 音乐 系统媒体会话 Windows SMTC music island taskbar card focus lyrics display',
      body: (
        <>
          <p className="pref-note">
            {cn(
              '拖动封面或歌词移动，点歌词展开，拖动卡片顶部可独立放置。右键或按 Shift+F10 定位。Windows 上点卡片顶部的 LightMusic，可切换到其他播放器并设置歌词匹配。退出轻音后自动关闭。',
              'Drag the cover or lyrics to move. Click lyrics to expand. Drag the card header to place it separately. Right-click or press Shift+F10 for positions. On Windows, click LightMusic at the top of the card to choose a player and configure lyric matching. The island closes on quit.'
            )}
          </p>
          <IslandStripPreview s={s} en={en} time={time} />
          <IslandSettings s={s} send={send} set={set} en={en} />
          <button className="pill" aria-pressed={!!s.island} onClick={() => send({ type: 'island' })}>
            <Icon name="musicIsland" />
            {s.island ? cn('关闭音乐岛', 'Close Music Island') : cn('打开音乐岛', 'Open Music Island')}
          </button>
        </>
      )
    }
  ]
}
