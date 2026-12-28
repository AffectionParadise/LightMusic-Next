import { PageTabs } from '../../ui/PageTabs'
import { profileGlyph } from './ProfileIcon'
import { DetailNavigation } from './DetailNavigation'
import { detailTitle } from '../../../../shared/profiles'
import { PlaylistHeader, CollectionHeader, CommentProfile } from './PlaylistHeader'
import type { StationProps } from './catalogueResult'
import type { CatalogueSession } from './useCatalogueSession'

type Props = Pick<StationProps, 's' | 'send' | 'en'> & {
  session: CatalogueSession
  children: React.ReactNode
}

export function CatalogueHeader({ s, send, en, session, children }: Props) {
  const { result, load, visit, loading } = session
  const {
    profileKind, profileTerm, rankId, preview, rememberCount, pageTitle,
    galleryDetail, cardCount, views
  } = session.header
  const cn = (a: string, b: string) => (en ? b : a)
  if (!result) return null
  const { source, term, name, kind, author } = result
  const card = { s, send, en, source, preview, onInfo: rememberCount }
  const related = (target: string, label: string) =>
    () => void load('related', target, 1, label + ' · ' + name, true, source)
  const collection = kind === 'albumId' ? 'album' : kind.startsWith('artist') ? 'artist' : 'radio'
  return (
    <>
      {profileKind.startsWith('artist') && profileKind.endsWith('Id') && source !== 'DB' && (
        <PlaylistHeader
          {...card}
          kind="artist"
          key={'artist-' + source + '-' + profileTerm}
          id={profileTerm}
          name={name || profileTerm}
          related={['NC', 'KG', 'QQ'].includes(source)
            ? related('artist.' + profileTerm, cn('相似歌手', 'Similar artists')) : undefined}
        />
      )}
      {rankId && (
        <PlaylistHeader
          {...card}
          key={'rank-' + source + '-' + rankId}
          kind="rank"
          id={rankId}
          name={pageTitle || name || rankId}
          count={cardCount}
        />
      )}
      {(kind === 'albumId' || galleryDetail) && (
        <CollectionHeader
          key={collection + '-' + source + '-' + term}
          kind={collection}
          s={s}
          send={send}
          en={en}
          source={source}
          id={term}
          name={pageTitle || name || term}
          info={result.detailCard?.info ?? result.album ?? (preview ? { item: preview, tags: [] } : undefined)}
          count={galleryDetail && !cardCount?.photos ? undefined : cardCount}
          loading={loading && !result.detailCard}
          owner={(id, title) => void load('artistId', id, 1, title, true, source)}
          navigate={visit}
          refresh={() => void load(kind, term, 1, name, false, source, true)}
        />
      )}
      {kind.startsWith('radio') && kind.endsWith('Id') && source !== 'DB' && (
        <PlaylistHeader
          {...card}
          kind="radio"
          key={'radio-' + source + '-' + term}
          id={term}
          name={name || term}
          related={source === 'ME' ? related('radio.' + term, cn('相似广播剧', 'Related dramas')) : undefined}
          owner={(id, title) => void load('userId', id, 1, title, true, source)}
        />
      )}
      {author?.local && <CommentProfile author={author} en={en}/>}
      {!author?.local && kind.startsWith('user') && kind.endsWith('Id') && (
        <PlaylistHeader
          {...card}
          kind="user"
          commentAvatar={author?.avatar}
          key={'user-' + source + '-' + term}
          id={term}
          name={name || term}
        />
      )}
      {(kind === 'playlistId' || kind === 'playlistSubscribersId') && (
        <PlaylistHeader
          {...card}
          kind="playlist"
          count={cardCount}
          key={source + '-' + term}
          related={source === 'NC' || source === 'KG'
            ? related('playlist.' + term, cn('相似歌单', 'Similar playlists')) : undefined}
          id={term}
          name={name || term}
          owner={(id, title, user) => void load('userId', id, 1, title, true, source, false, '', user)}
        />
      )}
      {views.length > 0 && (
        <DetailNavigation>
          <PageTabs
            className="profile-tabs"
            label={en ? 'Resource views' : '资源视图'}
            en={en}
            current={profileKind}
            items={views.map((kind) => ({
              id: kind,
              label: detailTitle(kind, result.source, en, profileTerm),
              icon: profileGlyph(result.source, kind)
            }))}
            onChange={(kind) => {
              if (result.kind !== kind || result.term !== profileTerm)
                void load(kind, profileTerm, 1, result.name, 'replace', result.source)
            }}
          />
          {children}
        </DetailNavigation>
      )}
    </>
  )
}
