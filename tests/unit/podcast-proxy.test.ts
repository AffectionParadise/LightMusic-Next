import { once } from 'node:events'
import { channel } from 'node:diagnostics_channel'
import { createServer, type ClientRequest } from 'node:http'
import { lookup } from 'node:dns/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { publicGet } from '../../src/services/integrations/lx'
import { podcastFailure } from '../../src/services/catalogue/podcast'

vi.mock('node:dns/promises', () => ({ lookup: vi.fn() }))
const host = 'https://podcast.example.org/show?signature=private'
afterEach(() => vi.resetAllMocks())

async function localProxy() {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw Error('Missing test proxy')
  return { server, url: 'http://127.0.0.1:' + address.port }
}

it('pins CONNECT to the verified public IPv4 and does not retry directly on proxy refusal', async () => {
  const { server, url } = await localProxy()
  try {
    const attempts: string[] = []
    server.on('connect', (req, socket) => {
      attempts.push(req.url || '')
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n')
    })
    vi.mocked(lookup).mockResolvedValue({ address: '93.184.216.34', family: 4 })
    const error = await publicGet(host, AbortSignal.timeout(2000), url).catch((e) => e)
    expect(error).toMatchObject({ code: 'EPROXY' })
    expect(podcastFailure('get', error, false)).toContain('代理')
    expect(podcastFailure('add', error, true)).not.toContain('private')
    expect(attempts).toEqual(['93.184.216.34:443'])
    vi.mocked(lookup).mockResolvedValue({ address: '127.0.0.1', family: 4 })
    await expect(publicGet(host, AbortSignal.timeout(2000), url)).rejects.toThrow()
    expect(attempts).toHaveLength(1)
  } finally {
    server.close()
  }
})

it('cancels while the proxy is still negotiating and closes the socket', async () => {
  const { server, url } = await localProxy()
  const cancel = new AbortController()
  try {
    vi.mocked(lookup).mockResolvedValue({ address: '93.184.216.34', family: 4 })
    const closed = new Promise<void>((resolve) => {
      server.once('connect', (_req, socket) => {
        socket.on('end', () => socket.end())
        socket.on('close', () => resolve())
        cancel.abort()
      })
    })
    await expect(publicGet(host, cancel.signal, url)).rejects.toMatchObject({ name: 'AbortError' })
    await closed
  } finally {
    server.close()
  }
})

it('preserves the HTTPS Host after CONNECT and cancels an unfinished TLS connection', async () => {
  const { server, url } = await localProxy()
  const cancel = new AbortController()
  const requests = channel('http.client.request.start')
  const hosts: unknown[] = []
  const observe = (message: unknown) => {
    const { request } = message as { request: ClientRequest }
    if (request.method === 'GET') hosts.push(request.getHeader('host'))
  }
  requests.subscribe(observe)
  try {
    vi.mocked(lookup).mockResolvedValue({ address: '93.184.216.34', family: 4 })
    const closed = new Promise<void>((resolve) => {
      server.once('connect', (_req, socket) => {
        socket.on('end', () => socket.end())
        socket.on('close', () => resolve())
        socket.once('data', () => cancel.abort())
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      })
    })
    await expect(publicGet(host, cancel.signal, url)).rejects.toMatchObject({ name: 'AbortError' })
    await closed
    expect(hosts).toEqual(['podcast.example.org'])
  } finally {
    requests.unsubscribe(observe)
    server.close()
  }
})
