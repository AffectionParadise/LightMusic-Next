import { afterEach, expect, it, vi } from 'vitest'
import { sourcesFor } from '../../src/shared/catalogue'
import { albumLink } from '../../src/shared/album'
import { profileTabs } from '../../src/shared/profiles'
import { entityPage } from '../../src/services/catalogue/otherCatalogue'
import { artistLink } from '../../src/shared/artist'
import { playlistLink } from '../../src/shared/playlist'
import { radioLink } from '../../src/shared/radio'
import { userLink } from '../../src/shared/user'
import { identifyLink, validTarget } from '../../src/renderer/src/features/catalogue/searchTarget'
import { catalogueIssue } from '../../src/services/media/streamErrors'
import { discover } from '../../src/services/catalogue/discover'

afterEach(() => vi.unstubAllGlobals())

it('区分豆瓣新旧影人编号并避免将图书、游戏送进电影分类', () => {
  for (const url of ['https://www.douban.com/personage/27253787/creations', 'https://m.douban.com/personage/27253787/']) {
    const item = { source: 'DB', id: 'personage_27253787' }
    expect(identifyLink(url)).toEqual({ ...item, kind: 'artistId' })
    expect(entityPage({ ...item, kind: 'artist', name: '', by: '' })).toBe('https://www.douban.com/personage/27253787/')
    expect(profileTabs('DB', 'artistId', item.id)).toEqual([])
  }
  expect(identifyLink('https://movie.douban.com/celebrity/1048026/')).toMatchObject({ source: 'DB', id: '1048026' })
  expect(identifyLink('https://www.douban.com/personage/0/')).toBeUndefined()
  expect(identifyLink('https://www.douban.com.example/personage/17/')).toBeUndefined()
  expect(profileTabs('DB', 'radioId', '1292052')).toContain('radioPostersId')
  for (const id of ['book_1084336', 'game_35184766']) {
    expect(profileTabs('DB', 'radioId', id)).toEqual([])
    expect(identifyLink(radioLink('DB', id)!)).toEqual({ kind: 'radioId', source: 'DB', id })
  }
})

it('区分 QQ 音乐电台暂不可用、网络超时和其他来源错误', () => {
  const unavailable = Error('QQ radio empty')
  expect(catalogueIssue('QQ', unavailable)).toBe('qqRadioEmpty')
  expect(catalogueIssue('QQ', unavailable, true)).toBe('timeout')
  expect(catalogueIssue('NC', unavailable)).not.toBe('qqRadioEmpty')
})

const links: Record<string, typeof albumLink | undefined> = {
  albumId: albumLink, artistId: artistLink, playlistId: playlistLink, radioId: radioLink, userId: userLink, rankId: undefined
}
for (const [kind, linkFor] of Object.entries(links)) {
  it.each(sourcesFor(kind))('解析' + kind + ' 的 %s 编号及项目生成的分享链接', (source) => {
    const id = source === 'FS' && kind === 'playlistId' ? '123_ab' : '12345'
    expect(validTarget(kind, ' ' + id + ' ', source)).toEqual({ source, id })
    expect(validTarget(kind, 'ID： ' + id, source)).toEqual({ source, id })
    expect(validTarget(kind, '', source)).toBeUndefined()
    expect(validTarget(kind, 'a/b', source)).toBeUndefined()
    expect(validTarget(kind, id, 'ALL')).toBeUndefined()
    const link = linkFor?.(source, id)
    if (link) {
      expect(identifyLink(link)).toEqual({ kind, source, id })
      expect(validTarget(kind, link, 'ALL')).toEqual({ source, id })
    }
  })
}

it.each([
  ['https://music.163.com/#/discover/toplist?id=3778678', 'NC', '3778678'],
  ['https://music.163.com/m/toplist?id=19723756&userid=321', 'NC', '19723756'],
  ['https://y.qq.com/n/ryqq/toplist/26', 'QQ', '26'],
  ['https://www.kuwo.cn/rankList?bangId=16', 'KW', '16'],
  ['https://www.kugou.com/yy/rank/home/1-6666.html', 'KG', '6666']
])('榜单链接覆盖音源选择且不会打开到歌单 %s', (link, source, id) => {
  expect(identifyLink(link)).toEqual({ kind: 'rankId', source, id })
  expect(validTarget('rankId', link, 'QS')).toEqual({ source, id })
  expect(validTarget('playlistId', link, 'NC')).toBeUndefined()
})

