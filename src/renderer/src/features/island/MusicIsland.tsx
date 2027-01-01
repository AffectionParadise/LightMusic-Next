import { useDialogSurface } from '../../ui/useDialogSurface'
import { openModal } from '../../ui/modalMotion'
import { Hints } from '../../ui/Tooltip'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { IslandSourcePicker } from './IslandSourcePicker'
import { IslandFeedback } from './IslandFeedback'
import { useIslandSurface } from './useIslandSurface'
import { ChevronDown, RectangleHorizontal, RectangleVertical } from 'lucide-react'
import { defaults } from '../../../../shared/model'
import type { IslandAction, IslandLayout, IslandState } from '../../../../shared/island'
import { fontFamily, lyricFamily } from '../../../../shared/fonts'
import { cssFont } from '../../../../shared/registerFont'
import { sample } from '../../lib/artwork'
import { useMotion } from '../../lib/useMotion'
import { useInputModality } from '../../lib/Interactions'
import { verticalWheel } from '../../lib/wheel'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { PositionMenu } from './IslandPosition'
import { useIslandMove } from './useIslandMove'
import './island.css'
import { bridge, type View, compact, publishClock } from './islandClock'
import { Timeline, IslandArtists } from './IslandTimeline'

export function MusicIsland() {
  useInputModality()
  const [s, update] = useState<IslandState>()
  const [layout, resize] = useState<IslandLayout>()
  useEffect(
    () =>
      bridge.watch(
        (next) => {
          publishClock(undefined)
          update(next)
        },
        (c) => {
          publishClock(c)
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

function Surface({ s, layout, resize }: View & { resize: (layout: IslandLayout) => void }) {
  const { track, prefs: p, playing } = s
  const en = p.language === 'en'
  const cn = (zh: string, english: string) => (en ? english : zh)
  const { root, picker, act, adjusting, focus } = useIslandSurface({ s, layout, resize })
  const { portrait, expanded, canDock, docked, multi } = layout
  const lyricOnly = compact && docked && p.islandLyricOnly
  const lyricAlign = lyricOnly ? p.islandLyricAlign : undefined
  const lyricBackground = p.islandLyricBackground !== false
  const lyricSize = p.islandLyricSize || 13
  const move = useIslandMove(layout, compact, cn)
  const menuLabel = layout.windows ? cn('窗口位置与歌词', 'Window position and lyrics') : cn('窗口位置', 'Window position')
  const mode = compact ? 'strip' : focus ? 'focus' : portrait ? 'portrait' : 'wide'
  const motion = useMotion({ ...defaults, ...p })
  const still = motion.reduce || p.powerSave
  const { media } = s
  const source = media?.player?.name || (media ? 'Windows' : 'LightMusic')
  const pickLabel = cn('选择播放器', 'Choose player')
  useDialogSurface(compact ? undefined : s.dialog)
  const tint = useTint(track?.cover)
  const title = track?.title || source
  const byline =
    track?.artist || track?.album || (track || media ? source : cn('选择一首歌曲', 'Select a track'))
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
  const caption = <Timeline s={s} layout={layout} still={still || motion.lyrics} lyricOnly={lyricOnly} lyricAlign={lyricAlign} />
  return (
    <main
      ref={root}
      className={
        'music-island corners-' + p.corners +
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
          p.islandWheelVolume &&
          !move.pointer.current &&
          !layout.moving &&
          !media &&
          verticalWheel(e) &&
          !focus &&
          !(e.target as Element).closest('input, textarea, select, [contenteditable], [role="menu"], dialog')
        )
          act(e.deltaY < 0 ? 'louder' : 'quieter')
      }}
    >
      {!layout.moving && <Hints delay={p.tooltipDelay} />}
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
          {!lyricOnly && !layout.moving && !move.message && <IslandFeedback layout={layout} en={en} />}
          {transport}
        </>
      ) : (
        <>
          {!focus && (
            <div className="island-cover">
              <button
                className="island-open"
                data-tip={[cn('打开主窗口', 'Open main window'), title, byline].filter(Boolean).join(' · ')}
                aria-label={cn('打开主窗口', 'Open main window')}
                onClick={() => act('main')}
              >
                {art}
              </button>
              <span>
                <strong dir="auto">{title}</strong>
                <small dir="auto">{track?.by?.length ? <IslandArtists s={s} /> : byline}</small>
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
                  aria-label={menuLabel}
                  data-tip={menuLabel}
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
            <IslandSourcePicker picker={picker} s={s} pickLabel={pickLabel} />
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
