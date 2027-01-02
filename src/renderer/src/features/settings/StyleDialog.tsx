import { ListViewport } from '../../ui/ListViewport'
import { choice, useRecord, useText } from '../../ui/browseMemory'
import { useBrowsePosition } from '../../ui/useBrowsePosition'
import { iconHint } from '../../ui/Tooltip'
import { Reveal } from '../../ui/Disclosure'
import { EffectStudio } from '../lyrics/EffectStudio'
import { regularLabels, regularSearch } from '../../../../shared/regularLyrics'
import { sameAppearance } from '../../../../shared/regularAppearance'
import type { Theme } from '../../../../core/theme'
import { startTransition, useEffect, useState, useLayoutEffect, useRef } from 'react'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import { SettingExplanation } from './SettingExplanation'
import { Check } from 'lucide-react'
import { defaults } from '../../../../shared/model'
import catalog from '../../../../shared/catalog.json'
import { FoliaPool } from './FoliaDisplayControls'
import { Icon, Segments } from '../../ui/Controls'
import { ClearField } from '../../ui/Inputs'
import type { Shared } from '../../lib/appContract'
import { EmptyState } from '../../ui/EmptyState'
import { SearchX } from 'lucide-react'
import type { ReactElement, ReactNode, RefObject } from 'react'

import { OptionDialog } from './OptionDialog'
import { settingControls } from './SettingControls'

// 返回目录的首批要和卸载预览共用主线程，只挂载前两行（最宽四列）。其余卡片保留位置，
// 后续帧不再承担卸载工作，逐帧补齐更多按钮，给独占输出消息留出交付时间。
const firstCards = 8
const cardBatch = 20
function StyleCards({ progressive, cards, children }: {
  progressive: boolean
  cards: ReactElement[]
  children: ReactNode
}) {
  const [visible, show] = useState(progressive ? firstCards : Infinity)
  const pending = progressive && visible < cards.length
  useEffect(() => {
    if (!pending) return
    const frame = requestAnimationFrame(() => show(visible + cardBatch))
    return () => cancelAnimationFrame(frame)
  }, [pending, visible])
  return (
    <div className="styles" aria-busy={pending}>
      {pending
        ? cards.map((card, i) => i < visible ? card : <div key={card.key} className="style-item" aria-hidden />)
        : cards}
      {children}
    </div>
  )
}