it('保留音源特有编号，拒绝错误类型、伪造域名、重复参数与不精确的数字 ID', () => {
  for (const [kind, source, text, id] of [
    ['playlistId', 'BI', 'am123', '123'], ['playlistId', 'BI', 'ml456', 'ml456'],
    ['rankId', 'BI', '2_123', '2_123'], ['rankId', 'QS', '7036274230471712007', '7036274230471712007'],
    ['artistId', 'ME', 'org_77', 'org_77'], ['userId', 'HF', 'singer:2', 'singer_2'],
    ['radioId', 'XM', 'fm_123', 'fm_123'], ['radioId', 'DB', 'book_42', 'book_42']
  ]) expect(validTarget(kind, text, source)).toEqual({ source, id })
  for (const text of ['0', '123a', '1.5', '1_23', 'https://music.163.com/playlist?id=42',
    'https://music.163.com/#/discover/toplist?id=1&id=2', 'https://music.163.com.invalid/toplist?id=1',
    'https://a@music.163.com/toplist?id=1', 'https://music.163.com/#//example.com/toplist?id=1'])
    expect(validTarget('rankId', text, 'NC')).toBeUndefined()
  for (const kind of ['rankId', 'artistId', 'albumId']) {
    expect(validTarget(kind, '9007199254740993', 'QQ')).toBeUndefined()
    expect(validTarget(kind, '0', 'QQ')).toBeUndefined()
  }
  expect(validTarget('albumId', '123', 'BI')).toBeUndefined()
  expect(validTarget('constructor', '123', 'NC')).toBeUndefined()
})

it.each([[404, 'missing'], [410, 'missing'], [401, 'restricted'], [403, 'restricted'], [429, 'limited']])(
  '网易云 HTTP 成功时保留业务错误 %i',
  async (code, reason) => {
    vi.stubGlobal('fetch', async () => Response.json({ code }))
    for (const kind of ['playlistId', 'rankId', 'albumId'] as const) {
      const issue = await discover(kind, '123', 1, new AbortController().signal, 'NC')
        .catch((e) => catalogueIssue('NC', e))
      expect(issue).toBe(reason)
    }
  }
)

const mid = '0025NhlN2yWrP4'
const artist = (id: string) => discover('artistId', id, 1, new AbortController().signal, 'QQ')
function singer(data: object) {
  const requests: object[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    const { req } = JSON.parse(new URL(url).searchParams.get('data')!)
    requests.push(req.param)
    return Response.json({ code: 0, req: { code: 0, data: { songList: [], totalNum: 0, ...data } } })
  })
  return requests
}

it('QQ 音乐歌手按编号查询并返回正式 MID，后续按 MID 查询', async () => {
  const calls = singer({ singerId: 4558, singerMid: mid })
  expect((await artist('4558')).artistMid).toBe(mid)
  await artist(mid)
  expect(calls).toEqual([
    { singerId: 4558, begin: 0, num: 30, order: 1 },
    { singerMid: mid, begin: 0, num: 30, order: 1 }
  ])
})

it('好看视频作者目录区分服务错误、限制访问和响应格式异常', async () => {
  for (const [body, reason] of [
    [{ errno: 101007 }, 'network'],
    [{ errno: 0, data: { anti: true } }, 'restricted'],
    [{ errno: 99999 }, 'format']
  ] as const) {
    vi.stubGlobal('fetch', async () => Response.json(body))
    const result = await discover('userId', '123', 1, new AbortController().signal, 'HK')
      .catch(e => catalogueIssue('HK', e))
    expect(result).toBe(reason)
  }
})

it('QQ 音乐旧响应保留歌曲，合唱曲只使用编号匹配的署名', async () => {
  const song = { mid: 'recording', title: '测试' }
  singer({ songList: [{ songInfo: song }] })
  const result = await artist('4558')
  expect(result.songs).toHaveLength(1)
  expect(result.artistMid).toBeUndefined()
  singer({ songList: [{ songInfo: { ...song, singer: [{ id: 2, mid: 'another' }, { id: 4558, mid }] } }] })
  expect((await artist('4558')).artistMid).toBe(mid)
})

it('拒绝不匹配的歌手、非法 MID 和无法表示的编号', async () => {
  const calls = singer({ singerId: 123, singerMid: mid })
  await expect(artist('4558')).rejects.toThrow('schema id')
  await expect(artist('9007199254740993')).rejects.toThrow('id')
  expect(calls).toHaveLength(1)
  singer({ singerId: 4558, singerMid: 'bad/path' })
  await expect(artist('4558')).rejects.toThrow('schema id')
  singer({ singerMid: 'other' })
  await expect(artist(mid)).rejects.toThrow('schema id')
})
