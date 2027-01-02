import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { LazyTail, ListEnd } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { useState, useRef, useEffect } from 'react'
import { Icon } from '../../ui/Controls'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
import type { Send } from '../../lib/appContract'
import type { Track } from '../../../../shared/model'
import { channels, firstParty } from '../../../../shared/sources'
import { ScoreLibrary } from './ScoreLibrary'
import { Comments, type OpenAuthor, type CommentOptions } from '../comments/Comments'
import { Choice, useDialogFocus } from '../../ui/Popups'
import { EmptyState } from '../../ui/EmptyState'
import { useItemMenu } from '../../ui/useItemMenu'
import '../player/tools.css'
import { SearchX } from 'lucide-react'

type Props = {
  scoreInstrument?: number
  onAuthor: OpenAuthor
  commentOptions: CommentOptions
  track: Track
  en: boolean
  tool: string
  close: () => void
  send: Send
}
export function TrackTools(props: Props) {
  const { track, en, tool, close } = props
  if (tool === 'comments')
    return (
      <Comments onAuthor={props.onAuthor} commentOptions={props.commentOptions} track={track} en={en} close={close} />
    )
  if (tool === 'sheets') return <ScoreLibrary {...props} />
  return <Browser {...props} />
}
function Browser({ track, en, tool, close, send, commentOptions }: Props) {
  const dialog = useDialogFocus<HTMLElement>(tool)
  const menu = useItemMenu()
  const cn = (a: string, b: string) => (en ? b : a)
  const [loading, busy] = useState(true),
    [failed, fail] = useState(false),
    [revision, retry] = useState(0)
  const [videos, results] = useState<Track[]>([]),
    [number, turn] = useState(1)
  const [missing, unavailable] = useState<string[]>([])
  const [source, station] = useState('ALL')
  const [hasMore, setMore] = useState(false)
  const generation = useRef(0)
  const query = [track.title, track.artist].filter(Boolean).join(' ').slice(0, 200)
  useEffect(() => {
    let alive = true
    setMore(false)
    turn(1)
    busy(true)
    fail(false)
    async function load() {
      const data = await api.discover('mv', query, 1, source, false, { tool: true })
      if (alive) {
        if (data.failed?.length && !data.songs.length) throw Error('No source available')
        unavailable(data.failed || [])
        results(data.songs.filter((t) => t.video))
        setMore(data.more !== false && !!data.songs.length)
      }
    }
    load()
      .catch(() => {
        if (alive) fail(true)
      })
      .finally(() => {
        if (alive) busy(false)
      })
    return () => {
      alive = false
      generation.current++
    }
  }, [track.id, query, source, revision])
  function playVideo(t: Track, i: number) {
    if (!firstParty.includes(t.source || '')) return send({ type: 'sourcePage', id: t.id })
    const local = (v: Track) => firstParty.includes(v.source || '')
    send({ type: 'play', ids: videos.filter(local).map((v) => v.id), index: videos.slice(0, i).filter(local).length })
    close()
  }
  async function moreVideos() {
    const key = generation.current
    const data = await api.discover('mv', query, number + 1, source, false, { tool: true })
    if (key !== generation.current) return
    if (data.failed?.length && !data.songs.length) throw Error('unavailable')
    const merged = appendPage(
      videos,
      data.songs.filter((t) => t.video),
      (t) => t.id
    )
    results(merged)
    unavailable(data.failed || [])
    setMore(merged !== videos && data.more !== false)
    turn(number + 1)
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!dialog.current || dialog.current.closest('[inert]')) return
      if (e.key === 'Escape' && !document.querySelector('.popup-menu')) {
        e.preventDefault()
        close()
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [close])
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className="dialog song-tools"
        ref={dialog}
        tabIndex={-1}
        aria-modal="true"
        role="dialog"
        aria-label="MV"
      >
        <div className="row">
          <h2>{cn('查找 MV', 'Find music videos')}</h2>
          <div className="grow" />
          <Btn title={cn('关闭', 'Close')} click={close}>
            <Icon name="close" />
          </Btn>
        </div>
        <div className="row tool-filter">
          <span>{query}</span>
          <select
            aria-label={cn('视频来源', 'Video source')}
            value={source}
            onChange={(e) => {
              station(e.target.value)
              turn(1)
            }}
          >
            <option value="ALL">{cn('全部音源', 'All sources')}</option>
            {['NC', 'KG', 'QQ', 'KW', 'BI', 'HK', 'YY'].map((id) => (
              <option key={id} value={id}>
                {channels[id as keyof typeof channels]}
              </option>
            ))}
          </select>
        </div>
        {/* 常规布局需要一条带封面的 MV、结束提示和回顶留位，分别为 91、64 和 60 像素。 */}
        <ListViewport en={en} className="body" data-return-min-height={91 + 64 + 60} key={source}>
          {loading ? (
            <p role="status"><BusyIcon />{cn('正在加载…', 'Loading…')}</p>
          ) : failed ? (
            <div role="alert">
              <p>{cn('暂时无法取得数据，请稍后重试。', 'Unable to load results.')}</p>
              <button className="pill" onClick={() => retry(revision + 1)}>
                <Icon name="refresh" size={16} />
                {cn('重试', 'Retry')}
              </button>
            </div>
          ) : videos.length ? (
            videos.map((t, i) => (
              <button
                key={t.id}
                className="tool-row"
                {...menu.bind(t.id)}
                onClick={() => playVideo(t, i)}
              >
                {menu.render(t.id, t.title, () => firstParty.includes(t.source || '') ? (
                  <>
                    <Choice icon="playVideo" click={() => playVideo(t, i)}>{cn('播放', 'Play')}</Choice>
                    <Choice icon="append" click={() => send({ type: 'append', ids: [t.id] })}>
                      {cn('追加到队尾', 'Append')}
                    </Choice>
                  </>
                ) : (
                  <Choice icon="external" click={() => playVideo(t, i)}>
                    {cn('打开来源网页', 'Open source page')}
                  </Choice>
                ))}
                {t.cover && <img loading="lazy" src={t.cover} alt="" />}
                <span>
                  <strong>{t.title}</strong>
                  <small>{[t.artist, t.source].filter(Boolean).join(' · ')}</small>
                </span>
                {firstParty.includes(t.source || '') ? (
                  <Icon name="playSolid" size={18} />
                ) : (
                  cn('原站', 'Website')
                )}
              </button>
            ))
          ) : (
            <EmptyState
              compact
              icon={SearchX}
              title={cn('没有匹配的视频', 'No videos found')}
              description={cn('可以换一个关键词或切换音源后重试。', 'Try another search phrase or source.')}
            />
          )}
          {!loading && !failed && (hasMore && number < 500 ? (
            <LazyTail key={number} en={en} load={moreVideos} auto={commentOptions.autoLoadNetworkPages} />
          ) : !hasMore && !missing.length && videos.length > 0 ? (
            <ListEnd en={en} kind="videos" />
          ) : null)}
        </ListViewport>
        <div className="row tool-footer">
          {!!missing.length && !loading && !failed && (
            <small data-tip={missing.join(' · ')}>
              {missing.length + cn(' 个来源暂不可用', ' sources unavailable')}
            </small>
          )}
        </div>
      </section>
    </div>
  )
}
