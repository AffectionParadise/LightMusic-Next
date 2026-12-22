import {
  constants,
  createCipheriv,
  createDecipheriv,
  createHash,
  publicEncrypt,
  randomBytes,
  randomInt
} from 'node:crypto'
import { signKg, kgParamKey } from '../../catalogue/kgCatalogue'
import type { AccountClient } from '../../integrations/sourceAccount'
import { kugouSession } from '../../integrations/kgSession'
import { json, obj, responseBytes } from '../../media/remote'
import { parameters, publicKey, seconds } from './api'

// Binary envelope used by user_cloud. Only the list request is supported.
// Keep filenames inside the account view. Do not store temporary cloud URLs.
function envelope(payload: object, uid: number, token: string, aes = randomBytes(12).toString('hex')) {
  const header = Buffer.from(JSON.stringify({ aes, uid, token }))
  // The provider accepts a single header. Never truncate session data or
  // switch the padding when the session cannot be represented.
  if (header.length > 117) throw Error('unavailable')
  const key = createHash('md5').update(aes).digest('hex')
  const secret = Buffer.from(key.slice(0, 16)),
    iv = Buffer.from(key.slice(16))
  const cipher = createCipheriv('aes-128-cbc', secret, iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(payload)), cipher.final()])
  const p = publicEncrypt({ key: publicKey, padding: constants.RSA_PKCS1_PADDING }, header).toString('hex')
  const decode = async (res: Response) => {
    const encrypted = await responseBytes(res)
    const decipher = createDecipheriv('aes-128-cbc', secret, iv)
    const result = obj(json(Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8')))
    if (result.status !== 1 || Number(result.error_code)) throw Error('unavailable')
    return obj(result.data)
  }
  return { body, p, decode }
}
export async function cloud(client: AccountClient, page: number) {
  const { mid, token, userid } = kugouSession(client)
  // user_cloud uses the playlist wire format (six base-36 characters).
  // Keep this per-request field separate from the device registration API.
  const field = Array.from({ length: 6 }, () => randomInt(36).toString(36)).join('')
  const { body, p, decode } = envelope({ page, pagesize: 30, getkmr: 1 }, Number(userid), token, field)
  const clienttime = seconds()
  const params = new URLSearchParams({
    mid,
    clienttime: String(clienttime),
    key: kgParamKey(20489, clienttime),
    appid: '1005',
    clientver: '20489',
    p: p.toUpperCase()
  })
  return decode(
    await client.fetch('https://mcloudservice.kugou.com/v1/get_list?' + params, {
      method: 'POST',
      signal: client.signal,
      body
    })
  )
}

// Opt-in only. No hardware profile, serial number, or other app's device ID.
// A rejected registration never falls back to a fabricated device.
export async function register(client: AccountClient, mid: string) {
  const { body, p, decode } = envelope({ uuid: mid, device: 'LightMusic' }, 0, '')
  const params = parameters(mid, seconds())
  params.set('part', '1')
  params.set('platid', '1')
  params.set('p', p)
  const payload = body.toString('base64')
  signKg(params, false, payload)
  const data = await decode(
    await client.fetch('https://userservice.kugou.com/risk/v3/r_register_dev?' + params, {
      method: 'POST',
      signal: client.signal,
      body: payload
    })
  )
  client.signal.throwIfAborted()
  if (typeof data.dfid !== 'string' || !/^[-_a-zA-Z0-9]{4,128}$/.test(data.dfid)) throw Error('unavailable')
  return data.dfid
}
