import { recall, remember } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { Import as ActionImport, Type as ActionType, PanelsTopLeft as ActionPanelsTopLeft, Captions as ActionCaptions } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import { Disclosure, Reveal } from '../../ui/Disclosure'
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
import { Check, ChevronRight } from 'lucide-react'
import { advanceScroll } from '../../../../core/componentMotion'
import { fonts, fontFamily, type FontItem } from '../../../../shared/fonts'
import { bindFont, unregisterFont, cssFont } from '../../../../shared/registerFont'
import { ClearField, FieldClear, FilterInput } from '../../ui/Inputs'
import { listPrimary } from '../../ui/listKeys'
import { Icon as ControlIcon, Segments } from '../../ui/Controls'
import { FilePlus2 } from 'lucide-react'
import { usePaneMotion } from '../../lib/useMotion'
import { useResultSelection } from '../../lib/Interactions'
import type { Shared } from '../../App'
import type { PreferencePage } from '../../../../shared/settingsDefaults'

// A page keeps its identity when the navigation order or language changes.
export const settingsPages = {
  appearance: ['appearanceSettings', '外观', 'Appearance'],
  lyrics: ['lyricSettings', '歌词', 'Lyrics'],
  themes: ['themeSettings', '主题与配色', 'Themes'],
  mini: ['miniSettings', '迷你模式', 'Mini player'],
  desktop: ['desktopSettings', '桌面', 'Desktop'],
  graphics: ['motionSettings', '动画与性能', 'Motion & performance'],
  playback: ['playbackSettings', '播放控制', 'Playback'],
  output: ['outputSettings', '音频输出', 'Audio output'],
  local: ['librarySettings', '本地曲库', 'Local library'],
  sources: ['sourceSettings', '音源', 'Sources'],
  search: ['searchSettings', '搜索与推荐', 'Search'],
  downloads: ['downloadSettings', '下载', 'Downloads'],
  general: ['generalSettings', '常规', 'General'],
  shortcuts: ['shortcutsSettings', '快捷键', 'Shortcuts'],
  network: ['networkSettings', '网络连接', 'Network'],
  connections: ['connectionsSettings', '连接与集成', 'Connections'],
  storage: ['storageSettings', '存储与备份', 'Storage & backup'],
  about: ['aboutApp', '关于', 'About'],
  engine: ['engineSettings', '播放引擎', 'Engine'],
  developer: ['developerSettings', '开发者', 'Developer']
} as const satisfies Record<PreferencePage | 'engine' | 'connections', readonly [string, string, string]>
export type SettingsTab = keyof typeof settingsPages
const tabs = Object.keys(settingsPages) as SettingsTab[]
const groups: Partial<Record<SettingsTab, [string, string]>> = {
  appearance: ['界面', 'Interface'],
  playback: ['音乐', 'Music'],
  general: ['应用', 'Application'],
  engine: ['高级', 'Advanced']
}
type SearchItem = { label: string; pref?: string; aliases?: string; activate?: () => void }
export type SettingSection = {
  title: string
  keywords: string
  body: ReactNode
  entries?: (string | SearchItem)[]
}
export type SectionRequest =
  { target:'movie' } |
  | { index: number; word?: string }
  | { pref: string; focus?: boolean; align?: 'section' | 'row' }
type Props = {
  lesson?: ReactNode
  pageAction: ReactNode
  initialQuery?: string
  pages: Record<SettingsTab, SettingSection[]>
  sectionRequest: { current: SectionRequest | undefined }
  tab: SettingsTab
  changeTab: (value: SettingsTab) => void
  reduce: boolean
  reduceOverlays: boolean
  en: boolean
}

// Inspect declarative labels only. Inactive pages (including audio previews)
// should never mount just to populate the search index.
type SearchHit = { tab: SettingsTab; index: number; title: string; word?: string; activate?: () => void }
function labels(content: ReactNode, words: string[], settings: SearchItem[]) {
  Children.forEach(content, (child) => {
    if (typeof child === 'string') words.push(child)
    else if (isValidElement<{ title?: string; children?: ReactNode; pref?: string }>(child)) {
      const { title, children, pref } = child.props
      if (title) words.push(title)
      if (title && pref) settings.push({ label: title, pref })
      if (children && child.type !== 'button') labels(children, words, settings)
    }
  })
}
function normalize(value: string) {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s·/、_-]/g, '')
}

