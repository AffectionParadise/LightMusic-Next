import { constants, createHash, publicEncrypt, randomUUID } from 'node:crypto'
import { decode } from './search'
import { signKg } from '../../catalogue/kgCatalogue'
import { identity, type ProviderAccount, type AccountClient } from '../../integrations/sourceAccount'
import { json, obj, responseBytes, rowsOf } from '../../media/remote'

// MakcRe/KuGouMusicApi 4fa0ab27, user_detail and login_qr_*.
// Only the platform public key is bundled. No login state survives disconnection.
const publicKey =
  '-----BEGIN PUBLIC KEY-----\nMIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDIAG7QOELSYoIJvTFJhMpe1s/gbjDJX51HBNnEl5HXqTW6lQ7LC8jr9fWZTwusknp+sVGzwd40MwP6U5yDE27M/X1+UR4tvOGOqp94TJtQ1EPnWGWXngpeIW5GxoQGao1rmYWAu6oi1z9XkChrsUdC6DJE5E221wf/4WLFxwAtRQIDAQAB\n-----END PUBLIC KEY-----'
type Session = { mid: string; userid: string; token: string; name: string }
const sessions = new WeakMap<AbortSignal, Session>()
const seconds = () => Math.floor(Date.now() / 1000)
function parameters(mid: string, time: number) {
  return new URLSearchParams({
    appid: '1005',
    clientver: '20489',
    clienttime: String(time),
    mid,
    dfid: '-',
    uuid: '-'
  })
}
async function request(
  client: AccountClient,
  path: string,
  params: URLSearchParams,
  router?: string,
  payload?: Record<string, unknown>
) {
  const web = path.startsWith('/v2/')
  const body = payload && JSON.stringify(payload)
  signKg(params, web, body)
  const origin = web ? 'https://login-user.kugou.com' : 'https://gateway.kugou.com'
  const headers: Record<string, string> = {
    clienttime: params.get('clienttime')!,
    mid: params.get('mid')!,
    dfid: '-'
  }
  if (router) headers['x-router'] = router
  if (body) headers['Content-Type'] = 'application/json'
  const res = await client.fetch(origin + path + '?' + params, {
    signal: client.signal,
    headers,
    method: web ? 'GET' : 'POST',
    body
  })
  const result = obj(json((await responseBytes(res)).toString('utf8')))
  client.signal.throwIfAborted()
  if (result.status !== 1 || Number(result.error_code)) throw Error('unavailable')
  return obj(result.data)
}
async function challengeRequest(client: AccountClient, mid: string, code?: string) {
  const params = parameters(mid, seconds())
  params.set('srcappid', '2919')
  params.set('plat', '4')
  if (code) params.set('qrcode', code)
  else {
    params.set('appid', '1014')
    params.set('type', '1')
    params.set('qrcode_txt', 'https://h5.kugou.com/apps/loginQRCode/html/index.html?appid=1005&')
  }
  return request(client, code ? '/v2/get_userinfo_qrcode' : '/v2/qrcode', params)
}
function authorized(client: AccountClient) {
  const session = sessions.get(client.signal)
  if (!session) throw Error('expired')
  const time = seconds()
  const params = parameters(session.mid, time)
  params.set('token', session.token)
  params.set('userid', session.userid)
  params.set('plat', '1')
  return { params, time, userid: Number(session.userid), token: session.token }
}
export const account: ProviderAccount = {
  feeds: ['daily', 'playlists', 'videos'],
  async challenge(client) {
    const mid = createHash('md5').update(randomUUID()).digest('hex')
    const result = await challengeRequest(client, mid)
    const code = result.qrcode
    const png = String(result.qrcode_img ?? '').replace(/^data:image\/png;base64,/, '')
    if (
      typeof code !== 'string' ||
      !code ||
      code.length > 512 ||
      png.length > 300000 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)
    )
      throw Error('invalid')
    return {
      image: 'data:image/png;base64,' + png,
      async check() {
        const data = await challengeRequest(client, mid, code)
        const status = Number(data.status)
        if (status === 0) return 'expired'
        if (status === 1) return 'pending'
        if (status === 2) return 'scanned'
        const userid = String(data.userid),
          token = data.token
        if (
          status !== 4 ||
          !/^([1-9]\d{0,15})$/.test(userid) ||
          !Number.isSafeInteger(Number(userid)) ||
          typeof token !== 'string' ||
          !token ||
          token.length > 512
        )
          throw Error('invalid')
        client.signal.throwIfAborted()
        const confirmed = identity(userid, data.nickname)
        if (!confirmed) throw Error('invalid')
        sessions.set(client.signal, { mid, userid, token, name: confirmed.name })
        client.signal.addEventListener('abort', () => sessions.delete(client.signal), { once: true })
        return 'confirmed'
      }
    }
  },
  async self(client) {
    const { params, time, userid, token } = authorized(client)
    // The provider accepts exactly one 128-byte block, padded on the right.
    const message = Buffer.from(JSON.stringify({ token, clienttime: time }))
    if (message.length > 128) throw Error('unavailable')
    const block = Buffer.alloc(128)
    message.copy(block)
    const p = publicEncrypt({ key: publicKey, padding: constants.RSA_NO_PADDING }, block)
      .toString('hex')
      .toUpperCase()
    const data = await request(client, '/v3/get_my_info', params, 'usercenter.kugou.com', {
      visit_time: time,
      usertype: 1,
      p,
      userid
    })
    const user = obj(data.userinfo ?? data.info ?? data)
    // The QR confirmation binds the numeric ID. Some get_my_info responses omit
    // that field. Require a matching nickname on that same verified session.
    const returned = user.userid ?? user.user_id ?? user.userId ?? user.uid
    const result = identity(returned ?? userid, user.nickname ?? user.nick_name)
    if (
      !result ||
      result.id !== String(userid) ||
      (returned == null && result.name !== sessions.get(client.signal)?.name)
    )
      throw Error('expired')
    return result
  },
  async feed(client, user, feed, page) {
    const { params, userid, token } = authorized(client)
    if (String(userid) !== user.id) throw Error('changed')
    if (feed === 'daily') {
      params.delete('plat')
      params.set('platform', 'ios')
      const data = await request(
        client,
        '/everyday_song_recommend',
        params,
        'everydayrec.service.kugou.com'
      )
      const rows = data.song_list ?? data.songs ?? data.list
      if (!Array.isArray(rows)) throw Error('invalid')
      const lists = rowsOf(rows).map((r) => {
        const t = obj(r.audio_info ?? r)
        return {
          ID: r.mixsongid ?? t.album_audio_id ?? r.album_audio_id,
          SongName: r.songname ?? r.song_name ?? t.audio_name,
          SingerName: r.singername ?? r.singer_name ?? t.author_name,
          AlbumID: r.album_id,
          AlbumName: r.album_name,
          FileHash: t.hash ?? t.file_hash,
          Duration: Number(t.duration ?? r.time_length) || undefined,
          HQFileHash: typeof r.hash_320 === 'string' ? r.hash_320 : undefined,
          SQFileHash: typeof r.hash_flac === 'string' ? r.hash_flac : undefined,
          MvHash: r.mv_hash,
          Image: typeof r.sizable_cover === 'string' ? r.sizable_cover : undefined
        }
      })
      const items = decode({ data: { lists } }).map((song) => ({ song }))
      return { items, missing: rows.length - items.length, more: false }
    }
    if (feed !== 'playlists' && feed !== 'videos') throw Error('unsupported')
    const lists = feed === 'playlists'
    const data = await request(
      client,
      lists ? '/v7/get_all_list' : '/collectservice/v2/collect_list_mixvideo',
      params,
      lists ? 'cloudlist.service.kugou.com' : undefined,
      {
        userid,
        token,
        ...(lists ? { total_ver: 979, type: 2 } : {}),
        page,
        pagesize: 30
      }
    )
    if (data.userid != null && String(data.userid) !== user.id) throw Error('changed')
    const rows = data.info ?? data.list ?? data.lists
    if (!Array.isArray(rows)) throw Error('invalid')
    const items = rowsOf(rows).flatMap((r) => {
      const title = r.name ?? r.title ?? r.filename ?? r.listname
      return typeof title === 'string' && title ? [{ title }] : []
    })
    return {
      items,
      missing: rows.length - items.length,
      more:
        rows.length > 0 && Number(data.total ?? data.count ?? data.list_count ?? data.ctotal) > page * 30
    }
  }
}
