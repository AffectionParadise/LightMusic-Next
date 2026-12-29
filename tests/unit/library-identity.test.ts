import { expect, it, vi } from 'vitest'
import { join } from 'node:path'
import { mkdtempDisposableSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { Library } from '../../src/main/library/library'
import type { Local } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: {}, shell: {}, app: {} }))

const track: Local = {
  id: 'same', title: 'A', artist: 'B', album: '', duration: 210,
  path: 'test.wav', format: 'WAV', modified: 100, bytes: 200, fingerprint: { sample: 'aa' }
}
const marks = [{ time: 5, label: 'A' }]
const personal = { playbackNotes: { marks, position: 10 }, chapters: marks }

it('同路径同大小同时间的不同录音不继承旧书签、章节和匹配，保存重开后仍然隔离', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-replace-'))
  const lib = new Library(temp.path)
  lib.add([{ ...track, ...personal, localMatch: { album: 'old' } }])
  lib.s.lists.find(list => list.id === 'local')!.ids.push(track.id)
  lib.add([{ ...track, fingerprint: { sample: 'bb' } }])
  lib.save()
  for (const version of [lib, new Library(temp.path)]) {
    const next = version.data.same
    expect(next.fingerprint?.sample).toBe('bb')
    expect(next.playbackNotes).toBeUndefined()
    expect(next.chapters).toBeUndefined()
    expect(next.localMatch).toBeUndefined()
  }
})

it('核验过的标签编辑和同一录音重扫保留手动记录，明确传入的新章节优先', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-retain-'))
  const lib = new Library(temp.path)
  const prior = { ...track, ...personal }
  lib.add([prior])
  const next = { ...track, fingerprint: { sample: 'bb' }, title: 'edited' }
  lib.add([{ ...next }], { originals: new Map([[track.id, prior]]), patch: { title: 'edited' } })
  expect(lib.data.same).toMatchObject(personal)
  lib.add([{ ...next, chapters: [] }])
  expect(lib.data.same).toMatchObject({ playbackNotes: personal.playbackNotes })
  expect(lib.data.same.chapters).toEqual([])
})

it('同一曲库键改指其他远端资源时，音质、书签、章节和计数不能串写', () => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-remote-'))
  const lib = new Library(temp.path)
  const song: Local = { ...track, path: undefined, source: 'NC', remote: { id: 1 } }
  lib.add([{ ...song, ...personal, lastQuality: '320', remote: { id: 1, playCount: 27 } }])
  lib.add([{ ...song }])
  expect(lib.data.same).toMatchObject({ ...personal, lastQuality: '320' })
  lib.add([{ ...song, remote: { id: 2 } }])
  expect(lib.data.same.lastQuality).toBeUndefined()
  expect(lib.data.same.playbackNotes).toBeUndefined()
  expect(lib.data.same.chapters).toBeUndefined()
  expect(lib.data.same.remote?.playCount).toBeUndefined()
})
