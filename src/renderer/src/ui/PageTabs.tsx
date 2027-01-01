import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown, type LucideIcon } from 'lucide-react'
import { Icon, type IconName } from './Controls'
import { Choice, MenuButton } from './Popups'
import { useItemMenu } from './useItemMenu'
import { SlidingMark } from './SlidingMark'
import { highlightBounds } from './highlightBounds'
import { tabScrollLeft } from './tabVisibility'
import './pageTabs.css'

type Item<K> = {
  id: K
  label: string
  icon: LucideIcon | IconName
  count?: number | string
  description?: string
}

type Props<K extends string> = {
  className: string
  label: string
  en: boolean
  items: Item<K>[]
  current?: K
  onChange: (id: K) => void
  disabled?: boolean
  navigation?: boolean
  moreClassName?: string
  actions?: (id: K) => ReactNode
}

// 标签和测量项均使用 border-box。保留布局宽度的小数，与间距同单位，避免入场缩放影响折叠。
export function tabLayoutWidth(cell: Element) {
  return parseFloat(getComputedStyle(cell).width) || 0
}

// 按全部选项测宽，包括暂时收进更多菜单的项。若只按可见按钮限宽会无法再次展开。
export function fitTabRow(row: HTMLElement, css: CSSStyleDeclaration, content: number) {
  const padding = parseFloat(css.paddingInlineStart) + parseFloat(css.paddingInlineEnd)
  const border = parseFloat(css.borderInlineStartWidth) + parseFloat(css.borderInlineEndWidth)
  const frame = padding + border
  // 非整数显示缩放时为分数像素留出余量。
  row.style.setProperty('--choices-width', Math.ceil(content + frame + 1) + 'px')
  return tabLayoutWidth(row) - frame
}

// 仅移动焦点，切换视图可能清空选择或发起网络请求。
export function moveTabFocus(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
  const buttons = Array.from(
    e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button:enabled')
  ).filter((b) => b.checkVisibility({ visibilityProperty: true }))
  const i = buttons.indexOf(e.target as HTMLButtonElement)
  if (i < 0) return
  e.preventDefault()
  e.stopPropagation()
  const step = e.key === 'ArrowRight' ? 1 : -1
  const next = (i + step + buttons.length) % buttons.length
  const index = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : next
  const button = buttons[index]
  const rail = e.currentTarget
  const style = getComputedStyle(rail)
  if (rail.scrollWidth <= rail.clientWidth || !['auto', 'scroll'].includes(style.overflowX)) {
    button.focus()
    return
  }
  // 焦点目标只露出一部分时，浏览器可能不滚动。沿用选中标记的分数边界，只移动当前横栏。
  button.focus({ preventScroll: true })
  if (document.activeElement !== button) return
  const padding = parseFloat(style.scrollPaddingLeft) || 0
  rail.scrollLeft = tabScrollLeft(highlightBounds(rail, button), undefined, rail.scrollLeft, rail.clientWidth, padding)
}

