import { browse, hints } from './browse'
import { account } from './account'
import { collectionDetails } from './collections'
import { videoPart } from '../../../shared/related'
import { search } from './search'
import { lyrics } from './lyrics'
import { media, videoLink, dash } from './playback'
import type { SourceAdapter } from '../contract'

export default {
  account,
  search,
  lyrics,
  media,
  link: videoLink,
  dash,
  browse,
  hints,
  directBrowse: [
    'userVideosId',
    'userVideosPlayedId',
    'userVideosSavedId',
    'userFeaturedId',
    'userCollectionsId',
    'userSavedId'
  ],
  playlistInfo(id, signal) {
    return /^\d+$/.test(id) ? undefined : collectionDetails(id, signal)
  },
  page(t, id) {
    const part = t.video && t.source === 'BI' && videoPart(id)
    if (part) return 'https://www.bilibili.com/video/' + part.bvid + '?p=' + part.page
    return 'https://www.bilibili.com/' + (t.video ? 'video/' : 'audio/au') + id
  }
} satisfies SourceAdapter
