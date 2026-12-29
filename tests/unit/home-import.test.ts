import { expect, it, vi } from 'vitest'
import { mkdtempDisposableSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Library } from '../../src/main/library/library'
import { createHomeImport } from '../../src/main/library/homeImport'
import { scan } from '../../src/main/playback/localConversion'

vi.mock('../../src/main/playback/localConversion', () => ({ scan: vi.fn() }))
vi.mock('electron', () => ({ dialog: {} }))

it.each(['same', 'changed', 'quit'])('家庭媒体导入复核文件指纹和保存阶段 %s', async mode => {
  using temp = mkdtempDisposableSync(join(tmpdir(), 'lm-import-'))
  const lib = new Library(temp.path)
  const song = { title: '测试', artist: '', album: '', duration: 3, id: 'a', lyric: '新词', translation: '新译文' }
  const track = { id: 'a', title: '测试', artist: '', album: '', path: join(temp.path, 'a.wav'), format: 'WAV', duration: 3 }
  lib.add([{ ...track, fingerprint: { sample: 'a' }, lyric: '原词', translation: '原译文' }])
  vi.mocked(scan).mockResolvedValueOnce([{ ...track, fingerprint: { sample: mode === 'same' ? 'a' : 'b' } }])
  let closing = false
  const add = createHomeImport(() => lib, temp.path, () => closing)
  const pending = add(track.path, song, song)
  closing = mode === 'quit'
  if (closing) await expect(pending).rejects.toThrow('cancelled')
  else await pending
  expect(lib.data.a).toMatchObject(mode === 'changed'
    ? { lyric: '新词', translation: '新译文' }
    : { lyric: '原词', translation: '原译文' })
})
