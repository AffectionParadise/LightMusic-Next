import { beforeEach, expect, it, vi } from 'vitest'
import { setupProtocol } from '../../src/main/playback/media'
import { empty } from '../../src/shared/model'

const api = vi.hoisted(() => ({ register: vi.fn(), stream: vi.fn(), hls: vi.fn() }))
vi.mock('electron', () => ({
  protocol: { handle: api.register },
  session: { fromPartition: () => ({
    setPermissionCheckHandler() {}, setPermissionRequestHandler() {}, protocol: { handle() {} }
  }) }
}))
vi.mock('../../src/main/integrations/lx', () => ({ lxStream: () => undefined }))
vi.mock('../../src/services/integrations/sourceAccount', () => ({ listener: () => undefined }))
vi.mock('../../src/services/media/meAudio', () => ({ meHls: api.hls }))
vi.mock('../../src/services/online', () => ({
  stream: api.stream,
  qualityLabel: () => 'MP4',
  deliveredSource: () => 'MG',
  biliDelivery: () => undefined
}))

beforeEach(() => { vi.resetAllMocks() })

function protocol(video: boolean) {
  const track = {
    id: 'sample', source: video ? 'MG' : 'ME', video, format: video ? 'MV' : 'M3U8',
    title: '样本', artist: '', album: '', duration: 10
  }
  const quality = vi.fn()
  const report = vi.fn()
  const watch = vi.fn(() => report)
  const prepare = vi.fn()
  setupProtocol('', '', () => track, () => undefined, () => empty().prefs, quality,
    watch, undefined, undefined, undefined, prepare)
  const handle = api.register.mock.calls[0][1] as (request: Request) => Promise<Response>
  const read = (url: string) => handle(new Request(url))
  return { read, quality, watch, report, prepare, track }
}

it('预览保留视频探测结果，但不发布播放音质或准备下一首', async () => {
  const { read, quality, watch, report, prepare, track } = protocol(true)
  api.stream.mockResolvedValueOnce(new Response(null)).mockResolvedValueOnce(new Response(null))
  expect((await read('light://media/sample?preview=2')).status).toBe(200)
  expect(watch).toHaveBeenCalledWith('sample', track, null, '2')
  expect(report).toHaveBeenCalledOnce()
  expect(quality).not.toHaveBeenCalled()
  expect(prepare).not.toHaveBeenCalled()
  expect((await read('light://media/sample?session=7')).status).toBe(200)
  expect(quality).toHaveBeenCalledExactlyOnceWith('sample', track, 'MP4', undefined, undefined, '7', undefined)
})

it('猫耳清单失败按发起请求的会话回报', async () => {
  const { read, quality, watch, report, track } = protocol(false)
  api.hls.mockRejectedValueOnce(Error('offline'))
  expect((await read('light://hls/sample/index.m3u8?session=6')).status).toBe(422)
  expect(watch).toHaveBeenCalledWith('sample', track, '6', null)
  expect(report).toHaveBeenCalledOnce()
  expect(quality).not.toHaveBeenCalled()
})

it('读取本地文件时空的字节区间不能回退为整段音频', async () => {
  const { mkdtemp, writeFile, rm } = await import('node:fs/promises')
  const { join } = await import('node:path')
  const { tmpdir } = await import('node:os')
  const dir = await mkdtemp(join(tmpdir(), 'light-range-'))
  try {
    const path = join(dir, 'recording.bin')
    await writeFile(path, 'abcdefgh')
    const { track } = protocol(false)
    Object.assign(track, { path, format: 'FLAC' })
    const handle = api.register.mock.calls[0][1] as (request: Request) => Promise<Response>
    const read = (range?: string) => handle(new Request('light://media/sample', { headers: range ? { range } : {} }))
    for (const [range, expected] of [[undefined, 'abcdefgh'], ['bytes=2-4', 'cde'], ['bytes=-3', 'fgh'], ['bytes=6-', 'gh'], ['bytes=7-99', 'h']]) {
      const response = await read(range)
      expect(response.status).toBe(range ? 206 : 200)
      expect(response.headers.get('content-type')).toBe('audio/flac')
      expect(await response.text()).toBe(expected)
    }
    for (const range of ['bytes=-0', 'bytes=8-', 'bytes=4-2', 'bytes=-']) {
      const response = await read(range)
      await response.body?.cancel()
      expect(response.status).toBe(416)
      expect(response.headers.get('content-range')).toBe('bytes */8')
    }
  } finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 3 })
  }
})
