import { beforeEach, expect, it, vi } from 'vitest'
import { setupProtocol } from '../../src/main/playback/media'
import { empty } from '../../src/shared/model'

const api = vi.hoisted(() => ({
  register: vi.fn(), listener: vi.fn(), stream: vi.fn()
}))
vi.mock('electron', () => ({
  protocol: { handle: api.register },
  session: { fromPartition: () => ({
    setPermissionCheckHandler() {}, setPermissionRequestHandler() {}, protocol: { handle() {} }
  }) }
}))
vi.mock('../../src/main/integrations/lx', () => ({ lxStream: () => undefined }))
vi.mock('../../src/services/online', () => ({ stream: api.stream }))
vi.mock('../../src/services/integrations/sourceAccount', () => ({ listener: api.listener }))

beforeEach(() => { vi.resetAllMocks() })

function probe(startup?: () => Promise<void>, retries = 1) {
  const prefs = { ...empty().prefs, connectionRetries: retries }
  const song = { id:'sample', source:'MG', title:'Noise', artist:'Test', album:'', duration:104, format:'MP3' }
  const quality = vi.fn()
  const grant = vi.fn<() => 'online' | 'cached' | undefined>(() => 'online')
  setupProtocol('', '', () => song, () => undefined, () => prefs, quality,
    undefined, undefined, undefined, undefined, undefined, startup, undefined, undefined, grant)
  const handler = api.register.mock.calls[0][1] as (request: Request) => Promise<Response>
  const read = () => handler(new Request('light://media/sample?session=2&tempo=3'))
  return { read, grant, quality }
}

it('waits for the saved login and never starts a guest analysis after the account is restored', async () => {
  const startup = vi.fn(async () => {
    await Promise.resolve()
    api.listener.mockReturnValue({})
  })
  const { read } = probe(startup)
  expect((await read()).status).toBe(403)
  expect(startup).toHaveBeenCalledWith('MG')
  expect(api.stream).not.toHaveBeenCalled()
})

it('does not start a network read in cache-only mode', async () => {
  const { read, grant } = probe()
  grant.mockReturnValue('cached')
  expect((await read()).status).toBe(403)
  expect(api.stream).not.toHaveBeenCalled()
})

it('requests Migu from the start and only analyses a complete recording', async () => {
  const { read } = probe()
  const range = (span: string) => new Response('data', { status:206, headers:{ 'Content-Range':span } })
  api.stream.mockResolvedValueOnce(range('bytes 0-3/4'))
    .mockResolvedValueOnce(range('bytes 0-3/8'))
    .mockResolvedValueOnce(range('bytes 4-7/8'))
    .mockResolvedValueOnce(range('bytes 0-3/*'))
  expect(await (await read()).text()).toBe('data')
  expect(api.stream.mock.calls[0][1]).toBe('bytes=0-')
  for (let i = 0; i < 3; i++) expect((await read()).status).toBe(502)
  expect(api.stream).toHaveBeenCalledTimes(4)
})

const reset = () => Object.assign(Error('temporary'), { code:'ECONNRESET' })
it('retries before headers without publishing playback quality', async () => {
  const { read, quality } = probe()
  api.stream.mockRejectedValueOnce(reset()).mockResolvedValueOnce(new Response('sample'))
  expect(await (await read()).text()).toBe('sample')
  expect(api.stream).toHaveBeenCalledTimes(2)
  expect(quality).not.toHaveBeenCalled()
})

it.each(['changed track','disabled retries','denied access'])('returns a protocol error without retry after %s', async reason => {
  const { read, grant } = probe(undefined, reason === 'disabled retries' ? 0 : 1)
  api.stream.mockImplementation(() => {
    if (reason === 'changed track') grant.mockReturnValue(undefined)
    throw reason === 'denied access' ? Error('HTTP 403') : reset()
  })
  expect((await read()).status).toBe(502)
  expect(api.stream).toHaveBeenCalledTimes(1)
})

it.each(['cached', undefined] as const)('响应抵达时节拍访问降为 %s，释放迟到的响应体', async permission => {
  const { read, grant, quality } = probe()
  const cancel = vi.fn()
  api.stream.mockImplementationOnce(() => {
    grant.mockReturnValue(permission)
    return new Response(new ReadableStream({ cancel }))
  })
  const response = await read()
  expect(response.status).toBe(403)
  expect(cancel).toHaveBeenCalledOnce()
  expect(quality).not.toHaveBeenCalled()
})
