import { expect, it, vi } from 'vitest'
import { read, readData, write } from '../../src/services/sources/bi/accountRequest'

const url = 'https://example.invalid/sample'
function reader(code = 0, data: unknown = true) {
  const controller = new AbortController()
  const fetch = vi.fn(async (_url: string, _request: RequestInit) => Response.json({ code, data }))
  return { controller, fetch, signal: controller.signal }
}

it('账号请求保留原始布尔结果，对象读取和表单写入共享取消信号', async () => {
  const client = reader()
  expect(await readData(client, url)).toBe(true)
  expect(await read(client, url)).toEqual({})
  await write(client, url, { name: 'a & b' })
  expect(client.fetch.mock.calls[0][1].body).toBeUndefined()
  expect(client.fetch.mock.calls[2][1]).toMatchObject({
    method: 'POST',
    signal: client.signal,
    body: 'name=a+%26+b',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
  })
  const pending = read(client, url)
  client.controller.abort()
  await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
})

it('普通读写、身份失效和分阶段失败仍能区分', async () => {
  await expect(read(reader(-101), url, 'denied')).rejects.toThrow('expired')
  await expect(read(reader(72010002), url)).rejects.toThrow('unavailable')
  await expect(write(reader(72010002), url, {})).rejects.toThrow('expired')
  await expect(write(reader(72010002), url, {}, 'denied')).rejects.toThrow('denied')
  await expect(write(reader(-111), url, {})).rejects.toThrow('unavailable')
})
