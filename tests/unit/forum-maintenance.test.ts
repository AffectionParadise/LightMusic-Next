import { afterEach, expect, it, vi } from 'vitest'
import { parseForum } from '../../src/services/catalogue/forum'
import { forumListings } from '../../src/services/catalogue/forumCatalogue'
import { catalogueIssue, mediaIssue, search } from '../../src/services/online'

const notice = '<div class="card-body text-center"><h4 class="card-title mb-2">大版本维护升级中</h4></div>'
afterEach(() => vi.unstubAllGlobals())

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
