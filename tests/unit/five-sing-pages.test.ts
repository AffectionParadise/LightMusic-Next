import { it, expect, vi, afterEach } from 'vitest'
import { fiveSingSearch } from '../../src/services/integrations/fiveSingApi'
import { discover } from '../../src/services/catalogue/discover'
const pending = { list: null, pageInfo: { cur: 0, totalPages: 1 } }
afterEach(() => vi.unstubAllGlobals())
it('retries a page zero envelope once, with the exact original category and page', async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json(pending))
    .mockResolvedValueOnce(
      Response.json({
        list: [{ songListId: 54, userId: 123, title: '小调' }],
        pageInfo: { cur: 2, totalPages: 3 }
      })
    )
  vi.stubGlobal('fetch', f)
  const result = await discover('playlist', '小调', 2, AbortSignal.timeout(5000), 'FS')
  expect(f).toHaveBeenCalledTimes(2)
  expect(f.mock.calls[0][0]).toBe(f.mock.calls[1][0])
  const p = new URL(f.mock.calls[1][0]).searchParams
  expect(p.get('page')).toBe('2')
  expect(p.get('type')).toBe('1')
  expect(result).toMatchObject({ items: [{ id: '123_54', name: '小调' }], more: true })
})
it('does not replay an empty search, a cancelled request or an authorization error', async () => {
  const ctl = new AbortController()
  const f = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ list: null, pageInfo: { cur: 1, totalPages: 0 } }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }))
    .mockResolvedValueOnce(Response.json(pending))
  vi.stubGlobal('fetch', f)
  const query = () => fiveSingSearch('名字', 'user', 1, ctl.signal)
  await expect(query()).resolves.toEqual({ list: [], more: false })
  await expect(query()).rejects.toThrow()
  const task = query()
  ctl.abort()
  await expect(task).rejects.toMatchObject({ name: 'AbortError' })
  expect(f).toHaveBeenCalledTimes(3)
})
