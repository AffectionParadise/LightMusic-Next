import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react'
import { type LyricGap } from '../../../../core/lyricSync'
import { timestamp } from '../../../../shared/model'
import { Lyrics } from './lyrics'
import { Btn } from '../../ui/Btn'
import { Icon } from '../../ui/Controls'
import { Segments } from '../../ui/Segments'
import { type Props, Timing } from './FoliaTiming'
import { watchLayout, narrowLayout, category, GapSearch, Matches, highlight } from './FoliaMatches'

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
              <div className="sync-step" ref={stepRef} tabIndex={-1}
                onMouseDown={event => {
                  if (document.activeElement === searchRef.current) event.preventDefault()
                }}>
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
