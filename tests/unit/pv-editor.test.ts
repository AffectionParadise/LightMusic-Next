import { expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import { link } from 'node:fs/promises'
import { mkdtempDisposableSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PvFiles } from '../../src/main/playback/pvFiles'
import { isPvRequest, pvChunk } from '../../src/shared/pvEditor'

vi.mock('node:fs/promises', async original => {
  const files = await original<typeof import('node:fs/promises')>()
  return { ...files, link: vi.fn(files.link) }
})

const { readProject, saveTarget, trackFile } = await vi.importActual<{
  readProject(file: File): Promise<Record<string, unknown>>
  trackFile(bytes: Uint8Array, name: string): File
  saveTarget(send: (r: unknown) => Promise<unknown>, name: string): Promise<{
    push(data: Uint8Array, offset: number): void
    close(): Promise<void>
    truncate(): Promise<void>
  }>
}>('../../src/folia/pv/files.js')
const { composeProject, sharedChoices, withChoices, storeProject, loadProject } = await vi.importActual<{
  composeProject(source: object, edits: object): Record<string, unknown>
  sharedChoices(project: object, lock: boolean): Record<string, unknown>
  withChoices(project: object, prefs: object): Record<string, unknown>
  storeProject(project: object): Record<string, unknown>
  loadProject(record: unknown): unknown
}>('../../src/folia/creativeAssets.js')

it('压缩本地工程保留文字、时间与镜头，兼容旧记录，拒绝损坏和超限数据', () => {
  const old = { seed: 42, playRes: 1440 }
  const project = { ...old, lyrics: '测试文本𠮷🎵\n'.repeat(1400), jizura: 1, overrides: { 0: { cam: 'push' } } }
  const record = storeProject(project)
  expect(record.pvGzip).toBeTypeOf('string')
  expect(JSON.stringify(record).length).toBeLessThan(project.lyrics.length)
  expect(loadProject(record)).toEqual(project)
  expect(loadProject(storeProject(old))).toEqual(old)
  expect(loadProject(undefined)).toBeUndefined()
  for (const size of [-1, 37, 9000000]) expect(() => loadProject({ ...record, size })).toThrow()
  expect(() => loadProject({ ...record, pvGzip: 'xxx' })).toThrow()
})

it('跨曲偏好独立保留播放质量、全局特效和导出选项，不带入文字与范围', () => {
  for (const globalFx of [true, false]) for (const lock of [true, false]) {
    const prefs = sharedChoices({
      globalFx, extra: true, playRes: 1080, fps: 30, lyrics: '另一首', exportRange: { from: 1, to: 2 }
    }, lock)
    const mine = { lyrics: '本曲', extra: false, fps: 60 }
    expect(withChoices(mine, prefs)).toEqual({
      ...mine, globalFx, extra: globalFx, fps: lock ? 30 : 60, playRes: 1080
    })
  }
})

function setup(dir: string) {
  const file = new PvFiles()
  const dest = join(dir, 'test.mp4')
  const ctx = { root: dir, cache: dir, current: () => true, choose: async () => dest }
  const token = randomUUID()
  const start = { type: 'begin', token, name: 'test.mp4', format: 'mp4', quick: false }
  return { file, ctx, token, start, dest, send: (request: unknown) => file.handle(request, ctx) }
}

it('编辑器请求只接受指定格式、令牌、偏移和限长块，音频不能传入路径', () => {
  const token = randomUUID()
  const data = { token, type: 'write', offset: 0, bytes: new Uint8Array(pvChunk) }
  expect(isPvRequest(data)).toBe(true)
  for (const patch of [{ path: 'other' }, { offset: -1 }, { offset: 1.5 }, { token: 'bad' },
    { bytes: new Uint8Array(pvChunk + 1) }, { bytes: [] }, { bytes: new Uint8Array(0) }])
    expect(isPvRequest({ ...data, ...patch })).toBe(false)
  expect(isPvRequest({ token, type: 'begin', name: 'x', format: 'exe', quick: false })).toBe(false)
  expect(isPvRequest({ token, type: 'begin', name: 'x', format: 'json', quick: true })).toBe(false)
  expect(isPvRequest({ token, type: 'audio', session: 1, track: 'a', path: 'x' })).toBe(false)
})

it('分块写入后回填文件头，编码器重试从零开始，拒绝空片和越界写入', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'pv-files-'))
  const { send, dest, start, token } = setup(dir.path)
  const writer = await saveTarget(send, 'test.mp4')
  writer.push(Buffer.from('incorrect stream'), 0)
  await writer.truncate()
  const bytes = Buffer.alloc(pvChunk + 77, 8)
  writer.push(bytes, 0)
  writer.push(Buffer.from('ftyp'), 4)
  await writer.close()
  bytes.write('ftyp', 4)
  expect(readFileSync(dest).equals(bytes)).toBe(true)
  expect((await send(start)).status).toBe('ok')
  expect((await send({ type: 'finish', token })).status).toBe('error')
  expect((await send(start)).status).toBe('ok')
  expect((await send({ type: 'write', token, bytes: Buffer.from('gap'), offset: 2 })).status).toBe('error')
  expect(readdirSync(dir.path)).toEqual(['test.mp4'])
  expect(readFileSync(dest).equals(bytes)).toBe(true)
})

