import { Hints, iconHint } from '../../ui/Tooltip'
import { useMotion } from '../../lib/useMotion'
import { Library as ActionLibrary, ListStart, Undo2 } from 'lucide-react'
import { VolumeValue } from '../../ui/ExactValue'
import { type SettingKey, settingHelp } from '../settings/settingHelp'
import { QualityBadge } from '../tracks/TrackBadges'
import { Layer } from '../../ui/Popups'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  AudioLines,
  ChevronRight,
  Music2,
  Power
} from 'lucide-react'
import { miniEdges, miniPanels, miniWheelVolume, miniWidths, type MiniLayout, type MiniPanel } from '../../../../core/mini'
import { type Theme } from '../../../../core/theme'
import { active, duration } from '../../../../shared/model'
import { miniActions } from '../../../../shared/miniActions'
import { CommentCount } from '../comments/CommentMenuItem'
import type { Shared } from '../../App'
import { Icon } from '../../ui/Controls'
import { api } from '../../audio/audio'
import { Ambient } from '../../ui/Ambient'
import { rangeStyle } from '../../ui/Inputs'
import fallback from '../../../../../resources/icon/brand/cover.svg'

type Props = Shared & {
  style: CSSProperties
  theme: Theme
  info: ReactNode
  cover: ReactNode
  skip: ReactNode
  progress: ReactNode
  like: ReactNode
}