export function PageTabs<K extends string>({
  className,
  label,
  en,
  items,
  current,
  onChange,
  actions,
  disabled,
  navigation,
  moreClassName = ''
}: Props<K>) {
  const nav = useRef<HTMLElement>(null)
  const menu = useItemMenu()
  const [limit, setLimit] = useState(items.length)
  const selected = items.findIndex(({ id }) => id === current)
  const folded = limit < items.length
  const signature = items.map(({ id }) => id).join('|')

  // 按钮移出该行后内部文字仍保留自然宽度。
  useLayoutEffect(() => {
    const row = nav.current!
    const cells = Array.from(
      row.querySelectorAll<HTMLElement>(':scope > button:not(.page-tab-more) > .page-tab-content')
    )
    const moreCell = row.querySelector<HTMLElement>(':scope > .page-tab-more > .page-tab-content')
    function measure() {
      if (!row.clientWidth || !moreCell) return
      const css = getComputedStyle(row)
      const gap = parseFloat(css.columnGap)
      const widths = cells.map((el) => tabLayoutWidth(el) + gap)
      const more = tabLayoutWidth(moreCell) + gap
      const total = widths.reduce((sum, width) => sum + width, 0)
      let space = fitTabRow(row, css, total - gap) + gap - 1
      let count = widths.length
      if (total > space) {
        space -= more + (widths[selected] ?? 0)
        count = 0
        while (count < widths.length) {
          if (count !== selected) {
            if (widths[count] > space) break
            space -= widths[count]
          }
          count++
        }
      }
      // 隐藏按钮前转移焦点，搜索中调整大小不能移走焦点。
      const focused = cells.findIndex((cell) => cell.parentElement === document.activeElement)
      const hideTab = focused >= count && focused !== selected
      const hideMore =
        count === cells.length &&
        (moreCell.parentElement === document.activeElement ||
          (moreCell.parentElement?.getAttribute('aria-expanded') === 'true' && document.activeElement?.closest('.page-tab-menu')))
      if (hideTab || hideMore) (cells[selected] ?? cells[0])?.parentElement?.focus({ preventScroll: true })
      setLimit(count)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    if (moreCell) observer.observe(moreCell)
    cells.forEach((cell) => observer.observe(cell))
    return () => observer.disconnect()
  }, [signature, selected, folded, en])

  const choices = (except?: K, hiddenOnly = false) =>
    items.map(({ id, label: name, icon: Glyph, count }, index) => {
      const hidden = index >= limit && id !== current
      if (id === except || (hiddenOnly && !hidden)) return null
      return (
        <button
          key={id}
          role="menuitem"
          disabled={disabled}
          aria-label={count == null ? name : name + ' · ' + count}
          aria-current={id === current ? 'page' : undefined}
          onClick={() => onChange(id)}
        >
          {typeof Glyph === 'string' ? <Icon name={Glyph} size={17} /> : <Glyph size={17} aria-hidden />}
          <span>{name}</span>
          {id === current && <Check size={15} aria-hidden />}
          {count != null && <small>{count}</small>}
        </button>
      )
    })
  return (
    <nav
      ref={nav}
      role={navigation ? undefined : 'group'}
      className={'page-tabs adaptive-tabs ' + className}
      aria-label={label}
      data-folded={folded || undefined}
      onKeyDown={moveTabFocus}
    >
      <SlidingMark />
      {items.map(({ id, icon: Glyph, label: name, count, description }, i) => (
        <button
          key={id}
          {...(!disabled && menu.bind(id))}
          disabled={disabled}
          type="button"
          className={id === current ? 'selected' : undefined}
          aria-hidden={i >= limit && id !== current ? true : undefined}
          aria-current={navigation && id === current ? 'page' : undefined}
          aria-pressed={navigation ? undefined : id === current}
          aria-label={name}
          aria-description={description ?? count?.toString()}
          tabIndex={i >= limit && id !== current ? -1 : undefined}
          data-hidden={(i >= limit && id !== current) || undefined}
          onClick={() => onChange(id)}
        >
          {menu.render(id, name, () => (
            <>
              <Choice icon="open" click={() => onChange(id)}>{(en ? 'Open · ' : '打开 · ') + name}</Choice>
              {actions?.(id)}
              {items.length > 1 && <hr />}
              {choices(id)}
            </>
          ), 'library-actions page-tab-menu')}
          <span className="page-tab-content">
            {typeof Glyph === 'string' ? <Icon name={Glyph} size={17} /> : <Glyph size={17} aria-hidden />}
            {name}
            {!!count && <small>{count}</small>}
          </span>
        </button>
      ))}
      {folded ? (
        <MenuButton
          disabled={disabled}
          cls={'page-tab-more ' + moreClassName}
          menuClass="library-actions page-tab-menu"
          title={en ? 'More categories' : '更多分类'}
          content={choices(undefined, true)}
        >
          <span className="page-tab-content">
            {en ? 'More' : '更多'}
            <ChevronDown size={15} aria-hidden />
          </span>
        </MenuButton>
      ) : (
        <span className="page-tab-more page-tab-measure" aria-hidden>
          <span className="page-tab-content">
            {en ? 'More' : '更多'}
            <ChevronDown size={15} aria-hidden />
          </span>
        </span>
      )}
    </nav>
  )
}
