import { iconHint } from '../../ui/Tooltip'
import { tileCover } from '../../../../shared/picture'
import { imageAction } from '../../ui/ResourceTools'
import { AvatarViewer, type Avatar } from './Gallery'
import type { CommentAuthor } from '../../../../shared/comments'
import { selectedTextIn, selectLinkText } from '../../ui/textSelection'
import { PlayCount } from '../tracks/PlayCount'
import { TrackLinks } from '../tracks/TrackLinks'
import { type ComponentProps, useState, useEffect, useLayoutEffect, useRef } from 'react'
import { ExternalLink, ChevronDown, LoaderCircle } from 'lucide-react'
import { DisclosureLabel } from '../../ui/Disclosure'
import { entityKey, type Entity } from '../../../../shared/model'
import { userLink } from '../../../../shared/user'
import { radioLink } from '../../../../shared/radio'
import { artistLink } from '../../../../shared/artist'
import { albumLink } from '../../../../shared/album'
import { playlistLink, type PlaylistInfo } from '../../../../shared/playlist'
import { sourceName, supports } from '../../../../shared/catalogue'
import { api } from '../../audio/audio'
import type { Shared } from '../../App'
import { PlaylistSourceButton } from '../library/PlaylistLinks'
import { Icon } from '../../ui/Controls'
import { sourceIcon } from '../tracks/TrackBadges'
import { detailDescription } from './detailDescription'
import fallback from '../../../../../resources/icon/brand/cover.svg'
import './playlistHeader.css'

function entityLabel(kind: string, source: string, id: string, en: boolean) {
  if (kind.startsWith('user')) return en ? 'User' : '用户'
  if (kind.startsWith('rank')) return en ? 'Chart' : '榜单'
  if (kind.startsWith('artist')) {
    if (source === 'DB') return en ? 'Film personality' : '影人'
    if (source !== 'ME') return en ? 'Artist' : '歌手'
    if (id.startsWith('org_')) return en ? 'Studio' : '社团'
    return en ? 'Voice actor' : '声优'
  }
  if (kind.startsWith('radio')) {
    if (source === 'DB') {
      if (id.startsWith('book_')) return en ? 'Book' : '图书'
      if (id.startsWith('game_')) return en ? 'Game' : '游戏'
      return en ? 'Film' : '电影'
    }
    if (source === 'XM' && !id.startsWith('fm_')) return en ? 'Album' : '专辑'
    if (source === 'ME') return en ? 'Drama' : '广播剧'
    return en ? 'Station' : '电台'
  }
  if (kind.startsWith('playlist')) return en ? 'Playlist' : '歌单'
  if (kind.startsWith('album') && source === 'DT') return en ? 'Gallery' : '图集'
  if (kind === 'album' || kind === 'albumId') return en ? 'Album' : '专辑'
  return ''
}

export function entityPageTitle(kind: string, source: string, id: string, en: boolean) {
  if (kind.startsWith('user')) return en ? 'User profile' : '用户主页'
  if (kind.startsWith('artist') && source === 'DB') return en ? 'Filmography' : '影人作品'
  const label = entityLabel(kind, source, id, en)
  return label && label + (en ? ' details' : '详情')
}

type Props = Pick<Shared, 's' | 'send' | 'en'> & {
  source: string
  id: string
  name: string
  kind: Entity['kind']
  preview?: Entity
  onInfo?: (info: PlaylistInfo) => void
  count?: { value: number; loaded: boolean; photos: boolean }
  commentAvatar?: string
  related?: () => void
  owner?: (id: string, name: string, author?: CommentAuthor) => void
  navigate?: ComponentProps<typeof TrackLinks>['navigate']
}
function ProfileAvatar({
  artKey,
  src,
  backup,
  name,
  en
}: {
  artKey?: string
  src?: string
  backup?: string
  name: string
  en: boolean
}) {
  const [failed, fail] = useState<string[]>([])
  const [avatar, view] = useState<Avatar>()
  const image = src && !failed.includes(src) ? src : backup && !failed.includes(backup) ? backup : undefined
  const open = () => {
    if (image) view({ src: image, name })
  }
  return (
    <>
      <img
        className="playlist-cover"
        data-entity-key={artKey}
        src={image || fallback}
        alt=""
        role={image ? 'button' : undefined}
        tabIndex={image ? 0 : undefined}
        aria-label={image ? (en ? 'View avatar · ' : '查看头像 · ') + name : undefined}
        aria-haspopup={image ? 'dialog' : undefined}
        draggable={false}
        onError={() => {
          if (image) fail((list) => [...list, image])
        }}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            e.stopPropagation()
            open()
          }
        }}
      />
      <AvatarViewer avatar={avatar} en={en} close={() => view(undefined)} />
    </>
  )
}

