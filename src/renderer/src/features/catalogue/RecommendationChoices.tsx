import { sourceSections } from '../../../../shared/sourceSections'
import { Icon as ControlIcon, moveSegment, type IconName } from '../../ui/Controls'
import { moveTabFocus } from '../../ui/PageTabs'
import { SlidingMark } from '../../ui/SlidingMark'
import {
  ChevronDown,
  Flame,
  Music2,
  Sparkles,
  LibraryBig,
  ListStart,
  Film,
  ListFilter,
  TrendingUp,
  RadioTower,
  LayoutGrid,
  Heart,
  type LucideIcon
} from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { Choice, MenuButton } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import './recommendationChoices.css'

type Item = readonly [string, string]
type Props = {
  icons?: Readonly<Record<string, LucideIcon | IconName>>
  sectionSource?: string
  items: readonly Item[]
  label: string
  value: string
  onChange: (value: string) => void
  en: boolean
  disabled?: boolean
}

// Keep the chosen item in the row even when the provider adds late tags.
// Measure the rendered font, including changes to UI language, scale and font.
export function RecommendationChoices({
  sectionSource,
  icons,
  items,
  label,
  value,
  onChange,
  en,
  disabled
}: Props) {
  const menu = useItemMenu()
  const sections = !!sectionSource
  const Icon = icons?.[value] ?? choiceIcon(sectionSource, value)
  const root = useRef<HTMLDivElement>(null)
  const meter = useRef<HTMLDivElement>(null)
  const [layout, arrange] = useState({ count: 0, pin: false })
  const selected = items.findIndex(([key]) => key === value)
  const more = en ? 'More' : '更多'
  const moreTitle = sections ? (en ? 'More categories' : '更多分类') : en ? 'More filters' : '更多筛选'
  // Some providers return hundreds of tags. Only measure a screenful plus the selection.
  const sample = items.slice(0, 32)
  const signature = JSON.stringify([sample, items.length, value, selected, more])
  useLayoutEffect(() => {
    const row = root.current!,
      ruler = meter.current!
    function measure() {
      const cells = Array.from(ruler.children, (node) => node.getBoundingClientRect().width)
      const extra = cells.pop()!
      const activeWidth = cells.pop()!
      const style = getComputedStyle(row)
      const gap = parseFloat(style.columnGap) || 0
      const padding = parseFloat(style.paddingInlineStart) + parseFloat(style.paddingInlineEnd)
      const border = parseFloat(style.borderInlineStartWidth) + parseFloat(style.borderInlineEndWidth)
      const total = cells.reduce((w, size) => w + size + gap, 0) - gap
      // Cap both rows from the complete sample, independent of the visible buttons.
      // Include the section border and the rounding allowance used by the fit check.
      row.style.setProperty('--choices-width', Math.ceil(total + padding + border + 1) + 'px')
      const budget = row.clientWidth - padding - 1
      let count = 0,
        pin = false
      if (cells.length === items.length && total <= budget) count = cells.length
      else {
        const fit = (space: number) => {
          let n = 0
          for (const w of cells) {
            if (space < w + gap) break
            space -= w + gap
            n++
          }
          return n
        }
        count = fit(budget - extra)
        if (selected >= count) {
          pin = true
          count = fit(budget - extra - activeWidth - gap)
        }
      }
      arrange((prev) => (prev.count === count && prev.pin === pin ? prev : { count, pin }))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    observer.observe(ruler)
    return () => observer.disconnect()
  }, [signature, selected, items.length])
  const visible = items.slice(0, layout.count)
  if (layout.pin && selected >= layout.count && items[selected]) visible.push(items[selected])
  const hidden = items.length > visible.length
  return (
    <div
      ref={root}
      role={sections ? 'navigation' : 'group'}
      onKeyDown={sections ? moveTabFocus : moveSegment}
      aria-label={label}
      className={
        sections
          ? 'page-tabs browse-nav recommendation-choices'
          : 'segment-track recommendation-filters recommendation-choices'
      }
    >
      <SlidingMark />
      <div aria-hidden="true" className="choice-measure">
        <div ref={meter}>
          {sample.map(([key, name]) => (
            <i key={key} data-label={name} data-active={key === value} />
          ))}
          <i data-label={items[selected]?.[1] || ''} data-active="true" />
          <i className="measure-more" data-label={more} />
        </div>
      </div>
      {visible.map(([key, name], i) => (
        <button
          key={key}
          className="choice-item"
          {...(sections && !disabled && menu.bind(key))}
          disabled={disabled}
          data-tip={name}
          tabIndex={sections ? undefined : key === value || (selected < 0 && i === 0) ? 0 : -1}
          aria-current={sections && key === value ? 'page' : undefined}
          aria-pressed={sections ? undefined : key === value}
          onClick={() => onChange(key)}
        >
          {sections && !disabled && menu.render(key, name, () => (
            <>
              <Choice icon="open" click={() => onChange(key)}>{(en ? 'Open · ' : '打开 · ') + name}</Choice>
              <OverflowItems icons={icons} sectionSource={sectionSource} items={items} from={0} value={key} onChange={onChange} />
            </>
          ))}
          {key === value && (typeof Icon === 'string'
            ? <ControlIcon name={Icon} cls="choice-icon" />
            : <Icon className="choice-icon" aria-hidden="true" />)}
          <span>{name}</span>
        </button>
      ))}
      {hidden && (
        <MenuButton
          title={moreTitle}
          disabled={disabled}
          cls="browse-more"
          menuClass="library-actions choice-menu"
          content={
            <OverflowItems
              icons={icons}
              sectionSource={sectionSource}
              items={items}
              from={layout.count}
              value={value}
              onChange={onChange}
            />
          }
        >
          {more}
          <ChevronDown size={14} />
        </MenuButton>
      )}
    </div>
  )
}

const sectionIcons: Record<string, LucideIcon | IconName> = {
  rank: 'charts',
  hotSongs: Flame,
  new: Music2,
  hot: 'playlists',
  newAlbum: 'albums',
  singers: 'artists',
  recommended: Sparkles,
  allPlaylists: LibraryBig,
  latestPlaylists: ListStart,
  rising: TrendingUp,
  hotRadio: 'radios',
  newRadio: RadioTower,
  program: 'episode',
  mvTop: 'mvTop',
  tags: LayoutGrid,
  saved: Heart
}

function choiceIcon(source: Props['sectionSource'], key: string) {
  if (!source) return key ? 'tagFilter' : ListFilter
  if (source === 'DB' && key === 'hotRadio') return Film
  return sourceSections(source).find((entry) => entry.kind === key)?.icon ?? sectionIcons[key] ?? LayoutGrid
}

function OverflowItems({
  sectionSource,
  icons,
  items,
  from,
  value,
  onChange
}: Pick<Props, 'icons' | 'sectionSource' | 'items' | 'value' | 'onChange'> & { from: number }) {
  return (
    <>
      {items.slice(from).map(([key, name]) => {
        if (key === value) return null
        const Glyph = icons?.[key] ?? choiceIcon(sectionSource, key)
        return (
          <button role="menuitemradio" key={key} aria-checked={false} onClick={() => onChange(key)}>
            {typeof Glyph === 'string' ? <ControlIcon name={Glyph} size={17} /> : <Glyph aria-hidden size={17} />}
            <span>{name}</span>
          </button>
        )
      })}
    </>
  )
}
