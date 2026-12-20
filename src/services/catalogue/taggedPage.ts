import type { Context, Results } from './catalogue'
import type { TagParams } from '../../shared/recommendations'
import { combineTagged, localPage } from './tagResults'
import { ncTag, qqTag, biliTag } from './taggedMusic'
import { kgTag } from './taggedKugou'
import { otherTag } from './taggedOther'
import { catalogueFeed } from './recommendationFeeds'

// These adapters already implement the corresponding Java parameter and pagination.
const existing = new Set([
  'DIRECTORY_FS',
  'FAST_NEW_SONG_NC',
  'RECOMMEND_NEW_SONG_KG',
  'RECOMMEND_NEW_SONG_QQ',
  'RECOMMEND_NEW_SONG_HF',
  'RECOMMEND_NEW_SONG_GG',
  'HOT_MUSIC_HF',
  'HOT_MUSIC_GG',
  'NEW_ALBUM_QQ',
  'CAT_ALBUM_DT',
  'CAT_ARTIST_MG',
  'CHANNEL_RADIO_XM',
  'NEW_MV_QQ',
  'RECOMMEND_MV_KW',
  'RECOMMEND_VIDEO_HK'
])
export async function taggedPage(
  ctx: Context,
  params: TagParams,
  original: () => Promise<Results>
): Promise<Results> {
  if (params.CATALOGUE_FEED)
    return ctx.source === 'NC' ? original() : catalogueFeed(ctx, params.CATALOGUE_FEED)
  const jobs = Object.entries(params)
    .filter(([key]) => key !== 'RECOMMEND_MV_QQ_2')
    .map(async ([key, value]) => {
      if (existing.has(key)) {
        const result = await original()
        if (key === 'NEW_MV_QQ' || key === 'RECOMMEND_NEW_SONG_QQ')
          return localPage(
            { ...result, songs: result.songs.slice((ctx.page - 1) * 30, ctx.page * 30) },
            result.songs.length,
            ctx.page
          )
        return result
      }
      switch (ctx.source) {
        case 'KG':
          return kgTag(ctx, key, value)
        case 'NC':
          return ncTag(ctx, key, value, params)
        case 'QQ':
          return qqTag(ctx, key, value, params)
        case 'BI':
          return biliTag(ctx, key, value)
        default:
          return otherTag(ctx, key, value)
      }
    })
  return combineTagged(jobs, ctx.signal)
}