function MiniQueue({ s, send, en }: Shared) {
  const list = useRef<HTMLDivElement>(null)
  const [top, scroll] = useState(0)
  const [target, focusRow] = useState<number | null>(null)
  const byKey = new Map(s.queue.map(e=>[e.key,e]))
  const keys = new Set([s.current,...(s.queueView?.upcoming??[]),...byKey.keys()])
  const queue = Array.from(keys,k=>byKey.get(k)!).filter(Boolean)
  const index = queue.findIndex((entry) => entry.key === s.current)
  const first = Math.max(0, Math.floor(top / 44) - 4)
  useLayoutEffect(() => {
    if (!list.current) return
    list.current.scrollTop = Math.max(0, (index - Math.floor(s.prefs.miniQueueRows / 2)) * 44)
    scroll(list.current.scrollTop)
  }, [index, s.prefs.miniQueueRows])
  useLayoutEffect(() => {
    if (target === null || !list.current) return
    const button = list.current.querySelector<HTMLButtonElement>('[data-row="' + target + '"]')
    if (!button) return
    button.focus({ preventScroll: true })
    button.scrollIntoView({ block: 'nearest' })
    focusRow(null)
  }, [target, first])
  if (!s.queue.length)
    return (
      <div className="mini-empty">
        <Music2 />
        {en ? 'Queue is empty' : '队列还是空的'}
        <button onClick={() => send({ type: 'main' })}><ActionLibrary size={15} aria-hidden="true" className="action-symbol" />{en ? 'Browse music' : '去主窗口选歌'}</button>
      </div>
    )
  return (
    <div
      className="mini-list"
      ref={list}
      onScroll={(e) => scroll(e.currentTarget.scrollTop)}
      onKeyDown={(e) => {
        const current = Number((e.target as HTMLElement).closest('button')?.dataset.row)
        if (!Number.isInteger(current)) return
        const next = (
          { ArrowUp: current - 1, ArrowDown: current + 1, Home: 0, End: queue.length - 1 } as Record<
            string,
            number
          >
        )[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.stopPropagation()
        const row = Math.max(0, Math.min(queue.length - 1, next))
        if (row < first || row >= first + 16) {
          e.currentTarget.scrollTop = row * 44
          scroll(e.currentTarget.scrollTop)
        }
        focusRow(row)
      }}
    >
      <div style={{ height: queue.length * 44, paddingTop: first * 44 }}>
        {queue.slice(first, first + 16).map((entry, i) => {
          const track = s.tracks[entry.id],
            current = entry.key === s.current
          const pinned = s.queueView?.pins.includes(entry.key)
          return (
            <div className="mini-queue-row" key={entry.key}>
            <button
              data-row={first + i}
              data-entry={entry.key}
              aria-current={current ? 'true' : undefined}
              onClick={() => {
                send({ type: 'select', id: entry.key })
                send({ type: 'miniMenu', panel: null })
              }}
            >
              <small>{current ? <AudioLines size={15} /> : first + i + 1}</small>
              <img
                src={track?.cover || fallback}
                alt=""
                onError={(e) => {
                  e.currentTarget.src = fallback
                }}
              />
              <span>
                <strong>{track?.title}</strong>
                <small>{entry.key===s.queueView?.next ? (en?'Next · ':'下一首 · ') : ''}{track?.artist}</small>
              </span>
              {track && (
                <QualityBadge track={track} quality={current ? s.actualQuality : undefined} en={en} />
              )}
              <time>{duration(track?.duration || 0)}</time>
            </button>
            {!current&&<button className="mini-pin" aria-pressed={pinned}
              {...iconHint(pinned?(en?'Release priority':'取消优先'):(en?'Play next':'下一首播放'))}
              onClick={()=>send({type:'queueEdit',action:pinned?'release':'next',keys:[entry.key],version:s.queueView?.version})}>
              {pinned?<Undo2 size={15}/>:<ListStart size={15}/>}
            </button>}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MiniSettings({ panel, ...props }: Shared & { panel: MiniPanel }) {
  const { s, set, send, en } = props,
    p = s.prefs,
    t = active(s)
  const cn = (zh: string, english: string) => (en ? english : zh)
  function flag(key: SettingKey, label: string, checked: boolean, click: () => void, icon: ReactNode) {
    return (
      <button
        data-tip={settingHelp(key, en)}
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
    const speed = t?.video ? 'videoSpeed' : 'speed'
    return (
      <div className="mini-options">
        <div className="mini-label">
          {cn('播放模式', 'Playback order')}
          <strong>{modes[p.mode - 100]}</strong>
        </div>
        <div className="mini-segments">
          {(['endAfterTrack', 'repeatOne', 'sequence', 'repeat', 'shuffle'] as const).map((name, i) => (
            <button
              data-tip={modes[i]}
              aria-label={modes[i]}
              key={name}
              aria-pressed={p.mode === 100 + i}
              onClick={() => set({ mode: 100 + i })}
            >
              <Icon name={name} />
            </button>
          ))}
        </div>
        <div className="mini-label">
          {t?.video ? cn('视频速度', 'Video speed') : cn('播放速度', 'Playback speed')}
          <strong>{p[speed]}×</strong>
        </div>
        <div className="mini-segments">
          {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((value) => (
            <button
              key={value}
              data-tip={settingHelp(speed, en)}
              aria-pressed={p[speed] === value}
              onClick={() => set({ [speed]: value })}
            >
              {value}×
            </button>
          ))}
        </div>
        {flag('mute', cn('静音', 'Mute'), p.mute, () => set({ mute: !p.mute }), <Icon name="mute" />)}
      </div>
    )
  }
  if (panel === 'window') {
    const edges = en ? ['Free', 'Top', 'Bottom', 'Left', 'Right'] : ['自由', '顶部', '底部', '左侧', '右侧']
    return (
      <div className="mini-options">
        <div className="mini-label">{cn('停靠位置', 'Dock position')}</div>
        <div className="mini-segments">
          {miniEdges.map((edge, i) => (
            <button
              key={edge}
              data-tip={settingHelp('miniEdge', en)}
              aria-pressed={p.miniEdge === edge}
              onClick={() => set({ miniEdge: edge, miniPosition: p.miniEdge === 'free' ? 500 : p.miniPosition })}
            >
              {edges[i]}
            </button>
          ))}
        </div>
        <div className="mini-label">
          {cn('窗口宽度', 'Window width')}
          <strong>{p.miniWidth} px</strong>
        </div>
        <div className="mini-segments">
          {miniWidths.map((width) => (
            <button
              key={width}
              data-tip={settingHelp('miniWidth', en)}
              aria-pressed={width === p.miniWidth}
              onClick={() => set({ miniWidth: width })}
            >
              {width}
            </button>
          ))}
        </div>
        {flag(
          'miniTop',
          cn('窗口置顶', 'Always on top'),
          p.miniTop,
          () => set({ miniTop: !p.miniTop }),
          <Icon name="pin" />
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
  const enabled = miniActions(t)
  const liked = s.lists.find((l) => l.id === 'liked')?.ids.includes(t?.id)
  function action(name: keyof typeof enabled, label: string, icon: ReactNode) {
    return (
      <button
        className={name === 'style' ? 'mini-style-link' : undefined}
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
        {action('style', cn('歌词样式', 'Lyric styles'), <Icon name="style" />)}
      </div>
    )
  return (
    <div className="mini-actions">
      <button
        className={liked ? 'on' : ''}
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
  const [{ panel, above, panelHeight }, layout] = useState<MiniLayout>({
    panel: null,
    above: false,
    panelHeight: 0
  })
  const change = (next: MiniPanel | null) => send({ type: 'miniMenu', panel: next })
  const tabs = useRef<HTMLDivElement>(null)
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
      if (e.key !== 'Escape' || (!panel && !volume)) return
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
      style={style}
      className={
        'mini' +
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
      <Hints />
      <div
        className="mini-strip"
        onWheel={(e) => {
          const value = miniWheelVolume(p[volumeKey], e.deltaY, p.miniVolumeStep)
          if (value !== undefined) set({ [volumeKey]: value, mute: false })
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
          onDoubleClick={() => {
            if (!volume) expand()
          }}
        >
          {volume ? (
            <div className="mini-volume">
              <strong>
                {p.mute ? cn('静音', 'Muted') : volTitle}
                <output><VolumeValue en={en} value={p[volumeKey]} change={v=>set({[volumeKey]:v,mute:false})}/></output>
              </strong>
              <input
                aria-label="Mini volume"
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
            <div
              className="mini-tabs"
              ref={tabs}
              role="tablist"
              onKeyDown={(e) => {
                const i = miniPanels.indexOf(panel)
                const n = miniPanels.length
                const next = (
                  { ArrowLeft: (i + n - 1) % n, ArrowRight: (i + 1) % n, Home: 0, End: n - 1 } as Record<
                    string,
                    number
                  >
                )[e.key]
                if (next !== undefined) {
                  e.preventDefault()
                  e.stopPropagation()
                  change(miniPanels[next])
                }
              }}
            >
              {miniPanels.map((id, i) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={panel === id}
                  tabIndex={panel === id ? 0 : -1}
                  onClick={() => change(id)}
                >
                  {titles[i]}
                  {!i && <small>{s.queue.length > 999 ? '999+' : s.queue.length}</small>}
                </button>
              ))}
              <button className="btn" {...iconHint(cn('收起', 'Collapse'))} onClick={() => change(null)}>
                <Icon name="collapseMini" />
              </button>
            </div>
            <div
              key={panel}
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
