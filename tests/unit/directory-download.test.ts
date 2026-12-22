import { expect, it } from 'vitest'
import { mkdtemp, mkdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { commandSchema } from '../../src/main/commands'
import {
  collectDirectory,
  folderName,
  folderPath,
  checkFolder
} from '../../src/main/downloads/directoryDownload'
import type { Local } from '../../src/shared/model'
import { downloadName } from '../../src/shared/download'

const page = (ids: string[], more?: boolean, total?: number) => ({
  songs: ids.map((id) => ({ id }) as Local),
  more,
  total
})
it('collects beyond the currently visible page, deduplicating in first-seen order', async () => {
  const pages = [page(['a', 'b'], true), page(['b', 'c'], true), page(['d'], false)]
  const result = await collectDirectory(async (n) => pages[n - 1], true)
  expect(result.songs.map((t) => t.id)).toEqual(['a', 'b', 'c', 'd'])
  expect(result.missing).toBe(0)
  expect((await collectDirectory(async () => page(['a'], false, 3), true)).missing).toBe(2)
})
it('rejects incomplete and repeated pages without quietly queueing a truncated selection', async () => {
  await expect(collectDirectory(async () => page(['a'], true), true)).rejects.toThrow('Repeated')
  await expect(collectDirectory(async () => page([], true), true)).rejects.toThrow('Empty')
  await expect(collectDirectory(async () => ({ ...page(['a']), failed: ['QQ'] }), true)).rejects.toThrow(
    'Incomplete'
  )
  await expect(
    collectDirectory(async () => page(Array.from({ length: 10001 }, (_, i) => String(i))), false)
  ).rejects.toThrow('limit')
  expect((await collectDirectory(async () => page(['a']), true)).songs).toHaveLength(1)
})
it('accepts only known destination modes and one kind of directory reference', () => {
  const req = { type: 'downloadDirectory', destination: 'subfolder', key: 'QQ-album-1' }
  expect(commandSchema.safeParse(req).success).toBe(true)
  expect(commandSchema.safeParse({ ...req, destination: '../' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, ids: ['a'] }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, folder: 'foo' }).success).toBe(false)
  expect(commandSchema.safeParse({ ...req, key: undefined, ids: ['a'], name: '歌单' }).success).toBe(true)
})
it('keeps paths under the configured root, including restored jobs and existing junctions', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lightmusic-dest-'))
  try {
    for (const input of [
      '..',
      'C:/Music',
      'NUL',
      'AUX.mp3',
      'COM¹',
      '.....',
      'a\\b',
      '曲目 '.repeat(100)
    ]) {
      const name = folderName(input)
      expect(downloadName(name)).toBe(name)
      expect(folderPath(dir, name)).toBe(join(dir, name))
    }
    await expect(checkFolder(dir, '../outside', true)).rejects.toThrow()
    await mkdir(join(dir, 'target'))
    await symlink(join(dir, 'target'), join(dir, 'link'), process.platform === 'win32' ? 'junction' : 'dir')
    await expect(checkFolder(dir, 'link', false)).rejects.toThrow()
    await expect(checkFolder(dir, 'link', true)).rejects.toThrow()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