export function StyleDialog({
  s,
  en,
  set,
  send,
  open,
  panel,
  dialog,
  theme,
  time,
  close,
  title
}: Shared & {
  dialog: RefObject<HTMLElement | null>
  panel: string
  theme: Theme
  time: number
  close: () => void
  title: string
}) {
  const [, id, pref] = panel.split(':')
  const { p, t, privateSong, cn, shuffleStyles } = settingControls({ s, en, set, send, open })
  // 从播放器进入时记录模式，编辑中随机切换不能将草稿移到下一首的效果。
  const [selectedStyle, editStyle] = useState(() => (panel === 'style:current' ? p.style : ''))
  const fromSearch = id === 'normal'
  const editMode = fromSearch ? 'normal' : selectedStyle
  const regularCustom =
    !sameAppearance(p.regularLook, defaults.regularLook) ||
    (Object.keys(regularLabels) as (keyof typeof regularLabels)[]).some((key) => p[key] !== defaults[key])
  const editing = !!editMode
  const styleOrigin = useRef<{ top: number; selector: string } | undefined>(undefined)
  const [returningToTop, setReturningToTop] = useState(false)
  function tuneStyle(mode: string, current = false) {
    styleOrigin.current = {
      top: dialog.current?.querySelector('.body')?.scrollTop ?? 0,
      selector: current ? '.style-tune-current' : '[data-edit="' + CSS.escape(mode) + '"]'
    }
    editStyle(mode)
  }
  function backToStyles() {
    // 从目录进入的编辑器必须立即恢复原来的卡片和精确滚动位置，包括最后一行。
    const direct = !styleOrigin.current && id === 'current'
    if (direct) {
      // 从播放页首次返回时还要卸载预览和参数页，允许目录的首次渲染让出主线程。
      startTransition(() => {
        setReturningToTop(true)
        editStyle('')
      })
      return
    }
    setReturningToTop(false)
    editStyle('')
    if (fromSearch) open('style')
  }
  const [styleScope, styleTab] = useState(() =>
      Number(choice('tab', 'styles.scope', ['0', '1', '2', '3'], '0'))
    ),
    [styleFilter, filterStyle] = useText('styles.filter')
  useRecord('tab', 'styles.scope', String(styleScope))
  const customStyle = (mode: string) => {
    if (mode === 'normal') return regularCustom
    if (mode !== 'tune') return !!p.foliaProfiles?.[mode]
    // Tune 还在单个效果配置外单独保存这四项设置。
    return (
      p.tuneCharacter !== defaults.tuneCharacter ||
      p.tuneScene !== defaults.tuneScene ||
      p.tuneKeywordColors !== defaults.tuneKeywordColors ||
      p.tuneKeywords !== defaults.tuneKeywords ||
      Object.keys(p.foliaProfiles?.tune ?? {}).some((key) => key !== 'tuning')
    )
  }
  const currentStyle = catalog.styles.find((item) => item.id === p.style)
  const styleRows = editing
    ? []
    : (styleScope === 0 || styleScope === 3
        ? catalog.styles
        : (styleScope === 1 ? s.styleStars : s.styleRecent).flatMap((id) =>
            catalog.styles.filter((v) => v.id === id)
          )
      ).filter((v) => {
        if (styleScope === 3 && !customStyle(v.id)) return false
        const extra =
          v.id === 'nebbia'
            ? ' AI 笔顺 handwriting stroke full6 own2'
            : v.id === 'normal'
              ? ' ' + Object.values(regularSearch).flat().join(' ')
              : ''
        const family = v.id === 'normal' ? 'LightMusic' : v.id.startsWith('mod:') ? 'Folium' : 'Folia'
        return (v.zh + ' ' + v.en + ' ' + v.id + ' ' + family + extra)
          .toLowerCase()
          .includes(styleFilter.trim().toLowerCase())
      })

  useBrowsePosition(dialog, !editing && !styleFilter ? 'styles.' + styleScope : '', undefined, '.body')
  // 从具体效果返回优先于此前保存的标签位置。
  useLayoutEffect(() => {
    // 只在目录已提交后选择默认焦点，过渡期间重复按返回键仍按同一入口处理。
    const origin = styleOrigin.current ?? (returningToTop ? { top: 0, selector: '.style-tune-current' } : undefined)
    const body = dialog.current?.querySelector('.body')
    if (!body || editing || !origin) return
    styleOrigin.current = undefined
    body.scrollTop = origin.top
    const target =
      body.querySelector<HTMLElement>(origin.selector) ??
      body.querySelector<HTMLElement>('.style-tools input')
    target?.focus({ preventScroll: true })
    if (target && id === 'current' && origin.top === 0) target.scrollIntoView({ block: 'nearest' })
  }, [dialog, editing, id, returningToTop])

  const motion = useMotion(p)
  const stylePane = useRef<HTMLDivElement>(null)
  usePaneMotion(stylePane, editMode, motion.overlays || p.powerSave)

  return (
    <OptionDialog
      {...{ s, en, dialog, theme, close, title }}
      kind="style"
      editing={editing ? 'style' : undefined}
      onKeyDown={(e) => {
        if (!editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
          e.preventDefault()
          stylePane.current?.querySelector<HTMLInputElement>('.style-tools input')?.select()
        }
        if (editing && e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          backToStyles()
        }
      }}
    >
      <ListViewport en={en} className="body" ref={stylePane}>
        {editing && (
          <EffectStudio
            key={editMode}
            mode={editMode}
            {...{ s, en, theme, time, close }}
            focusSetting={id === 'normal' ? pref : undefined}
            back={backToStyles}
          />
        )}
        {!editing && (
          <>
            <SettingExplanation pref="style" title={cn('显示效果', 'Lyric layout')} en={en} />
            {shuffleStyles}
            <FoliaPool
              prefs={p}
              en={en}
              set={set}
              song={privateSong || t?.video ? undefined : t}
              tempo={s.styleTempo}
              send={send}
              session={s.session}
              expanded={id === 'director'}
            />
            <div className="row style-tools">
              <button
                className="style-tune-current"
                onClick={() => tuneStyle(p.style, true)}
                aria-label={cn('调整当前效果', 'Tune current')}
                data-tip={cn('调整当前效果', 'Tune current')}
              >
                <Icon name="styleControls" size={16} />
                <span>{currentStyle ? cn(currentStyle.zh, currentStyle.en) : p.style}</span>
              </button>
              <Segments
                label={cn('样式分类', 'Style category')}
                value={styleScope}
                change={styleTab}
                items={en ? ['All', 'Saved', 'Recent', 'Tuned'] : ['全部', '收藏', '最近使用', '已调整']}
              />
              <ClearField
                className="pattern"
                searchIcon="search"
                aria-label={cn('查找样式', 'Find style')}
                placeholder={cn('查找样式', 'Find style')}
                value={styleFilter}
                change={filterStyle}
                clearLabel={cn('清除样式搜索', 'Clear style search')}
              />
            </div>
            <StyleCards
              progressive={returningToTop && !styleScope && !styleFilter}
              cards={styleRows.map((l) => (
                <div key={l.id} className={'style-item ' + (p.style === l.id ? 'selected' : '')}>
                  <button
                    data-style={l.id}
                    aria-label={cn(l.zh, l.en)}
                    aria-pressed={p.style === l.id}
                    data-tip={en ? l.en : l.zh}
                    onClick={() => {
                      set({ style: l.id })
                      close()
                    }}
                  >
                    <span>{cn(l.zh, l.en)}</span>
                    {p.style === l.id && <Check size={14} aria-hidden />}
                  </button>
                  <button
                    className="style-edit"
                    data-edit={l.id}
                    data-custom={customStyle(l.id)}
                    data-tip={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                    aria-label={cn('调整 ', 'Tune ') + (en ? l.en : l.zh)}
                    onClick={() => tuneStyle(l.id)}
                  >
                    <Icon name="styleControls" size={15} />
                  </button>
                  <button
                    className="style-star"
                    aria-pressed={s.styleStars.includes(l.id)}
                    {...iconHint(
                      (s.styleStars.includes(l.id)
                        ? cn('取消收藏样式 ', 'Unsave style ')
                        : cn('收藏样式 ', 'Save style ')) + cn(l.zh, l.en)
                    )}
                    onClick={() => send({ type: 'starStyle', id: l.id })}
                  >
                    <Icon size={15} name={s.styleStars.includes(l.id) ? 'starredStyle' : 'starStyle'} />
                  </button>
                </div>
              ))}
            >
              {!styleScope && !styleFilter && (
                <div className="style-item">
                  <button
                    type="button"
                    data-tip={cn(
                      '启用随机切换，保留本曲固定和固定随机记忆',
                      'Enable shuffle, keeping pins and remembered draws'
                    )}
                    onClick={() => {
                      send({ type: 'styleDirector', action: 'activate', session: s.session })
                      close()
                    }}
                  >
                    {cn('随机', 'Shuffle')}
                  </button>
                </div>
              )}
            </StyleCards>
            <Reveal>
              {!styleRows.length && (
                <EmptyState
                  compact
                  icon={SearchX}
                  title={cn('暂无符合条件的样式', 'No matching styles')}
                  description={cn('清除筛选后查看全部样式。', 'Clear the filter to view all styles.')}
                />
              )}
            </Reveal>
          </>
        )}
      </ListViewport>
    </OptionDialog>
  )
}
