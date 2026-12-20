import { Icon as ControlIcon } from '../../ui/Controls'
import {
  ChevronDown,
  ChartNoAxesColumn,
  Flame,
  Music2,
  ListMusic,
  Disc3,
  MicVocal,
  Sparkles,
  LibraryBig,
  Film,
  ListFilter,
  TrendingUp,
  Radio,
  RadioTower,
  Clapperboard,
  LayoutGrid,
  Heart,
  type LucideIcon
} from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { MenuButton } from '../../ui/Popups'
import './recommendationChoices.css'

type Item = readonly [string, string]
type Props = {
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
  items,
  label,
  value,
  onChange,
  en,
  disabled
}: Props) {
  const sections = !!sectionSource
  const Icon = choiceIcon(sectionSource, value)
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
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0
      const budget = row.clientWidth - 1
      const total = cells.reduce((w, size) => w + size + gap, 0) - gap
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
      aria-label={label}
      className={
        sections ? 'browse-nav recommendation-choices' : 'recommendation-filters recommendation-choices'
      }
    >
      <div aria-hidden="true" className="choice-measure">
        <div ref={meter}>
          {sample.map(([key, name]) => (
            <i key={key} data-label={name} data-active={key === value} />
          ))}
          <i data-label={items[selected]?.[1] || ''} data-active="true" />
          <i className="measure-more" data-label={more} />
        </div>
      </div>
      {visible.map(([key, name]) => (
        <button
          key={key}
          className="choice-item"
          disabled={disabled}
          data-tip={name}
          aria-current={sections && key === value ? 'page' : undefined}
          aria-pressed={sections ? undefined : key === value}
          onClick={() => onChange(key)}
        >
          {key === value && <Icon className="choice-icon" aria-hidden="true" />}
          <span>{name}</span>
        </button>
      ))}
      {hidden && (
        <MenuButton
          title={moreTitle}
          disabled={disabled}
          cls="browse-more"
          content={
            <OverflowItems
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

function Episode({ size, className }: { size?: number; className?: string }) {
  return <ControlIcon name="episode" size={size} cls={className} />
}
function Topic({ size, className }: { size?: number; className?: string }) {
  return <ControlIcon name="tagFilter" size={size} cls={className} />
}
const sectionIcons: Record<string, LucideIcon | typeof Episode> = {
  rank: ChartNoAxesColumn,
  hotSongs: Flame,
  new: Music2,
  hot: ListMusic,
  newAlbum: Disc3,
  singers: MicVocal,
  recommended: Sparkles,
  allPlaylists: LibraryBig,
  rising: TrendingUp,
  hotRadio: Radio,
  newRadio: RadioTower,
  program: Episode,
  mvTop: Clapperboard,
  tags: LayoutGrid,
  saved: Heart
}

function choiceIcon(source: Props['sectionSource'], key: string) {
  if (!source) return key ? Topic : ListFilter
  if (source === 'DB' && key === 'hotRadio') return Film
  return sectionIcons[key] ?? LayoutGrid
}

function OverflowItems({
  sectionSource,
  items,
  from,
  value,
  onChange
}: Pick<Props, 'sectionSource' | 'items' | 'value' | 'onChange'> & { from: number }) {
  return (
    <>
      {items.slice(from).map(([key, name]) => {
        if (key === value) return null
        const Glyph = choiceIcon(sectionSource, key)
        return (
          <button role="menuitemradio" key={key} aria-checked={false} onClick={() => onChange(key)}>
            <Glyph aria-hidden size={17} />
            <span>{name}</span>
          </button>
        )
      })}
    </>
  )
}
