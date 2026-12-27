import { useDialogSurface } from '../../ui/useDialogSurface'
import { openModal, closeModal } from '../../ui/modalMotion'
import { BusyIcon } from '../../ui/BusyIcon'
import { Hints } from '../../ui/Tooltip'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode
} from 'react'
import { flushSync } from 'react-dom'
import { AppWindow, Check, ChevronDown, RectangleHorizontal, RectangleVertical } from 'lucide-react'
import { useReadingLine } from '../lyrics/useReadingLine'
import { currentLine, lineEnd } from '../../../../core/lyrics'
import { defaults } from '../../../../shared/model'
import { ArtistButtons } from '../tracks/ArtistButtons'
import type {
  IslandAction,
  IslandBridge,
  IslandClock,
  IslandLayout,
  IslandState
} from '../../../../shared/island'
import { fontFamily, lyricFamily } from '../../../../shared/fonts'
import { bindFont, cssFont } from '../../../../shared/registerFont'
import { sample } from '../../lib/artwork'
import { useMotion } from '../../lib/useMotion'
import { useInputModality } from '../../lib/Interactions'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { Progress } from '../../ui/Progress'
import { DeskLine } from '../lyrics/DeskLine'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { islandInputOwnsKey, PositionMenu, useIslandMove } from './IslandPosition'
import './island.css'

const bridge = window.light as unknown as IslandBridge
const compact = location.hash === '#island'
type View = { s: IslandState; layout: IslandLayout }

// Keep cover decoding, controls and focus management outside clock renders.
let clock: IslandClock | undefined
const listeners = new Set<() => void>()
function subscribe(update: () => void) {
  listeners.add(update)
  return () => {
    listeners.delete(update)
  }
}
export function MusicIsland() {
  useInputModality()
  const [s, update] = useState<IslandState>()
  const [layout, resize] = useState<IslandLayout>()
  useEffect(
    () =>
      bridge.watch(
        (next) => {
          clock = undefined
          update(next)
        },
        (c) => {
          clock = c
          for (const notify of listeners) notify()
        },
        resize
      ),
    []
  )
  if (s && layout?.menu) return <PositionMenu layout={layout} state={s} />
  return s && layout ? <Surface s={s} layout={layout} resize={resize} /> : null
}

function useTint(cover?: string) {
  const [colors, tint] = useState<CSSProperties>()
  useEffect(() => {
    tint(undefined)
    if (!cover) return
    let current = true
    void sample(cover)
      .then(({ pair, colors }) => {
        if (!current) return
        const [a, b] = pair || colors
        tint({
          '--art-a': 'rgb(' + a.join(',') + ')',
          '--art-b': 'rgb(' + (b || a).join(',') + ')'
        } as CSSProperties)
      })
      .catch(() => {})
    return () => {
      current = false
    }
  }, [cover])
  return colors
}

function IslandArtists({ s }: { s: IslandState }) {
  return s.track && <ArtistButtons key={s.session} by={s.track.by} en={s.prefs.language === 'en'}
    visit={i => bridge.act('credit', s.session, i)} />
}

