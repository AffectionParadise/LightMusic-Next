import { kgCommentTarget } from '../../shared/comments'
import { clean, obj, rowsOf } from '../media/remote'
import type { AccountClient } from '../integrations/sourceAccount'
import { kgCommentPage } from '../integrations/kgComments'
import { kugouSession } from '../integrations/kgSession'
import { kgCatalogue } from './kgCatalogue'
import { commentPlaylistId, playlistCommentCode, verifyPlaylistComments } from './kgCollections'
import type { Results, Row } from './catalogue'
import { entry, numberId, totalCount, type CommentList } from './commentEntries'

const pool = 'fc4be23b4e972707f36b8a828a93ba8a'

function kgCommentMetadata(data: Row, out: Results) {
  const topics = rowsOf(data.hot_word_list)
    .map((row) => clean(row.content ?? row.word ?? row.name).slice(0, 50))
    .filter(Boolean)
    .slice(0, 20)
  const classifications = rowsOf(data.classify_list)
    .map((row) => clean(row.label ?? row.name ?? row.content).slice(0, 50))
    .filter(Boolean)
    .slice(0, 10)
  if (topics.length) out.topics = topics
  if (classifications.length) out.classifications = classifications
}

export async function kgCommentFloor(
  childrenid: string,
  tid: string,
  mixsongid: string,
  page: number,
  signal: AbortSignal
): Promise<Results> {
  const data = await kgCatalogue(
    '/mcomment/v1/hot_replylist',
    signal,
    {
      childrenid,
      tid,
      mixsongid,
      code: pool,
      p: String(page),
      pagesize: '20',
      need_show_image: '1',
      show_classify: '1',
      show_hotword_list: '1'
    },
    {}
  )
  if (String(data.tid) !== tid || String(data.childrenid) !== childrenid || !Array.isArray(data.list))
    throw Error('schema id')
  const threads = rowsOf(data.list)
    .slice(0, 20)
    .flatMap((t) => {
      if (
        String(t.tid) !== tid ||
        (t.special_child_id != null && String(t.special_child_id) !== childrenid)
      )
        return []
      const row = entry([t.user_name, t.content, obj(t.like).likenum, t.replys], t)
      return row ? [row] : []
    })
  return {
    threads,
    items: [],
    songs: [],
    more: page < 500 && threads.length > 0 && data.list.length === 20
  }
}

export async function kgCommentThreads(
  {
    term,
    id,
    kind,
    hot,
    hash,
    page,
    size,
    offset,
    signal,
    client
  }: {
    term: string
    id: string
    kind: string
    hot: boolean
    hash?: string
    page: number
    size: number
    offset: number
    signal: AbortSignal
    client?: AccountClient
  },
  result: CommentList
): Promise<Results> {
  let r: Row
  const paging = { p: String(page), pagesize: String(size) }
  if (client && kgCommentTarget(term) && (kind === 'song' || kind === 'album' || kind === 'playlist')) {
    r = await kgCommentPage(client, kind, id, page, signal)
  } else if (kind === 'song') {
    const ext = hash || id
    if (!/^[a-f0-9]{32}$/i.test(ext)) throw Error('id')
    r = await kgCatalogue(hot ? '/r/v1/rank/topliked' : '/r/v1/rank/newest', signal, {
      ...paging,
      clienttoken: '0',
      code: pool,
      kugouid: '0',
      extdata: ext,
      mixsongid: hash ? numberId(id) : '0',
      ver: '10'
    })
  } else {
    const childrenid = kind === 'playlist' ? await commentPlaylistId(id, signal) : numberId(id)
    r = await kgCatalogue('/m.comment.service/v1/cmtlist', signal, {
      ...paging,
      childrenid,
      need_show_image: '1',
      show_classify: '1',
      show_hotword_list: '1',
      ...(kind === 'playlist'
        ? { code: playlistCommentCode, content_type: '0', tag: '5' }
        : { code: '94f1792ced1df89aa68a7939eaf2efca' })
    })
    if (kind === 'playlist') verifyPlaylistComments(r, childrenid)
  }
  const weighted = hot && kind !== 'song'
  const list = weighted ? rowsOf(r.weightList) : r.list
  const out = result(
    weighted ? rowsOf(list).slice(offset, offset + size) : (list ?? []),
    (t) => [t.user_name, t.content, obj(t.like).likenum, t.replys],
    undefined,
    weighted ? rowsOf(list).length : r.count
  )
  // MakcRe/KuGouMusicApi 的专辑、歌单和歌曲评论列表均返回这些字段，旧实现仅从已登录的歌曲详情回退中读取。
  kgCommentMetadata(r, out)
  if (client && kgCommentTarget(term)) {
    const session = kugouSession(client)
    const map = new Map(rowsOf(list).map((t) => [String(t.id), t]))
    for (const thread of out.threads ?? []) {
      const row = map.get(thread.id ?? '')
      if (!row) continue
      thread.mine = String(row.user_id) === session.userid
      const liked = obj(row.like).haslike
      if (typeof liked === 'boolean') thread.likedByMe = liked
    }
  }
  if (kind === 'song' && hash && /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))) {
    const byId = new Map(
      rowsOf(list)
        .slice(0, 100)
        .map((t) => [String(t.id), t])
    )
    for (const thread of out.threads || []) {
      const row = byId.get(thread.id || '')
      const count = totalCount(row?.reply_num)
      if (
        count &&
        count > thread.replies.length &&
        /^[1-9]\d{0,19}$/.test(String(row?.special_child_id)) &&
        /^[1-9]\d{0,19}$/.test(thread.id || '')
      )
        thread.floor = { term: ['floor', row!.special_child_id, thread.id, id].join('.'), count }
    }
    if (hot && page === 1) {
      const detail = await kgCatalogue(
        '/commentmain/v1/cmtlist',
        AbortSignal.any([signal, AbortSignal.timeout(2000)]),
        {
          code: pool,
          mixsongid: id,
          tag: '5',
          p: '1',
          pagesize: '5',
          ver: '10',
          reply_version: '3',
          extdata: hash,
          show_classify: '1',
          is_show_hot_word: '1'
        }
      ).catch(() => undefined)
      signal.throwIfAborted()
      // 补充详情可能为空，只覆盖实际返回的分类或热词。
      if (detail) kgCommentMetadata(detail, out)
    }
  }
  return out
}
