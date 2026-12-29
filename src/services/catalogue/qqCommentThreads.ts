import { clean, field, obj, rowsOf } from '../media/remote'
import { readUser } from '../integrations/accountReads'
import type { AccountClient } from '../integrations/sourceAccount'
import { musicRpc, rememberComment } from '../integrations/qqAccount'
import { get, qqRequest, type Row } from './catalogue'
import { qqDetail } from './qqTracks'
import { entry, note, numberId, totalCount, type CommentList } from './commentEntries'

// 从 RPC 回退开始的 QQ 会话使用独立游标，禁止混入 H5 分页和计数。
export async function qqCommentPage(
  id: string,
  page: number,
  hot: boolean,
  signal: AbortSignal,
  cursor?: string,
  client?: AccountClient
) {
  numberId(id)
  const request = client
    ? (module: string, method: string, param: Row) => musicRpc(client, module, method, param, signal)
    : qqRequest
  const data = await request(
    'music.globalComment.CommentRead',
    hot ? 'GetHotCommentList' : 'GetNewCommentList',
    {
      BizType: 1,
      BizId: id,
      PageSize: 15,
      PageNum: page - 1,
      LastCommentSeqNo: cursor?.slice(3) || '',
      PicEnable: 1,
      ...(hot ? { HotType: 1, WithAirborne: 0 } : { HashTagID: '', SelfSeeEnable: 1, AudioEnable: 1 })
    },
    signal
  )
  if (Number(data.SubCode) || Number(data.NoCopyRight) || Number(data.IsBlacked)) throw Error('restricted')
  const list = obj(data.CommentList)
  if (!Array.isArray(list.Comments)) throw Error('schema')
  const seen = new Set<string>()
  const rows = rowsOf(list.Comments).slice(0, 30)
  const threads = rows.flatMap((row) => {
    const key = clean(row.CmId)
    if (!key || seen.has(key) || Number(row.IsBlocked)) return []
    seen.add(key)
    if (client) rememberComment(client, key, { id, page, hot, cursor })
    return (
      entry(
        [row.Nick, row.Content, row.PraiseNum],
        {
          commentId: key,
          avatar: row.Avatar,
          encrypt_uin: row.EncryptUin,
          time: row.PubTime,
          mine: !!client && Number(row.IsSelf) === 1,
          liked:
            client && [0, 1, false, true].includes(row.IsPraised as number) ? !!row.IsPraised : undefined
        },
        'QQ'
      ) || []
    )
  })
  const seq = clean(rows.at(-1)?.SeqNo)
  const more =
    Number(list.HasMore) === 1 &&
    threads.length > 0 &&
    page < 500 &&
    (!Number(data.MaxShowPageNum) || page < Number(data.MaxShowPageNum)) &&
    /^\d{0,21}$/.test(seq) &&
    (!seq || seq !== cursor?.slice(3))
  return {
    items: [],
    songs: [],
    threads,
    notes: threads.map(note),
    more,
    cursor: more ? String(page + 1).padStart(3, '0') + seq : undefined,
    total: totalCount(list.Total)
  }
}

export async function qqCommentThreads(
  {
    id,
    kind,
    hot,
    page,
    size,
    signal,
    cursor,
    client
  }: {
    id: string
    kind: string
    hot: boolean
    page: number
    size: number
    signal: AbortSignal
    cursor?: string
    client?: AccountClient
  },
  result: CommentList
) {
  const query = (url: string) => get(url, signal)
  const type =
    kind === 'song' ? 1 : kind === 'album' ? 2 : kind === 'playlist' ? 3 : kind === 'video' ? 5 : 4
  const key =
    kind === 'album' && !/^\d+$/.test(id)
      ? numberId(
          field(
            await query(
              'https://c.y.qq.com/v8/fcg-bin/musicmall.fcg?_=1689937314930&cv=4747474&ct=24&format=json&inCharset=utf-8&outCharset=utf-8&notice=0&platform=yqq.json&needNewCode=1&uin=' +
                readUser('QQ') +
                '&g_tk_new_20200303=5381&g_tk=5381&cmd=get_album_buy_page&albummid=' +
                id +
                '&albumid=0'
            ),
            'data',
            'album_id'
          )
        )
      : kind === 'song' && !/^\d+$/.test(id)
        ? numberId((await qqDetail(id, signal)).track.id)
        : id
  if (cursor || (client && kind === 'song')) return qqCommentPage(key, page, hot, signal, cursor, client)
  let r: Row
  try {
    r = await query(
      'https://c.y.qq.com/base/fcgi-bin/fcg_global_comment_h5.fcg?format=json&biztype=' +
        type +
        '&topid=' +
        key +
        '&loginUin=' +
        readUser('QQ') +
        '&cmd=' +
        (hot ? (type === 1 || type === 5 ? 6 : 9) : 8) +
        '&pagenum=' +
        (page - 1) +
        '&pagesize=' +
        size
    )
  } catch (error) {
    signal.throwIfAborted()
    if (page === 1 && kind === 'song' && error instanceof Error && /^HTTP 5\d\d$/.test(error.message))
      return qqCommentPage(key, page, hot, signal)
    throw error
  }
  if (Number(r.code) || Number(r.subcode)) throw Error('restricted')
  const data = obj(r.comment)
  // QQ 可能连续返回满页且 commenttotal=0，此时单独依据分页标志判断。
  const hasMore = totalCount(r.morecomment)
  // QQ 歌单和专辑的某个排序没有评论时可返回 null。只接受明确为空的第一页。
  const empty =
    (kind === 'playlist' || kind === 'album') &&
    page === 1 &&
    data.commentlist === null &&
    totalCount(r.code) === 0 &&
    totalCount(r.subcode) === 0 &&
    hasMore === 0 &&
    totalCount(data.commenttotal) === 0
  return result(
    empty ? [] : data.commentlist,
    (t) => [
      t.nick,
      (rowsOf(t.middlecommentcontent).length
        ? rowsOf(t.middlecommentcontent)[0].subcommentcontent
        : t.rootcommentcontent) || '该评论已被删除',
      t.praisenum,
      rowsOf(t.middlecommentcontent).length
        ? [
            {
              nick: clean(t.rootcommentnick).replace(/^@/, ''),
              content: t.rootcommentcontent || '该评论已被删除',
              userId: t.encrypt_rootcommentuin || rowsOf(t.middlecommentcontent)[0]?.encrypt_replyeduin
            }
          ]
        : []
    ],
    hasMore === 0 || hasMore === 1 ? hasMore === 1 : undefined,
    data.commenttotal
  )
}