function Surface({ s, layout, resize }: View & { resize: (layout: IslandLayout) => void }) {
  const { track, prefs: p, playing, session } = s
  const en = p.language === 'en'
  const cn = (zh: string, english: string) => (en ? english : zh)
  // Windows can deliver the new bounds one paint before the layout IPC.
  // Apply only the requested mode on that resize, never on the old bounds.
  // The main process still supplies the final layout (including dock state).
  const requested = useRef<'focus' | 'portrait' | null>(null)
  useLayoutEffect(() => {
    requested.current = null
    if (compact) return
    const onResize = () => {
      const key = requested.current
      if (key) flushSync(() => resize({ ...layout, [key]: !layout[key] }))
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [layout, resize])
  const act = (action: IslandAction) => {
    if (action === 'focus' || action === 'portrait') requested.current = action
    bridge.act(action, session)
  }
  const { portrait, expanded, canDock, docked, multi } = layout
  const focus = !compact && layout.focus
  const lyricOnly = compact && docked && p.islandLyricOnly
  const lyricAlign = lyricOnly ? p.islandLyricAlign : undefined
  const lyricBackground = p.islandLyricBackground !== false
  const lyricSize = p.islandLyricSize || 13
  const move = useIslandMove(layout, compact, cn)
  const mode = compact ? 'strip' : focus ? 'focus' : portrait ? 'portrait' : 'wide'
  const motion = useMotion({ ...defaults, ...p })
  const still = motion.reduce || p.powerSave
  const root = useRef<HTMLElement>(null)
  const wasExpanded = useRef(false)
  const picker = useRef<HTMLDialogElement>(null)
  const { media } = s
  const source = media?.player?.name || (media ? 'Windows' : 'LightMusic')
  const selectSource = (id: number) => {
    closeModal(picker.current)
    bridge.act('source', session, id)
  }
  const pickLabel = cn('选择播放器', 'Choose player')
  const volume = useRef(s.mute ? -1 : s.volume)
  const [adjusting, showVolume] = useState(false)
  useDialogSurface(compact ? undefined : s.dialog)
  const tint = useTint(track?.cover)
  const title = track?.title || source
  const byline =
    track?.artist || track?.album || (track || media ? source : cn('选择一首歌曲', 'Select a track'))
  useLayoutEffect(() => {
    bindFont('island-ui', p.uiFont)
    bindFont('island-lyrics', p.lyricFont)
    document.documentElement.lang = en ? 'en' : 'zh-CN'
  }, [p.uiFont, p.lyricFont, en])
  useEffect(() => {
    const value = s.mute ? -1 : s.volume
    if (!compact || volume.current === value) return
    volume.current = value
    showVolume(true)
    const timer = window.setTimeout(() => showVolume(false), 1100)
    return () => window.clearTimeout(timer)
  }, [s.volume, s.mute])
  useLayoutEffect(() => {
    const el = root.current!
    if (compact && wasExpanded.current && !expanded)
      el.querySelector<HTMLButtonElement>('[data-action="expand"]')?.focus({ preventScroll: true })
    wasExpanded.current = expanded
    if (!focus) return
    let timer: number
    const wake = () => {
      delete el.dataset.idle
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        el.dataset.idle = 'true'
      }, 2400)
    }
    wake()
    window.addEventListener('pointermove', wake)
    window.addEventListener('keydown', wake)
    return () => {
      clearTimeout(timer)
      delete el.dataset.idle
      window.removeEventListener('pointermove', wake)
      window.removeEventListener('keydown', wake)
      el.querySelector<HTMLButtonElement>('[data-action="focus"]')?.focus()
    }
  }, [focus, expanded])
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (
        islandInputOwnsKey(e) ||
        e.key !== 'Escape' ||
        e.defaultPrevented ||
        e.repeat ||
        picker.current?.open
      )
        return
      if (focus) act('focus')
      else bridge.act(expanded ? 'collapse' : 'close', session)
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [session, focus, expanded])

  const art = (
    <img
      key={track?.cover}
      src={track?.cover || fallback}
      alt=""
      draggable={false}
      onError={(e) => {
        if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
      }}
    />
  )
  function button(
    action: IslandAction,
    label: string,
    icon: ReactNode,
    disabled = false,
    pressed?: boolean
  ) {
    return (
      <button
        className="island-action"
        data-action={action}
        aria-label={label}
        data-tip={label}
        aria-pressed={pressed}
        disabled={disabled}
        onClick={() => act(action)}
      >
        {icon}
      </button>
    )
  }
  const expandLabel = expanded
    ? cn('收起音乐卡片', 'Collapse music card')
    : cn('展开音乐卡片', 'Expand music card')
  const transport = (
    <div className="island-transport" aria-hidden={lyricOnly} inert={lyricOnly}>
      {button(
        'previous',
        cn('上一首', 'Previous'),
        <Icon name="previousSolid" />,
        !track || media?.previous === false
      )}
      {button(
        'toggle',
        playing ? cn('暂停', 'Pause') : cn('播放', 'Play'),
        <PlaybackToggleIcon playing={playing} />,
        !s.available
      )}
      {button('next', cn('下一首', 'Next'), <Icon name="nextSolid" />, !track || media?.next === false)}
    </div>
  )
  const level = Math.round(s.volume * 100) + '%'
  const quick = (
    kind: 'keep' | 'revert' | 'return' | 'follow' | 'retry' | 'main' | 'undo',
    label: string
  ) => <button onClick={() => bridge.act('position', { kind })}>{label}</button>
  const feedbackKey = layout.failed
    ? 'retry'
    : layout.found
      ? 'found'
      : layout.back
        ? 'back'
        : layout.notice
  const [dismissed, dismiss] = useState(false)
  const banner = useRef<HTMLDivElement>(null)
  useEffect(() => {
    dismiss(false)
    if (!feedbackKey || feedbackKey === 'retry' || feedbackKey === 'small') return
    const timer = setTimeout(() => {
      if (!banner.current?.matches(':focus-within,:hover')) dismiss(true)
    }, 5500)
    return () => clearTimeout(timer)
  }, [feedbackKey])
  const feedback = layout.failed ? (
    <>
      {cn('保存失败', 'Save failed')}
      {quick('retry', cn('重试', 'Retry'))}
    </>
  ) : layout.found ? (
    <>
      {cn('已移到这里', 'Moved here')}
      {quick('keep', cn('保留此位置', 'Keep'))}
      {quick('revert', cn('还原', 'Restore'))}
    </>
  ) : layout.back ? (
    quick('return', cn('返回原屏', 'Return to display'))
  ) : layout.notice === 'undo' && layout.undo ? (
    <>
      {cn('位置已调整', 'Moved')}
      {quick('undo', cn('撤销', 'Undo'))}
    </>
  ) : layout.notice === 'small' ? (
    quick('main', cn('在主窗口查看', 'Open main window'))
  ) : layout.notice === 'independent' && !layout.locked ? (
    <>
      {cn('卡片已独立放置', 'Card placed')}
      {quick('follow', cn('重新跟随', 'Follow'))}
    </>
  ) : null
  const caption = <Timeline s={s} layout={layout} still={still || motion.lyrics} lyricOnly={lyricOnly} lyricAlign={lyricAlign} />
  return (
    <main
      ref={root}
      className={
        'music-island' +
        (still ? ' reduce' : '') +
        (motion.overlays ? ' still-overlays' : '') +
        (lyricOnly ? ' island-lyric-only' : '') +
        (lyricOnly && !lyricBackground ? ' island-lyric-only-no-background' : '')
      }
      data-mode={mode}
      data-lyric-align={lyricAlign}
      data-lyric-background={lyricOnly ? (lyricBackground ? 'on' : 'off') : undefined}
      data-lyric-size={lyricOnly ? lyricSize : undefined}
      data-moving={layout.moving || undefined}
      data-managed={layout.managed || undefined}
      data-locked={layout.locked || undefined}
      data-pinned={layout.pinned || undefined}
      onContextMenu={(e) => {
        if (!focus && e.target === e.currentTarget) {
          e.preventDefault()
          move.menu(e)
        }
      }}
      aria-label={cn('音乐岛', 'Music Island')}
      aria-keyshortcuts="Shift+F10"
      style={
        {
          ...tint,
          '--ui-type': cssFont(fontFamily(p.uiFont) || 'Segoe UI'),
          '--lyric-type': cssFont(lyricFamily(p) || 'Segoe UI Variable Display'),
          '--island-lyric-size': `${lyricSize}px`
        } as CSSProperties
      }
      onWheel={(e) => {
        if (
          !move.pointer.current &&
          !layout.moving &&
          !media &&
          e.deltaY &&
          !focus &&
          !(e.target as Element).closest('input, dialog')
        )
          act(e.deltaY < 0 ? 'louder' : 'quieter')
      }}
    >
      {!layout.moving && <Hints />}
      <span role="status" aria-atomic="true" className="island-live">
        {move.message || move.result}
      </span>
      {compact ? (
        <>
          <div
            className="island-disc"
            aria-hidden={lyricOnly}
            {...move.handle}
            data-tip={move.learned ? undefined : move.hint}
          >
            {art}
          </div>
          <button
            {...move.handle}
            className={'island-expand' + (lyricOnly ? ' island-lyric-only-text' : '')}
            data-action="expand"
            aria-expanded={expanded}
            aria-label={expandLabel}
            aria-description={[title, track?.artist].filter(Boolean).join(' · ')}
            onClick={(e) => {
              if (!e.detail || !move.suppress.current) act('expand')
            }}
          >
            {move.message && !lyricOnly ? (
              <span className="island-move-message">{move.message}</span>
            ) : adjusting && !media && !lyricOnly ? (
              <span className="island-volume" role="status">
                <Icon name={s.mute || !s.volume ? 'mute' : 'volume'} />
                {s.mute ? cn('静音', 'Muted') : cn('音量 ', 'Volume ') + level}
              </span>
            ) : (
              caption
            )}
          </button>
          {!lyricOnly && feedback && !dismissed && !layout.moving && !move.message && (
            <div ref={banner} className="island-feedback" role="status">
              {feedback}
            </div>
          )}
          {transport}
        </>
      ) : (
        <>
          {!focus && (
            <div className="island-cover">
              <button
                className="island-open"
                data-tip={cn('打开主窗口', 'Open main window')}
                aria-label={cn('打开主窗口', 'Open main window')}
                onClick={() => act('main')}
              >
                {art}
              </button>
              <span>
                <strong dir="auto">{title}</strong>
                <small dir="auto">{track?.by.length ? <IslandArtists s={s} /> : byline}</small>
              </span>
            </div>
          )}
          <div className="island-tools">
            {layout.windows ? (
              <button
                className="island-source"
                data-action="source"
                data-tip={pickLabel + ' · ' + source}
                aria-haspopup="dialog"
                aria-label={pickLabel + ' · ' + source}
                onClick={() => openModal(picker.current)}
              >
                <Icon name="playerPicker" />
                <span>{source}</span>
                <ChevronDown />
              </button>
            ) : (
              <span className="island-source">
                <Icon name="spectrum" />
                LightMusic
              </span>
            )}
            {!focus && (
              <>
                <div className="island-grip" {...move.handle} data-tip={move.hint}>
                  {move.message && <span>{move.message}</span>}
                </div>
                <button
                  className="island-action"
                  data-action="position"
                  aria-haspopup="menu"
                  aria-expanded={!!layout.positionOpen}
                  aria-label={cn('窗口位置', 'Window position')}
                  data-tip={cn('窗口位置', 'Window position')}
                  {...move.trigger}
                >
                  <Icon name="more" />
                </button>
              </>
            )}
            {focus &&
              multi &&
              button('display', cn('移到下一块屏幕', 'Move to next display'), <Icon name="nextDisplay" />)}
            {!focus &&
              canDock &&
              button(
                'dock',
                layout.autoHide
                  ? docked
                    ? cn('取消贴靠任务栏', 'Undock from taskbar')
                    : cn('贴靠在自动隐藏的任务栏上方', 'Dock above the auto-hidden taskbar')
                  : docked
                    ? cn('移出任务栏', 'Move off taskbar')
                    : cn('贴到任务栏（可能遮挡图标）', 'Place over taskbar (may cover icons)'),
                <Icon name={docked ? 'undockIsland' : 'dockIsland'} />,
                layout.locked,
                docked
              )}
            {!focus &&
              button(
                'portrait',
                portrait ? cn('切换横卡', 'Landscape card') : cn('切换竖卡', 'Portrait card'),
                portrait ? <RectangleHorizontal /> : <RectangleVertical />
              )}
            {button(
              'focus',
              focus ? cn('退出专注模式', 'Exit focus mode') : cn('专注模式', 'Focus mode'),
              focus ? <Icon name="leaveIslandFocus" /> : <Icon name="focusIsland" />
            )}
            {!focus && button('collapse', cn('收起音乐卡片', 'Collapse music card'), <ChevronDown />)}
            {!focus && button('close', cn('关闭音乐岛', 'Close Music Island'), <Icon name="close" />)}
          </div>
          {layout.windows && (
            <dialog
              ref={picker}
              className="island-picker"
              onCancel={(e) => {
                e.preventDefault()
                closeModal(e.currentTarget)
              }}
              aria-label={pickLabel}
              onClick={(e) => {
                if (e.target === picker.current) closeModal(picker.current)
              }}
            >
              <div>
                <header>
                  {pickLabel}
                  <button aria-label={cn('关闭', 'Close')} onClick={() => closeModal(picker.current)}>
                    <Icon name="close" />
                  </button>
                </header>
                {[
                  { id: -1, name: 'LightMusic' },
                  {
                    id: 0,
                    name:
                      media?.status === 'unavailable'
                        ? cn('重新连接 Windows', 'Reconnect Windows')
                        : cn('Windows · 自动跟随', 'Windows · Auto')
                  },
                  ...(media?.players || [])
                ].map(({ id, name }) => {
                  const selected = id === (media?.pin ?? -1)
                  return (
                    <button
                      key={id}
                      data-player={id}
                      aria-pressed={selected}
                      onClick={() => selectSource(id)}
                    >
                      <span>{name}</span>
                      {selected && <Check />}
                    </button>
                  )
                })}
                {media && (
                  <button
                    className="island-lookup"
                    aria-pressed={media.online}
                    data-action="online"
                    onClick={() => act('online')}
                  >
                    <span>
                      {cn('联网匹配歌词', 'Find lyrics online')}
                      <small>
                        {cn(
                          '本地未匹配时，向音源发送歌名和歌手。',
                          'Send title and artist to providers if local lyrics are missing.'
                        )}
                      </small>
                    </span>
                    <span className="island-switch" aria-hidden>
                      {media.online && <Check />}
                    </span>
                  </button>
                )}
              </div>
            </dialog>
          )}
          {caption}
          <div className="island-bottom">
            {media ? (
              <small>{media.pin ? cn('固定', 'Pinned') : cn('自动', 'Auto')}</small>
            ) : (
              button(
                'like',
                s.liked ? cn('取消收藏', 'Unlike') : cn('收藏', 'Like'),
                <Icon name={s.liked ? 'favorited' : 'favorite'} />,
                !track,
                s.liked
              )
            )}
            {transport}
            {media ? (
              <button
                className="island-action"
                aria-label={cn('歌词匹配设置', 'Lyric matching')}
                data-tip={cn('歌词匹配设置', 'Lyric matching')}
                aria-haspopup="dialog"
                onClick={() => openModal(picker.current)}
              >
                <Icon name="lyricMatch" />
              </button>
            ) : (
              button(
                'mute',
                (s.mute ? cn('取消静音', 'Unmute') : cn('静音', 'Mute')) + ' · ' + level,
                <Icon name={s.mute || !s.volume ? 'mute' : 'volume'} />,
                false,
                s.mute
              )
            )}
          </div>
        </>
      )}
    </main>
  )
}

