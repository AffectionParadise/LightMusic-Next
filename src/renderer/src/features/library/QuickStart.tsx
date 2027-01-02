import { GuideSettingsLink, LibraryGuideLinks } from './LibraryGuideLinks'
import { BusyIcon } from '../../ui/BusyIcon'
import { useOverflowHint } from '../../ui/Tooltip'
import { tileCover } from '../../../../shared/picture'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { duration } from '../../../../shared/model'
import { candidate, firstCandidate } from '../../../../core/quickStart'
import { Icon } from '../../ui/Controls'
import './quickStart.css'
import { WallChoice } from '../player/WallIndex'
import type { Shared } from '../../lib/appContract'
import { type Props, translate, Steps, feedback, Shortcuts } from './GuideSteps'
export { TrackHint } from './TrackHint'
export { PlayerHint } from './PlayerHint'

export function StartCard({ s, guide, en, open, send }: Props & Pick<Shared,'send'> & { open?: () => void }) {
  const cn = translate(en)
  const inline = !!open
  const description = useId()
  const { task, current } = guide
  const local = useMemo(() => {
    if (inline) return
    const ids = s.lists.find((l) => l.id === 'local')?.ids ?? []
    return firstCandidate(ids.map((id) => s.tracks[id]))
  }, [s.lists, s.tracks, inline])
  const track = candidate(current) ?? local
  const initial = inline ? 0 : guide.playing ? 2 : track ? 1 : 0
  const [selected, select] = useState<number>()
  const step = selected ?? initial
  const root = useRef<HTMLDivElement>(null)
  const ready = !!track && step === 1
  const last = step === 2 && !!current && !!guide.playing
  const blank = !ready && !last
  const fromQueue = useMemo(
    () => !!track && !s.lists.find((l) => l.id === 'local')?.ids.includes(track.id),
    [s.lists, track?.id]
  )
  const pick = () => guide.show(fromQueue ? 'queue' : 'local', track?.id)
  const title =
    blank && step > 0
      ? track
        ? cn('先播放一首歌', 'Play a track first')
        : cn('先添加一首歌', 'Add a song first')
      : ready
        ? track.title || cn('未命名曲目', 'Untitled track')
        : last
          ? cn('正在播放', 'Now playing') + ' · ' + current.title
          : cn('先选一首喜欢的歌', 'Pick a song you like')
  const titleHint = useOverflowHint(title)
  const byline = ready ? [track.artist, track.format, duration(track.duration)].filter(Boolean).join(' · ') : ''
  const bylineHint = useOverflowHint(byline)
  useEffect(() => {
    if (task.busy || root.current?.closest('[inert]')) return
    if (inline && (!task.result || document.activeElement !== document.body)) return
    const focused = document.activeElement
    if (focused && root.current?.contains(focused) && !focused.matches('.qs-steps button,.pill')) return
    if (task.result && task.folder) {
      root.current?.querySelector<HTMLButtonElement>('.pill:not(.primary)')?.focus({ preventScroll: true })
      return
    }
    root.current?.querySelector<HTMLButtonElement>('.primary')?.focus({ preventScroll: true })
  }, [inline, selected, step, task.busy])
  return (
    <div className={'qs-start' + (inline ? ' qs-inline' : '')} ref={root}>
      {inline && (
        <div className="qs-caption">
          <button onClick={open} aria-label={cn('首次使用指南', 'Quick start')}>
            <Icon name="settingsGuide" size={16} />
            {cn('首次使用指南', 'Quick start')}
          </button>
          <button onClick={guide.close}>
            {cn('先自己探索', 'Explore on my own')} <Icon name="exitGuide" size={15} />
          </button>
        </div>
      )}
      <Steps
        en={en}
        step={step}
        complete={guide.playing ? 2 : track ? 1 : 0}
        select={task.busy ? undefined : select}
      />
      <section className="guide-intro">
        <div className="guide-art" aria-hidden>
          <i />
          <b>
            {!blank && track?.cover && (
              <img
                src={tileCover(track.cover)}
                key={track.cover}
                alt=""
                onError={(e) => {
                  e.currentTarget.hidden = true
                }}
              />
            )}
          </b>
        </div>
        <div className="guide-copy" id={description}>
          <h3 ref={titleHint}>{title}</h3>
          {ready && <small ref={bylineHint}>{byline}</small>}
          <p>
            {blank && step > 0 && track
              ? cn(
                  '播放开始后，就能看歌词或收藏这首歌。',
                  'Start playback to explore lyrics and favorites.'
                )
              : last
                ? cn(
                    '试试底栏封面和爱心，下次就知道从哪里打开歌词和收藏。',
                    'Find the cover and heart in the bottom bar to open lyrics or save a song.'
                  )
                : ready
                  ? cn(
                      '回到歌曲所在行，点播放按钮，或选中后按 Enter。',
                      'Find this track in the list. Select Play or press Enter.'
                    )
                  : cn(
                      '从电脑中选择，或把歌曲拖到这里。添加后由你决定何时播放。',
                      'Choose a file or drop it here. You decide when to play it.'
                    )}
          </p>
        </div>
        <div className="row">
          {ready ? (
            <button className="pill primary" aria-describedby={description} onClick={pick}>
              <Icon name={fromQueue ? 'locatePlaying' : 'local'} size={16} />
              {fromQueue ? cn('定位当前曲目', 'Find in queue') : cn('打开本地音乐', 'Local music')}
            </button>
          ) : last ? (
            <button
              className="pill primary"
              aria-describedby={description}
              onClick={() => guide.explore(current)}
            >
              <Icon name="guideBar" size={16} />
              {cn('带我看底栏', 'Show player controls')}
            </button>
          ) : step > 0 ? (
            <button
              className="pill primary"
              aria-describedby={description}
              onClick={() => select(track ? 1 : 0)}
            >
              {track ? cn('先播放一首歌', 'Play a track first') : cn('先添加一首歌', 'Add a song first')}
              <ChevronRight />
            </button>
          ) : (
            <>
              <button
                className="pill primary"
                aria-describedby={description}
                disabled={task.busy}
                onClick={() => void guide.add('files')}
              >
                <Icon name="file" />
                {inline ? cn('添加歌曲文件', 'Add files') : cn('选择文件', 'Choose files')}
              </button>
              <button
                className="pill"
                aria-describedby={description}
                disabled={task.busy}
                onClick={() => void guide.add('folder')}
              >
                <Icon name="addFolder" />
                {cn('添加文件夹', 'Add folder')}
              </button>
            </>
          )}
          {(last || ready) && (
            <button className="pill" onClick={() => select(0)}>
              <Icon name="guideRestart" size={15} />
              {cn('从头开始', 'Start over')}
            </button>
          )}
        </div>
        {blank && task.phase === 'choose' && (
          <div className="guide-feedback" role="status">
            {task.busy && <BusyIcon />}{feedback(guide, en)}
          </div>
        )}
        {blank && task.folder && task.result?.kind === 'empty' && (
          <GuideSettingsLink en={en} page="local" settings={guide.settings} />
        )}
      </section>
      {blank && (
        <LibraryGuideLinks en={en} empty busy={task.busy} search={() => guide.show('search')} migrate={() => guide.settings('storage')} />
      )}
      {blank && <div className="guide-wall">
        <strong>{cn('封面墙布局','Cover layout')}</strong>
        <WallChoice en={en} value={s.prefs.wallSuite}
          change={wallSuite => send({type:'settings',patch:{wallSuite}})} />
      </div>}
      {!inline && <Shortcuts s={s} en={en} guide={guide} />}
    </div>
  )
}
