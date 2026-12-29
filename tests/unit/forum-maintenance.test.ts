import { afterEach, expect, it, vi } from 'vitest'
import { parseForum } from '../../src/services/catalogue/forum'
import { forumAuthor, forumListings } from '../../src/services/catalogue/forumCatalogue'
import { userInfo } from '../../src/services/catalogue/userInfo'
import { catalogueIssue, mediaIssue, search } from '../../src/services/online'

const notice = '<div class="card-body text-center"><h4 class="card-title mb-2">大版本维护升级中</h4></div>'
const denied = (text: string) =>
  '<div class="card-body"><h4 class="card-title text-center mb-0"><i class="icon-warning-sign"></i> ' +
  text + '</h4></div>'
afterEach(() => vi.unstubAllGlobals())

it('rejects sidebar tracks on restricted GG author pages and a HiFiTi maintenance page', async () => {
  const signal = new AbortController().signal
  const aside = '<aside><li class="thread"><a href="thread-211.htm">海风《白云》</a></li></aside>'
  vi.stubGlobal('fetch', async (url: string) =>
    new Response(denied(url.includes('user-thread-') ? '你无权查看他人资料' : '无权查看他人资料') + aside))
  await expect(userInfo('GG', '1', signal)).rejects.toThrow('restricted')
  await expect(forumAuthor('GG', '1', 1, signal)).rejects.toThrow('restricted')
  vi.stubGlobal('fetch', async () => new Response(notice + '<aside><a href="/music/31">海风</a></aside>'))
  await expect(forumAuthor('HF', 'singer_19', 1, signal)).rejects.toThrow('HF maintenance')
})

it.each(['GG', 'HF'])('distinguishes unknown %s pages from permissions and valid empty profiles', async site => {
  const signal = new AbortController().signal
  vi.stubGlobal('fetch', async () => new Response('<main>新版界面</main>'))
  await expect(userInfo(site, '1', signal)).rejects.toThrow('schema')
  await expect(forumAuthor(site, '1', 1, signal)).rejects.toThrow('schema')
  const valid = '<div class="user-info"><b>海风</b></div><div class="message">' +
    denied('你无权查看他人资料') + '</div><ul class="threadlist"></ul>'
  vi.stubGlobal('fetch', async () => new Response(valid))
  await expect(userInfo(site, '1', signal)).resolves.toMatchObject({ item: { name: '海风' } })
  await expect(forumAuthor(site, '1', 1, signal)).resolves.toMatchObject({ songs: [], more: false })
})

it.each(['1', 'singer_19'])('keeps HiFiTi maintenance feedback consistent for profile and works %s', async (id) => {
  vi.stubGlobal('fetch', async () => new Response(notice))
  const signal = new AbortController().signal
  await expect(userInfo('HF', id, signal)).rejects.toThrow('HF maintenance')
  await expect(forumAuthor('HF', id, 1, signal)).rejects.toThrow('HF maintenance')
})

it('keeps profile access limits and working cards distinct from maintenance', async () => {
  const signal = new AbortController().signal
  vi.stubGlobal('fetch', async () => new Response('<main>无权查看他人资料</main>'))
  await expect(userInfo('GG', '1', signal)).rejects.toThrow('restricted')
  await expect(forumAuthor('GG', '1', 1, signal)).rejects.toThrow('restricted')
  await expect(userInfo('HF', '1', signal)).rejects.toThrow('restricted')
  await expect(userInfo('HF', 'singer_19', signal)).rejects.toThrow('schema')
  vi.stubGlobal('fetch', async () => new Response(notice + '<div class="user-info"><b>海风</b></div>'))
  await expect(userInfo('HF', '1', signal)).resolves.toMatchObject({ item: { name: '海风' } })
})

it('reports a HiFiTi maintenance page consistently without treating it as an empty catalogue', async () => {
  vi.stubGlobal('fetch', async () => new Response(notice))
  const failed = vi.fn()
  await expect(search('test', 'HF', 1, new AbortController().signal, failed)).rejects.toThrow()
  expect(failed).toHaveBeenCalledWith('HF', 'hfMaintenance')
  expect(() => parseForum(notice, 'HF')).toThrow('HF maintenance')
  const issue = Error('HF maintenance')
  expect(catalogueIssue('HF', issue)).toBe('hfMaintenance')
  expect(mediaIssue(issue, false)).toContain('维护')
  expect(mediaIssue(issue, true)).toContain('maintenance')
})

it('does not flag empty lists, unrelated posts, working links or another provider', () => {
  expect(forumListings('HF', '<p>没有匹配</p>')).toEqual([])
  expect(forumListings('HF', '<p>大版本维护升级中</p>')).toEqual([])
  expect(forumListings('HF', '<div class="message">' + notice + '</div>')).toEqual([])
  expect(() => forumListings('HF', notice.replace('大版本维护升级中', '网站维护中'))).toThrow('HF maintenance')
  expect(forumListings('GG', notice)).toEqual([])
  expect(forumListings('HF', notice + '<a href="/music/31">A - B</a>')).toHaveLength(1)
  expect(
    parseForum(notice + '<audio src="https://www.hifiti.net/test.mp3"></audio>', 'HF').direct
  ).toBeTruthy()
})
