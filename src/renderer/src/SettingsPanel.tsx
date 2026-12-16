import { SettingExplanation, SettingRow } from './SettingExplanation'
import {
  Children,
  isValidElement,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from 'react'
import {
  AudioLines,
  Check,
  ChevronRight,
  CloudDownload,
  FolderOpen,
  Globe,
  Info,
  Keyboard,
  Monitor,
  Palette,
  PictureInPicture2,
  PlayCircle,
  Search,
  Settings2,
  SlidersHorizontal,
  TextQuote,
  X
} from 'lucide-react'
import { fonts } from '../../shared/fonts'
import { useSlidingSelection } from './Interactions'
import type { Shared } from './App'

const icons = [
  Monitor,
  TextQuote,
  Palette,
  PictureInPicture2,
  PlayCircle,
  AudioLines,
  FolderOpen,
  CloudDownload,
  Settings2,
  Search,
  Globe,
  SlidersHorizontal,
  Info,
  Keyboard
]
const groups = new Map([
  [0, ['界面', 'Interface']],
  [4, ['音乐', 'Music']],
  [8, ['应用', 'Application']],
  [11, ['高级', 'Advanced']]
])
type Section = { title: string; keywords: string; body: ReactNode; entries?: string[] }
type Props = {
  pages: Section[][]
  headings: string[]
  tab: number
  changeTab: (value: number) => void
  reduce: boolean
  en: boolean
}

// Inspect declarative labels only. Inactive pages (including audio previews)
// should never mount just to populate the search index.
type SearchHit = { tab: number; index: number; title: string; word?: string }
type SearchItem = { label: string; pref: string }
function labels(content: ReactNode, words: string[], settings: SearchItem[]) {
  Children.forEach(content, (child) => {
    if (typeof child === 'string') words.push(child)
    else if (isValidElement<{ title?: string; children?: ReactNode; pref?: string }>(child)) {
      const { title, children, pref } = child.props
      if (title) words.push(title)
      if (title && pref) settings.push({ label: title, pref })
      if (children) labels(children, words, settings)
    }
  })
}
function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·/、_-]/g, '')
}

