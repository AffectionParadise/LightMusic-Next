import { type Props, label } from './useFavorites'
import { active, entityKey } from '../../../../shared/model'
import { categories, favoritePlayable } from '../../../../core/favorites'
import { Heart, ArrowUpRight, CircleAlert, Check, Undo2 } from 'lucide-react'
import { Icon } from '../../ui/Controls'
import { Choice, MenuButton, useToastAnchor } from '../../ui/Popups'
import { useItemMenu } from '../../ui/useItemMenu'
import { useRef, useLayoutEffect } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ListViewport } from '../../ui/ListViewport'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import { sourceName, supports } from '../../../../shared/catalogue'
import { directoryKind } from '../../../../shared/directoryDownload'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import { TrackLinks } from '../tracks/TrackLinks'
import { DirectoryPlay } from '../../ui/DirectoryPlay'
import { bindToastPause } from '../../lib/Interactions'

export function FavoriteEmpty({
  s,
  en,
  view: v,
  send,
  visit
}: Props & { visit: (page: string, kind?: string, term?: string) => void }) {
  const tr = (a: string, b: string) => (en ? b : a)
  const t = active(s),
    all = !v.all.length
  const name = label(v.scope, en)
  const title = v.term
    ? tr('收藏中没有匹配的内容', 'No matching favorites')
    : v.mode !== 'normal'
      ? tr('此范围内暂无收藏', 'No favorites in this view')
      : all
        ? tr('把想再听的音乐留在这里', 'Keep music you love here')
        : tr('暂未收藏' + name, 'No saved ' + name.toLowerCase() + ' yet')
  const hint = v.term
    ? tr('试试其他关键词，或切换分类。', 'Try another keyword or category.')
    : v.mode === 'replay'
      ? tr(
          '仅显示有实际收听记录且已超过 30 天的歌曲。',
          'Only tracks with recorded listening at least 30 days ago are included.'
        )
      : v.mode !== 'normal'
        ? tr('可返回原分类查看其他收藏。', 'Return to the category to see more.')
        : all
          ? tr('播放歌曲时，点亮底栏的爱心就能收藏。', 'Use the heart in the player to save a favorite.')
          : tr(
              '其他分类还有 ' + v.all.length + ' 项收藏。',
              v.all.length + ' favorites in other categories.'
            )
  const hasLocal = s.lists.some((l) => l.id === 'local' && l.ids.length)
  const first = categories.find((k) => v.counts.get(k))
  return (
    <div className="empty fav-empty">
      <Heart size={36} aria-hidden />
      <h2>{title}</h2>
      <p>{hint}</p>
      <div className="row">
        {v.term ? (
          <>
            {!!v.matched.length && (
              <button className="pill primary" onClick={() => v.select('all')}>
                <Icon name="showMatches" size={15} />
                {tr('查看全部匹配项', 'All matches') + ' · ' + v.matched.length}
              </button>
            )}
            <button className="pill" onClick={() => v.search('')}>
              <Icon name="clearInput" size={15} />
              {tr('清除搜索', 'Clear search')}
            </button>
            <button className="pill" onClick={() => visit('search', 'music', v.term)}>
              <Icon name="search" size={15} />
              {tr('在线搜索', 'Search online')}
            </button>
          </>
        ) : v.mode !== 'normal' ? (
          <button className="pill" onClick={() => v.show('normal')}>
            <Icon name="clearFilters" size={15} />
            {tr('清除筛选', 'Clear filters')}
          </button>
        ) : (
          <>
            {all && t && (
              <button
                className="pill primary"
                onClick={() => send({ type: 'like', ids: [t.id], value: true })}
              >
                <Icon name="favorite" size={15} />
                {tr('收藏当前歌曲', 'Save current track')}
              </button>
            )}
            {first && (
              <button className="pill" onClick={() => v.select(first)}>
                <Icon name="likedLibrary" size={15} />
                {tr('查看', 'View ') + label(first, en)}
              </button>
            )}
            {v.tab === 'song' && hasLocal && (
              <button className="pill" onClick={() => visit('local')}>
                <Icon name="local" size={15} />
                {tr('去本地音乐', 'Local music')}
              </button>
            )}
            <button
              className="pill primary"
              onClick={() => visit('search', v.tab === 'song' ? 'music' : v.tab)}
            >
              <Icon name="search" size={15} />
              {tr('去找' + name, 'Find ' + name.toLowerCase())}
            </button>
          </>
        )}
      </div>
    </div>
  )
}
export function FavoritePinChoice({
  favoriteKey,
  s,
  send,
  en
}: Pick<Props, 's' | 'send' | 'en'> & { favoriteKey: string }) {
  const pinned = s.favoriteMeta?.[favoriteKey]?.pinned
  return (
    <Choice
      icon={pinned ? 'unpin' : 'pin'}
      click={() => send({ type: 'favoritePin', key: favoriteKey, value: !pinned })}
    >
      {pinned ? (en ? 'Unpin' : '取消置顶') : en ? 'Pin' : '置顶'}
    </Choice>
  )
}

