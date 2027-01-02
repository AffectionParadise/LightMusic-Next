import type { Shared } from '../../lib/appContract'
import { type CoverAction, type WallControls, normalize, useWallTracks, AlbumArt, Wall } from './CoverWall'
import { active, trackByline } from '../../../../shared/model'
import { PopupMenu, Choice, Submenu } from '../../ui/Popups'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import { Icon } from '../../ui/Controls'
import { type ReactNode, useState, useRef, useLayoutEffect, useCallback, type CSSProperties } from 'react'
import { useCoverFlight } from './useCoverFlight'
import { useMotion } from '../../lib/useMotion'
import { recall, remember as record } from '../../ui/browseMemory'
import { wallKey, forgetWallPositions, rememberQuery } from './wallMemory'
import { useSearchHint, FieldClear } from '../../ui/Inputs'
import { currentLine } from '../../../../core/lyrics'
import { ListMusic, ChevronDown, Search, Scaling, PanelTopClose, ChevronsUp, PanelTopOpen } from 'lucide-react'
import { Reveal } from '../../ui/Disclosure'
import { WallChoice, WallIndex } from './WallIndex'
import { imageAction } from '../../ui/ResourceTools'
import { rubyText } from '../lyrics/RubyText'
import './coverBrowser.css'

import './wallLayout.css'

function CoverMenu({
  menu,
  s,
  en,
  send,
  open,
  close
}: Pick<Shared, 's' | 'en' | 'send' | 'open'> & { menu: CoverAction; close: () => void }) {
  const { track, entry } = menu
  const id = track.id
  const current = entry ? entry === s.current : active(s)?.id === id
  const playing = current && s.playing
  const liked = s.lists.find((l) => l.id === 'liked')?.ids.includes(id)
  const lists = s.lists.filter((l) => l.id !== 'local' && l.id !== 'liked')
  const cn = (zh: string, english: string) => (en ? english : zh)
  return (
    <PopupMenu anchor={menu} label={cn('歌曲操作', 'Track actions')} close={close} cls="track-menu">
      <Choice icon={playing ? 'pause' : 'play'} click={menu.play}>
        {playing ? cn('暂停', 'Pause') : cn('播放', 'Play')}
      </Choice>
      <Choice icon="playNext" click={() => send({ type: 'insert', ids: [id] })}>
        {cn('下一首播放', 'Play next')}
      </Choice>
      <Choice icon="append" click={() => send({ type: 'append', ids: [id] })}>
        {cn('追加到队尾', 'Append')}
      </Choice>
      <Choice icon={liked ? 'favorited' : 'favorite'} click={() => send({ type: 'like', ids: [id] })}>
        {liked ? cn('取消收藏', 'Unfavorite') : cn('收藏歌曲', 'Favorite')}
      </Choice>
      {!!lists.length && (
        <Submenu icon="addToPlaylist" label={cn('添加到歌单', 'Add to playlist')}>
          {lists.map((l) => (
            <Choice
              key={l.id}
              icon="playlistAdd"
              click={() => send({ type: 'addTo', ids: [id], list: l.id })}
            >
              {l.title}
            </Choice>
          ))}
        </Submenu>
      )}
      <hr />
      {track.source && <TrackShortcuts track={track} jobs={s.jobs} en={en} send={send} open={open} />}
      <button role="menuitem" onClick={() => open('mv:' + id)}>
        <Icon name="videoSearch" />
        <span>{cn('查找 MV', 'Find music videos')}</span>
      </button>
      {current && (
        <Choice icon="songInfo" click={() => open('info')}>
          {cn('歌曲信息', 'Track details')}
        </Choice>
      )}
      {current && track.source && (
        <Choice icon="sourceSwitch" click={() => open('sourceChoice')}>
          {cn('手动换源', 'Switch source')}
        </Choice>
      )}
      {track.source ? (
        <Choice icon="external" click={() => send({ type: 'sourcePage', id })}>
          {cn('打开来源网页', 'Open source page')}
        </Choice>
      ) : (
        <Choice icon="locateFile" click={() => send({ type: 'reveal', id })}>
          {cn('打开所在位置', 'Show in folder')}
        </Choice>
      )}
      {entry && (
        <>
          <hr />
          <Choice icon="queueRemove" click={() => send({ type: 'unqueue', ids: [entry] })}>
            {cn('移出队列', 'Remove from queue')}
          </Choice>
        </>
      )}
    </PopupMenu>
  )
}

