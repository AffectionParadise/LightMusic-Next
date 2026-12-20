import { useLayoutEffect, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { browseViews, type MusicGroup } from '../../../../core/musicGroups'
import { musicBytes } from '../../../../core/localMusic'
import { duration } from '../../../../shared/model'
import { tileCover } from '../../../../shared/picture'
import { Icon } from '../../ui/Controls'
import { Btn } from '../../App'
import { MusicActions, MusicAdd, type MusicProps } from './MusicTools'
import './musicBrowse.css'

function Artwork({ group, round }: { group: MusicGroup; round: boolean }) {
  const [failed, fail] = useState('')
  const hue = Array.from(group.name).reduce((sum, ch) => ((sum * 17) % 360) + ch.charCodeAt(0), 0) % 360
  return (
    <span
      className={'music-art' + (round ? ' round' : '')}
      style={{
        background: 'linear-gradient(140deg,hsl(' + hue + ' 48% 49%),hsl(' + (hue + 47) + ' 44% 21%))'
      }}
    >
      {group.cover && failed !== group.cover ? (
        <img
          loading="lazy"
          decoding="async"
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
const names = ['单曲', '专辑', '歌手', '文件夹', '流派', '最近添加']
const english = ['Songs', 'Albums', 'Artists', 'Folders', 'Genres', 'Recently added']
export function MusicNavigation(props: MusicProps) {
  const { music: m, en, reset, send } = props
  const g = m.current
  function back() {
    m.pick(undefined)
    reset()
  }
  return (
    <>
      <div className="music-nav">
        <div role="group" aria-label={en ? 'Browse local music' : '浏览本地音乐'}>
          {browseViews.map((view, i) => (
            <button
              key={view}
              aria-pressed={view === m.view}
              onClick={() => {
                m.switchView(view)
                back()
              }}
            >
              {(en ? english : names)[i]}
            </button>
          ))}
        </div>
        <button className="smart-entry" onClick={() => m.show('smart')}>
          <Icon name="smartPlaylist" size={16} />
          {en ? 'Smart playlists' : '智能歌单'}
        </button>
      </div>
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
              m.switchView('songs')
              back()
            }}
          >
            <Icon name="back" size={15} />
            {en ? 'Exit' : '退出歌单'}
          </button>
        </div>
      )}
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
      {g && (
        <div className="music-release">
          <Btn
            title={en ? 'Back to groups' : '返回分组'}
            click={() => {
              m.restoreGroup.current = g.key
              back()
            }}
          >
            <Icon name="back" />
          </Btn>
          <Artwork group={g} round={m.view === 'artists'} />
          <div>
            <strong title={g.name}>{g.name}</strong>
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
            <Icon name="append" />
          </Btn>
        </div>
      )}
    </>
  )
}
export function MusicGrid({ music: m, en, reset }: MusicProps) {
  const ref = useRef<HTMLDivElement>(null)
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
  }, [m.view, m.groups.length])
  useLayoutEffect(() => {
    if (!width || m.restoreGroup.current === undefined) return
    const index = m.groups.findIndex((g) => g.key === m.restoreGroup.current)
    if (index < 0) {
      m.restoreGroup.current = undefined
      return
    }
    virtual.scrollToIndex(Math.floor(index / columns))
    const frame = requestAnimationFrame(() => {
      m.restoreGroup.current = undefined
      ref.current
        ?.querySelector<HTMLButtonElement>('[data-group="' + index + '"]')
        ?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [width, columns, virtual, m.groups, m.restoreGroup])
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
              const detail = [group.detail, group.year, group.rows.length + (en ? ' tracks' : ' 首')]
                .filter(Boolean)
                .join(' · ')
              return (
                <button
                  key={group.key}
                  data-group={i}
                  className="music-card"
                  title={group.name + ' · ' + detail}
                  onClick={() => {
                    m.pick(group.key)
                    reset()
                  }}
                  onKeyDown={(e) => {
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
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
