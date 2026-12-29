import type { Entity, Track } from '../../../../shared/model'
import type { PersonalItem } from '../../../../shared/sourceAccounts'
import { canComment, type CommentTarget } from '../../../../shared/comments'
import { relatedTerm, songVideoTerm, videoParent } from '../../../../shared/related'
import { supportsSheets } from '../../../../shared/sheets'
import type { Shared } from '../../lib/appContract'
import { Choice, Submenu } from '../../ui/Popups'
import { Icon } from '../../ui/Controls'
import { ResourceMenu } from '../../ui/ResourceTools'
import { CommentMenuItem } from '../comments/CommentMenuItem'
import { TrackShortcuts } from '../tracks/TrackShortcuts'
import type { CatalogueRequest } from './SearchPanel'

type Props = Pick<Shared, 'en' | 'send' | 'open'> & {
  item: Entity | Track
  jobs: Shared['s']['jobs']
  comments: (item: CommentTarget) => void
  visit: (page: Omit<CatalogueRequest, 'id'>) => void
  external?: boolean
  account?: Pick<PersonalItem, 'download' | 'comments'>
  biliDetails?: boolean
}

// 各列表打开菜单时保持音源专属能力和操作目标一致。
export function ResourceActions({ item, jobs, comments, visit, en, send, open, external, account, biliDetails }: Props) {
  const cn = (zh: string, english: string) => en ? english : zh
  const entity = 'kind' in item
  const source = item.source || 'NC'
  const related = relatedTerm(item)
  const videos = !entity && songVideoTerm(item)
  const parts = !entity && videoParent(item)
  const navigate = (kind: string, term: string, label: string) =>
    visit({ kind, term, source, name: label + ' · ' + (entity ? item.name : item.title) })
  const recommendations = cn('相关推荐', 'Related')
  const clips = cn('相关视频', 'Related videos')
  const episodes = cn('视频分集', 'Video parts')
  return (
    <>
      {entity ? canComment(item) && (
        <CommentMenuItem target={item} label={cn('查看评论', 'Comments')} onClick={() => comments(item)} />
      ) : (
        <TrackShortcuts track={item} jobs={jobs} en={en} send={send} open={open}
          onComments={account ? comments : undefined} account={account} />
      )}
      {!entity && source === 'BI' && item.resourceId && !biliDetails && (
        <Choice icon={item.video ? 'videoInfo' : 'songInfo'}
          click={() => void window.light.openBiliDetails(item.resourceId!, item.title.slice(0, 240))}>
          {cn('哔哩哔哩详情', 'Bilibili details')}
        </Choice>
      )}
      {videos && <Choice icon="relatedVideos" click={() => navigate('songVideosId', videos, clips)}>{clips}</Choice>}
      {parts && <Choice icon="videoParts" click={() => navigate('partsId', parts, episodes)}>{episodes}</Choice>}
      {related && <Choice icon="relatedItems" click={() => navigate('related', related, recommendations)}>
        {recommendations}
      </Choice>}
      <ResourceMenu item={item} en={en} />
      {!entity && supportsSheets(item) && (
        <Choice icon="sheetMusic" click={() => open('sheets:' + item.id)}>{cn('查看曲谱', 'Sheet music')}</Choice>
      )}
      {!entity && external && item.source && (
        <Choice icon="external" click={() => send({ type: 'sourcePage', id: item.id })}>
          {cn('打开来源网页', 'Open source page')}
        </Choice>
      )}
    </>
  )
}

export function LocalTrackActions({ lists, ids, liked, send, en, localLabel = false }: Pick<Shared, 'send' | 'en'> & {
  lists: Shared['s']['lists']
  ids: string[]
  liked: boolean
  localLabel?: boolean
}) {
  const cn = (zh: string, english: string) => en ? english : zh
  return (
    <>
      <Choice icon={ids.length > 1 ? liked ? 'selectionUnlike' : 'selectionLike' : liked ? 'favorited' : 'favorite'}
        click={() => send({ type: 'like', ids })}>
        {localLabel ? liked ? cn('取消本地收藏', 'Remove local favorite') : cn('本地收藏', 'Favorite locally')
          : cn('切换收藏', 'Toggle favorite')}
      </Choice>
      {lists.length > 2 && (
        <Submenu closeParentOnSelect icon="addToPlaylist" label={localLabel ? cn('添加到本地歌单', 'Add to local playlist') : cn('添加到歌单', 'Add to playlist')}>
          {lists.slice(2).map(list => (
            <button role="menuitem" key={list.id} onClick={() => send({ type: 'addTo', ids, list: list.id })}>
              <Icon name="playlistAdd" />
              <span>{list.title}</span>
            </button>
          ))}
        </Submenu>
      )}
    </>
  )
}
