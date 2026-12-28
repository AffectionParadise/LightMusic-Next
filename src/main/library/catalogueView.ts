import { albumByline, releaseDate } from '../../shared/albumDate'
import type { EntityArtwork } from './entityArtwork'
import type { CommentEntry } from '../../shared/comments'
import { createHash } from 'node:crypto'
import { entityKey, type Entity } from '../../shared/model'
import { listener } from '../../services/integrations/sourceAccount'
import { detailPlays } from '../../shared/playCount'
import type { PlaylistInfo } from '../../shared/playlist'
import { validUserId } from '../../shared/user'

// 界面收到的图片引用属于同一曲库。受限头像和相册各自限容，目录元数据不原地改写。
export function createCatalogueView(
  directoryArt: EntityArtwork,
  recentSummary: (key: string) => PlaylistInfo | undefined
) {
  const { entities, art } = directoryArt
  // 头像共用受限图片协议，临时缓存独立限容，防止浏览长讨论时挤出已保存的专辑封面。
  const galleryArt = new Map<string, string>()
  function galleryPages(photos?: import('../../shared/model').GalleryPhoto[]) {
    return photos?.map(({ title, src }) => {
      const key = 'gallery-' + createHash('sha256').update(src).digest('hex')
      galleryArt.delete(key)
      if (galleryArt.size >= 2048) galleryArt.delete(galleryArt.keys().next().value!)
      galleryArt.set(key, src)
      return { title, src: 'light://art/' + key }
    })
  }
  const avatars = new Map<string, { src: string; original?: string }>()
  const commentAuthors = new Map<string, Entity>()
  function profileAvatar(src?: string, original?: string) {
    if (!src) return
    const key =
      'avatar-' +
      createHash('sha256')
        .update(JSON.stringify([src, original]))
        .digest('hex')
    avatars.delete(key)
    if (avatars.size >= 1024) avatars.delete(avatars.keys().next().value!)
    avatars.set(key, { src, original })
    return 'light://art/' + key
  }
  function prepareAvatars(rows: CommentEntry[], source: string): CommentEntry[] {
    return rows.map((row) => {
      if (row.author && row.userId && validUserId(source, row.userId)) {
        const user: Entity = {
          kind: 'user',
          source,
          id: row.userId,
          name: row.author,
          by: '',
          image: row.avatarOriginal || row.avatar
        }
        const key = entityKey(user)
        commentAuthors.delete(key)
        if (commentAuthors.size >= 1024) commentAuthors.delete(commentAuthors.keys().next().value!)
        commentAuthors.set(key, user)
      }
      const avatar = profileAvatar(row.avatar, row.avatarOriginal)
      const mine = !!row.userId && listener(source)?.user.id === row.userId
      return {
        ...row,
        ...(mine ? { mine } : {}),
        avatar,
        avatarOriginal: undefined,
        replies: prepareAvatars(row.replies, source)
      }
    })
  }
  // 浏览与详情响应独立缓存，当前计数写入副本，避免回退值被视为来源返回值。
  function catalogueCard(raw: Entity) {
    const key = entityKey(raw)
    const summary = recentSummary(key)
    const plays = detailPlays(
      raw,
      summary?.plays ?? summary?.item.plays,
      raw.plays ?? entities.get(key)?.plays
    )
    const item =
      raw.kind === 'album'
        ? { ...raw, plays, by: albumByline(raw.by), published: releaseDate(raw.published) }
        : plays === raw.plays
          ? raw
          : { ...raw, plays }
    return cover(item)
  }
  function catalogueSummary(value: PlaylistInfo, previous?: Entity): PlaylistInfo {
    const item = { ...value.item }
    if (previous) {
      item.by ||= previous.by
      item.image ||= previous.image
    }
    if (item.kind === 'album') item.by = albumByline(item.by)
    item.plays = detailPlays(item, value.plays ?? item.plays, previous?.plays)
    const summary = { ...value, item: cover(item), plays: item.plays }
    const owner = value.publicOwner
    if (owner) summary.publicOwner = { ...owner, avatar: profileAvatar(owner.avatar) }
    return summary
  }
  function cover(item: Entity) {
    return directoryArt.register(item)
  }

  return {
    art,
    entities,
    avatars,
    galleryArt,
    galleryPages,
    prepareAvatars,
    commentAuthors,
    cover,
    catalogueCard,
    catalogueSummary
  }
}

export type CatalogueView = ReturnType<typeof createCatalogueView>
