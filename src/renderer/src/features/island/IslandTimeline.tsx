import { BusyIcon } from '../../ui/BusyIcon'
import { useOverflowHint } from '../../ui/Tooltip'
import { useState, useSyncExternalStore } from 'react'
import { AppWindow } from 'lucide-react'
import { useReadingLine } from '../lyrics/useReadingLine'
import { currentLine, lineEnd } from '../../../../core/lyrics'
import { ArtistButtons } from '../tracks/ArtistButtons'
import type { IslandState } from '../../../../shared/island'
import { Icon } from '../../ui/Controls'
import { Progress } from '../../ui/Progress'
import { DeskLine } from '../lyrics/DeskLine'
import { bridge, type View, subscribe, clock, compact } from './islandClock'

export function IslandArtists({ s }: { s: IslandState }) {
  return s.track && <ArtistButtons key={s.session} by={s.track.by} en={s.prefs.language === 'en'}
    visit={i => bridge.act('credit', s.session, i)} />
}

export function Timeline({ s, layout, still, lyricOnly, lyricAlign }: View & { still: boolean; lyricOnly: boolean; lyricAlign?: string }) {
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
  const translationHint = useOverflowHint(!line
    ? [track?.artist, status].filter(Boolean).join(' · ')
    : (media?.status === 'rejected' ? connection : subtitle) || '')
  // 手动导航时保留聚焦的阅读器，仅定时歌词为入场动画更换节点。
  const live = (
    <div
      className="island-current"
      key={session + '-' + (reader.reading ? 'reader' : index)}
      data-timed={!!line && !reader.reading}
      data-reading={reader.reading || undefined}
      tabIndex={!compact && !line ? 0 : undefined}
      data-highlight={p.wordByWord}
      data-tip={compact ? undefined : line?.text || title}
      {...reader.props}
    >
      <DeskLine
        page={reader.reading ? reader.page : undefined}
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
              <i style={{ width: Math.min(1, Math.max(0, time / total)) * 100 + '%' }} />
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
            <div className="island-translation" ref={translationHint} role="status">
              {connection}
            </div>
          )}
          {subtitle && media?.status !== 'rejected' && (
            <div className="island-translation" ref={translationHint} dir="auto">
              {subtitle}
            </div>
          )}
          {!line && (
            <div className="island-translation" ref={translationHint}>
              {(media?.status === 'connecting' || (!connection && !s.error && s.loadingLyrics)) && (
                <BusyIcon size={12} />
              )}
              {track?.artist && <>{layout.focus && track.by?.length ? <IslandArtists s={s} /> : track.artist} · </>}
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