export function CommentProfile({ author, en }: { author: CommentAuthor; en: boolean }) {
  const { source, name, avatar, local } = author
  if (!local) return null
  const when = local.timestamp
    ? new Date(local.timestamp).toLocaleString(en ? 'en-US' : 'zh-CN')
    : local.timeLabel
  return (
    <section className="playlist-summary artist-summary" aria-label={en ? 'User details' : '用户资料'}>
      <div className="playlist-data">
        <ProfileAvatar artKey={entityKey({ source, kind: 'user', id: author.id })} src={avatar} name={name} en={en} />
        <div className="playlist-caption">
          <span className="playlist-kind">{en ? 'User' : '用户'}</span>
          <span className="playlist-origin" style={sourceIcon(source)}>
            {sourceName(source)}
          </span>
          <span className="playlist-id">ID {author.id}</span>
        </div>
        <div className="playlist-name">
          <h2 data-tip={name}>{name}</h2>
        </div>
        <div className="playlist-meta">
          {local.playlist
            ? en ? 'Public creator details from this playlist.' : '仅展示这张歌单提供的创建者公开资料。'
            : en ? 'Only public information from this comment is available.' : '仅展示本条评论提供的公开资料。'}
        </div>
        {author.labels?.length ? (
          <div className="playlist-tags">
            {author.labels.map((label) => <span key={label}>{label}</span>)}
          </div>
        ) : null}
      </div>
      <article className="profile-comment">
        <h3>{local.playlist ? (en ? 'Public playlist' : '公开歌单') : (en ? 'Comment' : '评论')}</h3>
        {!local.playlist && (
          <span>
            {[when, local.location, local.likes ? local.likes + (en ? ' likes' : ' 人赞同') : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
        <p dir="auto">{local.text}</p>
      </article>
    </section>
  )
}

export function PlaylistHeader(props: Props & { kind: Exclude<Entity['kind'], 'album'> }) {
  const { source, id, kind, onInfo } = props
  const [info, setInfo] = useState<PlaylistInfo>()
  const [loading, setLoading] = useState(true)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    setLoading(true)
    const [request, cancel] = ({
      rank: [api.rankInfo, api.cancelRankInfo],
      user: [api.userInfo, api.cancelUserInfo],
      radio: [api.radioInfo, api.cancelRadioInfo],
      artist: [api.artistInfo, api.cancelArtistInfo],
      playlist: [api.playlistInfo, api.cancelPlaylistInfo]
    } as const)[kind]
    void request(source, id, attempt > 0)
      .catch(() => undefined)
      .then((value) => {
        if (!current) return
        if (value) onInfo?.(value)
        setInfo(value)
        setLoading(false)
      })
    return () => {
      current = false
      cancel(source, id)
    }
  }, [source, id, kind, attempt, onInfo])
  return (
    <CollectionHeader
      {...props}
      info={info || (props.preview ? { item: props.preview, tags: [] } : undefined)}
      loading={loading}
      refresh={() => retry((a) => a + 1)}
    />
  )
}
export function CollectionHeader({
  s,
  send,
  en,
  source,
  id,
  name,
  kind,
  count,
  commentAvatar,
  related,
  owner,
  navigate,
  info,
  loading,
  refresh
}: Props & { info?: PlaylistInfo; loading: boolean; refresh: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const [missing, markMissing] = useState(false)
  const cn = (a: string, b: string) => (en ? b : a)
  useEffect(() => markMissing(false), [info?.item.image])
  const rank = kind === 'rank'
  const user = kind === 'user'
  const radio = kind === 'radio'
  const artist = kind === 'artist'
  const album = kind === 'album'
  const key = entityKey({ source, kind, id })
  const saved = s.favorites.some((t) => entityKey(t) === key)
  const item = info?.item
  const gallery = (source === 'DB' && (artist || radio)) || (source === 'DT' && album)
  const author = user || artist || rank || gallery ? undefined : item?.by
  const tracks = gallery ? undefined : info?.tracks ?? item?.trackCount
  // Photo galleries already provide a source link in the toolbar.
  const link = { user: userLink, radio: radioLink, artist: artistLink, album: albumLink, playlist: playlistLink }
  const canOpen = !rank && (!gallery || artist) && link[kind](source, id)
  const ownerId = info?.ownerId
  const profile = info?.publicOwner
  const publicOwner =
    profile && profile.id === ownerId && profile.source === source && profile.name === author
      ? profile
      : undefined
  const details =
    detailDescription(info?.description) || (user || rank || gallery ? detailDescription(item?.by) : undefined)
  const stats = user ? item?.userStats : undefined
  const kindLabel = entityLabel(kind, source, id, en)
  const noun = kindLabel.toLowerCase()
  const description = useRef<HTMLParagraphElement>(null)
  const [previewLines, setPreviewLines] = useState(0)
  useLayoutEffect(() => {
    const paragraph = description.current
    if (!paragraph || !details) return
    // A short two-paragraph bio still needs something to reveal. Let short
    // prose that wraps naturally fit in two lines without showing a toggle.
    const measure = () => {
      const line = parseFloat(getComputedStyle(paragraph).lineHeight)
      const lines = Math.round(paragraph.scrollHeight / line)
      const preview = lines > 2 ? 2 : lines === 2 && details.includes('\n') ? 1 : 0
      setPreviewLines(preview)
      if (!preview) setExpanded(false)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(paragraph)
    return () => observer.disconnect()
  }, [details])
  const formatted = (n: number) => n.toLocaleString(en ? 'en-US' : 'zh-CN')
  return (
    <section
      data-expanded={expanded}
      className={artist || user ? 'playlist-summary artist-summary' : 'playlist-summary'}
      aria-label={kindLabel + cn('资料', ' details')}
      aria-busy={loading}
    >
      <div className="playlist-data">
        {user ? (
          <ProfileAvatar
            key={key}
            artKey={key}
            en={en}
            name={item?.name || name}
            src={item?.image ? 'light://art/tile-' + key : undefined}
            backup={commentAvatar}
          />
        ) : (
          <img
            {...imageAction(item?.image && !missing ? 'light://art/tile-'+key : undefined, item?.name || name, en)}
            data-entity-key={key}
            className="playlist-cover"
            alt=""
            src={item?.image && !missing ? tileCover('light://art/tile-' + key) : fallback}
            onError={() => markMissing(true)}
          />
        )}
        <div className="playlist-caption">
          <span className="playlist-kind">{kindLabel}</span>
          <span className="playlist-origin" style={sourceIcon(source)}>
            {sourceName(source)}
          </span>
          <span className="playlist-id">ID {id}</span>
          {user && info?.level != null && <span>Lv.{info.level}</span>}
        </div>
        <div className="playlist-name">
          <h2 data-tip={item?.name || name}>{item?.name || name}</h2>
        </div>
        <div className="playlist-meta">
          {author && (
            <div className="playlist-owner">
              {album
                ? cn('歌手', 'Artist')
                : radio
                  ? source === 'ME'
                    ? cn('原著', 'Author')
                    : cn('主播', 'Host')
                  : cn('创建者', 'By')}{' '}
              {album && info?.artists?.length && navigate ? (
                <TrackLinks
                  track={{ source, title: item?.name || name, artist: author, album: '', credits: info.artists }}
                  en={en}
                  navigate={navigate}
                />
              ) : owner && ownerId && (publicOwner || supports(source, album ? 'artistId' : 'userId')) ? (
                <button
                  data-tip={
                    album
                      ? cn('查看歌手', 'View artist')
                      : radio
                        ? cn('查看主播', 'View host')
                        : cn('查看创建者', 'View creator')
                  }
                  onMouseDown={selectLinkText}
                  onClick={(e) => {
                    if (!selectedTextIn(e)) owner(ownerId, author, publicOwner)
                  }}
                >
                  {author}
                </button>
              ) : (
                author
              )}
            </div>
          )}
          {stats?.fans != null && (
            <span>
              {formatted(stats.fans)}
              {cn(' 粉丝', ' followers')}
            </span>
          )}
          {stats?.following != null && (
            <span>
              {cn('关注 ', 'Following ')}
              {formatted(stats.following)}
            </span>
          )}
          {stats?.works != null && (
            <span>
              {formatted(stats.works)}
              {source === 'BI' ? cn(' 视频投稿', ' videos') : cn(' 作品', ' works')}
            </span>
          )}
          {user && info?.playlists != null && (
            <span>
              {formatted(info.playlists)}
              {cn(' 个歌单', ' playlists')}
            </span>
          )}
          {user && info?.radios != null && (
            <span>
              {formatted(info.radios)}
              {source === 'XM' ? cn(' 张专辑', ' albums') : cn(' 个电台', ' stations')}
            </span>
          )}
          {info?.saves != null && <span>{formatted(info.saves)} {cn('收藏', 'saves')}</span>}
          {info?.likes != null && <span>{formatted(info.likes)} {cn('点赞', 'likes')}</span>}
          {info?.comments != null && <span>{formatted(info.comments)} {cn('评论', 'comments')}</span>}
          {info?.shares != null && <span>{formatted(info.shares)} {cn('分享', 'shares')}</span>}
          {info?.published && <span>{info.published}</span>}
          {tracks != null ? (
            <span>
              {formatted(tracks)}
              {radio ? cn(' 期', ' episodes') : cn(' 首', ' tracks')}
            </span>
          ) : count && (
            <span>
              {count.loaded && cn('已载入 ', 'Loaded ')}
              {formatted(count.value)}
              {count.photos ? cn(' 张图片', ' photos') : cn(' 首', ' tracks')}
            </span>
          )}
          {artist && info?.albums != null && (
            <span>
              {formatted(info.albums)}
              {cn(' 张专辑', ' albums')}
            </span>
          )}
          {artist && info?.videos != null && <span>{formatted(info.videos)} MV</span>}
          {artist && info?.dramas != null && (
            <span>
              {formatted(info.dramas)}
              {cn(' 部广播剧', ' dramas')}
            </span>
          )}
          {artist && info?.monthListeners != null && (
            <span>
              {formatted(info.monthListeners)}
              {cn(' 月听众', ' monthly listeners')}
            </span>
          )}
          {artist && info?.yearListeners != null && (
            <span>
              {formatted(info.yearListeners)}
              {cn(' 年听众', ' yearly listeners')}
            </span>
          )}
          {artist && info?.fans != null && (
            <span>
              {formatted(info.fans)}
              {cn(' 位粉丝', ' followers')}
            </span>
          )}
          {album && (info?.company || info?.language) && (
            <span>{[info.language, info.company].filter(Boolean).join(' · ')}</span>
          )}
          <PlayCount value={info?.plays ?? item?.plays} en={en} exact />
        </div>
        <div className="playlist-controls">
          {loading ? (
            <LoaderCircle className="playlist-busy" size={17} />
          ) : (
            <div className="playlist-actions">
              {item && (
                <button
                  className="playlist-save"
                  aria-pressed={saved}
                  aria-label={saved?cn('取消收藏'+noun,'Unsave '+noun):cn('收藏'+noun,'Save '+noun)}
                  onClick={() => send({ type: 'favorite', key })}
                >
                  <Icon size={15} name={saved ? 'favorited' : 'favorite'} />
                  {saved ? cn('取消收藏'+noun, 'Unsave '+noun) : cn('收藏' + noun, 'Save ' + noun)}
                </button>
              )}
              {kind==='playlist' && item && <PlaylistSourceButton item={item} s={s} en={en} send={send} />}
              {related && (
                <button className="artist-related" onClick={related}>
                  <Icon name="relatedItems" />
                  {radio
                    ? cn('相似广播剧', 'Related dramas')
                    : artist
                      ? cn('相似歌手', 'Similar artists')
                      : cn('相似歌单', 'Similar playlists')}
                </button>
              )}
              {item && canOpen && (
                <button
                  {...iconHint(cn('打开' + noun + '原页', 'Open original ' + noun))}
                  onClick={() => send({ type: 'sourcePage', id: key })}
                >
                  <ExternalLink size={16} />
                </button>
              )}
              <button
                {...iconHint(cn('刷新' + noun + (album ? '' : '资料'), 'Refresh ' + noun + ' details'))}
                onClick={refresh}
              >
                <Icon name="refresh" size={15} />
              </button>
            </div>
          )}
        </div>
        {!loading && !gallery && (!info || info.partial) && (
          <button className="playlist-retry" onClick={refresh}>
            <Icon name="refresh" size={14} cls="action-symbol" />
            {cn('未能获取完整资料，点击重试', 'Details unavailable. Retry')}
          </button>
        )}
        {info?.tags.length ? (
          <div className="playlist-tags">
            {info.tags.map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </div>
        ) : null}
        {details && (
          <div className="playlist-description">
            <p
              ref={description}
              data-preview={previewLines}
              className={previewLines ? 'foldable-text' + (expanded ? '' : ' folded') : ''}
            >
              {details}
            </p>
            {previewLines > 0 && (
              <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                <ChevronDown size={14} aria-hidden />
                <DisclosureLabel
                  expanded={expanded}
                  more={cn('展开简介', 'More')}
                  less={cn('收起简介', 'Less')}
                />
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