type Props = Pick<Shared, 's' | 'en' | 'send' | 'open'> & {
  remember: boolean
  time: number
  credits: ReactNode
  actions: ReactNode
}

export function CoverBrowser({ s, en, send, open, time, actions, credits, remember }: Props) {
  const t = active(s)
  const [menu, context] = useState<CoverAction>()
  const hero = useCoverFlight(s.current, t?.id, useMotion(s.prefs).collections)
  // 播放时钟仅刷新歌词预览，不刷新封面网格。
  const dispatch = useRef(send)
  useLayoutEffect(() => {
    dispatch.current = send
  }, [send])
  const chooseTrack = useCallback<Shared['send']>((c) => dispatch.current(c), [])
  const [id, choose] = useState(() => {
    const saved = recall('tab', 'wall.collection')
    return s.lists.find(list => wallKey(list.id) === saved)?.id ?? (saved === wallKey('') || t ? '' : 'local')
  })
  const [query, setQuery] = useState(() => recall('text', wallKey(id)) ?? '')
  function search(text: string) {
    setQuery(text)
    rememberQuery(wallKey(id), text)
  }
  function browse(next: string) {
    if (next === id) return
    record('tab', 'wall.collection', wallKey(next))
    setQuery(recall('text', wallKey(next)) ?? '')
    choose(next)
  }
  useLayoutEffect(() => {
    if (!remember) setQuery('')
  }, [remember])
  const [locate, follow] = useState(0)
  const swipe=useRef<{x:number;y:number;pointer:number}|undefined>(undefined)
  const consumedSwipe=useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const hint = useSearchHint(input, en ? 'Song, artist or album' : '搜索歌曲、歌手、专辑',
    en ? 'Search songs' : '搜索歌曲', en ? 'Search' : '搜索')
  const controls = useRef<WallControls>(null)
  const [fold, setFold] = useState(0)
  const [indexOpen, setIndexOpen] = useState(false)
  const cancelReorder = useRef<(() => boolean) | null>(null)
  const indexButton = useRef<HTMLButtonElement>(null)
  const p = s.prefs
  const folded = p.wallSuite === 'bravais' ? fold : 0
  const focusSearch = useCallback(() => {
    input.current?.focus({ preventScroll: true })
    input.current?.select()
    input.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  // 矮视口下抽屉会覆盖并禁用工具栏，退出浮层停止拦截后才恢复焦点。
  const pendingFocus = useRef<'index' | 'search' | null>(null)
  const closeIndex = useCallback(() => {
    pendingFocus.current = 'index'
    setIndexOpen(false)
  }, [])
  const revealSearch = useCallback(() => {
    if (!indexOpen) return focusSearch()
    pendingFocus.current = 'search'
    setIndexOpen(false)
  }, [indexOpen, focusSearch])
  useLayoutEffect(() => {
    if (indexOpen) {
      // Reveal 在退出反向时保持子树挂载。
      const field = indexButton.current?.closest('.cover-browser')?.querySelector<HTMLInputElement>('.wall-index input')
      field?.focus({ preventScroll: true })
      field?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (pendingFocus.current === 'search') focusSearch()
    else if (pendingFocus.current === 'index') indexButton.current?.focus()
    pendingFocus.current = null
  }, [indexOpen, focusSearch])
  useLayoutEffect(() => {
    function find(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        document.querySelector('.popup-layer:not([inert]) > .backdrop,.popup-menu,[role="dialog"]')
      )
        return
      if (e.key === 'Escape' && indexOpen) {
        e.preventDefault()
        e.stopPropagation()
        if (!cancelReorder.current?.()) closeIndex()
        return
      }
      if(s.prefs.wallShortcut && !e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.metaKey && e.key.toUpperCase()===s.prefs.wallShortcutKey &&
        !(e.target as HTMLElement)?.closest?.('input,textarea,select,[contenteditable=true],[role=textbox]')){
        e.preventDefault()
        e.stopPropagation()
        if (e.repeat) return
        if (s.prefs.wallAction === 'search') {
          revealSearch()
        } else open('commands')
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        revealSearch()
      } else if (e.key === 'Escape' && query) {
        e.preventDefault()
        search('')
      }
    }
    window.addEventListener('keydown', find, true)
    return () => window.removeEventListener('keydown', find, true)
  }, [query,s.prefs.wallShortcut,s.prefs.wallShortcutKey,s.prefs.wallAction,open,indexOpen,revealSearch,closeIndex])
  const list = s.lists.find((l) => l.id === id)
  const term = normalize(query)
  const tracks = useWallTracks(s, list?.id || '', term)
  // 封面命令记录位置索引，排序后须使其失效，含重复曲目。
  useLayoutEffect(() => {
    context(undefined)
  }, [s.current, list?.id, query, tracks.limited])
  const order = list?.ids ?? s.queue
  const before = useRef(order)
  useLayoutEffect(() => {
    const previous = before.current
    before.current = order
    if (menu && previous !== order && (previous.length !== order.length ||
        previous.some((entry, i) => typeof entry === 'string'
          ? entry !== order[i]
          : entry.key !== s.queue[i]?.key || entry.id !== s.queue[i]?.id))) context(undefined)
  }, [order, menu, s.queue])
  const at = Math.max(0, currentLine(s.lines, time + s.prefs.offset))
  const line = s.lines[at]
  const second =
    [line?.roman, s.prefs.translation && line?.sub].filter(Boolean).join(' · ') || s.lines[at + 1]?.text
  const titles: Record<string, string> = {
    local: en ? 'Local music' : '本地音乐',
    liked: en ? 'Favorites' : '我的收藏'
  }
  const queue = en ? 'Play queue' : '播放队列'
  const label = list ? titles[list.id] || list.title : queue
  const indexLabel = en ? 'Index' : '索引'
  const cardLabel = en ? 'Show title cards' : '显示歌名卡片'
  const upcomingLabel = en ? 'Hide upcoming tracks' : '隐藏待播曲目'
  const foldText = (en ? ['Collapse', 'Fold', 'Reopen'] : ['收为书脊', '折到边缘', '展开信息'])[folded]
  const foldLabel = folded === 2 ? (en ? 'Reopen information' : '重新展开信息') : foldText
  const FoldIcon = [PanelTopClose, ChevronsUp, PanelTopOpen][folded]
  const densityLabel = en ? 'Cover density' : '封面密度'
  const densities = {
    compact: en ? 'Compact' : '紧凑',
    standard: en ? 'Standard' : '标准',
    spacious: en ? 'Spacious' : '宽松'
  }
  const count = tracks.limited && !term && tracks.items.length < tracks.all.length
    ? `${tracks.items.length}/${tracks.all.length}` : tracks.items.length
  const findKeys = ['Control+F', 'Meta+F', p.wallShortcut && p.wallAction === 'search' && p.wallShortcutKey]
    .filter(Boolean).join(' ')
  return (
    <section className="cover-browser" data-suite={p.wallSuite} data-fold={folded}
      data-direction={p.wallDirection} data-wide={p.wallWide} data-look={p.wallLook}
      data-vignette={p.wallVignette} data-card={p.wallSuite === 'grid' && p.wallCard}
      style={{touchAction:p.wallGesture==='off'?undefined:'pan-y pinch-zoom',
        '--wall-tint': p.wallTint === 'none' ? 'transparent' :
          'color-mix(in srgb, '+(p.wallTint==='custom' ? p.wallColor : 'var(--'+p.wallTint+')')+' '+p.wallTintAmount+'%, transparent)'} as CSSProperties}
      aria-label={en ? 'Cover browser' : '封面选歌'}
      onPointerDown={e=>{
        swipe.current=undefined
        consumedSwipe.current=false
        const button=(e.target as HTMLElement).closest('button,input,select,a,label')
        const touchTile = e.pointerType!=='mouse' && button?.matches('.wall-tile')
        if(!e.isPrimary||s.prefs.wallGesture==='off'||e.button!==0||(button&&!touchTile))return
        swipe.current={x:e.clientX,y:e.clientY,pointer:e.pointerId}
      }}
      onClickCapture={e=>{
        if (consumedSwipe.current && e.detail && (e.target as Element).closest('.wall-tile')) {
          e.preventDefault()
          e.stopPropagation()
          consumedSwipe.current=false
        }
      }}
      onPointerCancel={()=>{swipe.current=undefined}}
      onPointerUp={e=>{
        const start=swipe.current
        swipe.current=undefined
        if(start?.pointer!==e.pointerId || start.x-e.clientX<70 || Math.abs(start.y-e.clientY)>32)return
        consumedSwipe.current=true
        e.preventDefault()
        if(s.prefs.wallGesture==='search')revealSearch()
        if(s.prefs.wallGesture==='commands')open('commands')
      }}>
      {t?.cover && (
        <div
          className="wall-haze"
          key={t.cover}
          style={{ backgroundImage: 'url(' + JSON.stringify(t.cover) + ')' }}
        />
      )}
      <div className="wall-tools">
        <div className="wall-scope">
          <label className="wall-collection">
            <ListMusic size={16} />
            <span>{label}</span>
            <small>{count}</small>
            <ChevronDown size={14} />
            <select
              value={list?.id || ''}
              aria-label={en ? 'Browse collection' : '选择选歌范围'}
              data-tip={label}
              onChange={(e) => browse(e.target.value)}
            >
              <option value="">{queue}</option>
              {s.lists.map((l) => (
                <option key={l.id} value={l.id}>
                  {titles[l.id] || l.title}
                </option>
              ))}
            </select>
          </label>
          <label className="wall-density">
            <Scaling size={16} aria-hidden />
            <span>{densities[p.wallDensity]}</span>
            <ChevronDown size={14} aria-hidden />
            <select
              aria-label={densityLabel}
              data-tip={densityLabel + ' · ' + densities[p.wallDensity]}
              value={p.wallDensity}
              onChange={(e) => {
                const wallDensity = e.target.value
                if (wallDensity === 'compact' || wallDensity === 'standard' || wallDensity === 'spacious')
                  send({ type: 'settings', patch: { wallDensity } })
              }}
            >
              {Object.entries(densities).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <Reveal mode="inline">{p.wallSuite === 'bravais' &&
            <button type="button" className="btn wall-fold" aria-expanded={!folded}
              onClick={() => setFold((fold + 1) % 3)} aria-label={foldLabel} data-tip={foldLabel}>
              <FoldIcon size={17} aria-hidden />
              <span>{foldText}</span>
            </button>}</Reveal>
          <Reveal mode="inline">{p.wallSuite === 'grid' &&
            <button className="btn wall-captions" aria-label={cardLabel} aria-pressed={p.wallCard}
              data-tip={cardLabel} onClick={() => send({ type: 'settings', patch: { wallCard: !p.wallCard } })}>
              <Icon name="wallCaptions" size={17} />
              <span>{en ? 'Titles' : '歌名'}</span>
            </button>}</Reveal>
          <Reveal mode="inline">{p.wallSuite === 'radio' && !list &&
            <button type="button" className="btn wall-upcoming" aria-label={upcomingLabel} aria-pressed={tracks.limited}
              data-tip={tracks.limited ? (en ? 'Show upcoming tracks' : '显示待播曲目') : upcomingLabel}
              onClick={() => send({ type: 'settings', patch: { wallRadioHide: !tracks.limited } })}>
              <Icon name="wallHideUpcoming" size={17} />
              <span>{en ? 'Hide upcoming' : '隐藏待播'}</span>
            </button>}</Reveal>
        </div>
        <WallChoice illustrated en={en} value={p.wallSuite} change={wallSuite => {
          setFold(0)
          send({ type: 'settings', patch: { wallSuite } })
        }} />
        <div className="wall-utilities">
          <div className="browse-tools">
            <div className="wall-search">
              <Search size={15} aria-hidden />
              <input
                ref={input}
                aria-keyshortcuts={findKeys}
                onFocus={() => setIndexOpen(false)}
                {...hint}
                data-tip={!query ? hint['aria-description'] : undefined}
                value={query}
                onChange={(e) => search(e.target.value)}
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing || e.repeat || (e.key !== 'Enter' && e.key !== 'ArrowDown'))
                    return
                  e.preventDefault()
                  controls.current?.first(e.key === 'Enter')
                }}
              />
              <FieldClear
                visible={!!query}
                label={en ? 'Clear search' : '清空搜索'}
                size={14}
                onClear={() => search('')}
              />
            </div>
            {t && (
              <button
                className="wall-locate"
                aria-label={en ? 'Locate current song' : '定位当前歌曲'}
                data-tip={en ? 'Locate current song' : '定位当前歌曲'}
                onClick={() => {
                  setIndexOpen(false)
                  if (!controls.current?.hasCurrent) {
                    search('')
                    if (list && !list.ids.includes(t.id)) {
                      forgetWallPositions('')
                      rememberQuery(wallKey(''), '')
                      browse('')
                    }
                  }
                  follow((n) => n + 1)
                }}
              >
                <Icon name="locatePlaying" />
              </button>
            )}
          </div>
          <div className="wall-index-tools">
            <span className="list-return-slot" aria-hidden />
            <button ref={indexButton} className="btn wall-index-toggle" aria-expanded={indexOpen}
              onClick={() => setIndexOpen(!indexOpen)}>
              <Icon name="wallIndex" size={17} />{indexLabel}
            </button>
          </div>
        </div>
      </div>
      <div className="wall-body">
      <div className="wall-stage" inert={indexOpen} aria-hidden={indexOpen}>
      <Reveal mode="overlay" className="wall-backdrop">{p.wallSuite==='bravais' && p.wallLyrics && line?.text &&
        <span aria-hidden data-blur={p.wallBlur}>{line.text}</span>}</Reveal>
      <div className="browse-hero scroll" data-material={p.wallClear?'clear':p.wallStyle}
        inert={!!folded} aria-hidden={!!folded}>
        {t && (
          <div
            {...imageAction(t.cover,t.title,en)}
            className="browse-art"
            ref={hero}
            key={s.current}
            aria-haspopup="menu"
            onContextMenu={(e) => {
              e.preventDefault()
              context({
                x: e.clientX,
                y: e.clientY,
                origin: e.currentTarget,
                track: t,
                entry: s.current,
                play: () => send({ type: 'toggle' })
              })
            }}
          >
            <AlbumArt track={t} large />
          </div>
        )}
        <div className="browse-text">
          {t ? (
            <>
              <div className="browse-status">
                <span data-playing={s.playing}>
                  {s.playing ? (en ? 'Now playing' : '正在播放') : (en ? 'Paused' : '已暂停')}
                </span>
                {actions}
              </div>
              <div className="browse-title">
                <strong tabIndex={0} data-tip={t.title}>{t.title}</strong>
              </div>
              <div className="browse-meta" data-tip={trackByline(t)}>
                {credits}
              </div>
              {line?.text && (
                <div className="browse-lyric" key={at}>
                  <b>{rubyText(line)}</b>
                  <span>{second}</span>
                </div>
              )}
            </>
          ) : (
            <strong>{en ? 'Choose a song' : '选择一首歌曲'}</strong>
          )}
        </div>
      </div>
      <Reveal className="wall-spine" mode="overlay">{folded === 1 &&
        <button data-tip={t?.title || label} onClick={() => setFold(0)}
          aria-label={en ? 'Expand spine' : '展开书脊'}>
          {t?.title || label}
        </button>}</Reveal>
      <Wall
        controls={controls}
        locate={locate}
        key={list?.id || ''}
        query={term}
        {...tracks}
        collection={list?.id || ''}
        s={s}
        en={en}
        send={chooseTrack}
        context={context}
      />
      </div>
      </div>
      <Reveal className="wall-scrim" mode="overlay">
        {indexOpen && <div aria-hidden onClick={closeIndex} />}
      </Reveal>
      <Reveal className="wall-drawer" mode="overlay">
        {indexOpen && <WallIndex collection={list?.id || ''} en={en} s={s} send={chooseTrack}
          remember={remember} cancelReorder={cancelReorder} close={closeIndex} />}
      </Reveal>
      {menu && (
        <CoverMenu menu={menu} s={s} send={send} en={en} open={open} close={() => context(undefined)} />
      )}
    </section>
  )
}
