import { expect, it, vi } from 'vitest'
import { account as qq } from '../../src/services/sources/qq/account'
import { account as nc } from '../../src/services/sources/nc/account'
import { account as kg } from '../../src/services/sources/kg/account'
import { account as mg } from '../../src/services/sources/mg/account'
import { account as bi } from '../../src/services/sources/bi/account'
import { account as qs } from '../../src/services/sources/qs/account'
import { bindKugou } from '../../src/services/integrations/kgSession'
import type { AccountItem } from '../../src/services/integrations/sourceAccount'

const me = { id: '7', name: 'Example' }
function read(...results: unknown[]) {
  return {
    fetch: vi.fn(async () => {
      if (!results.length) throw Error('Unexpected call')
      return Response.json(results.shift())
    }),
    csrf: async () => '',
    signal: new AbortController().signal
  }
}

it('fills sparse QQ cards by verified ID, preserving explicit zeroes and ignoring restricted, wrong and empty covers', async () => {
  const response = (id: number, extra = {}) => ({
    code: 0,
    req: {
      code: 0,
      data: {
        dirinfo: {
          id,
          creator: { nick: 'Owner' },
          picurl: 'https://p.qpic.cn/music_cover/test/300',
          songnum: 7,
          desc: 'Details'
        },
        ...extra
      }
    }
  })
  const client = read(
    response(31),
    response(99),
    response(33, { sac_forbid: 1 }),
    response(34, { dirinfo: { id: 34, songnum: 0 }, songlist: [] })
  )
  const items: AccountItem[] = ['31', '32', '33', '34'].map((playlist) => ({
    title: 'Mix',
    playlist,
    plays: 0
  }))
  await qq.completeCards!(client, me, 'playlists', items)
  expect(items[0]).toMatchObject({
    title: 'Mix',
    subtitle: 'Owner',
    description: 'Details',
    plays: 0,
    trackCount: 7,
    image: 'https://qpic.y.qq.com/music_cover/test/300'
  })
  expect(items[1]).not.toHaveProperty('subtitle')
  expect(items[2]).not.toHaveProperty('subtitle')
  expect(items[3]).toMatchObject({ trackCount: 0 })
  expect('image' in items[3] && items[3].image).toBeFalsy()
})

it('counts omitted NetEase playlist members even when the list of IDs is empty', async () => {
  const client = read({ code: 200, playlist: { id: 31, trackCount: 2, trackIds: [], tracks: [] } })
  expect(await nc.feed(client, me, 'playlist', 1, '31')).toMatchObject({
    items: [],
    more: false,
    missing: 2
  })
})

it('keeps nested Kugou recommendation credits, album artwork, quality and length', async () => {
  const client = read({
    status: 1,
    error_code: 0,
    data: {
      song_list: [
        {
          base: { album_audio_id: 11, audio_name: 'Song', album_id: 21 },
          album_info: {
            album_name: 'Album',
            sizable_cover: 'https://imge.kugou.com/stdmusic/{size}/sample.jpg'
          },
          audio_info: { hash: 'a'.repeat(32), hash_flac: 'b'.repeat(32), timelength: 177000 },
          authors: [{ base: { author_id: 28, author_name: 'Artist' } }]
        }
      ]
    }
  })
  bindKugou(client, { userid: '7', name: 'me', mid: 'device', token: 'fixture' })
  expect(await kg.feed(client, me, 'daily', 1)).toMatchObject({
    items: [
      {
        song: {
          album: 'Album',
          artist: 'Artist',
          title: 'Song',
          duration: 177,
          remote: {
            releaseId: '21',
            credits: [{ id: '28', name: 'Artist' }],
            sqHash: 'b'.repeat(32),
            albumThumbUrl: expect.stringContaining('kugou.com')
          }
        }
      }
    ]
  })
})

it('keeps Migu playlist owners and zero counts with an image from the structured image field', async () => {
  const client = read({
    code: '000000',
    data: {
      myCreatedMusicLists: {
        createdMusicLists: [
          {
            musicListId: 43,
            title: 'Mix',
            ownerName: 'Host',
            musicNum: 0,
            summary: 'Details',
            imgItem: { img: '/data/oss/poster.jpg' }
          }
        ]
      }
    }
  })
  expect(await mg.feed(client, me, 'playlists', 1)).toMatchObject({
    items: [
      { trackCount: 0, subtitle: 'Host', description: 'Details', image: expect.stringContaining('migu.cn') }
    ]
  })
})

it('preserves Bilibili folder counts and publication time separately from track numbers', async () => {
  const client = read({
    code: 0,
    data: {
      list: [
        {
          mid: 7,
          id: 33,
          title: 'Folder',
          cnt_info: { play: 35, collect: 5 },
          media_count: 0,
          ctime: 1700000000
        }
      ]
    }
  })
  expect(await bi.feed(client, me, 'playlists', 1)).toMatchObject({
    items: [{ trackCount: 0, plays: 35, saves: 5, published: 1700000000000 }]
  })
})

it('preserves Soda artist and album IDs from flat account records', async () => {
  const client = read({
    status_code: 0,
    items: [
      {
        track_id: '121',
        name: 'Song',
        artist_list: [{ artist_id: '91', name: 'Singer' }],
        album_name: 'Album',
        album_id: '77',
        duration_ms: 121000
      }
    ]
  })
  expect(await qs.feed(client, me, 'daily', 1)).toMatchObject({
    items: [
      {
        song: {
          album: 'Album',
          duration: 121,
          remote: { releaseId: '77', credits: [{ id: '91', name: 'Singer' }] }
        }
      }
    ]
  })
})
