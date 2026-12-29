import { afterEach, it, expect, vi } from 'vitest'
import { userInput, userLink } from '../../src/shared/user'
import { profileTabs } from '../../src/shared/profiles'
import { discover } from '../../src/services/catalogue/discover'
import { userInfo } from '../../src/services/catalogue/userInfo'
import { qqUser } from '../../src/services/profiles/qqUser'
const sig = () => AbortSignal.timeout(3000)
function mock(make: (u: URL) => unknown) {
  const fn = vi.fn(async (url: string) => {
    const data = make(new URL(url))
    return typeof data === 'string' ? new Response(data) : Response.json(data)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}
afterEach(() => vi.unstubAllGlobals())
it('uses the returned DT boundary, scopes it by list and stops at a repeated cursor', async () => {
  const starts: string[] = []
  mock((u) => {
    const at = Number(u.searchParams.get('start'))
    starts.push(u.pathname.split('/').at(-2) + '-' + at)
    return {
      status: 1,
      data: {
        total: 59,
        more: 1,
        next_start: 24,
        object_list: Array.from({ length: 24 }, (_, n) => ({ id: at + n + 1, username: '听众' }))
      }
    }
  })
  expect((await discover('userFollowsId', '902', 1, sig(), 'DT')).more).toBe(true)
  const second = await discover('userFollowsId', '902', 2, sig(), 'DT')
  expect(second.items[0].id).toBe('25')
  expect(second.more).toBe(false)
  await discover('userFansId', '902', 1, sig(), 'DT')
  expect(starts).toEqual(['follows-0', 'follows-24', 'fans-0'])
})
it.each(['NC', 'QQ', 'ME', 'DB', 'DT', 'FS', 'BI', 'HK', 'XM', 'HF', 'GG'])(
  'round-trips public %s profiles without query tokens',
  (s) => {
    const id = s === 'QQ' ? 'aB_3-F' : s === 'DB' ? 'light-music' : '10231'
    expect(userInput(userLink(s, id)!, 'NC')).toEqual({ source: s, id })
    expect(profileTabs(s, 'userId')).toContain('userId')
  }
)
it('rejects disguised profile links and unsupported IDs before fetch', async () => {
  const f = mock(() => ({}))
  for (const url of [
    'https://music.163.com/#//x.test/user/home?id=1',
    'https://user@music.163.com/user/home?id=5',
    'https://space.bilibili.com.evil.test/4',
    'https://5sing.kugou.com:8081/12',
    'https://www.duitang.com/people/?user_id=1&user_id=2',
    'https://music.163.com/user/home?id=0'
  ])
    expect(userInput(url, 'QQ')).toBeUndefined()
  expect(userInput('singer:78', 'HF')).toEqual({ source: 'HF', id: 'singer_78' })
  expect(userInput(userLink('HF', 'singer_78')!, 'BI')).toEqual({ source: 'HF', id: 'singer_78' })
  await expect(userInfo('NC', '-5', sig())).rejects.toThrow('id')
  await expect(discover('userWeekId', 'bad', 1, sig(), 'NC')).rejects.toThrow('id')
  expect(f).not.toHaveBeenCalled()
})
it('does not bind the avatar or user name of a different public account', async () => {
  mock(() => ({ code: 200, profile: { userId: 7, nickname: '另一人' } }))
  await expect(userInfo('NC', '8', sig())).rejects.toThrow('schema id')
  await expect(
    userInfo('QQ', 'abc', sig(), { kind: 'user', id: 'xyz', source: 'QQ', name: 'someone', by: '' })
  ).rejects.toThrow()
})
it('reads NC user stats and preserves the song ID, credits and order on both charts', async () => {
  const entry = (id: number) => ({
    song: {
      id,
      name: '作品' + id,
      ar: [{ id: 88, name: '音乐人' }],
      al: { id: 9, name: '专辑' },
      dt: 135000,
      fee: 1
    }
  })
  mock((u) =>
    u.pathname.endsWith('/record')
      ? { code: 200, weekData: [entry(11)], allData: Array.from({ length: 31 }, (_, i) => entry(i + 1)) }
      : {
          code: 200,
          level: 6,
          profile: {
            userId: 8,
            nickname: '用户',
            follows: 0,
            followeds: 25,
            playlistCount: 3,
            signature: '简介：<b>公开</b><script>x</script>'
          }
        }
  )
  expect(await userInfo('NC', '8', sig())).toMatchObject({
    level: 6,
    playlists: 3,
    description: '公开',
    item: { kind: 'user', userStats: { fans: 25, following: 0 } }
  })
  const week = await discover('userWeekId', '8', 1, sig(), 'NC')
  expect(week.songs[0].remote).not.toHaveProperty('fee')
  expect(week.songs[0].remote).toMatchObject({
    id: '11',
    duration: 135,
    credits: [{ id: '88', name: '音乐人' }]
  })
  const first = await discover('userAllId', '8', 1, sig(), 'NC')
  expect(first).toMatchObject({ total: 31, more: true })
  expect(first.songs).toHaveLength(30)
  expect(await discover('userAllId', '8', 2, sig(), 'NC')).toMatchObject({
    more: false,
    songs: [{ remote: { id: '31' } }]
  })
})
it('reports a private listening chart or gated BI profile separately from schema failures', async () => {
  mock(() => ({ code: -2, message: '无权限访问' }))
  await expect(discover('userWeekId', '28', 1, sig(), 'NC')).rejects.toThrow('restricted')
  mock(() => ({ code: -403 }))
  await expect(discover('userVideosId', '28', 1, sig(), 'BI')).rejects.toThrow('restricted')
  mock(() => ({ code: -352 }))
  await expect(discover('userFansId', '28', 1, sig(), 'BI')).rejects.toThrow('restricted')
  mock(() => ({ code: -42 }))
  await expect(discover('userWeekId', '28', 1, sig(), 'NC')).rejects.toThrow('schema -42')
})
it('distinguishes private and empty lists', async () => {
  mock(() => ({ code: -1 }))
  await expect(discover('userWeekId', '2', 1, sig(), 'NC')).rejects.toThrow('restricted')
  mock(() => ({ code: 200, weekData: [] }))
  expect(await discover('userWeekId', '2', 1, sig(), 'NC')).toMatchObject({
    total: 0,
    more: false,
    songs: []
  })
})
it('keeps both QQ libraries, removes placeholders, and isolates unavailable sections', async () => {
  mock((u) =>
    u.searchParams.has('hostuin')
      ? {
          code: 0,
          data: {
            disslist: [
              { tid: 0, diss_name: 'hidden' },
              { tid: 6, diss_name: '创建', song_cnt: 4 }
            ]
          }
        }
      : { code: 0, data: { cdlist: [{ dissid: 7, dissname: '收藏', songnum: 5 }], totaldiss: 1 } }
  )
  expect((await qqUser('abc', 'userId', 1, sig())).items).toMatchObject([
    { id: '6', trackCount: 4 },
    { id: '7', trackCount: 5 }
  ])
  mock((u) =>
    u.searchParams.has('hostuin')
      ? {
          code: 0,
          data: { disslist: Array.from({ length: 31 }, (_, i) => ({ tid: i + 1, diss_name: '歌单' })) }
        }
      : { code: 5000 }
  )
  expect(await qqUser('abc', 'userId', 2, sig())).toMatchObject({ more: false, items: [{ id: '31' }] })
  await expect(qqUser('abc', 'userSavedId', 1, sig())).rejects.toThrow('restricted')
})
it('按 QQ 公开身份读取自建歌单，过滤隐藏占位且不将私密分类判成整页失败', async () => {
  const fetcher = mock((url) => url.searchParams.has('hostuin') ? {
    code: 0, data: {
      encrypt_uin: 'abc**', hostname: '公开作者', disslist: [
        { tid: 0, diss_name: '占位' }, { tid: 3, dir_show: 0, diss_name: '隐藏' },
        ...Array.from({ length: 30 }, (_, i) => ({ tid: i + 4, dir_show: 1, diss_name: '公开歌单' }))
      ]
    }
  } : { code: 4000 })
  const result = await discover('userId', 'abc**', 1, sig(), 'QQ')
  expect(fetcher).toHaveBeenCalledWith(expect.stringContaining('hostuin=abc**'), expect.objectContaining({
    redirect: 'manual', headers: { Referer: 'https://y.qq.com/' }
  }))
  expect(result.album?.item).toMatchObject({ kind: 'user', id: 'abc**', name: '公开作者' })
  expect(result.items).toHaveLength(30)
  expect(result.items[0]).toMatchObject({ id: '4', creatorId: 'abc**' })
  expect(result.more).toBe(false)
  await expect(qqUser('other', 'userCreatedId', 1, sig())).rejects.toThrow('schema id')
  mock(() => ({ code: 4000 }))
  await expect(qqUser('abc**', 'userId', 1, sig())).rejects.toThrow('restricted')
})

it('requests XM user pages with page and orderType and checks the owner', async () => {
  mock((u) => {
    expect(u.searchParams.get('page')).toBe('2')
    expect(u.searchParams.has('pageNum')).toBe(false)
    expect(u.searchParams.get('orderType')).toBe('2')
    return {
      ret: 200,
      data: {
        totalCount: 31,
        trackList: [
          { trackId: 9, nickname: '播客', title: '节目', anchorUid: 12, length: 73, isPaid: true }
        ]
      }
    }
  })
  const result = await discover('userDescId', '12', 2, sig(), 'XM')
  expect(result.songs[0].remote).not.toHaveProperty('isPaid')
  expect(result).toMatchObject({
    more: false,
    songs: [{ remote: { id: '9', duration: 73 } }]
  })
  await expect(discover('userDescId', '11', 2, sig(), 'XM')).rejects.toThrow('schema id')
})
it('keeps the ME play order and the public artist avatar', async () => {
  mock((u) =>
    u.pathname.includes('getsearch')
      ? {
          info: { Datas: [{ id: 1, username: '主播', avatar2: '//static.maoercdn.com/a.jpg', fansnum: 6 }] }
        }
      : {
          info: {
            Datas: [{ id: 4, soundstr: '声音' + u.searchParams.get('order'), duration: 12000 }],
            pagination: { count: 32 }
          }
        }
  )
  expect((await discover('user', '歌', 1, sig(), 'ME')).items[0]).toMatchObject({
    image: 'https://static.maoercdn.com/a.jpg',
    userStats: { fans: 6 }
  })
  expect(await discover('userHotId', '1', 1, sig(), 'ME')).toMatchObject({
    more: true,
    songs: [{ title: '声音1' }]
  })
})
it('checks BI card identity and requests most played audio independently', async () => {
  mock((u) =>
    u.pathname.endsWith('/card')
      ? { code: 0, data: { archive_count: 22, card: { mid: 42, name: '主播', sign: '声音', fans: 3 } } }
      : {
          code: 0,
          data: {
            pageCount: 1,
            data: [
              { uid: 42, id: 7, title: '顺序' + u.searchParams.get('order') },
              { uid: 9, id: 6, title: '错误' }
            ]
          }
        }
  )
  expect((await userInfo('BI', '42', sig())).item.userStats?.works).toBe(22)
  expect((await discover('userHotId', '42', 1, sig(), 'BI')).songs.map((x) => x.title)).toEqual(['顺序2'])
})
it('reads forum authors and paginates only to the same singer', async () => {
  mock(
    () =>
      '<h1>海风</h1><div class="singer-list-title"></div><li class="abc-songlist-item"><a href="/music/234">白云</a></li><a href="/singer/19/2">下一页</a>'
  )
  expect((await userInfo('HF', 'singer_19', sig())).item.name).toBe('海风')
  expect(await discover('userId', 'singer_19', 1, sig(), 'HF')).toMatchObject({
    more: true,
    songs: [{ title: '白云' }]
  })
})
