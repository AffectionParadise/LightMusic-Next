import type { AccountClient, ProviderAccount } from './sourceAccount'
import { kugouSession } from './kgSession'
import { kgParamKey, signKg } from '../catalogue/kgCatalogue'
import { commentPlaylistId, globalPool, playlistCommentCode, verifyPlaylistComments } from '../catalogue/kgCollections'
import { json, obj, responseBytes, rowsOf } from '../media/remote'

const codes = {
  song: 'fc4be23b4e972707f36b8a828a93ba8a',
  album: '94f1792ced1df89aa68a7939eaf2efca',
  playlist: playlistCommentCode
}
type Kind = keyof typeof codes
type Viewed = { page: number; pool: string }
const viewed = new WeakMap<AbortSignal, Map<string, Viewed>>()
const origin = 'https://gateway.kugou.com'
const reference = (kind: Kind, id: string, cid: string) => [kind, id, cid].join(':')
const valid = (id: string) => /^[1-9]\d{0,19}$/.test(id)
const validPool = (kind: Kind, id: string) => valid(id) || (kind === 'playlist' && globalPool(id))
export async function kgCommentPage(
  client: AccountClient,
  kind: Kind,
  id: string,
  page: number,
  signal: AbortSignal
) {
  const session = kugouSession(client)
  const resolved = kind === 'playlist' ? await commentPlaylistId(id, signal) : id
  if (!validPool(kind, resolved)) throw Error('invalid')
  const code = codes[kind]
  const { mid, token, userid, dfid = '-' } = session
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params = new URLSearchParams({
    appid: '1005',
    clientver: '20489',
    mid,
    token,
    userid,
    clienttime,
    dfid,
    uuid: '-',
    ver: '6',
    p: String(page),
    pagesize: '30',
    code,
    need_show_image: '1',
    show_classify: '1',
    show_hotword_list: '1',
    ...(kind === 'song'
      ? { mixsongid: resolved, extdata: '0' }
      : { childrenid: resolved, ...(kind === 'playlist' ? { content_type: '0', tag: '5' } : {}) })
  })
  signKg(params, false)
  const path = kind === 'song' ? '/mcomment/v1/cmtlist' : '/m.comment.service/v1/cmtlist'
  const response = await client.fetch(origin + path + '?' + params, {
    method: 'POST',
    signal: AbortSignal.any([signal, client.signal]),
    headers: { mid, clienttime, dfid }
  })
  const r = obj(json((await responseBytes(response)).toString('utf8')))
  signal.throwIfAborted()
  client.signal.throwIfAborted()
  if (kind === 'playlist') verifyPlaylistComments(r, resolved)
  // A successful empty page can omit list altogether. Missing counts and
  // provider failures must still leave the menu badge blank.
  const empty = r.list == null && (r.count === 0 || r.count === '0')
  const failed = [r.err_code, r.error_code, r.errcode].some(code => code != null && code !== 0 && code !== '0')
  if (r.status !== 1 || failed || (!empty && !Array.isArray(r.list)))
    throw Error('unavailable')
  const rows = rowsOf(r.list ?? [])
  const childrenid = String(r.childrenid || rows[0]?.special_child_id || (kind === 'song' ? '' : resolved))
  if (kind !== 'song' && childrenid !== resolved) throw Error('changed')
  const seen = viewed.get(client.signal) ?? new Map<string, Viewed>()
  viewed.set(client.signal, seen)
  for (const row of rows) {
    if (
      !valid(String(row.id)) ||
      !validPool(kind, childrenid) ||
      String(row.special_child_id) !== childrenid ||
      row.code !== code
    )
      continue
    seen.set(reference(kind, id, String(row.id)), { page, pool: childrenid })
    if (seen.size > 500) seen.delete(seen.keys().next().value!)
  }
  return { list: rows, count: r.count, childrenid, code }
}

// MakcRe/KuGouMusicApi module/_comment.js. Re-resolve the pool and parent
// from the authenticated page. The renderer cannot supply an author or pool.
export const comment: NonNullable<ProviderAccount['comment']> = async (client, user, q) => {
  const { mid, userid, token, dfid = '-' } = kugouSession(client)
  const { song, kind = 'song', action, comment: cid } = q
  if (userid !== user.id) throw Error('changed')
  if (kind !== 'song' && kind !== 'album' && kind !== 'playlist') throw Error('unsupported')
  if (action !== 'post' && action !== 'reply' && action !== 'delete') throw Error('unsupported')
  if (action !== 'delete' && !q.content?.trim()) throw Error('invalid')
  const previous = cid ? viewed.get(client.signal)?.get(reference(kind, song, cid)) : undefined
  const page = action === 'post' ? 1 : previous?.page
  if (!page) throw Error('changed')
  const { list, childrenid, code } = await kgCommentPage(client, kind, song, page, client.signal)
  const row = action === 'post' ? list[0] : list.find((t) => String(t.id) === cid)
  if (
    !validPool(kind, childrenid) ||
    (action !== 'post' && (previous?.pool !== childrenid || !row || row.code !== code || String(row.special_child_id) !== childrenid))
  )
    throw Error('changed')
  if (action === 'delete' && String(row?.user_id) !== user.id) throw Error('unsupported')
  const clienttime = String(Math.floor(Date.now() / 1000))
  const body =
    action === 'post'
      ? JSON.stringify({
          data: { content: q.content, ...(kind === 'song' ? { album_audio_id: song } : {}), images: [] }
        })
      : undefined
  const params = new URLSearchParams({
    code,
    childrenid,
    clienttime,
    mid,
    kugouid: userid,
    clienttoken: token,
    appid: '1005',
    clientver: '20489',
    dfid,
    uuid: '-',
    ver: '6',
    key: kgParamKey(20489, clienttime + mid + (body ?? ''))
  })
  const name = row?.special_child_name || row?.song_show_text
  if (action !== 'delete' && typeof name === 'string' && name.length <= 240)
    params.set('childrenname', name)
  const route =
    action === 'post'
      ? 'commentsv3/add'
      : action === 'delete'
        ? 'commentsv2/delcomment'
        : 'commentsv2/reply'
  params.set('r', route)
  if (action === 'reply') {
    params.set('tid', cid!)
    params.set('content', q.content!)
    params.set('pid', '0')
    params.set('is_t', '1')
  }
  if (action === 'delete') params.set('cid', cid!)
  const res = await client.fetch(origin + '/index.php?' + params, {
    method: action === 'delete' ? 'GET' : 'POST',
    signal: client.signal,
    headers: {
      'x-router': 'm.comment.service.kugou.com',
      ...(body ? { 'Content-Type': 'application/json; charset=UTF-8' } : {})
    },
    body
  })
  const result = obj(json((await responseBytes(res)).toString('utf8')))
  if (result.status !== 1 || Number(result.error_code ?? result.err_code)) throw Error('uncertain')
}
