import {
  accountAvatar,
  identity,
  type ProviderAccount,
  type AccountClient
} from '../../integrations/sourceAccount'
import { json, obj, responseBytes, rowsOf } from '../../media/remote'
import { decode } from './search'

const root = 'https://api.qishui.com'
const app = 'aid=386088'
async function request(
  client: AccountClient,
  path: string,
  body?: Record<string, unknown> | URLSearchParams
) {
  const res = await client.fetch(root + path, {
    signal: client.signal,
    ...(body
      ? {
          method: 'POST',
          body: body instanceof URLSearchParams ? body : JSON.stringify(body),
          headers: {
            'Content-Type':
              body instanceof URLSearchParams ? 'application/x-www-form-urlencoded' : 'application/json'
          }
        }
      : {})
  })
  const data = obj(json((await responseBytes(res)).toString('utf8')))
  if (data.status_code === 1000016) throw Error('expired')
  if (path.startsWith('/luna/') && data.status_code !== 0) throw Error('unavailable')
  return data
}
const pc = (route: string) => '/luna/pc/' + route + '?' + app + '&app_name=luna_pc'
const cursors = new WeakMap<AbortSignal, Map<string, string>>()
export const account: ProviderAccount = {
  feeds: ['daily', 'playlists', 'collection'],
  async challenge(client) {
    const query = app + '&passport_jssdk_version=2.4.13&passport_jssdk_type=normal&is_from_ttaccountsdk=1'
    const data = obj(
      (await request(client, '/passport/web/get_qrcode/?' + query + '&next=' + encodeURIComponent(root)))
        .data
    )
    const challenge = data.token
    const png = String(data.qrcode || '').replace(/^data:image\/png;base64,/, '')
    if (
      typeof challenge !== 'string' ||
      !challenge ||
      challenge.length > 4096 ||
      png.length > 300000 ||
      !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)
    )
      throw Error('invalid')
    const expiry = Number(data.expire_time)
    const expires = expiry > 1e12 ? expiry : expiry > 1e9 ? expiry * 1000 : Date.now() + expiry * 1000
    return {
      image: 'data:image/png;base64,' + png,
      async check() {
        if (expiry > 0 && Date.now() >= expires) return 'expired'
        const result = await request(
          client,
          // Use the public PC adapter's fixed query, never read an installed client's profile.
          '/passport/web/check_qrconnect/?' + query + '&iid=27960026095955',
          new URLSearchParams({
            token: challenge,
            need_logo: 'false',
            need_short_url: 'false',
            is_frontier: 'true',
            is_new_login: '1',
            next: root
          })
        )
        const reply = obj(result.data)
        if (Number(reply.error_code) === 2156) throw Error('qrRejected')
        const status = reply.status
        if (status === 'new') return 'pending'
        if (status === 'scanned' || status === 'confirmed') return status
        if (Number(reply.error_code) === 7) throw Error('qrUnconfirmed')
        if (status === 'expired') return 'expired'
        throw Error('unavailable')
      }
    }
  },
  async self(client) {
    const me = obj((await request(client, pc('me'))).my_info)
    const images = [
      me.thumb_avatar_url,
      me.medium_avatar_url,
      me.large_avatar_url,
      me.avatar_url,
      me.avatar
    ]
    const avatar = accountAvatar(
      ...images.flatMap((image) => {
        const urls = obj(image).urls ?? obj(image).url_list
        return Array.isArray(urls) ? urls.slice(0, 5) : [image]
      })
    )
    return identity(me.id, me.nickname, avatar)
  },
  async feed(client, user, feed, page, list) {
    if (feed === 'playlists' || feed === 'collection') {
      const mixed = feed === 'collection'
      const data = await request(client, pc(mixed ? 'me/collection/mixed' : 'me/playlist'))
      const rows = mixed ? data.mixed_collections : data.playlists
      if (!Array.isArray(rows)) throw Error('invalid')
      const items = rowsOf(rows).flatMap((entry) => {
        const row = mixed ? obj(entry.playlist) : entry
        if (!row.title || !/^\d+$/.test(String(row.id))) return []
        if (!mixed && obj(row.owner).id != null && String(obj(row.owner).id) !== user.id)
          throw Error('changed')
        return [{ title: String(row.title), playlist: String(row.id) }]
      })
      return {
        items,
        missing: Math.max(rows.length, Number(data.total_num) || 0) - items.length,
        more: false
      }
    }
    const pages = cursors.get(client.signal) ?? new Map<string, string>()
    cursors.set(client.signal, pages)
    const cursor = pages.get(list + ':' + page)
    if (feed === 'playlist' && (!list || !/^\d+$/.test(list) || (page > 1 && !cursor)))
      throw Error('changed')
    const data =
      feed === 'daily'
        ? await request(client, pc('feed/song-tab'), {
            count: 20,
            preference_mode: 'fresh',
            feed_mode: 'track',
            played_tracks: [],
            is_first_request: true,
            is_did_first_request: true,
            with_client_cache: false,
            full_media: true
          })
        : await request(
            client,
            pc('playlist/detail') +
              '&' +
              new URLSearchParams({ playlist_id: list!, count: '30', cursor: cursor || '' })
          )
    if (list && String(obj(data.playlist).id) !== list) throw Error('changed')
    const raw = list ? data.media_resources : data.items
    if (!Array.isArray(raw)) throw Error('invalid')
    const items = rowsOf(raw).flatMap((row) => {
      const card = obj(row.card)
      const track = obj(
        row.track ?? row.media ?? card.media ?? card.track ?? row.resource ?? row.item ?? row
      )
      if (!/^\d+$/.test(String(track.id)) || typeof track.name !== 'string') return []
      return decode({ result_groups: [{ data: [{ entity: { track } }] }] }).map((song) => ({ song }))
    })
    const next = String(data.next_cursor || '')
    const more = !!(list && data.has_more && next && next !== cursor && items.length)
    if (more) pages.set(list + ':' + (page + 1), next)
    return { items, missing: raw.length - items.length, more }
  },
  async like(client, id, value) {
    if (!/^\d{1,24}$/.test(id)) throw Error('invalid')
    await request(client, '/luna/me/collection/track' + (value ? '' : '/delete') + '?' + app, {
      track_ids: [id]
    })
  }
}
