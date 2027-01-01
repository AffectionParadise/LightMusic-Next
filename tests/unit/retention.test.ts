import { expect, it, vi } from 'vitest'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createHash } from 'node:crypto'
import { expireEpisodes, reviewEpisodes } from '../../src/services/library/episodeRetention'
import type { Local, State } from '../../src/shared/model'
it('only removes old, completed, unmodified app downloads outside favorites, lists and queue when opted in', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lm-retention-'))
  try {
    await mkdir(join(dir, 'podcasts'))
    const tracks: Record<string, Local> = {}
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', '1', '2']
    const sha256 = createHash('sha256').update('audio').digest('hex')
    for (const id of ids) {
      const path = join(dir, 'podcasts', id.repeat(64) + '.mp3')
      await writeFile(path, id === 'd' ? 'modified' : 'audio')
      tracks[id] = {
        id,
        title: id,
        path,
        album: 'a',
        artist: 'b',
        duration: 40,
        format: 'MP3',
        episodeReceipt:
          id === 'b'
            ? undefined
            : { sha256, finished: id === 'c' ? Date.now() : id === '2' ? undefined : 1 }
      }
    }
    const s = {
      lists: [
        { id: 'local', ids },
        { id: 'liked', ids: ['e'] },
        { id: 'list', ids: ['f'] }
      ],
      queue: [{ id: '1' }],
      tracks,
      history: ids,
      jobs: []
    } as unknown as State
    const trash = vi.fn(async () => {})
    tracks.a.episodeReceipt!.finished = Date.now() - 18 * 86400000
    expect(await reviewEpisodes(dir, s, tracks, 14, () => true)).toBe(1)
    expect(await reviewEpisodes(dir, s, tracks, 30, () => true)).toBe(0)
    await expireEpisodes(dir, s, tracks, trash, () => true, 30)
    expect(trash).not.toHaveBeenCalled()
    await expireEpisodes(dir, s, tracks, trash, () => false)
    expect(trash).not.toHaveBeenCalled()
    await expireEpisodes(dir, s, tracks, trash, () => true)
    expect(trash).toHaveBeenCalledTimes(1)
    expect(trash).toHaveBeenCalledWith(join(dir, 'podcasts', 'a'.repeat(64) + '.mp3'))
    expect(s.lists[0].ids).toEqual(ids.slice(1))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
