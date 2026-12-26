import { useBrowsePosition, listRows } from '../../ui/useBrowsePosition'
import { useLayoutEffect, useRef, useState } from 'react'
import { CalendarPlus, Disc3, Folder, MicVocal, Music2 } from 'lucide-react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { browseViews, groupOrder, type MusicGroup } from '../../../../core/musicGroups'
import { musicBytes } from '../../../../core/localMusic'
import { duration } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import { Icon } from '../../ui/Controls'
import { PageTabs } from '../../ui/PageTabs'
import { Choice } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { DownloadAll } from '../tracks/DownloadAll'
import { ListPlayback, playList } from './ListPlayback'
import { DirectoryPlay } from '../../ui/DirectoryPlay'
import { canAttemptPlayback } from '../../../../shared/sources'
import { Reveal } from '../../ui/Disclosure'
import { useMotion, usePaneMotion } from '../../lib/useMotion'
import type { ArtworkMotion } from '../../lib/entityMotion'
import { Btn } from '../../ui/Btn'
import { MusicActions, MusicAdd, type MusicProps } from './MusicTools'
import './musicBrowse.css'

function Artwork({ group, round, detail = false }: { group: MusicGroup; round: boolean; detail?: boolean }) {
  const [failed, fail] = useState('')
  const hue = Array.from(group.name).reduce((sum, ch) => ((sum * 17) % 360) + ch.charCodeAt(0), 0) % 360
  return (
    <span
      className={'music-art' + (round ? ' round' : '')}
      data-entity-key={'local:' + group.key}
      style={{
        background: 'linear-gradient(140deg,hsl(' + hue + ' 48% 49%),hsl(' + (hue + 47) + ' 44% 21%))'
      }}
    >
      {group.cover && failed !== group.cover ? (
        <img
          loading={detail ? 'eager' : 'lazy'}
          decoding={detail ? 'auto' : 'async'}
          alt=""
          src={tileCover(group.cover)}
          onError={() => fail(group.cover!)}
        />
      ) : (
        <span aria-hidden="true">{Array.from(group.name)[0]}</span>
      )}
    </span>
  )
}
const viewIcons = { songs: Music2, albums: Disc3, artists: MicVocal, folders: Folder, genres: 'genreTags', recent: CalendarPlus } as const
const names = ['单曲', '专辑', '歌手', '文件夹', '流派', '最近添加']
const english = ['Songs', 'Albums', 'Artists', 'Folders', 'Genres', 'Recently added']
type BrowseProps = MusicProps & { covers: ArtworkMotion }

