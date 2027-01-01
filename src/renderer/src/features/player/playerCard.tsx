import { Btn } from '../../ui/Btn'
import { Countdown, TimerBadge } from './SleepTimer'
import { largeCover } from '../../../../shared/picture'
import { MiniByline } from '../mini/MiniTimeline'
import { settingHelp } from '../settings/settingHelp'
import { supportsSheets } from '../../../../shared/sheets'
import { TrackLinks } from '../tracks/TrackLinks'
import type { CreditTarget } from '../../../../shared/trackCredits'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import { Icon } from '../../ui/Controls'
import { iconHint, type useOverflowHint } from '../../ui/Tooltip'
import { privateMode } from '../../../../shared/playHistory'
import { Choice, MenuButton } from '../../ui/Popups'
import { AlbumCover, Cover } from '../../ui/Cover'
import { active } from '../../../../shared/model'
import { role } from '../../audio/audio'
import { imageAction } from '../../ui/ResourceTools'
import type { Shared } from '../../lib/appContract'
import type { useAppCommands } from '../commands/useAppCommands'

type Options = {
  shared: Shared
  full: boolean
  animated: boolean
  sidebar: boolean
  immersive: boolean
  picking: boolean
  musicPage: boolean
  guidePlayer: boolean
  readLyrics: () => void
  setBrowse: (browse: boolean) => void
  expand: (full: boolean) => void
  feedback: boolean
  visitCredit: (target: CreditTarget) => void
  songHint: ReturnType<typeof useOverflowHint>
  shortcutRows: ReturnType<typeof useAppCommands>['shortcutRows']
  liked: boolean
  like: React.ReactNode
}

