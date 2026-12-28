import { ListViewport } from '../../ui/ListViewport'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { type LyricGap } from '../../../../core/lyricSync'
import { Icon } from '../../ui/Controls'
import { FieldClear, FilterInput, useSearchHint } from '../../ui/Inputs'

export const narrowLayout = matchMedia('(max-width: 650px), (max-height: 405px)')
export function watchLayout(changed: () => void) {
  narrowLayout.addEventListener('change', changed)
  return () => narrowLayout.removeEventListener('change', changed)
}

export function category(gap: LyricGap, en: boolean) {
  if (gap.kind === 'section') return en ? 'Section' : '段落标记'
  if (gap.kind === 'tag') return en ? 'Other tag' : '其他标签'
  return en ? 'Missing time' : '缺少时间'
}

export function highlight(text: string, query: string) {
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

export function GapSearch({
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
export function Matches({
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
