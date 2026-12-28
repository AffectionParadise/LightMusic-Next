import { ListViewport } from '../../ui/ListViewport'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type KeyboardEvent,
  type RefObject
} from 'react'
import { canPlaceLyric, readLyricClock, type LyricGap, type lyricGaps } from '../../../../core/lyricSync'
import { stamp } from '../../../../core/neteaseLyrics'
import { timestamp } from '../../../../shared/model'
import { Lyrics } from './lyrics'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { FieldClear, FilterInput, useSearchHint } from '../../ui/Inputs'
import { Segments } from '../../ui/Segments'

type Props = ComponentProps<typeof Lyrics> & {
  title: string
  review: ReturnType<typeof lyricGaps>
  close: () => void
}

const narrowLayout = matchMedia('(max-width: 650px), (max-height: 405px)')
function watchLayout(changed: () => void) {
  narrowLayout.addEventListener('change', changed)
  return () => narrowLayout.removeEventListener('change', changed)
}

function category(gap: LyricGap, en: boolean) {
  if (gap.kind === 'section') return en ? 'Section' : '段落标记'
  if (gap.kind === 'tag') return en ? 'Other tag' : '其他标签'
  return en ? 'Missing time' : '缺少时间'
}

function highlight(text: string, query: string) {
  if (!query) return text
  const at = text.toLowerCase().indexOf(query)
  return at < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + query.length)}</mark>
      {text.slice(at + query.length)}
    </>
  )
}

const rowHeight = 62
type Match = { gap: LyricGap; index: number; location: string }

function GapSearch({
  field,
  search,
  filter,
  en
}: {
  field: RefObject<HTMLInputElement | null>
  search: string
  filter: (value: string) => void
  en: boolean
}) {
  const hint = useSearchHint(
    field,
    en ? 'Find lyrics or #line' : '搜索歌词或 #行号',
    en ? 'Find untimed lyrics' : '搜索未同步歌词',
    en ? 'Find' : '搜索'
  )
  return (
    <span className="clear-field filter">
      <Icon name="lyricSearch" />
      <FilterInput
        {...hint}
        ref={field}
        value={search}
        onValue={filter}
        spellCheck={false}
        autoComplete="off"
        maxLength={180}
      />
      <FieldClear visible={!!search} label={en ? 'Clear search' : '清空搜索'} onClear={() => filter('')} />
    </span>
  )
}

