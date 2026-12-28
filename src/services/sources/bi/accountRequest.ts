import type { AccountClient } from '../../integrations/sourceAccount'
import { json, obj, responseBytes } from '../../media/remote'

type Client = Pick<AccountClient, 'fetch' | 'signal'>

// 收藏状态可能是布尔值，只有对象接口才调用 read。续期请求保留各阶段原有的失败原因。
export async function readData(
  client: Client,
  url: string,
  failure?: string,
  values?: Record<string, string>
) {
  const headers: Record<string, string> = { Referer: 'https://www.bilibili.com/' }
  const request: RequestInit = { signal: client.signal, headers }
  if (values) {
    request.method = 'POST'
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
    request.body = new URLSearchParams(values).toString()
  }
  const res = await client.fetch(url, request)
  const body = obj(json((await responseBytes(res)).toString('utf8')))
  client.signal.throwIfAborted()
  if (body.code === -101 || (values && failure === undefined && body.code === 72010002))
    throw Error('expired')
  if (body.code !== 0) throw Error(failure ?? 'unavailable')
  return body.data
}

export async function read(client: Client, url: string, failure?: string) {
  return obj(await readData(client, url, failure))
}

export async function write(client: Client, url: string, values: Record<string, string>, failure?: string) {
  return obj(await readData(client, url, failure, values))
}
