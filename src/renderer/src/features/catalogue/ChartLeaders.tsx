import { ListViewport } from '../../ui/ListViewport'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { currentChartRow, type ChartPreview } from '../../../../shared/chartLeaders'
import { sourceName } from '../../../../shared/catalogue'
import { duration, entityKey, type Entity } from '../../../../shared/model'
import { favoritePlayable } from '../../../../core/favorites'
import { tileCover } from '../../../../shared/picture'
import { Btn } from '../../ui/Btn'
import type { Shared } from '../../App'
import { api } from '../../audio/audio'
import { Icon, PlaybackToggleIcon } from '../../ui/Controls'
import { Layer, useDialogFocus, useLayerClosing } from '../../ui/Popups'
import { rowDestination } from '../../ui/listKeys'
import { PlayingMark } from '../tracks/TrackBadges'
import { ChartVideos } from './BiliPanel'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './chartLeaders.css'

type Props = Pick<Shared, 's' | 'send' | 'en'>
type Visit = (kind: string, id: string, source: string, title: string, cover: HTMLImageElement | null) => void

export function useChartPreview(props: Props, visit: Visit) {
  const [preview, setPreview] = useState<Entity>()
  return {
    show: setPreview,
    dialog: (
      <Layer portal>
        {preview && (
          <ChartLeaders
            key={entityKey(preview)}
            {...props}
            item={preview}
            close={() => setPreview(undefined)}
            visit={(kind, id, source, title, cover) => {
              // Restore focus before the destination snapshots its return position.
              flushSync(() => setPreview(undefined))
              visit(kind, id, source, title, cover)
            }}
          />
        )}
      </Layer>
    )
  }
}

function Art({ src, imageKey }: { src?: string; imageKey?: string }) {
  return (
    <img src={src || fallback} data-entity-key={imageKey} alt="" draggable={false}
      onError={(e) => {
        if (e.currentTarget.getAttribute('src') !== fallback) e.currentTarget.src = fallback
      }}
    />
  )
}

