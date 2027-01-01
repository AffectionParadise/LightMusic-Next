import type { Shared } from '../../lib/appContract'
import { verticalWheel } from '../../lib/wheel'
import { type CSSProperties, type ReactNode, useState, useRef, useEffect } from 'react'
import type { Theme } from '../../../../core/theme'
import {
  type MiniPanel,
  miniEdges,
  miniWidths,
  type MiniLayout,
  miniCornerRadius,
  miniPanels
} from '../../../../core/mini'
import { active } from '../../../../shared/model'
import { quickPlaybackRates } from '../../../../shared/playbackTools'
import { type SettingKey, helpTip, settingHelp } from '../settings/settingHelp'
import { speedControl } from '../settings/ToneControls'
import { MiniQueue } from './MiniQueue'
import { Segments, Icon } from '../../ui/Controls'
import { windowPresets } from '../../../../core/layout'
import { miniActions } from '../../../../shared/miniActions'
import { CommentCount } from '../comments/CommentMenuItem'
import { ChevronRight, Power } from 'lucide-react'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { api } from '../../audio/audio'
import { compositionKey } from '../../../../shared/keys'
import { Hints, iconHint } from '../../ui/Tooltip'
import { miniLayout } from './MiniLines'
import { Ambient } from '../../ui/Ambient'
import { VolumeValue } from '../../ui/ExactValue'
import { rangeStyle } from '../../ui/Inputs'
import { TimerBadge } from '../player/SleepTimer'
import { Layer } from '../../ui/Popups'

type Props = Shared & {
  style: CSSProperties
  theme: Theme
  info: ReactNode
  cover: ReactNode
  skip: ReactNode
  progress: ReactNode
  like: ReactNode
}