function searchSettings(pages: Props['pages'], heading: (id: SettingsTab) => string, terms: string[]) {
  const query = terms.join('')
  const matches = (text: string) => {
    const value = normalize(text)
    return terms.every((term) => value.includes(term))
  }
  const exact: SearchHit[] = []
  const partial: SearchHit[] = []
  const related: SearchHit[] = []
  const destinations: SearchHit[] = []
  for (const tab of tabs) {
    const name = heading(tab)
    pages[tab].forEach(({ title, entries, body, keywords }, index) => {
      const location = { tab, index, title }
      if ((!index && normalize(name) === query) || normalize(title) === query)
        destinations.push(location)
      const words: string[] = []
      const items: SearchItem[] = []
      labels(body, words, items)
      for (const entry of entries ?? []) items.push(typeof entry === 'string' ? { label: entry } : entry)
      // A nested component may also expose its label through a declarative row.
      // Keep the scope local so identical labels in different contexts stay accessible.
      const seen = new Set<string>()
      for (const { label, pref = '', aliases = '', activate } of items) {
        const key = normalize(label)
        if (seen.has(key) || !matches([label, pref, aliases].join(' '))) continue
        seen.add(key)
        const bucket = key === query ? exact : partial
        bucket.push({ ...location, word: label, activate })
      }
      if (!seen.size && matches([name, title, keywords, ...words].join(' '))) related.push(location)
    })
  }
  if (exact.length) return exact
  // Short section names such as “显示” should not hide matching controls.
  // Page names also take precedence over internal keys (Desktop vs desktop lyrics).
  return destinations.length ? [...destinations, ...partial] : [...partial, ...related]
}

