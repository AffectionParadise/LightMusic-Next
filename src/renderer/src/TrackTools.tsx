import { useState, useEffect } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Music2, Play, X, ZoomIn, ZoomOut } from 'lucide-react'
import { api } from './audio'
import { Btn, type Send } from './App'
import type { Track } from '../../shared/model'
import { channels, firstParty } from '../../shared/sources'
import { type Sheet } from '../../shared/sheets'
import { Comments } from './Comments'
import { useDialogFocus } from './Popups'
import './tools.css'

type Props = { track: Track; en: boolean; tool: string; close: () => void; send: Send }
export function TrackTools(props: Props) {
  const { track, en, tool, close } = props
  if (tool === 'comments') return <Comments track={track} en={en} close={close} />
  return <Browser {...props} />
}
function Browser({ track, en, tool, close, send }: Props) {
  const dialog = useDialogFocus<HTMLElement>(tool)
  const cn = (a: string, b: string) => (en ? b : a)
  const [loading, busy] = useState(true),
    [failed, fail] = useState(false),
    [revision, retry] = useState(0)
  const [rows, list] = useState<Sheet[]>([]),
    [selected, select] = useState<Sheet>()
  const [images, preview] = useState<string[]>([]),
    [index, page] = useState(0),
    [zoom, scale] = useState(1)
  const [videos, results] = useState<Track[]>([]),
    [number, turn] = useState(1),
    [filter, find] = useState('')
  const [missing, unavailable] = useState<string[]>([])
  const [source, station] = useState('ALL')
  const video = tool === 'mv'
  const query = [track.title, track.artist].filter(Boolean).join(' ').slice(0, 200)
  useEffect(() => {
    let alive = true
    busy(true)
    fail(false)
    async function load() {
      if (video) {
        const data = await api.discover('mv', query, number, source)
        if (alive) {
          if (data.failed?.length && !data.songs.length) throw Error('No source available')
          unavailable(data.failed || [])
          results(data.songs.filter((t) => t.video))
        }
      } else {
        const data = await api.sheets(track.id, selected?.id)
        if (alive) {
          if (!selected) list(data.rows)
          else preview(data.images)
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
    }
  }, [track.id, query, video, number, source, selected, revision])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (!dialog.current || dialog.current.closest('[inert]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        if (selected) select(undefined)
        else close()
      }
      if (!selected) return
      if (e.key === 'ArrowLeft') page((i) => Math.max(0, i - 1))
      if (e.key === 'ArrowRight') page((i) => Math.max(0, Math.min(images.length - 1, i + 1)))
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [selected, close, images.length])
  const filtered = rows.filter((t) =>
    [t.name, t.version, t.key, t.chords, t.difficulty, t.credit]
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
        <div className="body" key={selected?.id || number}>
          {loading ? (
            <p role="status">{cn('正在加载…', 'Loading…')}</p>
          ) : failed ? (
            <div role="alert">
              <p>{cn('暂时无法取得数据，请稍后重试。', 'Unable to load results.')}</p>
              <button className="pill" onClick={() => retry(revision + 1)}>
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
            images.length ? (
              <div className="score-view" key={index}>
                <img
                  alt={selected.name + ' · ' + (index + 1)}
                  src={images[index]}
                  style={{ width: zoom * 100 + '%' }}
                />
              </div>
            ) : (
              <p>{cn('来源未提供可公开预览的谱页。', 'No public preview pages are available.')}</p>
            )
          ) : filtered.length ? (
            filtered.map((t) => (
              <button
                className="tool-row"
                key={t.id}
                onClick={() => {
                  next(0)
                  preview([])
                  busy(true)
                  select(t)
                }}
              >
                {t.cover ? <img src={t.cover} alt="" loading="lazy" /> : <Music2 />}
                <span>
                  <strong>{t.name}</strong>
                  <small>
                    {[t.version, t.difficulty, t.key, t.chords, t.bpm ? t.bpm + ' BPM' : '', t.credit]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                {t.pages > 0 && <small>{t.pages + cn(' 页', ' pages')}</small>}
                <ChevronRight />
              </button>
            ))
          ) : (
            <p>{cn('没有匹配的曲谱', 'No sheet music found')}</p>
          )}
        </div>
        <div className="row tool-footer">
          {video ? (
            <>
              {!!missing.length && !loading && !failed && (
                <small title={missing.join(' · ')}>
                  {missing.length + cn(' 个来源暂不可用', ' sources unavailable')}
                </small>
              )}
              <Btn
                disabled={number <= 1 || loading}
                title={cn('上一页', 'Previous page')}
                click={() => turn(number - 1)}
              >
                <ChevronLeft />
              </Btn>
              {number}
              <Btn
                title={cn('下一页', 'Next page')}
                disabled={!videos.length || loading || number >= 500}
                click={() => turn(number + 1)}
              >
                <ChevronRight />
              </Btn>
            </>
          ) : selected && images.length > 0 && !loading ? (
            <>
              <Btn title={cn('上一页', 'Previous page')} disabled={!index} click={() => next(index - 1)}>
                <ChevronLeft />
              </Btn>
              {index + 1} / {images.length}
              <Btn
                title={cn('下一页', 'Next page')}
                disabled={index >= images.length - 1}
                click={() => next(index + 1)}
              >
                <ChevronRight />
              </Btn>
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
              {cn('打开来源网页', 'Open source page')}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
