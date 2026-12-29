import { afterEach, expect, it, vi } from 'vitest'
import { parseForum } from '../../src/services/catalogue/forum'
import { forumAuthor, forumListings } from '../../src/services/catalogue/forumCatalogue'
import { userInfo } from '../../src/services/catalogue/userInfo'
import { catalogueIssue, mediaIssue, search } from '../../src/services/online'

const notice = '<div class="card-body text-center"><h4 class="card-title mb-2">大版本维护升级中</h4></div>'
afterEach(() => vi.unstubAllGlobals())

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
  expect(forumListings('GG', notice)).toEqual([])
  expect(forumListings('HF', notice + '<a href="/music/31">A - B</a>')).toHaveLength(1)
  expect(
    parseForum(notice + '<audio src="https://www.hifiti.net/test.mp3"></audio>', 'HF').direct
  ).toBeTruthy()
})