function MiniSettings({ panel, ...props }: Shared & { panel: MiniPanel }) {
  const { s, set, send, en } = props,
    p = s.prefs,
    t = active(s)
  const cn = (zh: string, english: string) => (en ? english : zh)
  function flag(key: SettingKey, label: string, checked: boolean, click: () => void, icon: ReactNode) {
    return (
      <button
        {...helpTip(key, en)}
        className="mini-flag"
        role="switch"
        aria-checked={checked}
        onClick={click}
      >
        {icon}
        {label}
        <i className="mini-toggle" aria-hidden />
      </button>
    )
  }
  if (panel === 'queue') return <MiniQueue {...props} />
  if (panel === 'playback') {
    const modes = en
      ? ['Stop after track', 'Repeat one', 'Sequential', 'Repeat all', 'Shuffle']
      : ['播完暂停', '单曲循环', '顺序播放', '列表循环', '随机播放']
    const speed = speedControl(props)
    const speedName = speed.override ? cn('本曲速度', 'Track speed')
      : t?.video ? cn('视频速度', 'Video speed') : cn('播放速度', 'Playback speed')
    const orderIcons = ['endAfterTrack', 'repeatOne', 'sequence', 'repeat', 'shuffle'] as const
    return (
      <div className="mini-options">
        <div className="mini-label" {...helpTip('mode', en)}>
          {cn('播放模式', 'Playback order')}
          <strong>{modes[p.mode - 100]}</strong>
        </div>
        <Segments
          className="mini-segments"
          label={cn('播放模式', 'Playback order')}
          items={modes}
          iconOnly
          icons={orderIcons.map((name) => <Icon name={name} />)}
          value={p.mode - 100}
          change={(i) => set({ mode: 100 + i })}
        />
        <div className="mini-label" {...helpTip(speed.help, en)}>
          {speedName}
          <strong>{speed.value}×</strong>
        </div>
        <Segments
          className="mini-segments"
          label={speedName}
          title={settingHelp(speed.help, en)}
          items={quickPlaybackRates.map((value) => value + '×')}
          value={quickPlaybackRates.indexOf(speed.value)}
          change={(i) => speed.change(quickPlaybackRates[i])}
        />
        {flag('mute', cn('静音', 'Mute'), p.mute, () => set({ mute: !p.mute }), <Icon name={p.mute ? 'unmute' : 'mute'} />)}
      </div>
    )
  }
  if (panel === 'window') {
    const edges = en ? ['Free', 'Top', 'Bottom', 'Left', 'Right'] : ['自由', '顶部', '底部', '左侧', '右侧']
    return (
      <div className="mini-options">
        <div className="mini-label">{cn('停靠位置', 'Dock position')}</div>
        <Segments
          className="mini-segments"
          label={cn('停靠位置', 'Dock position')}
          title={settingHelp('miniEdge', en)}
          items={edges}
          value={miniEdges.findIndex((edge) => edge === p.miniEdge)}
          change={(i) => set({ miniEdge: miniEdges[i], miniPosition: p.miniEdge === 'free' ? 500 : p.miniPosition })}
        />
        <div className="mini-label">
          {cn('窗口宽度', 'Window width')}
          <strong>{p.miniWidth} px</strong>
        </div>
        <Segments
          className="mini-segments"
          label={cn('窗口宽度', 'Window width')}
          title={settingHelp('miniWidth', en)}
          items={miniWidths.map(String)}
          value={miniWidths.indexOf(p.miniWidth)}
          change={(i) => set({ miniWidth: miniWidths[i] })}
        />
        <label className="mini-main-size" {...helpTip('windowSize', en)} onKeyDown={event=>{
          if((event.target as Element).closest('select:open, option'))event.stopPropagation()
        }}>
          <span>{cn('主窗口尺寸','Main window size')}</span>
          <select value={p.windowSize} onChange={event=>set({windowSize:event.target.value})}>
            <option value="default">{cn('默认','Default')}</option>
            {windowPresets.map(size=><option key={size} value={size}>
              {size==='auto'?cn('适应屏幕','Fit display'):size+' × '+Number(size)*5/8}
            </option>)}
          </select>
        </label>
        {flag(
          'miniTop',
          cn('窗口置顶', 'Always on top'),
          p.miniTop,
          () => set({ miniTop: !p.miniTop }),
          <Icon name={p.miniTop ? 'miniUnpin' : 'miniPin'} />
        )}
        {flag(
          'miniHide',
          cn('贴边自动收起', 'Auto-hide at edge'),
          p.miniHide,
          () => set({ miniHide: !p.miniHide }),
          <Icon name="edgeHide" />
        )}
      </div>
    )
  }
  const enabled = miniActions(t, p.style)
  const liked = s.lists.find((l) => l.id === 'liked')?.ids.includes(t?.id)
  function action(name: keyof typeof enabled, label: string, icon: ReactNode) {
    return (
      <button
        className={name === 'style' || name === 'style:current' ? 'mini-style-link' : undefined}
        aria-label={name === 'style:current' ? cn('普通歌词参数', 'Normal lyric controls') : undefined}
        disabled={!enabled[name]}
        onClick={() => {
          send({ type: 'miniAction', action: name })
          send({ type: 'miniMenu', panel: null })
        }}
      >
        {icon}
        {label}
        {name === 'comments' && enabled.comments && t && <CommentCount target={t} />}
        {name === 'style' && <ChevronRight />}
      </button>
    )
  }
  if (panel === 'lyrics')
    return (
      <div className="mini-options">
        <div className="mini-label">{cn('歌词选项', 'Lyric options')}</div>
        {flag(
          'miniLyric',
          cn('显示歌词', 'Show lyrics'),
          p.miniLyric,
          () => set({ miniLyric: !p.miniLyric }),
          <Icon name="lyricsView" />
        )}
        {flag(
          'desktop',
          cn('桌面歌词', 'Desktop lyrics'),
          s.desktop,
          () => send({ type: 'desktop' }),
          <Icon name="desktop" />
        )}
        {flag(
          'wordByWord',
          cn('逐字高亮', 'Word highlighting'),
          p.wordByWord,
          () => set({ wordByWord: !p.wordByWord }),
          <Icon name="wordHighlight" />
        )}
        <div className="mini-lyric-tools">
          {action('style', cn('歌词样式', 'Lyric styles'), <Icon name="style" />)}
          {enabled['style:current'] && action('style:current', cn('普通歌词参数', 'Controls'), <Icon name="styleControls" />)}
        </div>
        <button className="mini-style-link" onClick={()=>send({type:'miniAction',action:'movie'})}>
          <Icon name="alphaVideo" />
          {cn('导出透明歌词视频','Export lyric video')}
          <ChevronRight />
        </button>
      </div>
    )
  return (
    <div className="mini-actions">
      <button
        className={liked ? 'on' : ''}
        aria-pressed={!!liked}
        disabled={!t}
        onClick={() => send({ type: 'like', ids: [t.id] })}
      >
        <Icon name={liked ? 'favorited' : 'favorite'} />
        {liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Favorite')}
      </button>
      {action('info', t?.video ? cn('视频信息', 'Video details') : cn('歌曲信息', 'Track details'), <Icon name={t?.video ? 'videoInfo' : 'songInfo'} />)}
      {action('mv', cn('查找 MV', 'Find videos'), <Icon name="videoSearch" />)}
      {action('comments', cn('评论', 'Comments'), <Icon name="comment" />)}
      {p.showSheetButton && enabled.sheets && action('sheets', cn('曲谱', 'Sheet music'), <Icon name="sheetMusic" />)}
      {action(
        'download',
        cn('下载', 'Download'),
        <Icon name={t?.video ? 'downloadVideo' : 'download'} />
      )}
      <button onClick={() => send({ type: 'main' })}>
        <Icon name="mainWindow" />
        {cn('展开主窗口', 'Main window')}
      </button>
      <button onClick={() => send({ type: 'musicAccounts' })}>
        <Icon name="users" />
        {cn('音源账号', 'Music accounts')}
      </button>
      <button className="mini-quit" onClick={() => send({ type: 'miniAction', action: 'quit' })}>
        <Power />
        {cn('退出 LightMusic', 'Quit LightMusic')}
      </button>
    </div>
  )
}

export function MiniPlayer({ style, theme, info, cover, like, skip, progress, ...props }: Props) {
  const { s, en, set, send } = props,
    p = s.prefs,
    t = active(s)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const motion = useMotion(p)
  const volumeKey = t?.video && p.separateVideoVolume ? 'videoVolume' : 'volume'
  const [volume, showVolume] = useState(false)
  const [{ panel, above, panelHeight, nativeCorners }, layout] = useState<MiniLayout>({
    panel: null,
    above: false,
    panelHeight: 0,
    nativeCorners: false
  })
  const change = (next: MiniPanel | null) => send({ type: 'miniMenu', panel: next })
  const tabs = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  usePaneMotion(page, panel ?? '', motion.overlays || !panel)
  const launcher = useRef<HTMLButtonElement | null>(null)
  const titles = en
    ? ['Queue', 'Play', 'Window', 'Lyrics', 'More']
    : ['队列', '播放', '窗口', '歌词', '更多']
  useEffect(() => api.onMiniLayout(layout), [])
  useEffect(() => {
    const resetVolume = () => {
      if (document.hidden) showVolume(false)
    }
    document.addEventListener('visibilitychange', resetVolume)
    return () => document.removeEventListener('visibilitychange', resetVolume)
  }, [])
  useEffect(() => {
    if (panel && document.activeElement?.matches('.mini-launcher,.mini-tabs button'))
      tabs.current?.querySelector<HTMLButtonElement>('[aria-selected=true]')?.focus({ preventScroll: true })
  }, [panel])
  useEffect(() => {
    const dismiss = (e: KeyboardEvent) => {
      if (compositionKey(e)) return
      const field = panel === 'queue' && page.current?.querySelector<HTMLInputElement>('.mini-queue-find input')
      if (field && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        e.stopPropagation()
        field.focus()
        field.select()
        return
      }
      if (e.key !== 'Escape' || (!panel && !volume)) return
      if (document.querySelector('select:open')) return
      if (field && field.value && e.target instanceof Element && e.target.closest('.mini-queue-pane')) return
      if (e.target instanceof Element && e.target.closest('.exact-editor')) return
      e.preventDefault()
      e.stopPropagation()
      if (panel) {
        change(null)
        launcher.current?.focus({ preventScroll: true })
      } else showVolume(false)
    }
    window.addEventListener('keydown', dismiss, true)
    return () => window.removeEventListener('keydown', dismiss, true)
  }, [panel, volume])
  const expand = () => send({ type: 'main' })
  const volTitle = cn('音量', 'Volume')
  function trigger(menu: MiniPanel, label: string, icon: ReactNode) {
    const open = menu === 'tools' ? !!panel && panel !== 'queue' : panel === menu
    return (
      <button
        className="btn mini-launcher"
        data-tip={label}
        aria-label={label}
        aria-expanded={open}
        onClick={(e) => {
          launcher.current = e.currentTarget
          change(open ? null : menu)
        }}
      >
        {icon}
      </button>
    )
  }
  return (
    <div
      style={{ ...style, borderRadius: nativeCorners ? 0 : miniCornerRadius(p.corners) }}
      className={
        'mini corners-' + p.corners +
        (motion.reduce ? ' reduce' : '') +
        (motion.feedback ? ' still-feedback' : '') +
        (motion.overlays ? ' still-overlays' : '') +
        (theme.mode === 'LIGHT' ? ' light' : '') +
        (above ? ' above' : '')
      }
      onContextMenu={(e) => {
        e.preventDefault()
        change('tools')
      }}
    >
      <Hints delay={p.tooltipDelay} />
      <div
        className={'mini-strip' + (!panel && !volume ? miniLayout(s) : '')}
        onWheel={(e) => {
          if (verticalWheel(e) && p.miniVolumeStep && !e.currentTarget.querySelector('.exact-editor input:focus'))
            send({ type: 'volumeStep', direction: e.deltaY < 0 ? 1 : -1, miniWheel: true })
        }}
      >
        <Ambient s={s} theme={theme} scene="mini" />
        <button
          className="mini-art"
          aria-label={cn('展开主窗口', 'Open main window')}
          data-tip={cn('展开主窗口', 'Open main window')}
          onClick={expand}
        >
          {cover}
        </button>
        <div
          className="grow"
          onDoubleClick={(e) => {
            if (!volume && !(e.target as Element).closest('button')) expand()
          }}
        >
          {volume ? (
            <div className="mini-volume">
              <strong>
                {p.mute ? cn('静音', 'Muted') : volTitle}
                <output><VolumeValue en={en} value={p[volumeKey]} change={v=>set({[volumeKey]:v,mute:false})}/></output>
              </strong>
              <input
                aria-label={cn('迷你播放器音量', 'Mini volume')}
                aria-description={settingHelp(volumeKey, en)}
                data-tip={settingHelp(volumeKey, en)}
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={p[volumeKey]}
                style={rangeStyle(p[volumeKey])}
                onChange={(e) => set({ [volumeKey]: +e.target.value, mute: false })}
              />
            </div>
          ) : (
            info
          )}
        </div>
        {like}
        {s.tools && (s.tools.sleepId || s.tools.sleepResult) &&
          <TimerBadge plan={s.tools} en={en} open={() => send({ type: 'miniAction', action: 'sleepTimer' })} />}
        <div className="mini-transport">{skip}</div>
        <button
          data-tip={volTitle}
          className="btn"
          aria-label={volTitle}
          aria-pressed={volume}
          onClick={() => showVolume(!volume)}
        >
          <Icon name={p.mute || !p[volumeKey] ? 'mute' : 'volume'} />
        </button>
        {trigger('queue', cn('播放队列', 'Queue'), <Icon name="queue" />)}
        {trigger('tools', cn('更多操作', 'More actions'), <Icon name="miniTools" />)}
        <button {...iconHint(cn('展开', 'Expand'))} className="btn mini-expand" onClick={expand}>
          <Icon name="mainWindow" />
        </button>
        {progress}
      </div>
      <Layer fadeOnly>
        {panel && (
          <div className="mini-drawer" style={{ height: panelHeight }}>
            <div className="mini-tabs" ref={tabs}>
              <Segments
                role="tablist"
                label={cn('迷你播放器', 'Mini player')}
                items={titles.map((title, i) =>
                  i ? title : title + ' ' + (s.queue.length > 999 ? '999+' : s.queue.length)
                )}
                keys={[...miniPanels]}
                value={miniPanels.indexOf(panel)}
                change={(i) => change(miniPanels[i])}
              />
              <button className="btn" {...iconHint(cn('收起', 'Collapse'))} onClick={() => change(null)}>
                <Icon name="collapseMini" />
              </button>
            </div>
            <div
              key={panel}
              ref={page}
              className="mini-page"
              role="tabpanel"
              aria-label={titles[miniPanels.indexOf(panel)]}
            >
              <MiniSettings {...props} panel={panel} />
            </div>
          </div>
        )}
      </Layer>
    </div>
  )
}