export function MusicNavigation(props: BrowseProps) {
  const { music: m, en, reset, send, covers } = props
  const g = m.current
  const release = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (g) covers.arrive(release.current)
  }, [covers, g?.key])
  function closeGroup(destination: typeof m.view) {
    // Reselecting the active tab also returns to the same grid.
    const returning = g && destination === m.view
    if (returning) covers.capture(release.current?.querySelector<HTMLElement>('.music-art'))
    m.restoreGroup.current = returning ? g.key : undefined
    m.switchView(destination)
    m.pick(undefined)
    reset()
  }
  return (
    <>
      <div className="music-nav">
        <PageTabs
          className="music-tabs"
          en={en}
          label={en ? 'Browse local music' : '浏览本地音乐'}
          items={browseViews.map((id, i) => ({ id, label: (en ? english : names)[i], icon: viewIcons[id] }))}
          current={m.view}
          onChange={closeGroup}
        />
        <button className="smart-entry" onClick={() => m.show('smart')}>
          <Icon name="smartPlaylist" size={16} />
          {en ? 'Smart playlists' : '智能歌单'}
        </button>
      </div>
      <Reveal>
        {m.rule && (
          <div className="music-progress">
            <span>
              {m.rule.name} ·{' '}
              {m.rule.mode === 'all' ? (en ? 'All filters' : '全部条件') : en ? 'Any filter' : '任一条件'} ·{' '}
              {m.filtered.length}
            </span>
            <button onClick={() => m.show('smart')}><Icon name="editRules" size={15} />{en ? 'Edit rules' : '编辑规则'}</button>
            <button
              onClick={() => {
                m.activate(undefined)
                m.setConditions({})
                props.search('')
                closeGroup('songs')
              }}
            >
              <Icon name="back" size={15} />
              {en ? 'Exit' : '退出歌单'}
            </button>
          </div>
        )}
      </Reveal>
      <Reveal>
        {m.browsing && (
          <div className="music-group-tools">
            <span>
              {m.groups.length} {(en ? english : names)[browseViews.indexOf(m.view)]}
            </span>
            <MusicActions
              {...props}
              playable={() => m.filtered.filter(({ t }) => !t.missing).map(({ t }) => t.id)}
            />
            <MusicAdd {...props} />
          </div>
        )}
      </Reveal>
      <Reveal>
        {g && (
          <div className="music-release" ref={release}>
            <Btn
              title={en ? 'Back to groups' : '返回分组'}
              click={() => closeGroup(m.view)}
            >
              <Icon name="back" />
            </Btn>
            <Artwork group={g} round={m.view === 'artists'} detail />
            <div>
              <strong data-tip={g.name}>{g.name}</strong>
              <small>
                {[
                  g.detail,
                  g.year,
                  g.rows.length + (en ? ' tracks' : ' 首'),
                  duration(g.rows.reduce((n, r) => n + r.t.duration, 0)),
                  musicBytes(g.rows.reduce((n, r) => n + (r.t.bytes || 0), 0))
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
            <Btn
              title={en ? 'Append group' : '整组加入队列'}
              click={() =>
                send({ type: 'append', ids: m.filtered.filter(({ t }) => !t.missing).map(({ t }) => t.id) })
              }
            >
              <Icon name="appendGroup" />
            </Btn>
          </div>
        )}
      </Reveal>
    </>
  )
}
export function MusicGrid({ music: m, en, reset, s, send, covers }: BrowseProps) {
  const menu = useItemMenu()
  const ref = useRef<HTMLDivElement>(null)
  usePaneMotion(ref, m.view, useMotion(s.prefs).collections)
  const [{ width, bottom }, resize] = useState({ width: 0, bottom: 0 })
  useLayoutEffect(() => {
    const el = ref.current!
    function measureGrid() {
      // The player can grow to a second row. Use the same inset as native Tab scrolling.
      const bottom = parseFloat(getComputedStyle(el).scrollPaddingBottom) || 0
      const width = el.clientWidth
      resize((prev) => (prev.width === width && prev.bottom === bottom ? prev : { width, bottom }))
    }
    const observer = new ResizeObserver(measureGrid)
    observer.observe(el)
    measureGrid()
    return () => observer.disconnect()
  }, [])
  const columns = Math.max(2, Math.floor(width / 160))
  const height = Math.ceil((width - 12) / columns) + 58
  const virtual = useVirtualizer({
    count: Math.ceil(m.groups.length / columns),
    scrollPaddingEnd: bottom,
    getScrollElement: () => ref.current,
    estimateSize: () => height,
    overscan: 2
  })
  useLayoutEffect(() => {
    virtual.measure()
  }, [height, virtual])
  useLayoutEffect(() => {
    ref.current?.scrollTo(0, 0)
  }, [m.gridKey])
  useBrowsePosition(ref, width && m.groups.length && !m.searching ? m.gridKey : '',
    { ...listRows(m.groups.length, (i) => m.groups[i].key, height),
      index: (y) => Math.floor(y / height) * columns, top: (i) => Math.floor(i / columns) * height })
  useLayoutEffect(() => {
    if (!width || m.restoreGroup.current === undefined) return
    const key = m.restoreGroup.current
    const index = m.groups.findIndex((g) => g.key === key)
    if (index < 0) {
      m.restoreGroup.current = undefined
      covers.cancel()
      return
    }
    // Keep the exact scroll offset unless the grid reflowed while in detail.
    const row = Math.floor(index / columns)
    const top = m.groupOffset.current
    const viewport = ref.current!.clientHeight - bottom
    if (row * height >= top && (row + 1) * height <= top + viewport) virtual.scrollToOffset(top)
    else virtual.scrollToIndex(row)
    let frame = 0
    function restore(tries: number) {
      if (m.restoreGroup.current !== key) return
      const card = ref.current?.querySelector<HTMLButtonElement>('[data-group="' + index + '"]')
      if (!card && tries) {
        frame = requestAnimationFrame(() => restore(tries - 1))
        return
      }
      m.restoreGroup.current = undefined
      card?.focus({ preventScroll: true })
      covers.arrive(card ?? null)
    }
    restore(3)
    return () => cancelAnimationFrame(frame)
  }, [width, columns, height, bottom, virtual, m.groups, m.restoreGroup, m.groupOffset, covers])
  return (
    <div className="scroll music-grid" ref={ref}>
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map(({ index: start, start: y }) => (
          <div
            key={start}
            className="music-shelf"
            style={{ top: y, gridTemplateColumns: 'repeat(' + columns + ',minmax(0,1fr))' }}
          >
            {m.groups.slice(start * columns, (start + 1) * columns).map((group, index) => {
              const i = start * columns + index
              const playable = ({ t }: MusicGroup['rows'][number]) => !t.missing && !t.restricted && canAttemptPlayback(t)
              const playback = {
                list: 'local',
                origin: group.name,
                en,
                send,
                available: group.rows.some(playable),
                getIds: () => groupOrder(group.rows, m.view).filter(playable).map(({ t }) => t.id)
              }
              function enter(card: HTMLElement) {
                m.restoreGroup.current = undefined
                covers.capture(card.querySelector<HTMLElement>('.music-art'))
                m.groupOffset.current = ref.current?.scrollTop ?? 0
                m.pick(group.key)
                reset()
              }
              const detail = [group.detail, group.year, group.rows.length + (en ? ' tracks' : ' 首')]
                .filter(Boolean)
                .join(' · ')
              return (
                <div key={group.key} className="music-group" {...menu.bind(group.key)}>
                  <button
                    data-group={i}
                    className="music-card"
                    data-tip={group.name + ' · ' + detail}
                    onClick={(event) => enter(event.currentTarget)}
                    onKeyDown={(e) => {
                      if (e.defaultPrevented) return
                      const step = (
                        {
                          ArrowDown: columns,
                          ArrowUp: -columns,
                          ArrowLeft: -1,
                          ArrowRight: 1,
                          Home: -i,
                          End: m.groups.length - i - 1
                        } as Record<string, number>
                      )[e.key]
                      if (step === undefined) return
                      e.preventDefault()
                      const next = Math.min(m.groups.length - 1, Math.max(0, i + step))
                      virtual.scrollToIndex(Math.floor(next / columns))
                      requestAnimationFrame(() =>
                        ref.current
                          ?.querySelector<HTMLButtonElement>('[data-group="' + next + '"]')
                          ?.focus({ preventScroll: true })
                      )
                    }}
                  >
                    <Artwork group={group} round={m.view === 'artists'} />
                    <strong>{group.name}</strong>
                    <small>{detail}</small>
                  </button>
                  <button
                    className="btn music-group-more"
                    {...menu.trigger(group.key)}
                    aria-label={(en ? 'More actions · ' : '更多操作 · ') + group.name}
                    data-tip={en ? 'More actions · ' + group.name : '更多操作 · ' + group.name}
                  >
                    <Icon name="entityActions" size={17} />
                  </button>
                  <DirectoryPlay en={en} disabled={!playback.available} play={() => playList(playback)} />
                  {menu.render(group.key, group.name, (card) => {
                    const file = m.view === 'folders' && group.rows.find(({ t }) => !t.missing && !t.source)?.t
                    return (
                      <>
                        <Choice icon="open" click={() => enter(card)}>{en ? 'Open' : '打开'}</Choice>
                        <ListPlayback {...playback} />
                        <DownloadAll en={en} send={send} name={group.name}
                          enabled={group.rows.some(({ t }) => !!t.source)}
                          getIds={() => groupOrder(group.rows, m.view).map(({ t }) => t.id)} />
                        {file && (
                          <Choice icon="locateFile" click={() => send({ type: 'reveal', id: file.id })}>
                            {en ? 'Show in folder' : '打开所在位置'}
                          </Choice>
                        )}
                      </>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