it('选择位置期间取消、重复取消和迟到写入不会修改已有文件，关闭时移除临时文件', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'pv-cancel-'))
  const { send, dest, start, token, ctx, file } = setup(dir.path)
  writeFileSync(dest, '旧文件')
  let choose!: (dest: string) => void
  const pending = new Promise<string>(resolve => { choose = resolve })
  ctx.choose = () => pending
  const opening = send(start)
  const cancelled = file.stop()
  choose(dest)
  await cancelled
  expect((await opening).status).toBe('cancel')
  expect((await send(start)).status).toBe('ok')
  await send({ type: 'write', token, offset: 0, bytes: Buffer.from('0000ftyp') })
  ctx.current = () => false
  expect((await send({ type: 'finish', token })).status).toBe('cancel')
  await Promise.all([file.stop(), file.stop()])
  expect((await send({ type: 'finish', token })).status).toBe('error')
  expect(readdirSync(dir.path)).toEqual(['test.mp4'])
  expect(readFileSync(dest, 'utf8')).toBe('旧文件')
})

it('一键导出只在成功保存后复用目录，同名文件自动编号，不接受路径片段', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'pv-number-'))
  const { send, dest, start, ctx, token } = setup(dir.path)
  const choose = vi.fn(async () => dest)
  ctx.choose = choose
  for (const name of ['../file.mp4', 'test.mp4']) {
    expect((await send({ ...start, quick: true, name })).status).toBe('ok')
    await send({ token, type: 'write', offset: 0, bytes: Buffer.from('0000ftyp' + name) })
    expect((await send({ token, type: 'finish' })).status).toBe('ok')
  }
  expect(choose).toHaveBeenCalledTimes(1)
  expect(choose).toHaveBeenCalledWith('.._file.mp4', 'mp4')
  expect(readFileSync(dest, 'utf8')).toBe('0000ftyp../file.mp4')
  expect(readFileSync(join(dir.path, 'test (1).mp4'), 'utf8')).toBe('0000ftyptest.mp4')
})

it('一键导出遇到同名文件时取消，不得继续尝试下一个编号', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'pv-collision-'))
  const { file, send, start, token, dest } = setup(dir.path)
  const finish = { type: 'finish', token }
  const write = { type: 'write', token, offset: 0, bytes: Buffer.from('0000ftyp') }
  await send(start)
  await send(write)
  expect((await send(finish)).status).toBe('ok')
  await send({ ...start, quick: true })
  await send({ ...write, bytes: Buffer.from('0000ftyp-new') })
  const files = await vi.importActual<typeof import('node:fs/promises')>('node:fs/promises')
  let stopping: Promise<void> | undefined
  vi.mocked(link).mockImplementationOnce(async (from, to) => {
    // 真实占位失败后，在回调返回和下一次尝试之间关闭工程。
    try { await files.link(from, to) } finally { stopping = file.stop(token) }
  })
  const result = await send(finish)
  await stopping
  expect(result.status).toBe('cancel')
  expect(readdirSync(dir.path)).toEqual(['test.mp4'])
  expect(readFileSync(dest, 'utf8')).toBe('0000ftyp')
})

it('没有合格录音时返回不可用，提取保留原双声道采样，重新载入后拒绝旧会话', async () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'pv-audio-'))
  const { file, token, ctx } = setup(dir.path)
  const request = { token, type: 'audio', session: 1, track: 'a' }
  expect((await file.handle(request, ctx)).status).toBe('unavailable')
  const samples = new Uint8Array(192000).fill(13)
  const source = join(dir.path, 'input.wav')
  writeFileSync(source, Buffer.from(await trackFile(samples, 'test').arrayBuffer()))
  const audio = await file.handle(request, { ...ctx, source })
  expect(audio.status === 'ok' && Buffer.from(audio.pcm!).equals(samples)).toBe(true)
  const task = file.handle(request, { ...ctx, source })
  await file.stop()
  expect((await task).status).toBe('cancel')
})

it('整页工程保留节拍和手动行，画幅和导出范围不能覆盖播放视口，旧版仍使用宿主歌词', async () => {
  const open = (json: string) => readProject(new File([json], 'test.json'))
  const input = { version: 1, lyrics: '新行', timing: { bpm: 120 }, exportRange: { from: 2, to: 2 }, fps: 24 }
  const values = await open(JSON.stringify(input))
  const song = { lyrics: '原行', timing: {}, aspect: '16:9' }
  expect(composeProject(song, values).lyrics).toBe('原行')
  const project = composeProject(song, { ...values, jizura: 1, aspect: '9:16' })
  expect(project).toMatchObject({ lyrics: '新行', aspect: '16:9', timing: { bpm: 120 } })
  expect(project).not.toHaveProperty('exportRange')
  expect(project).not.toHaveProperty('fps')
  for (const accentOn of [true, false]) {
    const colors = { enabled: !accentOn, accentOn, accent: '#123ABC', bg: '#FFFFFF' }
    expect(composeProject({ ...song, colors: { accentOn: true } }, { ...values, jizura: 1, colors }).colors).toEqual(colors)
  }
  for (const value of ['{}', 'null', '{', '{"lyrics":"","timing":1}', '{"lyrics":"","__proto__":{}}',
    '{"lyrics":"","res":999999}', '{"lyrics":"a","fps":0}'])
    await expect(open(value)).rejects.toThrow()
})
