import { recall, remember } from '../../ui/browseMemory'
import { BusyIcon } from '../../ui/BusyIcon'
import { Import as ActionImport, Type as ActionType, PanelsTopLeft as ActionPanelsTopLeft, Captions as ActionCaptions } from 'lucide-react'
import { askUser } from '../../ui/DecisionDialog'
import { ActionSwitch, Disclosure, Reveal } from '../../ui/Disclosure'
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
  Headphones,
  Gauge,
  Check,
  ChevronRight,
  CloudDownload,
  FolderOpen,
  Globe,
  HardDrive,
  Info,
  Keyboard,
  Monitor,
  MonitorCog,
  Palette,
  PictureInPicture2,
  PlayCircle,
  Search,
  Settings2,
  Cpu,
  CodeXml,
  Cable,
  RadioTower,
  TextQuote,
  X
} from 'lucide-react'
import { fonts, fontFamily, type FontItem } from '../../../../shared/fonts'
import { bindFont, unregisterFont, cssFont } from '../../../../shared/registerFont'
import { ClearField } from '../../ui/Inputs'
import { FilePlus2, RefreshCw, Trash2 } from 'lucide-react'
import { useSlidingSelection } from '../../lib/Interactions'
import type { Shared } from '../../App'

// A page keeps its identity when the navigation order or language changes.
export const settingsPages = {
  appearance: [Monitor, '外观', 'Appearance'],
  lyrics: [TextQuote, '歌词', 'Lyrics'],
  themes: [Palette, '主题与配色', 'Themes'],
  mini: [PictureInPicture2, '迷你模式', 'Mini player'],
  desktop: [MonitorCog, '桌面', 'Desktop'],
  graphics: [Gauge, '动画与性能', 'Motion & performance'],
  playback: [PlayCircle, '播放控制', 'Playback'],
  output: [Headphones, '音频输出', 'Audio output'],
  local: [FolderOpen, '本地曲库', 'Local library'],
  sources: [RadioTower, '音源', 'Sources'],
  search: [Search, '搜索与推荐', 'Search'],
  downloads: [CloudDownload, '下载', 'Downloads'],
  general: [Settings2, '常规', 'General'],
  shortcuts: [Keyboard, '快捷键', 'Shortcuts'],
  network: [Globe, '网络连接', 'Network'],
  connections: [Cable, '连接与集成', 'Connections'],
  storage: [HardDrive, '存储与备份', 'Storage & backup'],
  about: [Info, '关于', 'About'],
  engine: [Cpu, '播放引擎', 'Engine'],
  developer: [CodeXml, '开发者', 'Developer']
} as const
export type SettingsTab = keyof typeof settingsPages
const tabs = Object.keys(settingsPages) as SettingsTab[]
const groups: Partial<Record<SettingsTab, [string, string]>> = {
  appearance: ['界面', 'Interface'],
  playback: ['音乐', 'Music'],
  general: ['应用', 'Application'],
  engine: ['高级', 'Advanced']
}
type SearchItem = { label: string; pref?: string; aliases?: string }
export type SettingSection = {
  title: string
  keywords: string
  body: ReactNode
  entries?: (string | SearchItem)[]
}
type Props = {
  initialQuery?: string
  pages: Record<SettingsTab, SettingSection[]>
  sectionRequest?: { current: string | undefined }
  tab: SettingsTab
  changeTab: (value: SettingsTab) => void
  reduce: boolean
  en: boolean
}

// Inspect declarative labels only. Inactive pages (including audio previews)
// should never mount just to populate the search index.
type SearchHit = { tab: SettingsTab; index: number; title: string; word?: string }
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
      for (const { label, pref = '', aliases = '' } of items) {
        const key = normalize(label)
        if (seen.has(key) || !matches([label, pref, aliases].join(' '))) continue
        seen.add(key)
        const bucket = key === query ? exact : partial
        bucket.push({ ...location, word: label })
      }
      if (!seen.size && matches([name, title, keywords, ...words].join(' '))) related.push(location)
    })
  }
  if (exact.length) return exact
  // Short section names such as “显示” should not hide matching controls.
  // Page names also take precedence over internal keys (Desktop vs desktop lyrics).
  return destinations.length ? [...destinations, ...partial] : [...partial, ...related]
}