export function SettingsPanel({ pages, tab, lesson, pageAction, changeTab, en, reduce, reduceOverlays, sectionRequest, initialQuery = '' }: Props) {
  const heading = (id: SettingsTab) => settingsPages[id][en ? 2 : 1]
  const [query, search] = useState(initialQuery)
  const { selection, cursor, select: highlight, pointerProps, clearPreview } = useResultSelection()
  const [current, mark] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  // During an anchor jump, intermediate sections are not new selections.
  const jumpFrame = useRef<number | undefined>(undefined)
  const realign = useRef<(() => void) | undefined>(undefined)
  const field = useRef<HTMLInputElement>(null)
  const anchors = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  const searching = terms.length > 0
  usePaneMotion(page, searching ? '' : tab, reduceOverlays)
  const hits = searching ? searchSettings(pages, heading, terms) : []
  const cn = (zh: string, english: string) => (en ? english : zh)
  function followScroll() {
    const el = page.current
    if (!el || jumpFrame.current !== undefined) return
    const top = el.getBoundingClientRect().top + 18
    let n = 0
    for (const section of el.children) {
      if (section.getBoundingClientRect().top > top) break
      n++
    }
    mark(Math.max(0, n - 1))
  }
  function stopJump() {
    realign.current = undefined
    if (jumpFrame.current !== undefined) cancelAnimationFrame(jumpFrame.current)
    jumpFrame.current = undefined
  }
  function interruptJump() {
    const moving = jumpFrame.current !== undefined
    stopJump()
    if (moving) followScroll()
  }
  // If the user folds the bottom of a long card, keep the switch under the
  // pointer. Retire the extra scroll range as soon as they scroll back up.
  function holdPosition() {
    const el = page.current
    if (el?.scrollTop) el.style.setProperty('--held-offset', el.scrollTop + 'px')
  }
  function jump(index: number, match?: string | HTMLElement, smooth = true) {
    const scroller = page.current
    const section = scroller?.children[index] as HTMLElement | undefined
    if (!scroller || !section) return
    let target = match instanceof HTMLElement ? match : undefined
    if (typeof match === 'string' && match) {
      const key = normalize(match)
      const elements = Array.from(
        section.querySelectorAll<HTMLElement>('[data-setting-label],label,button,summary,h3,[aria-label]')
      ).filter((element) => !element.closest('.reveal-block[inert]'))
      target =
        elements.find((el) => normalize(el.dataset.settingLabel || '') === key) ??
        elements.find((el) => normalize(el.getAttribute('aria-label') || el.textContent || '') === key) ??
        elements.find((el) => normalize(el.textContent || '').includes(key))
      if (target?.matches('input,select')) target = target.closest('label') || target
      // Several independently searchable headings may edit the same preference.
      target = target?.closest<HTMLElement>('[data-setting-label], [data-pref]') || target
    }
    if (target) {
      const details = target.closest('details')
      if (details) details.open = true
      const control = 'input:enabled,select:enabled,textarea:enabled,button:enabled:not(.setting-info,[tabindex="-1"]),summary'
      const focus = target.matches(control)
        ? target
        : target.querySelector<HTMLElement>(control) ?? target.querySelector<HTMLElement>('.setting-info')
      focus?.focus({ preventScroll: true })
    }
    const row = target || section
    const preview = section.querySelector<HTMLElement>('.picture-preview, .desk-preview')
    const offset = () => {
      const inset =
        preview &&
        (preview.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) &&
        getComputedStyle(preview).position === 'sticky'
          ? preview.offsetHeight
          : 0
      // On short windows share the remaining space between the sticky preview
      // and the focused row, instead of pushing its lower edge out of view.
      const room = scroller.clientHeight - inset - row.offsetHeight
      const top = inset ? inset + Math.min(13, Math.max(0, room / 2)) : 5
      const frame = scroller.getBoundingClientRect()
      const start = row.getBoundingClientRect().top - frame.top + scroller.scrollTop - top
      // A wrapped control can be below its label. Keep the focused option
      // inside the pane even when the entire setting cannot fit.
      const focus = document.activeElement
      if (room < top && focus && target?.contains(focus)) {
        const bottom = focus.getBoundingClientRect().bottom - frame.bottom + scroller.scrollTop
        return Math.max(start, bottom + 4)
      }
      return start
    }
    stopJump()
    const max = scroller.scrollHeight - scroller.clientHeight
    const destination = Math.max(0, Math.min(offset(), max))
    const position = scroller.scrollTop
    // Folder status and storage reports can change the height above a link after mount.
    // Keep the destination in place only until the user takes over.
    if (!smooth) {
      realign.current = () => {
        if (scroller.contains(row)) scroller.scrollTop = offset()
      }
    }
    if (reduce || !smooth || Math.abs(destination - position) <= 1) scroller.scrollTop = destination
    else {
      // Use the wheel's damping curve. Native smooth scrolling can still deliver
      // compositor frames after the user interrupts or selects another section.
      const initial = { position, destination, velocity: 0 }
      const start = performance.now()
      const tick = (now: number) => {
        const next = advanceScroll(initial, Math.max(0, now - start) / 1000, max)
        scroller.scrollTop = next.position
        jumpFrame.current = next.position === destination ? undefined : requestAnimationFrame(tick)
      }
      jumpFrame.current = requestAnimationFrame(tick)
    }
    mark(index)
    if (target && !reduce)
      row.animate([{ backgroundColor: 'var(--selected)' }, { backgroundColor: 'transparent' }], {
        duration: 950
      })
  }
  function openHit(item: SearchHit) {
    if (item.activate) item.activate()
    else go(item.tab, item.index, item.word)
  }
  function go(i: SettingsTab, index?: number, word?: string) {
    if (tab === i && !searching) {
      jump(index ?? 0, word)
      return
    }
    sectionRequest.current = index === undefined ? undefined : { index, word }
    changeTab(i)
    search('')
    highlight(0)
  }
  useLayoutEffect(() => {
    if (searching) return
    const scroller = page.current
    if (!scroller) return
    const target = sectionRequest.current
    sectionRequest.current = undefined
    const observer = target ? new ResizeObserver(() => realign.current?.()) : undefined
    if (observer) {
      observer.observe(scroller)
      for (const section of scroller.children) observer.observe(section, { box: 'border-box' })
    }
    if (target && 'pref' in target) {
      const row = scroller.querySelector<HTMLElement>('[data-pref="' + CSS.escape(target.pref) + '"]')
      const index = Array.from(scroller.children).findIndex((section) => section.contains(row))
      jump(Math.max(0, index), target.align === 'row' && row ? row : undefined, false)
      if (target.focus)
        row?.querySelector<HTMLElement>('input:enabled,select:enabled,button:enabled:not(.setting-info)')
          ?.focus({ preventScroll: true })
    } else if (target && 'target' in target) {
      const row=scroller.querySelector<HTMLElement>('[data-settings-target="movie"]')
      const index=Array.from(scroller.children).findIndex(section=>section.contains(row))
      if(index>=0)jump(index,undefined,false)
    } else if (target) {
      jump(target.index, target.word, false)
    } else {
      const y = Number(recall('settings', 'settings.' + tab))
      scroller.scrollTop = Number.isFinite(y) ? y : 0
      followScroll()
    }
    // jump / followScroll already measured the fully expanded initial layout.
    // Only subsequent changes should animate, including after a search or tab restore.
    scroller.dataset.ready = ''
    return () => {
      stopJump()
      observer?.disconnect()
    }
  }, [tab, searching])
  useLayoutEffect(() => {
    if (searching) {
      list.current?.children[cursor.index]?.scrollIntoView({ block: 'nearest' })
      return
    }
    const bar = anchors.current
    const active = bar?.children[current]
    if (!bar || !active) return
    // Keep the tab in its horizontal strip. Revealing outer scroll ports
    // here would pull a focused editor under the footer on short screens.
    const reveal = () => {
      const item = active.getBoundingClientRect()
      const strip = bar.getBoundingClientRect()
      if (item.left < strip.left) bar.scrollLeft += item.left - strip.left
      else if (item.right > strip.right) bar.scrollLeft += item.right - strip.right
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(bar)
    resize.observe(active)
    return () => resize.disconnect()
  }, [current, cursor, searching, tab, query])
  useEffect(() => {
    const focus = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || field.current?.closest('[inert]')) return
      if (listPrimary(e) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        field.current?.focus()
        field.current?.select()
      }
    }
    // Let a nested list (e.g. runtime logs) handle its own search first.
    window.addEventListener('keydown', focus)
    return () => window.removeEventListener('keydown', focus)
  }, [])
  return (
    <div className="pref-grid">
      <aside className="pref-side">
        <div className="pref-search">
          <ControlIcon name="settingsFind" size={16} />
          <FilterInput
            ref={field}
            autoFocus={!!initialQuery}
            type="text"
            aria-label={cn('搜索设置', 'Search settings')}
            placeholder={cn('搜索设置', 'Search')}
            maxLength={80}
            value={query}
            onValue={(text) => {
              search(text)
              highlight(0)
            }}
            onKeyDown={(e) => {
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
                openHit(item)
              }
            }}
          />
          <FieldClear
            visible={!!query}
            label={cn('清空搜索', 'Clear search')}
            onClear={() => {
              search('')
              highlight(0)
            }}
          />
          <kbd aria-hidden={!!query}>Ctrl F</kbd>
        </div>
        <nav aria-label={cn('设置分类', 'Settings categories')} className="sliding">
          <SlidingMark />
          {tabs.flatMap((i) => {
            const group = groups[i]
            return [
              group && (
                <div key={'group' + i} className="pref-category">
                  {group[en ? 1 : 0]}
                </div>
              ),
              <button
                key={i}
                data-page={i}
                aria-label={heading(i)}
                aria-current={!searching && tab === i ? 'page' : undefined}
                className={!searching && tab === i ? 'chosen' : ''}
                onClick={() => go(i)}
              >
                <ControlIcon name={settingsPages[i][0]} size={17} />
                <span>{heading(i)}</span>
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
            <div className="pref-results" ref={list} onPointerLeave={clearPreview}>
              {hits.map((hit, i) => {
                const icon = settingsPages[hit.tab][0]
                return (
                  <button
                    key={hit.tab + '-' + hit.index + '-' + hit.word}
                    className={selection === i ? 'picked' : ''}
                    {...pointerProps(i)}
                    onFocus={(e) => {
                      if (e.currentTarget.matches(':focus-visible')) highlight(i)
                    }}
                    onClick={() => openHit(hit)}
                  >
                    <ControlIcon name={icon} size={18} />
                    <span>
                      <strong>{hit.word || hit.title}</strong>
                      <small>
                        {heading(hit.tab)}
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
            <div className="pref-page-heading">
              <h3>{heading(tab)}</h3>
              {pageAction}
            </div>
            {pages[tab].length > 1 && (
              <div
                className="pref-anchors page-tabs"
                key={'anchors-' + tab}
                onKeyDown={moveTabFocus}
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
                <SlidingMark />
              </div>
            )}
            <div
              className="pref-page"
              data-page={tab}
              key={tab}
              ref={page}
              onClickCapture={holdPosition}
              onChangeCapture={holdPosition}
              onWheelCapture={interruptJump}
              onPointerDownCapture={interruptJump}
              onKeyDownCapture={interruptJump}
              onScroll={(e) => {
                const { scrollTop, style } = e.currentTarget
                if (scrollTop < parseFloat(style.getPropertyValue('--held-offset'))) {
                  if (scrollTop > 0) style.setProperty('--held-offset', scrollTop + 'px')
                  else style.removeProperty('--held-offset')
                }
                if (!searching) remember('settings', 'settings.' + tab, String(scrollTop))
                followScroll()
              }}
            >
              {pages[tab].map(({ title, body }, i) => (
                <section key={i} aria-label={title}>
                  {/* Anchor indices must always refer to sections, even when help is visible. */}
                  {i === 0 && lesson}
                  <div className="pref-card">
                    {pages[tab].length > 1 && <h4>{title}</h4>}
                    {body}
                  </div>
                </section>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function FontPreview({ font }: { font: string }) {
  useLayoutEffect(() => {
    // Two faces can be visible while one preview closes and the next opens.
    const slot = 'preview:' + font
    bindFont(slot, font)
    return () => bindFont(slot, '')
  }, [font])
  return (
    <div className="type-preview" style={{ fontFamily: cssFont(fontFamily(font)!) }}>
      山海之间 · 夜の歌 · Music 0123
    </div>
  )
}

export function FontPicker({ s, set, en }: Pick<Shared, 's' | 'set' | 'en'>) {
  const p = s.prefs
  const [system, showSystem] = useState(false)
  const [families, updateFamilies] = useState<FontItem[]>([])
  const [files, updateFiles] = useState<FontItem[]>([])
  const [query, filter] = useState('')
  const [busy, working] = useState(false)
  const [message, notify] = useState('')
  const [preview, choose] = useState('')
  const cn = (zh: string, eng: string) => (en ? eng : zh)
  const failure = cn(
    '无法读取字体，请检查系统权限后重试。',
    'Cannot read fonts. Check permissions and try again.'
  )
  const refresh = async () => updateFiles(JSON.parse(await window.light.send({ type: 'fontList' })))
  useEffect(() => {
    void refresh().catch(() => notify(failure))
  }, [failure])
  async function scan() {
    if (busy) return
    working(true)
    notify('')
    try {
      const local = window as Window & { queryLocalFonts?: () => Promise<{ family: string }[]> }
      let names: string[] = []
      if (local.queryLocalFonts)
        names = await local
          .queryLocalFonts()
          .then((list) => list.map((x) => x.family))
          .catch(() => [])
      if (!names.length) names = JSON.parse(await window.light.send({ type: 'fontSystem' }))
      const unique = new Set(
        names.map((x) => x.trim()).filter((x) => x && !x.startsWith('@') && fontFamily('local:' + x))
      )
      updateFamilies(
        [...unique].sort((a, b) => a.localeCompare(b)).map((name) => ({ name, key: 'local:' + name }))
      )
      if (!unique.size) notify(failure)
    } catch {
      notify(failure)
    } finally {
      working(false)
    }
  }
  async function changeFile(key?: string) {
    if (busy) return
    working(true)
    notify('')
    try {
      if (key) {
        await window.light.send({ type: 'fontDelete', id: key.slice(5) })
        unregisterFont(key)
        choose('')
      } else {
        const { errors, count } = JSON.parse(await window.light.send({ type: 'fontImport' }))
        notify(
          [
            count
              ? cn(
                  '已校验 ' + count + ' 个字面，重复字体自动合并。',
                  count + ' faces checked. Duplicates merged.'
                )
              : '',
            ...errors
          ]
            .filter(Boolean)
            .join('\n')
        )
        filter('')
        choose('')
        showSystem(false)
      }
      await refresh()
    } catch {
      notify(failure)
    } finally {
      working(false)
    }
  }
  function tab(local: boolean) {
    showSystem(local)
    notify('')
    filter('')
    choose('')
    if (local && !families.length) void scan()
  }
  const options = system ? families : files
  const rows = options.filter((f) => f.name.toLowerCase().includes(query.trim().toLowerCase()))
  const label = (key: string) =>
    files.find((f) => f.key === key)?.name ||
    (key.startsWith('local:') ? key.slice(6) : cn('未找到字体，已回退', 'Unavailable · using fallback'))
  const custom = (key: string) => key.startsWith('file:') || key.startsWith('local:')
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
              {en ? 'Aa' : '字体'}
            </strong>
            <span>{en ? font.en : font.name}</span>
            {p.uiFont === font.key && <Check size={13} />}
          </button>
        ))}
      </div>
      <Reveal>
        {custom(p.uiFont) && (
          <p className="font-selected">
            {cn('界面 · ', 'Interface · ')}
            {label(p.uiFont)}
          </p>
        )}
      </Reveal>
      <SettingRow pref="lyricFont" title={en ? 'Lyrics font' : '歌词字体'} en={en}>
        <select value={p.lyricFont} onChange={(e) => set({ lyricFont: e.target.value })}>
          {custom(p.lyricFont) && <option value={p.lyricFont}>{label(p.lyricFont)}</option>}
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
      <section className="type-library">
        <div className="type-toolbar">
          <Segments
            label={cn('字体来源', 'Font source')}
            keys={['imported', 'system']}
            items={[
              cn('已导入', 'Imported') + ' · ' + files.length,
              cn('系统字体', 'System fonts') + (families.length ? ' · ' + families.length : '')
            ]}
            icons={[<ActionImport size={15} aria-hidden />, <ActionType size={15} aria-hidden />]}
            disabled={[busy, busy]}
            value={Number(system)}
            change={(i) => tab(i === 1)}
          />
          <button className="pill" disabled={busy} onClick={() => void changeFile()}>
            <FilePlus2 size={15} />
            {cn('导入字体', 'Import fonts')}
          </button>
        </div>
        <Reveal>
          {system || files.length > 0 ? (
            <div className="type-toolbar">
              <ClearField
                className="pattern"
                value={query}
                change={filter}
                clearLabel={cn('清空', 'Clear')}
                placeholder={cn('搜索字体名称', 'Search by family')}
                aria-label={cn('搜索字体', 'Search fonts')}
              />
              {system && (
                <button
                  className="pill"
                  aria-label={cn('刷新字体', 'Rescan fonts')}
                  disabled={busy}
                  onClick={() => void scan()}
                >
                  <ControlIcon name="fontRefresh" size={15} />
                </button>
              )}
            </div>
          ) : null}
        </Reveal>
        <Reveal>{busy && <p role="status"><BusyIcon />{cn('正在读取和校验字体…', 'Reading and validating fonts…')}</p>}</Reveal>
        <Reveal>{message && <p role="status">{message}</p>}</Reveal>
        <Reveal>
          {!!rows.length && (
            <div className="type-list">
              {rows.map((f) => (
                <div key={f.key} className="type-item">
                  <button
                    className="type-name"
                    aria-expanded={preview === f.key}
                    onClick={() => {
                      choose(preview === f.key ? '' : f.key)
                    }}
                  >
                    {f.name}
                  </button>
                  <button
                    disabled={busy}
                    aria-pressed={p.uiFont === f.key}
                    onClick={() => set({ uiFont: f.key })}
                  ><ActionPanelsTopLeft size={15} aria-hidden="true" className="action-symbol" />
                    {cn('界面', 'UI')}
                  </button>
                  <button
                    disabled={busy}
                    aria-pressed={p.lyricFont === f.key}
                    onClick={() => set({ lyricFont: f.key })}
                  ><ActionCaptions size={15} aria-hidden="true" className="action-symbol" />
                    {cn('歌词', 'Lyrics')}
                  </button>
                  {!system && (
                    <button
                      disabled={busy}
                      aria-label={cn('移除 ', 'Remove ') + f.name}
                      onClick={async () => {
                        const answer = await askUser({
                          kind: 'remove',
                          title: cn('移除字体？', 'Remove font?'),
                          description: cn('仅移除应用内的副本，系统字体和原文件会保留。', 'Only the app copy will be removed. System fonts and the original file are kept.'),
                          items: [{ title: f.name }],
                          danger: true,
                          confirm: cn('确认移除', 'Remove font')
                        })
                        if (answer === 'confirm') void changeFile(f.key)
                      }}
                    >
                      <ControlIcon name="fontRemove" size={14} />
                    </button>
                  )}
                  <Disclosure>{preview === f.key && <FontPreview font={f.key} />}</Disclosure>
                </div>
              ))}
            </div>
          )}
        </Reveal>
        <Reveal>{!busy && !rows.length && !!options.length && <p>{cn('没有匹配的字体', 'No matching fonts')}</p>}</Reveal>
        <p>
          {cn(
            '点击名称预览，分别应用到界面或歌词。支持多选 TTF、OTF、TTC、OTC、WOFF、WOFF2、EOT 和 SVG 字体，部分旧格式需 FontForge。字体副本仅存于本应用。',
            'Select a name to preview, then apply to UI or lyrics. Import TTF, OTF, TTC, OTC, WOFF, WOFF2, EOT or SVG fonts. Some older formats need FontForge. Copies stay in this app.'
          )}
        </p>
      </section>
    </>
  )
}
