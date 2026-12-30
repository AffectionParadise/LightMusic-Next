import type { ReactNode } from 'react'
import { BookmarkMinus, BookmarkPlus, Cloud, CloudCheck, Disc3, MicVocal } from 'lucide-react'
import type { Entity } from '../../../../shared/model'
import type { PersonalItem, SourceAccount } from '../../../../shared/sourceAccounts'
import type { Shared, Send } from '../../lib/appContract'
import { Choice } from '../../ui/Popups'
import { ResourceMenu } from '../../ui/ResourceTools'
import { ResourceActions } from '../catalogue/ResourceActions'
import { DownloadAll } from '../tracks/DownloadAll'
import { TrackBatchItems } from './AccountDetails'
import { AccountFeedback } from './AccountFeedback'
import { accountItemTrack, type accountItemCapabilities } from './accountItemModel'
import { accountError } from './session'
import type { AccountBrowser } from './useAccountBrowser'

type Props = {
  item: PersonalItem
  account: SourceAccount
  en: boolean
  browser: Pick<AccountBrowser, 'base' | 'cn' | 'rows' | 'feed' | 'status' | 'commands' | 'selection'>
  capabilities: ReturnType<typeof accountItemCapabilities>
  jobs: Shared['s']['jobs']
  send: Send
  sendDirectory: Send
  openPanel: Shared['open']
  localActions: (items: PersonalItem[], batch?: boolean) => ReactNode
  resourceEntity?: Entity
  resourceFavorite: boolean
  hasDirectoryActions: boolean
  external: boolean
  labels: { read: string; likeLabel: string; favoriteLabel: string; subscription: string; inspectName: string }
  actions: {
    open: () => void
    inspect: () => void
    like: () => void
    toggleFavorite: () => void
    subscribe: () => void
    playAll?: () => void
  }
}

// 仅在目标行打开菜单后建立媒体动作。菜单和行内按钮使用同一次渲染的资格、标签及回调。
export function AccountItemMenu({
  item, account, en, browser, capabilities, jobs, send, sendDirectory, openPanel, localActions,
  resourceEntity, resourceFavorite, hasDirectoryActions, external, labels, actions
}: Props) {
  const { source } = account
  const { cn, rows: { openChild, openAccountList, prepare, openComments },
    commands: { act, goTo, link }, selection: { selectedSongs, picked, select, invertSongs } } = browser
  const { song, track, canQueue, canLike, unlike, canSubscribe, canFavoriteResource, canAddToPlaylist, canManageList } = capabilities
  const { read, likeLabel, favoriteLabel, subscription, inspectName } = labels
  const { open, inspect, like, toggleFavorite, subscribe, playAll } = actions
  const selected = picked.has(item.key)
  function trackActions(item: PersonalItem) {
    const track = accountItemTrack(item, source)
    if (!track) return null
    const action: Send = (cmd) => {
      if (cmd.type === 'download') act('download', [item])
      else if (cmd.type === 'downloadCenter' || cmd.type === 'retry' || cmd.type === 'showDownload')
        send(cmd)
      else prepare([item], () => send(cmd))
    }
    return (
      <ResourceActions
        item={track}
        account={item}
        jobs={jobs}
        en={en}
        send={action}
        external={!item.unavailable}
        open={(name) => prepare([item], () => openPanel(name))}
        comments={() => link(item, 'comments')}
        visit={(page) => goTo(page, item.key)}
        biliDetails={item.video && !!item.videoId}
      />
    )
  }
  return (
    song && selected && selectedSongs.length > 1 ? (
      <TrackBatchItems
        songs={selectedSongs}
        localActions={localActions}
        invert={invertSongs}
        selected
        run={act}
        en={en}
        clear={() => select(undefined)}
      />
    ) : (
      <>
        {song ? (
          <>
            <Choice
              icon="play"
              disabled={!canQueue}
              click={open}
              hint={item.unavailable ? accountError('unavailable', en) : undefined}
            >
              {read}
            </Choice>
            {canQueue && (
              <Choice icon="playNext" click={() => act('insert', [item])}>
                {cn('下一首播放', 'Play next')}
              </Choice>
            )}
            {canQueue && (
              <Choice icon="append" click={() => act('append', [item])}>
                {cn('加入播放队列', 'Add to queue')}
              </Choice>
            )}
            {localActions([item], false)}
            <Choice icon="invertSelection" click={invertSongs}>
              {cn('反选当前列表', 'Invert selection')}
            </Choice>
            {canLike && (
              <Choice icon={unlike ? CloudCheck : Cloud} click={like}>
                {likeLabel}
              </Choice>
            )}
            {canAddToPlaylist && (
              <Choice icon="addToPlaylist" click={() => openChild(item, 'playlists', true)}>
                {cn('添加到云端歌单', 'Add to online playlist')}
              </Choice>
            )}
            <hr />
            <Choice icon={item.video ? 'videoInfo' : 'songInfo'} click={inspect}>
              {inspectName}
            </Choice>
            {trackActions(item)}
            {!item.media && item.comments && (
              <Choice icon="comment" click={() => link(item, 'comments')}>
                {item.video ? cn('视频评论', 'Video comments') : cn('歌曲评论', 'Track comments')}
              </Choice>
            )}
            {!item.media && item.download && (
              <Choice
                icon={item.video ? 'downloadVideo' : 'download'}
                click={() => act('download', [item])}
              >
                {item.video ? cn('下载视频', 'Download video') : cn('下载歌曲', 'Download track')}
              </Choice>
            )}
            {item.albumLink && (
              <Choice icon={Disc3} click={() => link(item, 'album')}>
                {cn('查看专辑', 'View album')}
              </Choice>
            )}
            {item.artistLink && (
              <Choice icon={MicVocal} click={() => link(item, 'artist')}>
                {cn('查看歌手', 'View artist')}
              </Choice>
            )}
          </>
        ) : (
          hasDirectoryActions && (
            <>
              {playAll && (
                <Choice icon="play" click={playAll}>
                  {cn('播放全部歌曲', 'Play all songs')}
                </Choice>
              )}
              {resourceEntity ? (
                <ResourceActions
                  item={resourceEntity}
                  jobs={jobs}
                  en={en}
                  send={sendDirectory}
                  open={openPanel}
                  comments={(target) => openComments(item, target)}
                  visit={(page) => goTo(page, item.key)}
                />
              ) : (
                item.cover && (
                  <ResourceMenu item={{ title: item.title, cover: item.cover }} en={en} />
                )
              )}
              {resourceEntity && <DownloadAll item={resourceEntity} en={en} send={sendDirectory} />}
              <Choice icon={external ? 'external' : 'open'} click={open}>
                {read}
              </Choice>
            </>
          )
        )}
        {canManageList && (
          <Choice icon="manageCloudPlaylist" click={() => openAccountList(item)}>
            {cn('管理云端歌单', 'Manage online playlist')}
          </Choice>
        )}
        {canSubscribe && (
          <Choice icon={item.subscription ? BookmarkMinus : BookmarkPlus} click={subscribe}>
            {subscription}
          </Choice>
        )}
        {canFavoriteResource && !item.media && (
          <>
            {resourceEntity && <hr />}
            <Choice icon={resourceFavorite ? 'selectionUnlike' : 'favorite'} click={toggleFavorite}>
              {favoriteLabel}
            </Choice>
          </>
        )}
        <AccountFeedback browser={browser} accountName={account.name} item={item} en={en} track={track} />
      </>
    )
  )
}
