import { expect, it } from 'vitest'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { libraryChunks, SnapshotWriter } from '../../src/main/library/snapshotWriter'

it('preserves snapshots, slots, duplicate IDs and legacy list fields across chunk boundaries', () => {
  const ids = Array.from({ length: 8000 }, (_, i) => String(i))
  const queue = ids.map((id, i) => ({ id: i ? id : '1', key: '歌' + i }))
  const fields = {
    version: 1,
    lists: [{ title: '中文', ids, kind: 'local' }],
    queue,
    queueSave: { plan: { deck: ids, draw: undefined }, slots: { '场景 "1"': { queue } } }
  }
  const tracks = Object.fromEntries(ids.map((id) => [id, { title: '歌'.repeat(60), id }]))
  const actual = Array.from(libraryChunks(fields, { ...tracks, orphan: {} }, new Set(ids)))
  expect(actual.every((part) => part.length < 300000)).toBe(true)
  expect(JSON.parse(actual.join(''))).toEqual(JSON.parse(JSON.stringify({ ...fields, data: tracks })))
})

it('never publishes a superseded save or overwrites a newer exit snapshot', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lm-queue-save-'))
  try {
    const writer = new SnapshotWriter()
    const file = join(dir, 'library.json')
    const read = () => readFileSync(file, 'utf8')
    writeFileSync(file, 'v1')
    const first = writer.save(file, () => ['v2'])
    await Promise.all([first, writer.save(file, () => ['v3'])])
    expect(read()).toBe('v3')
    expect(readFileSync(file + '.bak', 'utf8')).toBe('v1')
    await writer.save(file, function* () {
      yield 'v4'
      writer.cancel()
      writeFileSync(file, 'exit')
      yield 'partial'
    })
    expect(read()).toBe('exit')
    await expect(
      writer.save(file, () => {
        throw Error('save failed')
      })
    ).rejects.toThrow('save failed')
    expect(read()).toBe('exit')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
