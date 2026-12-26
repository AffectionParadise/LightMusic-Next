import { expect, it, vi } from 'vitest'
import type { Local } from '../../src/shared/model'
import { forumAdapter } from '../../src/services/sources/forumLyrics'
import { requireSource } from '../../src/services/sources/registry'
import { sourceLyrics } from '../../src/services/lyrics/sourceLyrics'

vi.mock('../../src/services/catalogue/forum', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/services/catalogue/forum')>()),
  forum: async (t: Local) => ({ direct: t.video, lyrics: '[00:01]Post' }),
  playerTrack: () => ({ source: 'NC', remote: { id: '1' } })
}))

it.each(['GG', 'HF'])('resolves embedded lyrics for %s and falls back to the post', async (source) => {
  const track = { source } as Local
  const signal = new AbortController().signal
  const base = requireSource(source)
  const embedded = await sourceLyrics('[00:02]Embedded')
  const lookup = vi.fn(() => ({ lyrics: async () => embedded }))
  const adapter = forumAdapter(base)(lookup)
  expect(await adapter.lyrics!(track, signal)).toBe(embedded)
  expect(lookup).toHaveBeenCalledWith('NC')
  const missing = forumAdapter(base)(() => undefined)
  expect((await missing.lyrics!(track, signal))?.lyric).toContain('Post')
  expect(await missing.songSections!(track, signal)).toEqual([])
  const failed = forumAdapter(base)(() => ({ lyrics: async () => { throw Error('unavailable') } }))
  expect((await failed.lyrics!(track, signal))?.lyric).toContain('Post')
  await expect(failed.lyrics!(track, AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' })
})

it('does not reuse embedded sections for direct uploads', async () => {
  const lookup = vi.fn()
  const adapter = forumAdapter(requireSource('GG'))(lookup)
  const track = { source: 'GG', video: true } as Local
  expect(await adapter.songSections!(track, new AbortController().signal)).toEqual([])
  expect(lookup).not.toHaveBeenCalled()
})