export function playerCard({
  shared, full, animated, sidebar, immersive, picking, musicPage, guidePlayer,
  readLyrics, setBrowse, expand, feedback, visitCredit, songHint, shortcutRows, liked, like
}: Options) {
  const { s, en, send, set, open } = shared
  const p = s.prefs
  const t = active(s)
  const cn = (a: string, b: string) => (en ? b : a)
  const coverProps = {
    src: full ? largeCover(t?.cover) : t?.cover,
    paused: !!(!immersive && p.coverBounce && t && !s.playing),
    tilt: p.coverTilt && full,
    reduce: feedback || p.powerSave
  }
  const thumbnail = <Cover {...coverProps} src={sidebar ? t?.cover : coverProps.src} />
  const cover = sidebar && role === 'main' ? (
    <AlbumCover
      {...coverProps}
      immersive={immersive}
      thumbnail={t?.cover}
      action={imageAction(t?.cover, t?.title || '', en)}
    />
  ) : thumbnail
  const credits =
    t && (role === 'main' || role === 'mini') ? (
      <TrackLinks
        track={t}
        en={en}
        navigate={role === 'mini'
          ? (_, slot) => send({ type: 'trackCredit', id: t.id, session: s.session, slot })
          : visitCredit}
      />
    ) : null
  const info = (slot: 'album' | 'dock' | 'mini') => {
    const byline = t ? credits : cn('选择一首歌曲', 'Select a track')
    return (
      <div className="song" id={slot === 'album' ? 'mix-track' : undefined}>
        <strong ref={songHint}>{t?.title || 'LightMusic'}</strong>
        {role === 'mini' ? <MiniByline s={s}>{byline}</MiniByline> : <span>{byline}</span>}
      </div>
    )
  }
  const likeShortcut = shortcutRows.some(row => row.id === 'like')
  const trackActions = (
    <div className="end now-actions" role="group" aria-label={cn('曲目操作', 'Track actions')}>
      {!likeShortcut && shortcutRows.length < 2 && like}
      {shortcutRows.map(row => (
        <div key={row.id} className="dock-slot" data-slot={row.id} data-hover={row.hover}>
          {row.id === 'like' ? like : (
            <Btn
              title={cn(row.zh, row.en)}
              disabled={!!row.disabled}
              hint={row.disabled}
              click={row.id === 'sleep' ? () => open('sleepTimer') : row.run}
            >
              <Icon name={row.icon} />
            </Btn>
          )}
        </div>
      ))}
      <MenuButton
        key={t?.id}
        cls="track-more"
        title={cn('更多操作', 'More actions')}
        disabled={!t}
        content={
          <>
            {shortcutRows.length === 2 && !likeShortcut && t &&
              <Choice icon={liked?'favorited':'favorite'} click={()=>send({type:'like',ids:[t.id]})}>
                {liked?cn('取消收藏','Unlike'):cn('收藏','Like')}
              </Choice>}
            {musicPage && (
              <Choice
                icon="immersiveArt"
                toggle
                active={p.immersiveCover}
                hint={settingHelp('immersiveCover', en)}
                click={() => set({ immersiveCover: !p.immersiveCover })}
              >
                {cn('沉浸式封面', 'Immersive cover')}
              </Choice>
            )}
            {p.showSheetButton && supportsSheets(t) && (
              <Choice icon="sheetMusic" click={() => open('sheets')}>
                {cn('曲谱', 'Sheet music')}
              </Choice>
            )}
            {t && (
              <Choice icon="playbackTools" click={() => open('playbackTools')}>
                {cn('播放工具', 'Playback tools')}
              </Choice>
            )}
            {t && s.tools && (
              <Choice icon="sleep" click={() => open('sleepTimer')}>
                {cn('定时停止', 'Sleep timer')} <Countdown compact plan={s.tools} en={en} />
              </Choice>
            )}
            <TrackShortcuts track={t} jobs={s.jobs} en={en} send={send} open={open} />
            <hr />
            <Choice icon={t?.video ? 'videoInfo' : 'songInfo'} click={() => open('info')}>
              {t?.video ? cn('视频信息', 'Video details') : cn('歌曲信息', 'Track details')}
            </Choice>
            {t && !t.video && (
              <Choice icon="stopPlayback" click={() => send({ type: 'stop' })}>
                {cn('停止播放', 'Stop playback')}
              </Choice>
            )}
          </>
        }
      >
        <Icon name="more" />
      </MenuButton>
    </div>
  )
  const dockCard = (
    <div className="dock-card">
      <div className="openSong" id={animated ? 'folia-mix-track' : sidebar ? undefined : 'mix-track'}>
        <button
          className="open-cover"
          {...iconHint(full ? cn('收起播放页', 'Collapse player') : cn('打开播放页', 'Now playing'))}
          onClick={() => {
            if (animated) open('')
            if (guidePlayer) readLyrics()
            else expand(!full)
          }}
        >
          {thumbnail}
        </button>
        {info('dock')}
        {privateMode(s) && (
          <button
            className="history-private-badge"
            aria-pressed="true"
            aria-label={cn('退出隐私播放', 'Exit private playback')}
            data-tip={cn('隐私播放中，点击退出', 'Private playback · click to exit')}
            onClick={() => {
              if (s.prefs.historyPrivate) set({ historyPrivate: false })
              if (s.privateSession) send({ type: 'history', action: 'privacy', enabled: false })
            }}
          >
            <Icon name="privateOn" />
          </button>
        )}
      </div>
      {s.tools && (s.tools.sleepId || s.tools.sleepResult) && (
        <TimerBadge plan={s.tools} en={en} open={() => open('sleepTimer')} />
      )}
      {!sidebar && !picking && trackActions}
    </div>
  )
  const browseCovers = !t?.video && (
    <button
      type="button"
      className="btn cover-trigger"
      aria-label={cn('选歌', 'Covers')}
      aria-pressed={picking}
      data-tip={picking ? cn('返回播放页', 'Back to player') : cn('按封面选歌', 'Browse covers')}
      onClick={() => {
        if (animated) open('')
        if (!full) expand(true)
        setBrowse(!picking)
      }}
    >
      {picking ? <Icon name="backToPlayer" size={18} /> : <Icon name="browseCovers" size={18} />}
      {animated && <span>{cn('按封面选歌', 'Covers')}</span>}
    </button>
  )
  return { credits, cover, info, trackActions, dockCard, browseCovers }
}
