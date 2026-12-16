import { useState, useEffect } from 'react'
import { Heart, ExternalLink, RotateCw, ChevronDown, ChevronUp, LoaderCircle } from 'lucide-react'
import { entityKey } from '../../shared/model'
import { userLink } from '../../shared/user'
import { radioLink } from '../../shared/radio'
import { artistLink } from '../../shared/artist'
import { albumLink } from '../../shared/album'
import { playlistLink, type PlaylistInfo } from '../../shared/playlist'
import { sourceName, supports } from '../../shared/catalogue'
import { api } from './audio'
import type { Shared } from './App'
import { Icon } from './Controls'
import { sourceIcon } from './TrackBadges'
import fallback from '../../../resources/icon/brand/cover.svg'
import './playlistHeader.css'

type Props = Pick<Shared, 's' | 'send' | 'en'> & {
  source: string
  id: string
  name: string
  preview?: import('../../shared/model').Entity
  artist?: boolean
  radio?: boolean
  user?: boolean
  related?: () => void
  owner?: (id: string, name: string) => void
}
export function PlaylistHeader(props: Props) {
  const { source, id, artist, radio, user } = props
  const [info, setInfo] = useState<PlaylistInfo>()
  const [loading, setLoading] = useState(true)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let current = true
    setLoading(true)
    const request = user ? api.userInfo : radio ? api.radioInfo : artist ? api.artistInfo : api.playlistInfo
    void request(source, id, attempt > 0)
      .catch(() => undefined)
      .then((value) => {
        if (!current) return
        setInfo(value)
        setLoading(false)
      })
    return () => {
      current = false
      if (user) api.cancelUserInfo(source, id)
      else if (radio) api.cancelRadioInfo(source, id)
      else if (artist) api.cancelArtistInfo(source, id)
      else api.cancelPlaylistInfo(source, id)
    }
  }, [source, id, artist, radio, user, attempt])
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
  artist,
  radio,
  user,
  related,
  owner,
  info,
  loading,
  refresh
}: Props & { info?: PlaylistInfo; loading: boolean; refresh: () => void }) {
  const album = info?.item.kind === 'album'
  const [expanded, setExpanded] = useState(false)
  const [missing, markMissing] = useState(false)
  const cn = (a: string, b: string) => (en ? b : a)
  useEffect(() => markMissing(false), [info])
  const key = entityKey({
    source,
    kind: user ? 'user' : radio ? 'radio' : artist ? 'artist' : album ? 'album' : 'playlist',
    id
  })
  const saved = s.favorites.some((t) => entityKey(t) === key)
  const item = info?.item
  const author = user || artist ? undefined : item?.by
  const canOpen = user
    ? userLink(source, id)
    : radio
      ? radioLink(source, id)
      : artist
        ? artistLink(source, id)
        : album
          ? albumLink(source, id)
          : playlistLink(source, id)
  const ownerId = info?.ownerId
  const details = info?.description || (user ? item?.by : undefined)
  const stats = user ? item?.userStats : undefined
  const longer = details && (details.length > 72 || details.includes('\n'))
  const formatted = (n: number) => n.toLocaleString(en ? 'en-US' : 'zh-CN')
  return (
    <section
      data-expanded={expanded}
      className={artist || user ? 'playlist-summary artist-summary' : 'playlist-summary'}
      aria-label={
        user
          ? cn('用户资料', 'User details')
          : artist
            ? cn('歌手资料', 'Artist details')
            : album
              ? cn('专辑资料', 'Album details')
              : radio
                ? cn('电台资料', 'Radio details')
                : cn('歌单资料', 'Playlist details')
      }
      aria-busy={loading}
    >
      <img
        data-entity-key={key}
        className="playlist-cover"
        alt=""
        src={item?.image && !missing ? 'light://art/tile-' + key : fallback}
        onError={() => markMissing(true)}
      />
      <div className="playlist-data">
        <div className="playlist-caption">
          <span className="playlist-origin" style={sourceIcon(source)}>
            {sourceName(source)}
          </span>
          {artist && <span>{source === 'ME' ? cn('声优', 'Voice actor') : cn('歌手', 'Artist')}</span>}
          {radio && <span>{source === 'ME' ? cn('广播剧', 'Drama') : cn('电台', 'Radio')}</span>}
          {album && <span>{cn('专辑', 'Album')}</span>}
          <span>ID {id}</span>
          {user && info?.level != null && <span>Lv.{info.level}</span>}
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
              {cn(' 作品', ' works')}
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
              {cn(' 个电台', ' stations')}
            </span>
          )}
          {info?.published && <span>{info.published}</span>}
          {info?.tracks !== undefined && (
            <span>
              {formatted(info.tracks)}
              {radio ? cn(' 期', ' episodes') : cn(' 首', ' tracks')}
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
          {artist && info?.fans != null && (
            <span>
              {formatted(info.fans)}
              {cn(' 位粉丝', ' followers')}
            </span>
          )}
          {info?.plays !== undefined && (
            <span>
              {formatted(info.plays)}
              {cn(' 次播放', ' plays')}
            </span>
          )}
        </div>
        <div className="playlist-name">
          <h2 title={item?.name || name}>{item?.name || name}</h2>
          {loading ? (
            <LoaderCircle className="playlist-busy" size={17} />
          ) : (
            <div className="playlist-actions">
              {item && (
                <button
                  className="playlist-save"
                  aria-pressed={saved}
                  onClick={() => send({ type: 'favorite', key })}
                >
                  <Heart size={15} fill={saved ? 'currentColor' : 'none'} />
                  {saved
                    ? cn('已收藏', 'Saved')
                    : user
                      ? cn('收藏用户', 'Save user')
                      : artist
                        ? cn('收藏歌手', 'Save artist')
                        : album
                          ? cn('收藏专辑', 'Save album')
                          : radio
                            ? cn('收藏电台', 'Save station')
                            : cn('收藏歌单', 'Save playlist')}
                </button>
              )}
              {related && (
                <button className="artist-related" onClick={related}>
                  <Icon name="related" />
                  {radio
                    ? cn('相似广播剧', 'Related dramas')
                    : artist
                      ? cn('相似歌手', 'Similar artists')
                      : cn('相似歌单', 'Similar playlists')}
                </button>
              )}
              {item && canOpen && (
                <button
                  title={
                    user
                      ? cn('打开用户原页', 'Open user page')
                      : artist
                        ? cn('打开歌手原页', 'Open artist page')
                        : album
                          ? cn('打开专辑原页', 'Open original album')
                          : radio
                            ? cn('打开电台原页', 'Open station page')
                            : cn('打开歌单原页', 'Open original playlist')
                  }
                  onClick={() => send({ type: 'sourcePage', id: key })}
                >
                  <ExternalLink size={16} />
                </button>
              )}
              <button
                title={
                  user
                    ? cn('刷新用户资料', 'Refresh user details')
                    : artist
                      ? cn('刷新歌手资料', 'Refresh artist details')
                      : album
                        ? cn('刷新专辑', 'Refresh album')
                        : radio
                          ? cn('刷新电台资料', 'Refresh radio details')
                          : cn('刷新歌单资料', 'Refresh playlist details')
                }
                onClick={refresh}
              >
                <RotateCw size={15} />
              </button>
            </div>
          )}
        </div>
        {author && (
          <div className="playlist-owner">
            {album
              ? cn('歌手', 'Artist')
              : radio
                ? source === 'ME'
                  ? cn('原著', 'Author')
                  : cn('主播', 'Host')
                : cn('创建者', 'By')}{' '}
            {owner && ownerId && supports(source, album ? 'artistId' : 'userId') ? (
              <button
                title={
                  album
                    ? cn('查看歌手', 'View artist')
                    : radio
                      ? cn('查看主播', 'View host')
                      : cn('查看创建者', 'View creator')
                }
                onClick={() => owner(ownerId, author)}
              >
                {author}
              </button>
            ) : (
              author
            )}
          </div>
        )}
        {album && (info?.company || info?.language) && (
          <div className="playlist-owner">{[info.language, info.company].filter(Boolean).join(' · ')}</div>
        )}
        {!loading && (!info || info.partial) && (
          <button className="playlist-retry" onClick={refresh}>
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
            <p className={expanded || !longer ? '' : 'folded'}>{details}</p>
            {longer && (
              <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                {expanded ? cn('收起简介', 'Less') : cn('展开简介', 'More')}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
