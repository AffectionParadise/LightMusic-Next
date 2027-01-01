import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Library } from '../../src/main/library/library'
import { MetadataFill } from '../../src/main/library/metadataFill'
import { ask } from '../../src/main/decision'
import { songChannels, type SourceId } from '../../src/shared/sources'
import type { Local } from '../../src/shared/model'

vi.mock('electron', () => ({ dialog: {}, shell: {} }))
vi.mock('../../src/main/decision', () => ({ ask: vi.fn(async () => 'confirm') }))

let dir: string, lib: Library, track: Local
const cover = 'https://p1.music.126.net/release.jpg'
const result = (source: SourceId, fields: Partial<Local> = {}): Local => ({
  id: source + '-1', source, format: 'MP3', artist: 'Band', title: 'Song', duration: 180, album: 'Release',
  remote: { albumThumbUrl: cover }, ...fields
})
const order = (...ids: SourceId[]) => [...ids, 'float', ...songChannels.filter(id => !ids.includes(id))].join(',')

beforeEach(() => {
  vi.clearAllMocks()
  dir = mkdtempSync(join(tmpdir(), 'lightmusic-tag-order-'))
  lib = new Library(dir)
  track = { id: 'sample', path: join(dir, 'private.wav'), format: 'WAV', title: 'Band - Song',
    artist: '', album: '', duration: 180 }
  lib.add([track])
  lib.s.lists.find(list => list.id === 'local')!.ids = [track.id]
  Object.assign(lib.s.prefs, {
    language: 'zh', fillOrder: order('KG', 'QQ', 'NC'), fillAlbum: true, fillCover: true
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  rmSync(dir, { recursive: true, force: true })
})

async function complete(fill: MetadataFill) {
  await fill.request(false)
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
}

it('首选音源失败后按原顺序补齐缺项，同名的另一张专辑不能覆盖或混入错误封面', async () => {
  const search = vi.fn(async (_query: string, source: string) => {
    if (source === 'KG') throw Error('offline')
    if (source === 'QQ') return [result('QQ', { remote: undefined })]
    return [result('NC', { album: 'Collection', remote: { albumThumbUrl: 'https://p1.music.126.net/other.jpg' } }),
      result('NC', { duration: 181 })]
  })
  const fill = new MetadataFill(lib, search, vi.fn())
  await complete(fill)
  expect(search.mock.calls.map(([q, source]) => [q, source])).toEqual([
    ['Song Band', 'KG'], ['Song Band', 'QQ'], ['Song Band', 'NC']
  ])
  expect(track.localMatch).toEqual({ album: 'Release', cover })
  expect(fill.progress).toMatchObject({ done: 1, updated: 1, failed: 0, pendingReview: 0 })
  expect(lib.s.tracks.sample).toMatchObject({ album: 'Release', cover: 'light://art/local-sample' })
})

it('先收到无专辑的图片时，后续音源补齐专辑后只采用对应封面', async () => {
  const search = vi.fn(async (_query: string, source: string) => {
    if (source === 'KG') return [result('KG', { album: '', remote: { albumThumbUrl: 'https://www.kgimg.com/unknown.jpg' } })]
    if (source === 'QQ') return [result('QQ', { remote: undefined })]
    return [result('NC')]
  })
  await complete(new MetadataFill(lib, search, vi.fn()))
  expect(track.localMatch).toEqual({ album: 'Release', cover })
  expect(search.mock.calls.map(([, source]) => source)).toEqual(['KG', 'QQ', 'NC'])
})

it('所有音源都没有专辑时保留首张有效曲图，已有曲图始终不覆盖', async () => {
  lib.s.prefs.fillOrder = order('KG', 'QQ')
  const search = vi.fn(async (_query: string, source: string) =>
    [result(source === 'KG' ? 'KG' : 'QQ', { album: '', remote: { albumThumbUrl: 'https://p1.music.126.net/' + source + '.jpg' } })])
  await complete(new MetadataFill(lib, search, vi.fn()))
  const saved = 'https://p1.music.126.net/KG.jpg'
  expect(track.localMatch).toEqual({ cover: saved })
  await complete(new MetadataFill(lib, async () => [result('KG')], vi.fn()))
  expect(track.localMatch).toEqual({ album: 'Release', cover: saved })
})

it('同源继续查找安全封面，补齐后不再访问后续来源', async () => {
  track.album = 'Release'
  const search = vi.fn(async () => [
    result('KG', { remote: { albumThumbUrl: 'https://localhost/secret' } }),
    result('KG', { duration: 0 }),
    result('KG', { title: 'Song (Live)' }),
    result('KG', { duration: 180.5, remote: { albumThumbUrl: 'https://www.kgimg.com/same.jpg' } })
  ])
  await complete(new MetadataFill(lib, search, vi.fn()))
  expect(search).toHaveBeenCalledOnce()
  expect(track.localMatch).toEqual({ cover: 'https://www.kgimg.com/same.jpg' })
})

it('专辑缺失且单人艺名附有本名时仅供复核，采用后保留原有署名', async () => {
  Object.assign(track, { title: '暗示分离', tagTitle: '暗示分离', artist: 'en', duration: 236.54 })
  const hit = result('QQ', { title: track.title, artist: 'en（王翊恩）', album: track.title, duration: 236 })
  const fill = new MetadataFill(lib, async (_, id) => id === 'QQ' ? [hit] : [], vi.fn())
  await complete(fill)
  expect(fill.progress).toMatchObject({ updated: 0, pendingReview: 1 })
  expect(track.localMatch).toBeUndefined()
  vi.mocked(ask).mockImplementationOnce(async question => {
    expect(question.items?.[0].detail).toBe('en · 无专辑信息 · 236.5 s')
    expect(question.items?.[1]).toMatchObject({ badge: 'QQ 音乐', detail: 'en（王翊恩） · 暗示分离 · 236.0 s' })
    return 'confirm'
  })
  await fill.review()
  expect(track.artist).toBe('en')
  expect(track.localMatch).toEqual({ album: '暗示分离', cover })
})

it('没有专辑时不把同名、合唱、时长不符或版本不同的歌放入别名复核', async () => {
  const fill = new MetadataFill(lib, async () => [
    result('KG', { artist: 'Other' }),
    result('KG', { artist: 'Band / Guest (Name)' }),
    result('KG', { artist: 'Band (Name)', title: 'Song (Live)' }),
    result('KG', { artist: 'Band (Name)', duration: 181.1 })
  ], vi.fn())
  await complete(fill)
  expect(fill.progress).toMatchObject({ updated: 0, pendingReview: 0 })
  expect(track.localMatch).toBeUndefined()
})

it('首源只返回一部分时保留可用字段，不自动越过分隔线', async () => {
  lib.s.prefs.fillOrder = order('KG')
  const search = vi.fn(async () => [result('KG', { remote: undefined })])
  await complete(new MetadataFill(lib, search, vi.fn()))
  expect(search).toHaveBeenCalledOnce()
  expect(track.localMatch).toEqual({ album: 'Release' })
})

it('来源不响应中止时按原时限继续，迟到结果不能覆盖后续命中', async () => {
  const deadline = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(deadline.signal)
  let finish!: (tracks: Local[]) => void
  const first = new Promise<Local[]>(resolve => { finish = resolve })
  const search = vi.fn(async (_q: string, source: string) => source === 'KG' ? first : [result('QQ')])
  const fill = new MetadataFill(lib, search, vi.fn())
  await fill.request(false)
  expect(timeout).toHaveBeenCalledWith(5500)
  deadline.abort()
  await vi.waitFor(() => expect(fill.progress.state).toBe('done'))
  finish([result('KG', { album: 'Late' })])
  await new Promise(resolve => setImmediate(resolve))
  expect(search.mock.calls.map(call => call[1])).toEqual(['KG', 'QQ'])
  expect(track.localMatch).toEqual({ album: 'Release', cover })
})

it('批量补全等待确认时更改请求节奏，旧确认失效且不发送请求', async () => {
  const search = vi.fn(async () => [result('KG')])
  const fill = new MetadataFill(lib, search, vi.fn())
  vi.mocked(ask).mockImplementationOnce(async () => {
    lib.s.prefs.metadataIntervalMs = 1500
    return 'confirm'
  })
  expect(await fill.request(false)).toContain('请求节奏已变化')
  expect(search).not.toHaveBeenCalled()
  await complete(fill)
  expect(track.localMatch).toEqual({ album: 'Release', cover })
})

it('停止或修改确认时的曲目后，不再发起请求', async () => {
  const search = vi.fn(async () => [result('KG')])
  const fill = new MetadataFill(lib, search, vi.fn())
  vi.mocked(ask).mockImplementationOnce(async () => { fill.stop(); return 'confirm' })
  await fill.request(false)
  vi.mocked(ask).mockImplementationOnce(async () => { track.title = 'Band - Other'; return 'confirm' })
  await complete(fill)
  expect(search).not.toHaveBeenCalled()
  expect(track.localMatch).toBeUndefined()
})

it('确认后改写同一条记录，回包不能继续查询或部分写入', async () => {
  const search = vi.fn(async (_q: string, source: string) => {
    if (source === 'KG') return [result('KG', { remote: undefined })]
    track.modified = 123
    return [result('QQ')]
  })
  const fill = new MetadataFill(lib, search, vi.fn())
  await complete(fill)
  expect(search).toHaveBeenCalledTimes(2)
  expect(track.localMatch).toBeUndefined()
  expect(fill.progress.updated).toBe(0)
})

it('署名冲突需复核并显示实际来源，继续保留更早的音源优先级', async () => {
  track.album = 'Release'
  const fill = new MetadataFill(lib, async (_query, source) =>
    [result(source === 'KG' ? 'KG' : 'QQ', { artist: 'Other', duration: source === 'KG' ? 180.5 : 180 })], vi.fn())
  await complete(fill)
  expect(track.localMatch).toBeUndefined()
  expect(fill.progress.pendingReview).toBe(1)
  vi.mocked(ask).mockImplementationOnce(async question => {
    expect(question.items?.[1].badge).toBe('酷狗')
    track.modified = 456
    return 'confirm'
  })
  await fill.review()
  expect(track.localMatch).toBeUndefined()
  expect(fill.progress.pendingReview).toBe(0)
})
