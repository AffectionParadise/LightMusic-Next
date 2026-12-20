import { LazyTail } from '../../ui/LazyTail'
import { appendPage } from '../../../../core/appendPage'
import { Fragment, useState, useRef, useEffect } from 'react'
import { Icon } from '../../ui/Controls'
import { ArrowLeft, ChevronRight, Play, X, ZoomIn, ZoomOut, ExternalLink, RefreshCw } from 'lucide-react'
import { api } from '../../audio/audio'
import { Btn, type Send } from '../../App'
import type { Track } from '../../../../shared/model'
import { channels, firstParty } from '../../../../shared/sources'
import { type Sheet } from '../../../../shared/sheets'
import { instrumentName, KugouScore, ScoreChords } from './KugouScore'
import { Comments, type OpenAuthor } from '../comments/Comments'
import { useDialogFocus } from '../../ui/Popups'
import '../player/tools.css'

type Props = {
  scoreInstrument?: number
  onAuthor: OpenAuthor
  pageSize: number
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
      <Comments onAuthor={props.onAuthor} pageSize={props.pageSize} track={track} en={en} close={close} />
    )
  return <Browser {...props} />
}
function Browser({ track, en, tool, close, send, scoreInstrument = 0 }: Props) {
  const dialog = useDialogFocus<HTMLElement>(tool)
  const cn = (a: string, b: string) => (en ? b : a)
  const [loading, busy] = useState(true),
    [failed, fail] = useState(false),
    [revision, retry] = useState(0)
  const [rows, list] = useState<Sheet[]>([]),
    [selected, select] = useState<Sheet>()
  const [xml, setXml] = useState(''),
    [level, setLevel] = useState(''),
    [instrument, setInstrument] = useState(scoreInstrument),
    [clipsOnly, setClipsOnly] = useState(false)
  const catalogue = useRef('')
  const lastScore = useRef('')
  const [images, preview] = useState<string[]>([]),
    [index, page] = useState(0),
    [zoom, scale] = useState(1)
  const [videos, results] = useState<Track[]>([]),
    [number, turn] = useState(1),
    [filter, find] = useState('')
  const [missing, unavailable] = useState<string[]>([])
  const [source, station] = useState('ALL')
  const [hasMore, setMore] = useState(false)
  const generation = useRef(0)
  const scoreView = useRef<HTMLDivElement>(null)
  const video = tool === 'mv'
  const kugou = !video && track.source === 'KG'
  const levelName = (n: number) => cn('级别 ', 'Level ') + n
  const query = [track.title, track.artist].filter(Boolean).join(' ').slice(0, 200)
  useEffect(() => {
    let alive = true
    setMore(false)
    turn(1)
    busy(true)
    fail(false)
    async function load() {
      if (kugou && !selected && catalogue.current === track.id) return
      if (video) {
        const data = await api.discover('mv', query, 1, source, false, { tool: true })
        if (alive) {
          if (data.failed?.length && !data.songs.length) throw Error('No source available')
          unavailable(data.failed || [])
          results(data.songs.filter((t) => t.video))
          setMore(data.more !== false && !!data.songs.length)
        }
      } else {
        const data = await api.sheets(track.id, selected ? level || selected.id : undefined)
        if (alive) {
          if (!selected) {
            catalogue.current = track.id
            list(data.rows)
          } else {
            setXml(data.musicXml || '')
            preview(data.images)
          }
        }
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
  }, [track.id, query, video, source, selected, level, revision, kugou])
  useEffect(() => {
    if (!kugou || loading) return
    if (selected) dialog.current?.querySelector<HTMLElement>('.kg-score')?.focus()
    else if (lastScore.current) {
      dialog.current?.querySelector<HTMLElement>('[data-score="' + lastScore.current + '"]')?.focus()
      lastScore.current = ''
    }
  }, [selected, loading, kugou])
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
      if (e.key === 'Escape') {
        e.preventDefault()
        if (selected) select(undefined)
        else close()
      }
      if (!selected || kugou) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        const n = Math.max(0, Math.min(images.length - 1, index + (e.key === 'ArrowLeft' ? -1 : 1)))
        const img = scoreView.current?.children[n] as HTMLElement | undefined
        if (img && scoreView.current) {
          scoreView.current.scrollTop = img.offsetTop
          page(n)
        }
      }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [selected, close, images.length, index, kugou])
  const filtered = rows.filter(
    (t) =>
      (!instrument || t.instrument === instrument) &&
      (!clipsOnly || !!t.levels?.length) &&
      [
        t.name,
        t.version,
        t.key,
        t.chords,
        t.difficulty,
        t.credit,
        t.instrument && instrumentName(t.instrument, en),
        t.chordSets?.basic.join(' '),
        t.chordSets?.advanced.join(' ')
      ]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
  )
  const next = (n: number) => {
    page(n)
    scale(1)
  }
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
        aria-label={video ? 'MV' : cn('曲谱', 'Sheet music')}
      >
        <div className="row">
          {selected && (
            <Btn title={cn('返回曲谱列表', 'Back to scores')} click={() => select(undefined)}>
              <ArrowLeft />
            </Btn>
          )}
          <h2>
            {selected?.name || (video ? cn('查找 MV', 'Find music videos') : cn('曲谱', 'Sheet music'))}
          </h2>
          <div className="grow" />
          <Btn title={cn('关闭', 'Close')} click={close}>
            <X />
          </Btn>
        </div>
        <div className="row tool-filter">
          <span>{query}</span>
          {video ? (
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
          ) : (
            !selected && (
              <input
                aria-label={cn('筛选曲谱', 'Filter scores')}
                placeholder={cn('版本、调号或难度', 'Version, key or level')}
                value={filter}
                onChange={(e) => find(e.target.value)}
              />
            )
          )}
        </div>
        {kugou && rows.length > 0 && (
          <div className="row kg-score-controls">
            {!selected ? (
              <>
                <select
                  aria-label={cn('曲谱乐器', 'Score instrument')}
                  value={instrument}
                  onChange={(e) => setInstrument(Number(e.target.value))}
                >
                  {[0, 1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {instrumentName(n, en)}
                    </option>
                  ))}
                </select>
                <label>
                  <input
                    type="checkbox"
                    checked={clipsOnly}
                    onChange={(e) => setClipsOnly(e.target.checked)}
                  />
                  {cn('仅可预览', 'With preview')}
                </label>
              </>
            ) : (
              <>
                <strong>{selected.instrument && instrumentName(selected.instrument, en)}</strong>
                <select
                  aria-label={cn('预览级别', 'Preview level')}
                  value={level}
                  onChange={(e) => {
                    setXml('')
                    busy(true)
                    setLevel(e.target.value)
                  }}
                >
                  {selected.levels?.map((l) => (
                    <option key={l.id} value={l.id}>
                      {levelName(l.level)}
                    </option>
                  ))}
                </select>
                <small>
                  {cn('公开片段 · 按 MusicXML 排版', 'Public excerpt · MusicXML')}
                  {selected.instrument === 4 && cn('（五线谱）', ' (staff notation)')}
                </small>
              </>
            )}
          </div>
        )}
        <div className="body" key={selected?.id || source}>
          {loading ? (
            <p role="status">{cn('正在加载…', 'Loading…')}</p>
          ) : failed ? (
            <div role="alert">
              <p>{cn('暂时无法取得数据，请稍后重试。', 'Unable to load results.')}</p>
              <button className="pill" onClick={() => retry(revision + 1)}>
                <RefreshCw size={16} aria-hidden />
                {cn('重试', 'Retry')}
              </button>
            </div>
          ) : video ? (
            videos.length ? (
              videos.map((t, i) => (
                <button
                  key={t.id + i}
                  className="tool-row"
                  onClick={() => {
                    if (!firstParty.includes(t.source || '')) send({ type: 'sourcePage', id: t.id })
                    else {
                      send({
                        type: 'play',
                        ids: videos.filter((v) => firstParty.includes(v.source || '')).map((v) => v.id),
                        index: videos.slice(0, i).filter((v) => firstParty.includes(v.source || '')).length
                      })
                      close()
                    }
                  }}
                >
                  {t.cover && <img loading="lazy" src={t.cover} alt="" />}
                  <span>
                    <strong>{t.title}</strong>
                    <small>{[t.artist, t.source].filter(Boolean).join(' · ')}</small>
                  </span>
                  {firstParty.includes(t.source || '') ? <Play /> : cn('原站', 'Website')}
                </button>
              ))
            ) : (
              <p>{cn('没有匹配的视频', 'No videos found')}</p>
            )
          ) : selected ? (
            xml ? (
              <KugouScore xml={xml} en={en} zoom={zoom} />
            ) : images.length ? (
              <div
                className="score-view"
                ref={scoreView}
                onScroll={(e) => {
                  const root = e.currentTarget,
                    y = root.scrollTop + root.clientHeight / 2
                  const i = Array.from(root.children).findIndex((t) => {
                    const img = t as HTMLElement
                    return img.offsetTop + img.offsetHeight > y
                  })
                  if (i >= 0) page(i)
                }}
              >
                {images.map((src, i) => (
                  <img
                    key={src + i}
                    loading="lazy"
                    decoding="async"
                    alt={selected.name + ' · ' + (i + 1)}
                    src={src}
                    style={{ width: zoom * 100 + '%' }}
                  />
                ))}
              </div>
            ) : (
              <p>{cn('来源未提供可公开预览的谱页。', 'No public preview pages are available.')}</p>
            )
          ) : filtered.length ? (
            filtered.map((t) => (
              <Fragment key={t.id}>
                <button
                  className="tool-row"
                  data-score={kugou ? t.id : undefined}
                  aria-disabled={t.catalogueOnly}
                  onClick={() => {
                    if (t.catalogueOnly) return
                    lastScore.current = t.id
                    setLevel(t.levels?.length ? t.id : '')
                    setXml('')
                    next(0)
                    preview([])
                    busy(true)
                    select(t)
                  }}
                >
                  {t.cover ? <img src={t.cover} alt="" loading="lazy" /> : <Icon name="sheetMusic" />}
                  <span>
                    <strong>
                      {t.instrument ? instrumentName(t.instrument, en) + ' · ' : ''}
                      {t.name}
                    </strong>
                    <small>
                      {[
                        t.version,
                        kugou && t.difficulty ? levelName(Number(t.difficulty)) : t.difficulty,
                        t.key,
                        t.chords,
                        t.bpm ? t.bpm + ' BPM' : '',
                        t.credit
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  {t.pages > 0 && <small>{t.pages + cn(' 页', ' pages')}</small>}
                  {!!t.levels?.length && <small>{cn('预览片段', 'Preview excerpt')}</small>}
                  {t.catalogueOnly ? (
                    <small>{cn('仅曲谱资料，暂无公开预览', 'Details only, no public preview')}</small>
                  ) : (
                    <ChevronRight />
                  )}
                </button>
                {t.chordSets && <ScoreChords sets={t.chordSets} en={en} />}
              </Fragment>
            ))
          ) : (
            <p>{cn('没有匹配的曲谱', 'No sheet music found')}</p>
          )}
          {video && hasMore && !loading && !failed && number < 500 && (
            <LazyTail key={number} en={en} load={moreVideos} />
          )}
        </div>
        <div className="row tool-footer">
          {video ? (
            <>
              {!!missing.length && !loading && !failed && (
                <small data-tip={missing.join(' · ')}>
                  {missing.length + cn(' 个来源暂不可用', ' sources unavailable')}
                </small>
              )}
            </>
          ) : selected && (xml || images.length > 0) && !loading ? (
            <>
              {xml ? zoom * 100 + '%' : (index + 1) + ' / ' + images.length}
              <Btn title={cn('缩小', 'Zoom out')} disabled={zoom <= 0.5} click={() => scale(zoom - 0.25)}>
                <ZoomOut />
              </Btn>
              <Btn title={cn('放大', 'Zoom in')} disabled={zoom >= 3} click={() => scale(zoom + 0.25)}>
                <ZoomIn />
              </Btn>
            </>
          ) : null}
          <div className="grow" />
          {!video && (
            <button className="pill" onClick={() => send({ type: 'sourcePage', id: track.id })}>
              <ExternalLink size={16} aria-hidden />
              {cn('打开来源网页', 'Open source page')}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
