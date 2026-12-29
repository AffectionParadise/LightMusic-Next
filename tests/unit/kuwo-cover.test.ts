import { afterEach, expect, it, vi } from 'vitest'
import { net } from 'electron'
import { fetchArtwork } from '../../src/main/fetchArtwork'
import { coverImage } from '../../src/main/downloads/downloadTags'
import { kwSong } from '../../src/services/catalogue/catalogue'
import { artworkCandidates, picture } from '../../src/shared/picture'

vi.mock('electron', () => ({ net: { fetch: vi.fn() } }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('uses Chromium for Kuwo artwork, including cached CDN aliases, without cookies or redirects', async () => {
  const direct = vi.fn()
  vi.stubGlobal('fetch', direct)
  const desktop = vi.mocked(net.fetch)
  const signal = new AbortController().signal
  const url = picture('http://img2.kwcdn.kuwo.cn/star/albumcover/120/a/b.jpg')!
  const response = new Response(null, { status: 403 })
  desktop.mockResolvedValue(response)
  for (const candidate of artworkCandidates(url, true)) {
    expect(await fetchArtwork(candidate, signal)).toBe(response)
    expect(desktop).toHaveBeenLastCalledWith(candidate, { credentials: 'omit', redirect: 'error', signal })
  }
  expect(desktop).toHaveBeenCalledTimes(3)
  expect(direct).not.toHaveBeenCalled()
})

it('upgrades Kuwo singer portraits from the starheads thumbnail path', () => {
  const url = picture('http://img4.kuwo.cn/star/starheads/120/a/b.jpg')!
  expect(artworkCandidates(url, 'tile')).toEqual([
    'https://img4.kuwo.cn/star/starheads/500/a/b.jpg',
    url
  ])
  expect(artworkCandidates(url, true)).toEqual([
    'https://img4.kuwo.cn/star/starheads/1000/a/b.jpg',
    'https://img4.kuwo.cn/star/starheads/500/a/b.jpg',
    url
  ])
})

it('keeps other providers on the existing transport with their own headers', async () => {
  const direct = vi.fn().mockResolvedValue(new Response())
  vi.stubGlobal('fetch', direct)
  const signal = new AbortController().signal
  const db = 'https://img1.doubanio.com/view/subject/s/public/test.jpg'
  await fetchArtwork(db, signal)
  expect(direct).toHaveBeenCalledWith(
    db,
    expect.objectContaining({
      headers: { Referer: 'https://music.douban.com/' },
      redirect: 'error',
      signal
    })
  )
  await fetchArtwork('https://www.kuwo.cn/star/albumcover/120/a/b.jpg', signal)
  expect(direct).toHaveBeenCalledTimes(2)
  expect(net.fetch).not.toHaveBeenCalled()
})

it('uses the same transport when embedding search covers and stops on cancellation', async () => {
  const [song] = kwSong({ id: 1, name: 'Test', web_albumpic_short: '120/a/b.jpg' })
  const control = new AbortController()
  const direct = vi.fn()
  vi.stubGlobal('fetch', direct)
  const desktop = vi.mocked(net.fetch)
  desktop.mockImplementationOnce(async () => {
    control.abort()
    return new Response(null, { status: 404 })
  })
  expect(await coverImage(song, song, control.signal)).toBeUndefined()
  expect(desktop).toHaveBeenCalledTimes(1)
  expect(desktop.mock.calls[0][0]).toBe('https://img4.kuwo.cn/star/albumcover/1000/a/b.jpg')
  expect(desktop.mock.calls[0][1]?.signal?.aborted).toBe(true)
  expect(direct).not.toHaveBeenCalled()
})