export function FavoriteMark({ en }: Pick<Props, 'en'>) {
  return <Icon name="pinned" size={13} label={en ? 'Pinned' : '已置顶'} cls="fav-mark" />
}

export function FavoriteResults({
  view: v,
  s,
  send,
  en,
  detail,
  open,
  playingPage
}: Props & {
  open: (panel: string) => void
  detail: (kind: string, id: string, src: string, name: string, cover: HTMLImageElement | null) => void
  playingPage: () => void
}) {
  const menu = useItemMenu()
  const scroller = useRef<HTMLDivElement>(null)
  const virtual = useVirtualizer({
    count: v.rows.length,
    getScrollElement: () => scroller.current,
    estimateSize: () => 66,
    overscan: 6
  })
  const tr = (a: string, b: string) => (en ? b : a)
  return (
    <ListViewport en={en} className="scroll fav-results" ref={scroller}>
      <div style={{ height: virtual.getTotalSize(), position: 'relative' }}>
        {virtual.getVirtualItems().map((i) => {
          const r = v.rows[i.index],
            e = r.entity,
            t = r.track
          const art = t?.cover || (e ? 'light://art/tile-' + entityKey(e) : fallback)
          const date = r.at
            ? new Date(r.at).toLocaleDateString(en ? 'en-US' : 'zh-CN')
            : tr('更早收藏 · 时间未知', 'Earlier · date unknown')
          const by = [!t && r.by, r.source ? sourceName(r.source) : tr('本地音乐', 'Local'), t?.version]
            .filter(Boolean)
            .join(' · ')
          const external =
            e && ((r.source === 'DB' && /^(?:book|game)_/.test(e.id)) || !supports(r.source, e.kind + 'Id'))
          const playable = favoritePlayable(t)
          const playAll = e && !external && directoryKind(e)
            ? () => send({ type: 'playDirectory', key: entityKey(e) })
            : undefined
          function visit(cover: HTMLImageElement | null) {
            if (e) {
              if (external) send({ type: 'sourcePage', id: entityKey(e) })
              else detail(e.kind + 'Id', e.id, r.source, e.name, cover)
            } else if (t && playable) {
              send({ type: 'play', ids: [t.id] })
              if (t.video) playingPage()
            } else {
              v.select(r.kind)
              v.point(r.key)
            }
          }
          const remove = () => send({ type: 'favoriteRemove', keys: [r.key] })
          const actions = (
            <>
              <FavoritePinChoice favoriteKey={r.key} s={s} send={send} en={en} />
              {playAll && (
                <Choice icon="play" click={playAll}>
                  {tr('播放全部歌曲', 'Play all songs')}
                </Choice>
              )}
              <Choice icon={external ? 'external' : playable ? 'play' : 'open'} click={() => visit(null)}>
                {external ? tr('打开来源网页', 'Open source page') : playable ? tr('播放', 'Play')
                  : e ? tr('查看详情', 'View details') : tr('在分类中查看', 'Show in category')}
              </Choice>
              {t && playable && (
                <Choice icon="append" click={() => send({ type: 'append', ids: [t.id] })}>
                  {tr('追加到队尾', 'Append')}
                </Choice>
              )}
              {e && <DownloadAll item={e} en={en} send={send} />}
              {t && <TrackShortcuts track={t} en={en} send={send} open={open} jobs={s.jobs} />}
              <hr />
              <Choice icon="selectionUnlike" click={remove}>{tr('取消收藏', 'Remove favorite')}</Choice>
            </>
          )
          return (
            <div
              key={r.key}
              {...menu.bind(r.key)}
              data-favorite-key={r.key}
              className="fav-result"
              style={{ transform: 'translateY(' + i.start + 'px)', height: i.size }}
            >
              <div className="fav-open">
                <button
                  className="fav-visit"
                  aria-label={r.title}
                  onClick={(event) => visit(event.currentTarget.parentElement!.querySelector('img'))}
                />
                <img
                  data-entity-key={e ? entityKey(e) : undefined}
                  src={art}
                  alt=""
                  loading="lazy"
                  onError={(ev) => {
                    if (ev.currentTarget.src !== fallback) ev.currentTarget.src = fallback
                  }}
                />
                <span className="fav-lines">
                  <strong data-tip={r.title}>{r.title}</strong>
                  <small className="credit-line" data-tip={by}>
                    {t && !favoritePlayable(t) ? tr('暂不可用 · ', 'Unavailable · ') : ''}
                    {t?.artist && <>
                      <TrackLinks track={t} en={en} only="artists" compact navigate={target =>
                        detail(target.kind, target.term, target.source, target.name, null)} />
                      {' · '}
                    </>}
                    {by}
                  </small>
                </span>
                {r.pinned && <FavoriteMark en={en} />}
                {external && <ArrowUpRight size={14} aria-hidden />}
                {v.mode === 'recent' && <small className="fav-date">{date}</small>}
                <span className="fav-type">{label(r.kind, en)}</span>
              </div>
              {playAll && <DirectoryPlay en={en} play={playAll} compact />}
              {menu.render(r.key, r.title, () => actions)}
              <MenuButton
                title={tr('更多操作 · ', 'More actions · ') + r.title}
                hint={tr('更多操作', 'More actions')}
                cls="resource-more"
                content={actions}
              >
                <Icon name="entityActions" size={17} />
              </MenuButton>
              <button
                className="fav-heart"
                aria-label={tr('取消收藏', 'Remove favorite') + ' · ' + r.title}
                aria-pressed="true"
                data-tip={tr('取消收藏', 'Remove favorite')}
                onClick={remove}
              >
                <Icon name="favorited" size={17} />
              </button>
            </div>
          )
        })}
      </div>
    </ListViewport>
  )
}
export function FavoriteToast({
  s,
  en,
  send,
  visit
}: Omit<Props, 'view'> & { visit: (key: string) => void }) {
  const notice = s.favoriteNotice
  const ref = useToastAnchor(notice?.id)
  useLayoutEffect(() => {
    const node = ref.current
    const id = notice?.undo
    if (!node || !id) return
    return bindToastPause(node, (hold) => send({ type: 'favoriteUndo', id, hold }))
  }, [notice?.id, notice?.undo])
  const Glyph = notice?.error ? CircleAlert : Check
  return (
    <div
      ref={ref}
      className={notice ? 'toast favorite-toast' : 'fav-idle'}
      data-kind={notice?.error ? 'error' : 'success'}
    >
      {notice && <Glyph size={16} aria-hidden />}
      <span role="status" aria-atomic="true">
        {notice?.message}
      </span>
      {notice?.key && (
        <button className="toast-source" onClick={() => visit(notice.key!)}>
          <Icon name="playlistFolder" size={14} />
                {en ? 'View' : '查看'}
        </button>
      )}
      {notice?.undo && (
        <button className="toast-source" onClick={() => send({ type: 'favoriteUndo', id: notice.undo! })}>
          <Undo2 size={14} aria-hidden />
          {en ? 'Undo' : '撤销'}
        </button>
      )}
    </div>
  )
}