function ChartLeaders({ item, en, s, send, close, visit }: Props & {
  item: Entity
  close: () => void
  visit: Visit
}) {
  const key = entityKey(item)
  const ref = useDialogFocus<HTMLElement>(key)
  const closing = useLayerClosing()
  const [result, setResult] = useState<ChartPreview | 'failed'>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (closing) return
    let current = true
    api.chartLeaders(key, attempt > 0).then(
      (rows) => { if (current) setResult(rows) },
      () => { if (current) setResult('failed') }
    )
    return () => {
      current = false
      api.cancelChartLeaders(key)
    }
  }, [key, attempt, closing])

  const t = (zh: string, english: string) => en ? english : zh
  const preview = result === 'failed' ? undefined : result
  const rows = preview?.rows ?? []
  const playable = rows.filter(({ track }) => track?.source === (item.source || 'NC') && favoritePlayable(track))
  const ids = playable.map((row) => row.track!.id)
  const current = currentChartRow(ids, s)
  const liked = s.lists.find((list) => list.id === 'liked')?.ids
  const next = s.prefs.queuePlacement === 'insert'
  const title = t('榜单前三名', 'Top 3')
  const cover = item.image ? tileCover('light://art/tile-' + key) : undefined
  const play = (index: number) => send({ type: 'play', ids, index, origin: item.name.slice(0, 180) })
  const failed = result === 'failed'
  const loading = result === undefined
  const gaps = preview?.missing ?? []
  const missing = en ? 'Missing rank ' + gaps.join(', ') : '第 ' + gaps.join('、') + ' 名暂缺详情'
  const reload = () => {
    ref.current?.focus({ preventScroll: true })
    setResult(undefined)
    retry((n) => n + 1)
  }
  return (
    <div className="backdrop" onClick={(e) => { if (e.target === e.currentTarget) close() }}>
      <section className="dialog chart-leaders" role="dialog" aria-modal="true" tabIndex={-1}
        ref={ref} aria-label={item.name + ' · ' + title}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.stopPropagation()
            close()
            return
          }
          if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
          const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.leader-play'))
          const index = buttons.findIndex((button) => button.closest('li')?.contains(e.target as Node))
          if (index < 0 && !e.key.startsWith('Arrow')) return
          const to = rowDestination(e.key, index, buttons.length)
          if (to === undefined) return
          e.preventDefault()
          e.stopPropagation()
          buttons[to].focus()
        }}>
        <div className="leaders-head">
          {cover && <span className="leaders-wash" aria-hidden><Art src={cover} /></span>}
          <Art src={cover} imageKey={key} />
          <div className="leader-copy">
            <span><Icon name="chartLeaders" size={16} />{title} · {sourceName(item.source)}</span>
            <h2 data-tip={item.name} dir="auto">{item.name}</h2>
          </div>
          <Btn title={t('关闭', 'Close')} click={close}><Icon name="close" /></Btn>
        </div>
        <ListViewport en={en} className="leaders-body scroll" aria-busy={loading}>
          {rows.length ? (
            <>
            <ol className="leaders-list" aria-label={title}>
              {rows.map((row, i) => {
                const { rank, title, by, track, video } = row
                const index = playable.indexOf(row)
                const isCurrent = index >= 0 && index === current
                const broken = isCurrent && !!s.error
                const toggle = isCurrent && !broken
                const action = broken ? t('重试播放', 'Retry playback')
                  : toggle ? (s.playing ? t('暂停', 'Pause') : t('继续播放', 'Resume')) : t('播放', 'Play')
                const saved = !!track && !!liked?.includes(track.id)
                const label = (en ? 'Rank ' + rank : '第 ' + rank + ' 名') + ' · ' + [title, by].filter(Boolean).join(' · ')
                const info = (
                  <span className="leader-copy" data-tip={index < 0 ? label : undefined}>
                    <strong dir="auto">{title}</strong>
                    {broken ? <small className="leader-error" role="status">{t('播放失败 · 点击重试', 'Playback failed · Retry')}</small>
                      : by && <small dir="auto">{by}</small>}
                  </span>
                )
                return (
                  <li key={rank + '-' + i} value={rank} data-leader={rank} aria-current={isCurrent || undefined}
                    data-failed={broken || undefined}>
                    <b className="chart-place">{String(rank).padStart(2, '0')}</b>
                    {track && index >= 0 ? (
                      <>
                        <button className="leader-play" aria-label={action + ' · ' + label} data-tip={action + ' · ' + label}
                          onClick={(e) => {
                            if (e.detail > 1) return
                            if (isCurrent) send({ type: 'toggle' })
                            else play(index)
                          }}>
                          <span className="leader-art">
                            <Art src={track.cover} />
                            {broken ? <Icon name="retryPlay" size={17} /> : <PlaybackToggleIcon playing={toggle && s.playing} size={17} />}
                            {toggle && <PlayingMark playing={s.playing} />}
                          </span>
                          {info}
                        </button>
                        <span className="leader-time">{track.duration > 0 ? duration(track.duration) : '—'}</span>
                        <Btn title={saved ? t('取消收藏', 'Unlike') : t('收藏', 'Favorite')}
                          pressed={saved} click={() => send({ type: 'like', ids: [track.id] })}>
                          <Icon name={saved ? 'favorited' : 'favorite'} size={17} />
                        </Btn>
                        <Btn title={next ? t('下一首播放', 'Play next') : t('追加到队尾', 'Append')}
                          click={(e) => { if (e.detail < 2) send({ type: next ? 'insert' : 'append', ids: [track.id] }) }}>
                          <Icon name={next ? 'playNext' : 'append'} size={17} />
                        </Btn>
                      </>
                    ) : (
                      <>
                        {track && <span className="leader-art"><Art src={track.cover} /></span>}
                        {info}
                        {track && <small>{track.restrictionHint === 'login' ? t('需登录', 'Sign in') : t('暂不可用', 'Unavailable')}</small>}
                        {video && <ChartVideos entry={video} en={en} open={(id, name) => visit('biliInfoId', id, 'BI', name, null)} />}
                      </>
                    )}
                  </li>
                )
              })}
            </ol>
            {gaps.length > 0 && (
              <div className="leaders-gap" role="status">
                <span>{missing}</span>
                <button className="pill" onClick={reload}>
                  <Icon name="refresh" size={14} />{t('重新获取', 'Reload')}
                </button>
              </div>
            )}
            </>
          ) : (
            loading ? (
              <div role="status" aria-label={t('正在读取榜单…', 'Loading chart…')} className="leaders-loading">
                {[1, 2, 3].map((n) => <div key={n} aria-hidden><i /><i /><i /></div>)}
              </div>
            ) : (
              <div className="leaders-status" role="status">
                {failed ? t('暂时无法读取榜单', 'Could not load chart')
                  : gaps.length ? missing : t('暂无前三名信息', 'Top 3 unavailable')}
                <button className="pill" onClick={reload}>
                  <Icon name="refresh" />{t('重试', 'Retry')}
                </button>
              </div>
            )
          )}
        </ListViewport>
        <div className="leaders-foot">
          <button className="pill" onClick={() => visit('rankId', item.id, item.source || 'NC', item.name,
            ref.current?.querySelector('.leaders-head > img') ?? null)}>
            <Icon name="open" />{t('查看完整榜单', 'Full chart')}
          </button>
          {ids.length > 0 && (
            <button className="pill primary" onClick={(e) => { if (e.detail < 2) play(0) }}>
              <Icon name="playSolid" />
              {t('播放 ' + ids.length + ' 首', 'Play ' + ids.length + (ids.length === 1 ? ' track' : ' tracks'))}
            </button>
          )}
        </div>
      </section>
    </div>
  )
}
