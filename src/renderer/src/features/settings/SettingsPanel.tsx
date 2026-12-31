import { useState, useRef, useLayoutEffect, useEffect, useId } from 'react'
import { useResultSelection } from '../../lib/Interactions'
import { usePaneMotion } from '../../lib/useMotion'
import { advanceScroll } from '../../../../core/componentMotion'
import { recall, remember } from '../../ui/browseMemory'
import { listPrimary } from '../../ui/listKeys'
import { Icon as ControlIcon } from '../../ui/Controls'
import { FilterInput, FieldClear } from '../../ui/Inputs'
import { ListViewport } from '../../ui/ListViewport'
import { SlidingMark } from '../../ui/SlidingMark'
import { ChevronRight } from 'lucide-react'
import { moveTabFocus } from '../../ui/PageTabs'
import { type Props, type SettingsTab, settingsPages, tabs, groups } from './settingsSections'
import { normalize, searchSettings, type SearchHit } from './settingsSearch'
export { settingsPages, type SettingsTab, type SettingSection, type SectionRequest } from './settingsSections'

export { FontPicker } from './FontPicker'

export function SettingsPanel({
  pages,
  tab,
  lesson,
  pageAction,
  changeTab,
  en,
  reduce,
  reduceOverlays,
  sectionRequest,
  initialQuery = ''
}: Props) {
  const heading = (id: SettingsTab) => settingsPages[id][en ? 2 : 1]
  const [query, search] = useState(initialQuery)
  const { selection, cursor, select: highlight, pointerProps, clearPreview } = useResultSelection()
  const [current, mark] = useState(0)
  const page = useRef<HTMLDivElement>(null)
  // 锚点跳转途中经过的分区不计为新选择。
  const jumpFrame = useRef<number | undefined>(undefined)
  const clearHit = useRef<(() => void) | undefined>(undefined)
  const realign = useRef<(() => void) | undefined>(undefined)
  const field = useRef<HTMLInputElement>(null)
  const anchors = useRef<HTMLDivElement>(null)
  const pageId = useId()
  const list = useRef<HTMLDivElement>(null)
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean)
  const searching = terms.length > 0
  usePaneMotion(page, searching ? '' : tab, reduceOverlays)
  const hits = searching ? searchSettings(pages, heading, terms, en) : []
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
  // 折叠长卡片底部时保持开关在指针下，用户向上滚动后释放多余滚动范围。
  function holdPosition() {
    const el = page.current
    if (el?.scrollTop) el.style.setProperty('--held-offset', el.scrollTop + 'px')
  }
  function showHit(row: HTMLElement) {
    // 无内边距的设置行单独绘制底色，保留原有分隔线、焦点环和控件位置。
    const highlightRow = row.matches('.explained-setting, .shortcut-entry, .shortcut-editor, .folia-presentation')
    row.dataset.settingHit = highlightRow ? 'row' : 'control'
    // 减少动态效果时保留同样时长的静态提示，让键盘和鼠标定位都有可见落点。
    const color = { backgroundColor: 'var(--selected)' }
    const animation = row.animate(reduce ? [color, color] : [{ ...color, offset: 0 }], {
      duration: 950,
      pseudoElement: highlightRow ? '::after' : null
    })
    const clear = () => {
      if (clearHit.current !== clear) return
      clearHit.current = undefined
      animation.cancel()
      delete row.dataset.settingHit
    }
    clearHit.current = clear
    animation.onfinish = animation.oncancel = clear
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
      // 多个可独立搜索的标题可能编辑同一偏好。
      target = target?.closest<HTMLElement>('[data-setting-label], [data-pref]') || target
    }
    const heading = typeof match === 'string' && !target
      ? section.querySelector<HTMLElement>('.pref-card > h4') ??
        scroller.closest('.settings')?.querySelector<HTMLElement>('.pref-page-heading > h3')
      : undefined
    if (target) {
      const details = target.closest('details')
      if (details) details.open = true
      const control =
        'input:enabled,select:enabled,textarea:enabled,button:enabled:not(.setting-info,[tabindex="-1"]),summary'
      const focus = target.matches(control)
        ? target
        : (target.querySelector<HTMLElement>(control) ?? target.querySelector<HTMLElement>('.setting-info'))
      if (focus) focus.focus({ preventScroll: true })
      else if (typeof match === 'string') field.current?.focus({ preventScroll: true })
    } else if (heading) {
      heading.focus({ preventScroll: true })
    }
    const row = target || section
    const preview = section.querySelector<HTMLElement>('.picture-preview, .desk-preview')
    const offset = () => {
      const inset =
        preview &&
        preview.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING &&
        getComputedStyle(preview).position === 'sticky'
          ? preview.offsetHeight
          : 0
      // 矮窗口下吸顶预览与焦点行分配剩余高度，避免焦点行下缘超出视口。
      const room = scroller.clientHeight - inset - row.offsetHeight
      const top = inset ? inset + Math.min(13, Math.max(0, room / 2)) : 5
      const frame = scroller.getBoundingClientRect()
      const start = row.getBoundingClientRect().top - frame.top + scroller.scrollTop - top
      // 控件可能换行到标签下方。即使无法容纳整个设置项，也要让焦点选项留在面板内。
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
    // 目录状态和存储报告挂载后可能改变上方高度，仅在用户接管前固定目标位置。
    if (!smooth) {
      realign.current = () => {
        if (scroller.contains(row)) scroller.scrollTop = offset()
      }
    }
    if (reduce || !smooth || Math.abs(destination - position) <= 1) scroller.scrollTop = destination
    else {
      // 沿用滚轮阻尼，避免原生平滑滚动在用户打断或切换分区后仍提交合成帧。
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
    clearHit.current?.()
    if (target) showHit(target)
    else if (heading) showHit(heading)
  }
  function openHit(item: SearchHit) {
    if (item.activate) item.activate()
    else go(item.tab, item.index, item.word ?? '')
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
        row
          ?.querySelector<HTMLElement>('input:enabled,select:enabled,button:enabled:not(.setting-info)')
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
    // 跳转和跟随滚动已测量完全展开的初始布局，仅后续变化播放动画，搜索或恢复标签后也一样。
    scroller.dataset.ready = ''
    return () => {
      stopJump()
      clearHit.current?.()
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
    // 仅在横向栏内显示目标标签。滚动外层可能导致矮屏下焦点编辑器被页脚遮挡。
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
      if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || field.current?.closest('[inert]'))
        return
      if (listPrimary(e) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        field.current?.focus()
        field.current?.select()
      }
    }
    // 优先让嵌套列表处理自身搜索，如运行日志。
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
        <ListViewport as="nav" en={en} aria-label={cn('设置分类', 'Settings categories')} className="sliding">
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
        </ListViewport>
      </aside>
      <div className="pref-content">
        {searching ? (
          <>
            <h3 aria-live="polite">
              {cn('搜索结果', 'Results')} · {hits.length}
            </h3>
            <ListViewport en={en} className="pref-results" ref={list} onPointerLeave={clearPreview}>
              {hits.map((hit, i) => {
                const icon = settingsPages[hit.tab][0]
                return (
                  <button
                    key={hit.tab + '-' + hit.index + '-' + hit.word}
                    aria-description={hit.byHelp ? undefined : hit.help}
                    data-tip={hit.byHelp ? undefined : hit.help}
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
                      {hit.byHelp && <small className="pref-match-help">{hit.help}</small>}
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
            </ListViewport>
          </>
        ) : (
          <>
            <div className="pref-page-heading">
              <h3 tabIndex={-1}>{heading(tab)}</h3>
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
                data-wheel-page={pageId}
                onWheelCapture={interruptJump}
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
            <ListViewport
              en={en} onReturn={interruptJump}
              id={pageId}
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
                  {/* 显示帮助时锚点索引也始终对应分区。 */}
                  {i === 0 && lesson}
                  <div className="pref-card">
                    {pages[tab].length > 1 && <h4 tabIndex={-1}>{title}</h4>}
                    {body}
                  </div>
                </section>
              ))}
            </ListViewport>
          </>
        )}
      </div>
    </div>
  )
}
