import { ListViewport } from '../../ui/ListViewport'
import { BusyIcon } from '../../ui/BusyIcon'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Track } from '../../../../shared/model'
import type { Sheet, SheetResult } from '../../../../shared/sheets'
import { api } from '../../audio/audio'
import { Btn } from '../../ui/Btn'
import type { Send } from '../../lib/appContract'
import { Icon } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import { Choice, useDialogFocus } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { instrumentName, KugouScore, ScoreChords } from './KugouScore'

type Props = { track: Track; en: boolean; close: () => void; send: Send; scoreInstrument?: number }
type Edition = { sheet: Sheet; level: string; adapted?: boolean }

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

function Reader({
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
          <button className="pill" onClick={() => retry(revision + 1)}>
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

export function ScoreLibrary({ track, en, close, send, scoreInstrument = 0 }: Props) {
  const dialog = useDialogFocus<HTMLElement>('sheets')
  const cn = (a: string, b: string) => (en ? b : a)
  const kg = track.source === 'KG'
  const [instrument, pick] = useState(scoreInstrument)
  const [filter, find] = useState('')
  const [clipsOnly, only] = useState(false)
  const [rows, list] = useState<Sheet[]>()
  const [failed, fail] = useState(false)
  const [revision, retry] = useState(0)
  const menu = useItemMenu()
  const [selected, select] = useState<Edition>()
  const [focusMode, focus] = useState(false)
  const [reading, read] = useState(false)
  const last = useRef<HTMLButtonElement | null>(null)
  const focusToggle = useRef<HTMLButtonElement>(null)
  const stage = useRef<HTMLElement>(null)
  const rail = useRef<HTMLElement>(null)
  useEffect(() => {
    let alive = true
    fail(false)
    api
      .sheets(track.id)
      .then((r) => {
        if (alive) list(r.rows)
      })
      .catch(() => {
        if (alive) fail(true)
      })
    return () => {
      alive = false
    }
  }, [track.id, revision])
  const matches = (rows || []).filter(
    (t) =>
      (!instrument || t.instrument === instrument) &&
      (!clipsOnly || !!t.levels?.length) &&
      [
        t.name,
        t.version,
        t.key,
        t.difficulty,
        t.chords,
        t.credit,
        t.instrument && instrumentName(t.instrument, en),
        t.chordSets?.basic.join(' '),
        t.chordSets?.advanced.join(' ')
      ]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase())
  )
  const preferred = matches.find((t) => !t.catalogueOnly) || matches.find((t) => t.chordSets) || matches[0]
  const edition = selected || (preferred && { sheet: preferred, level: preferred.id, adapted: false })
  const alternative =
    rows?.find((t) => t.instrument === 4 && t.levels?.length) ||
    rows?.find((t) => t.instrument === 1 && t.levels?.length)
  const pendingFocus = useRef<'list' | 'reader' | 'toggle' | undefined>(undefined)
  useLayoutEffect(() => {
    const target = pendingFocus.current
    pendingFocus.current = undefined
    if (target === 'reader') stage.current?.focus({ preventScroll: true })
    if (target === 'toggle' && focusToggle.current?.getClientRects().length) {
      focusToggle.current.focus({ preventScroll: true })
    } else if (target === 'list' || target === 'toggle') {
      const origin = last.current?.isConnected ? last.current : rail.current?.querySelector('input')
      origin?.focus({ preventScroll: true })
    }
  })
  const back = () => {
    pendingFocus.current = focusMode ? 'toggle' : 'list'
    if (edition?.adapted) select(undefined)
    focus(false)
    read(false)
  }
  const reset = () => {
    last.current = null
    select(undefined)
    focus(false)
    read(false)
  }
  const choose = (sheet: Sheet, adapted = false) => {
    select({ sheet, level: sheet.id, adapted })
    read(true)
    pendingFocus.current = 'reader'
  }
  useEffect(() => {
    function escape(e: KeyboardEvent) {
      if (
        e.key !== 'Escape' ||
        document.querySelector('.popup-menu') ||
        (e.target instanceof HTMLInputElement && e.target.type === 'search' && !!e.target.value) ||
        e.defaultPrevented ||
        e.isComposing ||
        !dialog.current ||
        dialog.current.closest('[inert]')
      )
        return
      e.preventDefault()
      if (focusMode || reading) back()
      else close()
    }
    window.addEventListener('keydown', escape, true)
    return () => window.removeEventListener('keydown', escape, true)
  }, [focusMode, reading, close])
  return (
    <div
      className="backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section
        className={
          'dialog song-tools score-library' + (reading ? ' reading' : '') + (focusMode ? ' focused' : '')
        }
        tabIndex={-1}
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={cn('曲谱', 'Sheet music')}
      >
        <div className="score-header">
          {reading && (
            <Btn title={cn('返回曲谱列表', 'Back to scores')} click={back}>
              <Icon name="back" />
            </Btn>
          )}
          {track.cover ? <img src={track.cover} alt="" /> : <Icon name="sheetMusic" size={28} />}
          <div className="score-heading">
            <h2>{track.title}</h2>
            <small>
              {[track.artist, cn('曲谱', 'Sheet music'), track.source].filter(Boolean).join(' · ')}
            </small>
          </div>
          {edition && (
            <button
              className="pill score-focus"
              ref={focusToggle}
              aria-pressed={focusMode}
              data-tip={focusMode ? cn('显示版本', 'Show editions') : undefined}
              onClick={() => {
                if (focusMode) back()
                else {
                  focus(true)
                  read(true)
                  stage.current?.focus()
                }
              }}
            >
              {cn('专注读谱', 'Focus view')}
            </button>
          )}
          <Btn
            title={cn('打开来源网页', 'Open source page')}
            click={() => send({ type: 'sourcePage', id: track.id })}
          >
            <Icon name="external" />
          </Btn>
          <Btn title={cn('关闭', 'Close')} click={close}>
            <Icon name="close" />
          </Btn>
        </div>
        <div className="score-workspace">
          <aside ref={rail} className="score-shelf" aria-label={cn('曲谱版本', 'Score editions')}>
            <div className="score-filters">
              <div className="score-row">
                <strong>{cn('曲谱版本', 'Editions')}</strong>
                <small>
                  {matches.length} / {rows?.length || 0}
                </small>
              </div>
              <ClearField
                searchIcon="search"
                aria-label={cn('筛选曲谱', 'Filter scores')}
                placeholder={cn('版本、调号、作者、和弦', 'Edition, key, author, chord')}
                value={filter}
                change={(v) => {
                  find(v)
                  reset()
                }}
                clearLabel={cn('清空筛选', 'Clear filter')}
              />
              {kg && (
                <div className="score-row">
                  <select
                    aria-label={cn('曲谱乐器', 'Score instrument')}
                    value={instrument}
                    onChange={(e) => {
                      pick(Number(e.target.value))
                      reset()
                    }}
                  >
                    {[0, 1, 2, 3, 4].map((n) => (
                      <option value={n} key={n}>
                        {instrumentName(n, en)}
                      </option>
                    ))}
                  </select>
                  <label>
                    <input
                      type="checkbox"
                      checked={clipsOnly}
                      onChange={(e) => {
                        only(e.target.checked)
                        reset()
                      }}
                    />
                    {cn('仅可预览', 'With preview')}
                  </label>
                </div>
              )}
            </div>
            <ListViewport en={en} className="score-editions">
              {matches.map((t) => {
                const active =
                  !edition?.adapted &&
                  (edition?.sheet.id === t.id || t.levels?.some((l) => l.id === edition?.level))
                const text =
                  t.catalogueOnly && t.chordSets
                    ? cn('查看和弦', 'Chord shapes')
                    : t.catalogueOnly
                      ? cn('资料', 'Details')
                      : t.levels?.length
                        ? cn('片段', 'Excerpt')
                        : t.pages
                          ? t.pages + cn(' 页', ' pages')
                          : cn('预览', 'Preview')
                return (
                  <button
                    key={t.id}
                    className="tool-row"
                    {...menu.bind(t.id)}
                    aria-pressed={!!active}
                    onClick={(e) => {
                      last.current = e.currentTarget
                      choose(t)
                    }}
                  >
                    {menu.render(t.id, t.name, (row) => (
                      <>
                        <Choice icon="sheetMusic" click={() => {
                          last.current = row as HTMLButtonElement
                          choose(t)
                        }}>{cn('打开曲谱', 'Open score')}</Choice>
                        <Choice icon="external" click={() => send({ type: 'sourcePage', id: track.id })}>
                          {cn('打开来源网页', 'Open source page')}
                        </Choice>
                      </>
                    ))}
                    {t.cover ? <img src={t.cover} loading="lazy" alt="" /> : null}
                    <span>
                      <small>{t.instrument ? instrumentName(t.instrument, en) : t.version}</small>
                      <strong>{t.name}</strong>
                      <small>
                        {[
                          kg ? t.version : '',
                          t.key,
                          t.chords,
                          t.bpm ? t.bpm + ' BPM' : '',
                          kg ? '' : t.difficulty,
                          t.credit
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    <em>{text}</em>
                  </button>
                )
              })}
            </ListViewport>
          </aside>
          <section
            className="score-stage body"
            tabIndex={-1}
            ref={stage}
            aria-label={cn('读谱', 'Score reader')}
          >
            {failed ? (
              <div className="score-message" role="alert">
                <p>{cn('曲谱服务暂时不可用', 'Score service unavailable')}</p>
                <button className="pill" onClick={() => retry(revision + 1)}>
                  {cn('重试', 'Retry')}
                </button>
              </div>
            ) : !rows ? (
              <p role="status" className="score-message">
                <BusyIcon />{cn('正在查询曲谱…', 'Finding scores…')}
              </p>
            ) : edition ? (
              <Reader
                key={edition.level + String(edition.adapted)}
                track={track}
                en={en}
                edition={edition}
                choose={choose}
                alternative={edition.sheet.instrument === 2 ? alternative : undefined}
              />
            ) : (
              <div className="score-message" role="status">
                <Icon name="sheetMusic" size={36} />
                <strong>{cn('没有匹配的曲谱', 'No sheet music found')}</strong>
                {!!rows.length && (
                  <button
                    className="pill"
                    onClick={() => {
                      only(false)
                      pick(0)
                      find('')
                      reset()
                    }}
                  >
                    {cn('清除筛选', 'Clear filters')}
                  </button>
                )}
              </div>
            )}
          </section>
        </div>
      </section>
    </div>
  )
}
