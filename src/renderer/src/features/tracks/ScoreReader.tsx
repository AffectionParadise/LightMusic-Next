import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useRef, useState } from 'react'
import type { Track } from '../../../../shared/model'
import type { Sheet, SheetResult } from '../../../../shared/sheets'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { instrumentName, KugouScore, ScoreChords } from './KugouScore'

export type Edition = { sheet: Sheet; level: string; adapted?: boolean }

function levelLabel(instrument: number | undefined, n: number, en: boolean) {
  const names =
    instrument === 1
      ? en
        ? ['Intermediate', 'Advanced', 'Basic']
        : ['中级', '进阶', '基础']
      : en
        ? ['Basic', 'Advanced']
        : ['基础', '进阶']
  return names[n] || (en ? 'Level ' : '级别 ') + n
}

function Gallery({
  images,
  name,
  zoom,
  en
}: {
  images: string[]
  name: string
  zoom: number
  en: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        !ref.current ||
        ref.current.closest('[inert]') ||
        (e.target as HTMLElement)?.closest?.('input,select') ||
        !['ArrowLeft', 'ArrowRight'].includes(e.key)
      )
        return
      e.preventDefault()
      const n = Math.min(images.length - 1, Math.max(0, page + (e.key === 'ArrowLeft' ? -1 : 1)))
      const img = ref.current.children[n] as HTMLElement
      if (img) ref.current.scrollTop = img.offsetTop
      setPage(n)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [page, images])
  return (
    <>
      <small className="score-page-count">
        {en ? 'Page ' : '第 '}
        {page + 1} / {images.length}
        {en ? '' : ' 页'}
      </small>
      <div
        className="score-view"
        tabIndex={0}
        ref={ref}
        onScroll={(e) => {
          const root = e.currentTarget,
            y = root.scrollTop + root.clientHeight / 2
          const n = Array.from(root.children).findIndex((t) => {
            const el = t as HTMLElement
            return el.offsetTop + el.offsetHeight > y
          })
          if (n >= 0) setPage(n)
        }}
      >
        {images.map((src, i) => (
          <img
            key={src + i}
            loading="lazy"
            decoding="async"
            alt={name + ' · ' + (i + 1)}
            src={src}
            style={{ width: zoom * 100 + '%' }}
          />
        ))}
      </div>
    </>
  )
}

export function Reader({
  edition,
  track,
  en,
  alternative,
  choose
}: {
  edition: Edition
  track: Track
  en: boolean
  alternative?: Sheet
  choose: (s: Sheet, adapted?: boolean) => void
}) {
  const { sheet, level, adapted } = edition
  const cn = (a: string, b: string) => (en ? b : a)
  const [zoom, scale] = useState(1)
  const [data, setData] = useState<SheetResult>()
  const [failed, fail] = useState(false)
  const [revision, retry] = useState(0)
  useEffect(() => {
    if (sheet.catalogueOnly) return
    let alive = true
    fail(false)
    api
      .sheets(track.id, level)
      .then((d) => {
        if (alive) setData(d)
      })
      .catch(() => {
        if (alive) fail(true)
      })
    return () => {
      alive = false
    }
  }, [track.id, level, revision, sheet])
  const canZoom = !!(data?.musicXml || data?.images.length)
  return (
    <>
      <div className="score-tools">
        <div className="score-heading">
          <strong>
            {adapted ? cn('尤克里里转配', 'Ukulele arrangement') : sheet.version || sheet.name}
          </strong>
          <small>
            {[
              adapted
                ? cn('依据同曲公开片段', 'From the same recording’s excerpt')
                : sheet.instrument
                  ? instrumentName(sheet.instrument, en)
                  : '',
              sheet.key,
              sheet.credit
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        {!!sheet.levels?.length && (
          <select
            aria-label={cn('预览级别', 'Preview level')}
            value={level}
            onChange={(e) => choose({ ...sheet, id: e.target.value }, adapted)}
          >
            {sheet.levels.map((l) => (
              <option key={l.id} value={l.id}>
                {levelLabel(sheet.instrument, l.level, en)}
              </option>
            ))}
          </select>
        )}
        {canZoom && (
          <div className="score-zoom">
            <Btn title={cn('缩小', 'Zoom out')} disabled={zoom <= 0.5} click={() => scale(zoom - 0.25)}>
              <Icon name="zoomOut" />
            </Btn>
            <button
              aria-label={cn('重置缩放', 'Reset zoom')}
              data-tip={cn('重置缩放', 'Reset zoom')}
              onClick={() => scale(1)}
            >
              {zoom * 100}%
            </button>
            <Btn title={cn('放大', 'Zoom in')} disabled={zoom >= 3} click={() => scale(zoom + 0.25)}>
              <Icon name="zoomIn" />
            </Btn>
          </div>
        )}
      </div>
      {sheet.catalogueOnly ? (
        <div className="score-info" tabIndex={0}>
          {sheet.chordSets ? (
            <>
              <ScoreChords sets={sheet.chordSets} en={en} />
              {alternative && (
                <button className="pill" onClick={() => choose(alternative, true)}>
                  {cn('按同曲公开片段查看伴奏', 'Arrange a public excerpt for ukulele')}
                </button>
              )}
            </>
          ) : (
            <div className="score-message">
              <Icon name="sheetMusic" size={34} />
              <strong>{sheet.name}</strong>
              <p>{cn('仅曲谱资料，暂无公开预览', 'Details only, no public preview')}</p>
            </div>
          )}
        </div>
      ) : failed ? (
        <div className="score-message" role="alert">
          <p>{cn('暂时无法打开这份曲谱。', 'Unable to open this score.')}</p>
          <button className="pill" onClick={(event) => {
            event.currentTarget.closest<HTMLElement>('.score-stage')?.focus({ preventScroll: true })
            retry(revision + 1)
          }}>
            {cn('重试', 'Retry')}
          </button>
        </div>
      ) : !data ? (
        <p className="score-message" role="status">
          <BusyIcon />{cn('正在加载谱面…', 'Loading score…')}
        </p>
      ) : data.musicXml ? (
        <KugouScore
          xml={data.musicXml}
          zoom={zoom}
          en={en}
          title={track.title}
          by={track.artist}
          instrument={sheet.instrument}
          uke={adapted}
        />
      ) : data.images.length ? (
        <Gallery name={sheet.name} images={data.images} zoom={zoom} en={en} />
      ) : (
        <p className="score-message">
          {cn('来源未提供可公开预览的谱页。', 'No public preview pages are available.')}
        </p>
      )}
    </>
  )
}