function Timeline({ s, layout, still, lyricOnly, lyricAlign }: View & { still: boolean; lyricOnly: boolean; lyricAlign?: string }) {
  const { track, lines, session, playing, prefs: p } = s
  const en = p.language === 'en'
  const sample = useSyncExternalStore(subscribe, () =>
    playing && clock?.session === session ? clock : undefined
  )
  const [drag, dragTo] = useState<{ session: number; time: number } | null>(null)
  const time = sample?.time ?? s.time,
    total = sample?.duration || s.duration
  const at = (drag?.session === session ? drag.time : time) + p.offset
  const reader = useReadingLine(lines, session, en)
  const index = reader.reading ? reader.index : currentLine(lines, at)
  const line = !s.error && lines[index]?.text.trim() ? lines[index] : undefined
  const end = line ? lineEnd(lines, index, total, p.offset) : 0
  const subtitle = line && ((p.translation && line.sub) || (p.romaji && line.roman))
  const media = s.media
  const connection =
    media &&
    {
      connecting: en ? 'Connecting to Windows…' : '正在连接 Windows…',
      waiting: en ? 'Waiting for a media session' : '等待播放器开启系统媒体控制',
      unavailable: en ? 'Windows media unavailable' : 'Windows 媒体会话不可用',
      rejected: en ? 'Player declined the request' : '播放器未接受操作',
      connected: !s.duration ? (en ? 'Timeline unavailable' : '播放器未提供时间轴') : ''
    }[media.status]
  const status =
    connection ||
    (s.error
      ? en
        ? 'Playback failed'
        : '播放失败'
      : s.loadingLyrics
        ? en
          ? 'Loading lyrics…'
          : '正在载入歌词…'
        : !track
          ? en
            ? 'Select a track'
            : '选择一首歌曲'
          : index < 0 && lines[0]?.time >= 0
            ? en
              ? 'Intro'
              : '前奏'
            : en
              ? 'No synced lyrics'
              : '暂无同步歌词')
  const title = track?.title || (media ? media.player?.name || 'Windows' : 'LightMusic')
  const center = layout.portrait || layout.focus
  // Preserve the focused reader during manual navigation. Only timed lines
  // need a fresh element for their entrance animation.
  const live = (
    <div
      className="island-current"
      key={session + '-' + (reader.reading ? 'reader' : index)}
      data-timed={!!line && !reader.reading}
      data-highlight={p.wordByWord}
      data-tip={compact ? undefined : line?.text || title}
      {...reader.props}
    >
      <DeskLine
        line={line}
        title={title}
        time={at}
        end={end}
        reduce={still}
        simulate={p.wordByWord && p.simulateLyrics}
        align={lyricAlign || (!compact && center ? 'center' : 'left')}
      />
    </div>
  )
  if (compact && lyricOnly)
    return <div className="island-readout island-lyric-only-readout">{line ? live : null}</div>
  if (compact)
    return (
      <>
        <div className="island-readout">
          {live}
          {total > 0 && (
            <span className="island-elapsed" aria-hidden>
              <i style={{ scale: Math.min(1, Math.max(0, time / total)) + ' 1' }} />
            </span>
          )}
        </div>
        {media ? (
          <Icon name="spectrum" />
        ) : (
          <span className="island-levels" aria-hidden>
            {[0.4, 0.72, 1, 0.6, 0.35].map((base, i) => (
              <i
                key={i}
                style={{ scale: '1 ' + (still || !sample ? base : 0.13 + 0.87 * sample.levels[i]) }}
              />
            ))}
          </span>
        )}
      </>
    )
  function neighbor(i: number) {
    const row = lines[i]
    if (!row?.text) return <span />
    if (reader.reading)
      return (
        <button className="island-neighbor" dir="auto" data-tip={row.text} onClick={() => reader.choose(i)}>
          {row.text}
        </button>
      )
    if (row.time < 0 || !total) return <span />
    const time = Math.min(total, Math.max(0, row.time - p.offset))
    return (
      <button
        className="island-neighbor"
        disabled={media?.seek === false}
        dir="auto"
        data-tip={row.text}
        onClick={() => bridge.act('seek', session, time)}
      >
        {row.text}
      </button>
    )
  }
  return (
    <>
      <div className="island-lines" data-align={center ? 'center' : 'left'}>
        {!layout.focus && neighbor(index - 1)}
        <div className="island-lead">
          {live}
          {media?.status === 'rejected' && line && (
            <div className="island-translation" role="status">
              {connection}
            </div>
          )}
          {subtitle && media?.status !== 'rejected' && (
            <div className="island-translation" dir="auto">
              {subtitle}
            </div>
          )}
          {!line && (
            <div className="island-translation">
              {(media?.status === 'connecting' || (!connection && !s.error && s.loadingLyrics)) && (
                <BusyIcon size={12} />
              )}
              {track?.artist && <>{layout.focus ? <IslandArtists s={s} /> : track.artist} · </>}
              {status}
            </div>
          )}
          {!track && !media && (
            <button className="island-browse" onClick={() => bridge.act('main', session)}>
              <AppWindow />
              {en ? 'Browse music' : '去主窗口选歌'}
            </button>
          )}
        </div>
        {!layout.focus && neighbor(index + 1)}
      </div>
      <Progress
        s={s}
        liveFm={s.liveFm}
        en={en}
        time={time}
        total={total}
        readOnly={media?.seek === false}
        video={!!track?.video}
        drag={drag}
        dragTo={dragTo}
        send={(c) => bridge.act('seek', c.session, c.time)}
        set={() => bridge.act('remaining', session)}
        smooth={!still}
      />
    </>
  )
}