// 即使文档只有一句带时标的歌词也限制行数。
function Matches({
  rows,
  current,
  select,
  en,
  query
}: {
  rows: Match[]
  current: number
  select: (index: number) => void
  en: boolean
  query: string
}) {
  const host = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState(0)
  const first = Math.min(start, Math.max(0, rows.length - 20))
  useLayoutEffect(() => {
    const list = host.current
    if (!list) return
    const reveal = () => {
      if (!list.clientHeight) return
      const y = current * rowHeight
      if (y < list.scrollTop) list.scrollTop = y
      else if (y + rowHeight > list.scrollTop + list.clientHeight)
        list.scrollTop = y + rowHeight - list.clientHeight
      setStart(Math.max(0, Math.floor(list.scrollTop / rowHeight) - 4))
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    return () => observer.disconnect()
  }, [current, query, rows.length])
  return (
    <ListViewport
      en={en}
      className="sync-results"
      ref={host}
      role="listbox"
      aria-label={en ? 'Untimed lines' : '未同步行'}
      tabIndex={0}
      aria-activedescendant={current >= first && current < first + 20 ? 'gap-' + current : undefined}
      onScroll={(e) => setStart(Math.max(0, Math.floor(e.currentTarget.scrollTop / rowHeight) - 4))}
    >
      <div style={{ height: rows.length * rowHeight }}>
        {rows.slice(first, first + 20).map(({ gap, location }, i) => {
          const pos = i + first
          return (
            <div
              key={gap.number}
              role="option"
              aria-selected={pos === current}
              id={'gap-' + pos}
              aria-posinset={pos + 1}
              aria-setsize={rows.length}
              style={{ top: pos * rowHeight, height: rowHeight }}
              onClick={() => {
                select(pos)
                host.current?.focus({ preventScroll: true })
              }}
            >
              <span className="sync-ordinal">{String(gap.number).padStart(2, '0')}</span>
              <span className="sync-result-text">
                <strong dir="auto">{highlight(gap.text, query)}</strong>
                <small>
                  {category(gap, en)} · {location}
                </small>
              </span>
            </div>
          )
        })}
      </div>
    </ListViewport>
  )
}

function Timing({
  gap,
  index,
  en,
  s,
  time,
  total,
  applied
}: Pick<Props, 'en' | 's' | 'time' | 'total'> & {
  gap: LyricGap
  index: number
  applied: () => void
}) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const ms = readLyricClock(value)
  const offset = s.prefs.offset
  const valid = ms !== undefined && canPlaceLyric(gap, ms, total, offset)
  const cn = (zh: string, english: string) => (en ? english : zh)
  const edit = (text: string) => {
    setValue(text)
    setFailed(false)
  }
  const apply = async () => {
    if (!valid || busy || !s.lyricRevision) return
    setBusy(true)
    try {
      const reply = await window.light.send({
        type: 'placeLyric',
        session: s.session,
        revision: s.lyricRevision,
        index,
        ms
      })
      if (reply === 'ok') applied()
      else setFailed(true)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const hint = s.loadingLyrics
    ? cn('歌词加载中，请稍候。', 'Waiting for lyrics to load.')
    : failed
      ? cn('未能应用，请重新核对当前歌词。', 'Could not apply. Check the current lyrics.')
      : !value
        ? cn('仅本次播放生效，原文件保持不变。', 'For this session only. The source file stays unchanged.')
        : ms === undefined
          ? cn('请使用分:秒.毫秒，例如 01:24.500。', 'Use mm:ss.mmm, for example 01:24.500.')
          : !valid
            ? cn(
                '时间需在歌曲范围内，且位于相邻两句之间。',
                'Choose a time within the song and between the surrounding lines.'
              )
            : cn('对应播放时间 ', 'Playback position ') +
              stamp(Math.round(ms - offset * 1000)).slice(1, -1) +
              cn(' · 仅本次播放', ' · This session only')
  return (
    <div className="sync-timing">
      <div className="sync-timing-label">
        <Icon name="lyricTiming" size={16} />
        {cn('补充时间标签', 'Set line timing')}
      </div>
      <div className="sync-actions">
        <input
          className="pattern"
          aria-label={cn('歌词时间标签', 'Lyric timestamp')}
          spellCheck={false}
          autoComplete="off"
          placeholder="00:00.000"
          maxLength={14}
          value={value}
          disabled={busy}
          onChange={(e) => edit(e.target.value)}
          aria-invalid={!!value && !valid}
          aria-describedby="sync-feedback"
        />
        <button
          type="button"
          className="pill"
          disabled={busy || time + offset < 0}
          onClick={() => edit(stamp(Math.round((time + offset) * 1000)).slice(1, -1))}
        >
          <Icon name="seekLine" size={15} />
          {cn('取当前时间', 'Use playhead')}
        </button>
        <button
          type="button"
          className="pill primary"
          disabled={!valid || busy || !s.lyricRevision || s.loadingLyrics}
          onClick={() => void apply()}
        >
          <Icon name="apply" size={15} />
          {cn('应用', 'Apply')}
        </button>
      </div>
      <small id="sync-feedback" role="status" data-invalid={failed || (!!value && !valid) || undefined}>
        {hint}
      </small>
    </div>
  )
}

export function FoliaSync(props: Props) {
  const { review, title, s, time, total, en, close, send, open } = props
  const cn = (zh: string, english: string) => (en ? english : zh)
  const [read, setRead] = useState(false)
  const [search, setSearch] = useState('')
  const [chosen, choose] = useState(0)
  const [picked, setPicked] = useState(false)
  const [onlyText, setOnlyText] = useState(false)
  const [confirmed, setConfirmed] = useState<number>()
  const compact = useSyncExternalStore(watchLayout, () => narrowLayout.matches)
  const searchRef = useRef<HTMLInputElement>(null)
  const stepRef = useRef<HTMLDivElement>(null)
  const query = search.trim().toLowerCase()
  const offset = s.prefs.offset
  const { gaps, timed } = review
  const items = useMemo(
    () =>
      gaps.map((gap, index) => ({
        gap,
        index,
        location: gap.previous
          ? (en ? 'After ' : '') + timestamp(Math.max(0, gap.previous.time - offset)) + (en ? '' : ' 后')
          : en
            ? 'Beginning'
            : '开头'
      })),
    [gaps, en, offset]
  )
  const textRows = useMemo(() => items.filter(({ gap }) => gap.kind === 'text'), [items])
  const hasTags = textRows.length > 0 && textRows.length !== items.length
  const source = onlyText && hasTags ? textRows : items
  const rows = useMemo(
    () =>
      !query
        ? source
        : source.filter(
            ({ gap, location }) =>
              gap.text.toLowerCase().includes(query) ||
              category(gap, en).toLowerCase() === query ||
              (query.includes(':') && location.includes(query)) ||
              '#' + gap.number === query
          ),
    [source, query, en]
  )
  const current = Math.min(chosen, rows.length - 1)
  const match = rows[current]
  const gap = match?.gap
  const inspect = compact && picked && !!gap
  useEffect(() => {
    if (!read) (inspect ? stepRef : searchRef).current?.focus({ preventScroll: true })
  }, [read, inspect])
  function filter(text: string) {
    setSearch(text)
    setConfirmed(undefined)
    setPicked(false)
    choose(0)
  }
  function select(pos: number) {
    choose(pos)
    setPicked(compact)
  }
  function step(direction: number) {
    if (rows.length) choose((current + direction + rows.length) % rows.length)
  }
  function navigate(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape' && inspect) setPicked(false)
    else if (e.key === 'Escape' && search) filter('')
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      setPicked(false)
      searchRef.current?.select()
    } else if (e.key === 'F3') step(e.shiftKey ? -1 : 1)
    else if (e.target === searchRef.current || (e.target as HTMLElement).closest('.sync-results')) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') step(e.key === 'ArrowDown' ? 1 : -1)
      else if (e.key === 'Enter' && compact && gap) select(current)
      else if (e.key === 'Enter' && e.target === searchRef.current) step(e.shiftKey ? -1 : 1)
      else if (e.target !== searchRef.current && (e.key === 'Home' || e.key === 'End'))
        choose(e.key === 'Home' ? 0 : Math.max(0, rows.length - 1))
      else return
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  function anchor(line: LyricGap['previous'], before: boolean) {
    if (!line) return
    const position = Math.max(0, line.time - offset)
    const label = before
      ? cn('定位到前一句', 'Seek to previous line')
      : cn('定位到后一句', 'Seek to next line')
    return (
      <button
        type="button"
        className="sync-anchor"
        data-tip={label}
        aria-label={label + ' · ' + timestamp(position) + ' · ' + line.text}
        disabled={total > 0 && position >= total}
        onClick={() => send({ type: 'seek', time: position, session: s.session })}
      >
        <span>
          <Icon name="seekLine" size={14} />
          {timestamp(position)}
        </span>
        <span dir="auto">{line.text}</span>
      </button>
    )
  }
  return (
    <>
      <div className="sync-heading">
        <div>
          <span>Folia · {cn('歌词同步', 'LYRIC TIMING')}</span>
          <h2>{title}</h2>
        </div>
        <Btn title={cn('查看歌词文件', 'View lyrics file')} click={() => open('lyricFile')}>
          <Icon name="lyricFile" />
        </Btn>
        <Btn title={cn('打开歌词文件', 'Open lyrics file')} click={() => send({ type: 'openLyrics' })}>
          <Icon name="lyricOpen" />
        </Btn>
        <Btn title={cn('关闭', 'Close')} click={close}>
          <Icon name="close" />
        </Btn>
      </div>
      <div className="sync-tabs">
        <Segments
          label={cn('歌词视图', 'Lyric view')}
          value={Number(read)}
          change={(i) => setRead(i === 1)}
          items={[cn('未同步', 'Untimed') + ' · ' + gaps.length, cn('全文阅读', 'Read lyrics')]}
        />
        <span>
          {timed} {cn('行已同步', 'timed lines')}
        </span>
      </div>
      {read ? (
        <Lyrics {...props} initialGap={match?.index} />
      ) : (
        <div className="sync-review" data-compact={compact || undefined} onKeyDown={navigate}>
          {!inspect && (
            <div className="sync-sidebar">
              <div className="sync-tools">
                <GapSearch field={searchRef} search={search} filter={filter} en={en} />
                {hasTags && (
                  <Btn
                    title={cn('仅看缺少时间的歌词', 'Show lyrics without tags')}
                    pressed={onlyText}
                    click={() => {
                      setOnlyText(!onlyText)
                      filter(search)
                    }}
                  >
                    <Icon name="listFilter" size={16} />
                  </Btn>
                )}
              </div>
              {!!rows.length && (
                <Matches rows={rows} current={current} select={select} en={en} query={query} />
              )}
            </div>
          )}
          {gap && (!compact || inspect) && (
            <div className="sync-detail">
              <div className="sync-step" ref={stepRef} tabIndex={-1}>
                {compact && (
                  <Btn title={cn('返回未同步列表', 'Back to untimed lines')} click={() => setPicked(false)}>
                    <Icon name="back" />
                  </Btn>
                )}
                <span>{cn('第 ' + gap.number + ' 行', 'Line ' + gap.number)}</span>
                <div className="grow" />
                <span aria-live="polite">
                  {current + 1} / {rows.length}
                </span>
                <Btn
                  title={cn('上一处', 'Previous match')}
                  hint="Shift + F3"
                  click={() => step(-1)}
                  disabled={rows.length < 2}
                >
                  <Icon name="pagePrevious" />
                </Btn>
                <Btn
                  title={cn('下一处', 'Next match')}
                  hint="F3"
                  click={() => step(1)}
                  disabled={rows.length < 2}
                >
                  <Icon name="pageNext" />
                </Btn>
              </div>
              <div className="sync-inspect" key={s.lyricRevision + '-' + match.index}>
                <div className="sync-context">
                  {anchor(gap.previous, true)}
                  <div className="sync-current" aria-live="polite">
                    <span>{category(gap, en)}</span>
                    <strong dir="auto">{highlight(gap.text, query)}</strong>
                    <p>
                      {gap.kind === 'section'
                        ? cn('段落名通常无需演唱，可保留为阅读标记。', 'Section headings can stay untimed.')
                        : gap.kind === 'tag'
                          ? cn(
                              '此标签没有可用的绝对时间。请核对原文，再决定是否校时。',
                              'No usable time in this tag. Check the source before timing it.'
                            )
                          : cn(
                              '缺少行起点。点击相邻歌词可定位试听。',
                              'No start time. Select a nearby line to seek.'
                            )}
                    </p>
                  </div>
                  {anchor(gap.next, false)}
                </div>
                <Timing
                  {...{ gap, index: match.index, en, s, time, total }}
                  applied={() => setConfirmed((s.lyricRevision ?? 0) + 1)}
                />
              </div>
            </div>
          )}
          {!gap && (
            <div className="sync-empty" role="status">
              {confirmed && confirmed === s.lyricRevision ? (
                <>
                  <Icon name="apply" size={26} />
                  <strong>{cn('匹配的歌词已补时', 'All matches timed')}</strong>
                </>
              ) : (
                <>
                  <Icon name="lyricSearch" size={26} />
                  <strong>{cn('未找到匹配的歌词', 'No matching lines')}</strong>
                </>
              )}
              <button
                className="pill"
                onClick={() => {
                  setOnlyText(false)
                  filter('')
                  searchRef.current?.focus()
                }}
              >
                {cn('显示全部未同步行', 'Show all untimed lines')}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  )
}