export function SettingsPanel({ pages, tab, changeTab, en, reduce, sectionRequest, initialQuery = '' }: Props) {
  const heading = (id: SettingsTab) => settingsPages[id][en ? 2 : 1]
  const [query, search] = useState(initialQuery)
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
  const hits = searching ? searchSettings(pages, heading, terms) : []
  const cn = (zh: string, english: string) => (en ? english : zh)
  function jump(index: number, word?: string, smooth = true) {
    const scroller = page.current
    const section = scroller?.children[index] as HTMLElement | undefined
    if (!scroller || !section) return
    let target: HTMLElement | undefined
    if (word) {
      const key = normalize(word)
      const elements = Array.from(
        section.querySelectorAll<HTMLElement>('[data-setting-label],label,button,summary,h3,[aria-label]')
      )
      target =
        elements.find((el) => normalize(el.dataset.settingLabel || '') === key) ??
        elements.find((el) => normalize(el.getAttribute('aria-label') || el.textContent || '') === key) ??
        elements.find((el) => normalize(el.textContent || '').includes(key))
      if (target?.matches('input,select')) target = target.closest('label') || target
      target = target?.closest<HTMLElement>('[data-pref]') || target
      const details = target?.closest('details')
      if (details) details.open = true
      const control = 'input:enabled,select:enabled,textarea:enabled,button:enabled:not(.setting-info),summary'
      const focus = target?.matches(control)
        ? target
        : target?.querySelector<HTMLElement>(control) ?? target?.querySelector<HTMLElement>('.setting-info')
      focus?.focus({ preventScroll: true })
    }
    const row = target || section
    const preview = section.querySelector<HTMLElement>('.picture-preview, .desk-preview')
    const inset =
      preview &&
      (preview.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) &&
      getComputedStyle(preview).position === 'sticky'
        ? preview.offsetHeight + 8
        : 0
    const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
    scroller.scrollTo({ top: top - inset - 5, behavior: reduce || !smooth ? 'instant' : 'smooth' })
    mark(index)
    if (word && !reduce)
      row.animate([{ backgroundColor: 'var(--selected)' }, { backgroundColor: 'transparent' }], {
        duration: 950
      })
  }
  function go(i: SettingsTab, index = 0, word?: string) {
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
    const pref = sectionRequest?.current
    if (sectionRequest) sectionRequest.current = undefined
    const linked = pref && scroller
      ? Array.from(scroller.children).findIndex((section) => section.querySelector('[data-pref="' + CSS.escape(pref) + '"]'))
      : -1
    const y = Number(recall('settings', 'settings.' + tab))
    if (scroller && linked < 0 && !target?.word && !target?.index && y > 0 && Number.isFinite(y)) {
      scroller.scrollTop = y
      const top = scroller.getBoundingClientRect().top + 18
      mark(Math.max(0, Array.from(scroller.children).filter((child) => child.getBoundingClientRect().top <= top).length - 1))
    } else jump(target?.index ?? Math.max(0, linked), target?.word, false)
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
            autoFocus={!!initialQuery}
            type="text"
            aria-label={cn('搜索设置', 'Search settings')}
            placeholder={cn('搜索设置', 'Search')}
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
          <ActionSwitch selected={!!query} className="pref-search-end">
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
          </ActionSwitch>
        </div>
        <nav ref={nav} aria-label={cn('设置分类', 'Settings categories')} className="sliding">
          <i className="slide-mark" aria-hidden="true" />
          {tabs.flatMap((i) => {
            const Icon = settingsPages[i][0],
              group = groups[i]
            return [
              group && (
                <div key={'group' + i} className="pref-category">
                  {group[en ? 1 : 0]}
                </div>
              ),
              <button
                key={i}
                data-page={i}
                aria-current={!searching && tab === i ? 'page' : undefined}
                className={tab === i ? 'chosen' : ''}
                onClick={() => go(i)}
              >
                <Icon size={17} aria-hidden />
                {heading(i)}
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
                const Icon = settingsPages[hit.tab][0]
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
            <h3>{heading(tab)}</h3>
            {pages[tab].length > 1 && (
              <div
                className="pref-anchors section-tabs"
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
              data-page={tab}
              key={tab}
              ref={page}
              onScroll={(e) => {
                remember('settings', 'settings.' + tab, String(e.currentTarget.scrollTop))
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
      {custom(p.uiFont) && (
        <p className="font-selected">
          {cn('界面 · ', 'Interface · ')}
          {label(p.uiFont)}
        </p>
      )}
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
          <div role="group" aria-label={cn('字体来源', 'Font source')}>
            <button disabled={busy} aria-pressed={!system} onClick={() => tab(false)}><ActionImport size={15} aria-hidden="true" className="action-symbol" />
              {cn('已导入', 'Imported')} · {files.length}
            </button>
            <button disabled={busy} aria-pressed={system} onClick={() => tab(true)}><ActionType size={15} aria-hidden="true" className="action-symbol" />
              {cn('系统字体', 'System fonts')}
              {families.length ? ' · ' + families.length : ''}
            </button>
          </div>
          <button className="pill" disabled={busy} onClick={() => void changeFile()}>
            <FilePlus2 size={15} />
            {cn('导入字体', 'Import fonts')}
          </button>
        </div>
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
                <RefreshCw size={15} />
              </button>
            )}
          </div>
        ) : null}
        <Reveal>{busy && <p role="status"><BusyIcon />{cn('正在读取和校验字体…', 'Reading and validating fonts…')}</p>}</Reveal>
        <Reveal>{message && <p role="status">{message}</p>}</Reveal>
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
                    <Trash2 size={14} />
                  </button>
                )}
                <Disclosure>{preview === f.key && <FontPreview font={f.key} />}</Disclosure>
              </div>
            ))}
          </div>
        )}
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