export function SettingsPanel({ pages, headings, tab, changeTab, en, reduce }: Props) {
  const [query, search] = useState('')
  const [selection, highlight] = useState(0)
  const [current, mark] = useState(0)
  const nav = useSlidingSelection('settings' + tab + en)
  const page = useRef<HTMLDivElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const anchors = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const pending = useRef<{ index: number; word?: string } | undefined>(undefined)
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  const searching = terms.length > 0
  const hits = searching
    ? pages.flatMap((sections, i) =>
        sections.flatMap<SearchHit>((section, j) => {
          const words: string[] = []
          const settings: SearchItem[] = section.entries?.map((label) => ({ label, pref: '' })) ?? []
          labels(section.body, words, settings)
          const matches = (label: string) => {
            const value = normalize(label)
            return terms.every((term) => value.includes(term))
          }
          const location = { tab: i, index: j, title: section.title }
          const found = settings.filter(({ label, pref }) => matches(label + ' ' + pref))
          if (found.length) return found.map(({ label }) => ({ ...location, word: label }))
          if (!matches([headings[i], section.title, section.keywords, ...words].join(' '))) return []
          return [{ ...location, word: undefined }]
        })
      )
    : []
  const cn = (zh: string, english: string) => (en ? english : zh)
  function jump(index: number, word?: string, smooth = true) {
    const scroller = page.current
    const section = scroller?.children[index] as HTMLElement | undefined
    if (!scroller || !section) return
    let target: HTMLElement | undefined
    if (word) {
      const key = normalize(word)
      const elements = Array.from(
        section.querySelectorAll<HTMLElement>('[data-pref],label,button,summary,h3,[aria-label]')
      )
      target =
        elements.find((el) => normalize(el.getAttribute('aria-label') || el.textContent || '') === key) ??
        elements.find((el) => normalize(el.textContent || '').includes(key))
      if (target?.matches('input,select')) target = target.closest('label') || target
      const details = target?.closest('details')
      if (details) details.open = true
    }
    const row = target || section
    const top =
      row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 5
    scroller.scrollTo({ top, behavior: reduce || !smooth ? 'instant' : 'smooth' })
    mark(index)
    if (word && !reduce)
      row.animate([{ backgroundColor: 'var(--selected)' }, { backgroundColor: 'transparent' }], {
        duration: 950
      })
  }
  function go(i: number, index = 0, word?: string) {
    if (tab === i && !searching) {
      jump(index)
      return
    }
    pending.current = { index, word }
    changeTab(i)
    search('')
    highlight(0)
  }
  useLayoutEffect(() => {
    if (searching) return
    const scroller = page.current
    const last = scroller?.lastElementChild
    const measure = () => {
      if (scroller && last)
        scroller.style.setProperty(
          '--end-space',
          Math.max(0, scroller.clientHeight - last.getBoundingClientRect().height - 19) + 'px'
        )
    }
    const observer = new ResizeObserver(measure)
    if (scroller && last) {
      observer.observe(scroller)
      observer.observe(last)
      measure()
    }
    const target = pending.current
    pending.current = undefined
    jump(target?.index ?? 0, target?.word, false)
    nav.current?.querySelector('.chosen')?.scrollIntoView({ block: 'nearest' })
    return () => observer.disconnect()
  }, [tab, searching])
  useLayoutEffect(() => {
    if (!searching)
      anchors.current?.children[current]?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
    else list.current?.children[selection]?.scrollIntoView({ block: 'nearest' })
  }, [current, selection, searching, tab])
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (field.current?.closest('[inert]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        field.current?.focus()
        field.current?.select()
      }
    }
    window.addEventListener('keydown', focus, true)
    return () => window.removeEventListener('keydown', focus, true)
  }, [])
  return (
    <div className="pref-grid">
      <aside className="pref-side">
        <div className="pref-search">
          <Search size={16} />
          <input
            ref={field}
            type="text"
            aria-label={cn('搜索设置', 'Search settings')}
            placeholder={cn('搜索设置', 'Search settings')}
            maxLength={80}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              highlight(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              if (e.key === 'Escape' && query) {
                e.stopPropagation()
                e.preventDefault()
                search('')
                highlight(0)
              }
              if (!hits.length) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                highlight((i) => (i + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length)
              }
              if (e.key === 'Enter') {
                e.preventDefault()
                const item = hits[selection] || hits[0]
                go(item.tab, item.index, item.word)
              }
            }}
          />
          {query ? (
            <button
              aria-label={cn('清空搜索', 'Clear search')}
              onClick={() => {
                search('')
                highlight(0)
                field.current?.focus()
              }}
            >
              <X size={15} />
            </button>
          ) : (
            <kbd>Ctrl F</kbd>
          )}
        </div>
        <nav ref={nav} aria-label={cn('设置分类', 'Settings categories')} className="sliding">
          <i className="slide-mark" aria-hidden="true" />
          {headings.flatMap((title, i) => {
            const Icon = icons[i],
              group = groups.get(i)
            return [
              group && (
                <div key={'group' + i} className="pref-category">
                  {group[en ? 1 : 0]}
                </div>
              ),
              <button
                key={i}
                aria-current={!searching && tab === i ? 'page' : undefined}
                className={tab === i ? 'chosen' : ''}
                onClick={() => go(i)}
              >
                <Icon size={17} aria-hidden />
                {title}
              </button>
            ]
          })}
        </nav>
      </aside>
      <div className="pref-content">
        {searching ? (
          <>
            <h3 aria-live="polite">
              {cn('搜索结果', 'Results')} · {hits.length}
            </h3>
            <div className="pref-results" ref={list}>
              {hits.map((hit, i) => {
                const Icon = icons[hit.tab]
                return (
                  <button
                    key={hit.tab + '-' + hit.index + '-' + hit.word}
                    className={selection === i ? 'picked' : ''}
                    onMouseMove={() => highlight(i)}
                    onClick={() => go(hit.tab, hit.index, hit.word)}
                  >
                    <Icon size={18} />
                    <span>
                      <strong>{hit.word || hit.title}</strong>
                      <small>
                        {headings[hit.tab]}
                        {hit.word && ' / ' + hit.title}
                      </small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                )
              })}
              {!hits.length && (
                <p>
                  {cn('没有匹配的设置，试试「字体」或「换源」。', 'No matches. Try “font” or “source”.')}
                </p>
              )}
            </div>
          </>
        ) : (
          <>
            <h3>{headings[tab]}</h3>
            {pages[tab].length > 1 && (
              <div
                className="pref-anchors"
                ref={anchors}
                role="group"
                aria-label={cn('页内导航', 'Jump to section')}
                onWheel={(e) => {
                  if (e.currentTarget.scrollWidth > e.currentTarget.clientWidth)
                    e.currentTarget.scrollLeft += e.deltaY
                }}
              >
                {pages[tab].map(({ title }, i) => (
                  <button
                    key={i}
                    aria-current={current === i ? 'location' : undefined}
                    onClick={() => jump(i)}
                  >
                    {title}
                  </button>
                ))}
              </div>
            )}
            <div
              className="pref-page"
              key={tab}
              ref={page}
              onScroll={(e) => {
                const el = e.currentTarget
                const top = el.getBoundingClientRect().top + 18
                let n = 0
                for (const section of el.children) if (section.getBoundingClientRect().top <= top) n++
                mark(Math.max(0, n - 1))
              }}
            >
              {pages[tab].map(({ title, body }, i) => (
                <section className="pref-card" aria-label={title} key={i}>
                  {pages[tab].length > 1 && <h4>{title}</h4>}
                  {body}
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export function FontPicker({ s, set, en }: Pick<Shared, 's' | 'set' | 'en'>) {
  const p = s.prefs
  const choices = [{ key: 'system', family: 'Segoe UI', name: '系统', en: 'System' }, ...fonts]
  return (
    <>
      <SettingExplanation pref="uiFont" title={en ? 'Interface font' : '界面字体'} en={en} />
      <div className="font-choices" role="group" aria-label={en ? 'Interface font' : '界面字体'}>
        {choices.map((font) => (
          <button
            key={font.key}
            aria-pressed={p.uiFont === font.key}
            onClick={() => set({ uiFont: font.key })}
          >
            <strong style={{ fontFamily: font.family }} aria-hidden="true">
              {en ? 'Aa' : '轻音'}
            </strong>
            <span>{en ? font.en : font.name}</span>
            {p.uiFont === font.key && <Check size={13} />}
          </button>
        ))}
      </div>
      <SettingRow pref="lyricFont" title={en ? 'Lyrics font' : '歌词字体'} en={en}>
        <select value={p.lyricFont} onChange={(e) => set({ lyricFont: e.target.value })}>
          <option value="inherit">{en ? 'Follow interface' : '跟随界面'}</option>
          {choices.map((f) => (
            <option key={f.key} value={f.key}>
              {en ? f.en : f.name}
            </option>
          ))}
        </select>
      </SettingRow>
      <p className="font-sample" style={{ fontFamily: 'var(--lyric-type)' }}>
        {en ? 'Moonlight on the water · 012345' : '月光落在海面上 · LightMusic 012345'}
      </p>
    </>
  )
}
