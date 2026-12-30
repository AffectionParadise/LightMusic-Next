import { setTimeout as delay } from 'node:timers/promises'
import { load } from 'cheerio'
import { offFlag } from '../../../shared/access'
import { displayText } from '../../../shared/displayText'
import { userLink, validUserId } from '../../../shared/user'
import { asRows, get, picture, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { readKey } from '../../integrations/accountReads'
import { body, json, obj } from '../../media/remote'
import { userProfile } from '../../catalogue/userProfile'
import { videoRows } from './search'

function checkedData(reply: Row) {
  const data = obj(reply.data)
  if ([reply.anti, data.anti].some((flag) => flag && !offFlag(flag))) throw Error('restricted')
  if (Number(reply.errno) === 101007) return
  if (Number(reply.errno) === 101001) throw Error('catalogue missing')
  if (Number(reply.errno)) throw Error('schema ' + reply.errno)
  return data
}

async function authorPage(id: string, signal: AbortSignal) {
  const raw = await body(userLink('HK', id)!, signal)
  signal.throwIfAborted()
  // 只读作者页预载的 JSON，不能执行脚本或误取推荐卡片中的同名字段。
  let text = raw.trim()
  if (!text.startsWith('{')) {
    const script = load(raw)('script#_page_data')
    if (script.length !== 1) throw Error('restricted')
    const payload = script.text().match(/^\s*window\.__PRELOADED_STATE__\s*=\s*(\{[\s\S]*\})\s*(?:;|$)/)
    if (!payload) throw Error('schema')
    text = payload[1]
  }
  const state = obj(json(text))
  if (!checkedData(state)) throw Error('network')
  const author = obj(state.author_info)
  const video = obj(state.video)
  if (video.anti && !offFlag(video.anti)) throw Error('restricted')
  if (Array.isArray(state.author_info) && !state.author_info.length) throw Error('catalogue missing')
  if (author.id !== id && !(Number.isSafeInteger(author.id) && String(author.id) === id))
    throw Error('schema id')
  if (!displayText(author.name)) throw Error('schema')
  return { author, video }
}

type Home = Awaited<ReturnType<typeof authorPage>>
type Pending = { task: Promise<Home>; abort: AbortController; readers: number }
const pending = new Map<string, Pending>()
// 摘要和作品独立取消。仅在同次打开的短时间内复用已验证的主页，不留存整页或会话字段。
const recent = new Map<string, { home: Home; until: number; forList: boolean }>()
export async function hkAuthor(id: string, signal: AbortSignal, forList = false): Promise<Home> {
  signal.throwIfAborted()
  if (!validUserId('HK', id)) throw Error('id')
  const key = readKey('HK', id)
  let entry = pending.get(key)
  if (!entry) {
    const cached = recent.get(key)
    // 按编号打开先出作品再挂载页头，从搜索卡片进入则可能顺序相反。同一入口刷新必须重读。
    if (cached && cached.forList !== forList && cached.until > Date.now()) {
      recent.delete(key)
      return cached.home
    }
    recent.delete(key)
    const abort = new AbortController()
    const task = authorPage(id, abort.signal).then((home) => {
      abort.signal.throwIfAborted()
      if (recent.size >= 16) recent.delete(recent.keys().next().value!)
      recent.set(key, { home, forList, until: Date.now() + 3000 })
      return home
    })
    entry = { task, abort, readers: 0 }
    pending.set(key, entry)
  }
  const current = entry
  current.readers++
  return new Promise<Home>((resolve, reject) => {
    const stop = () => reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    current.task.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  }).finally(() => {
    if (!--current.readers && pending.get(key) === current) {
      pending.delete(key)
      current.abort.abort()
    }
  })
}

export async function hkProfile(id: string, signal: AbortSignal) {
  const { author: t } = await hkAuthor(id, signal)
  return userProfile('HK', id, {
    id,
    name: t.name,
    image: t.avatar,
    text: t.wishes,
    fans: t.fansCnt,
    works: t.videoCnt
  })
}

async function directory(id: string, cursor: string, signal: AbortSignal) {
  const url = 'https://haokan.baidu.com/web/author/listall?app_id=' + id + '&rn=20&ctime=' + cursor
  const reply = await get(url, signal)
  signal.throwIfAborted()
  const data = checkedData(reply)
  if (data) return { data, name: '' }
  // 主页的 video 是官方首屏，带下一页游标。续页不能拼回首屏，只补查一次原游标。
  if (!cursor) {
    const { video, author } = await hkAuthor(id, signal, true)
    return { data: video, name: displayText(author.name) }
  }
  await delay(350, undefined, { signal })
  const retried = checkedData(await get(url, signal))
  if (!retried) throw Error('network')
  return { data: retried, name: '' }
}

function poster(value: unknown) {
  // 只去掉公开缩略图的尺寸后缀，原图地址仍需通过共享白名单，保留对签名地址的拦截。
  if (typeof value === 'string' && /^(?:https?:)?\/\/f7\.baidu\.com\/it\//.test(value))
    return picture(value.replace(/@s_0,w_\d{1,4},h_\d{1,4},q_\d{1,3},f_auto$/, ''))
  return picture(value)
}

type Cursor = { next: string; name: string; until: number }
const cursors = new Map<string, Cursor>()
export async function hkVideos(id: string, page: number, signal: AbortSignal): Promise<Results> {
  signal.throwIfAborted()
  if (!validUserId('HK', id)) throw Error('id')
  const key = (n: number) => readKey('HK', id + '/' + n)
  const previous = cursors.get(key(page))
  if (page > 1 && (!previous || previous.until < Date.now())) throw Error('cursor')
  const cursor = previous?.next || ''
  const { data, name } = await directory(id, cursor, signal)
  const rows = asRows(data.results)
    .slice(0, 1000)
    .map((row) => obj(row.content || row))
  let owner = previous?.name || name
  // 正常目录常省略作者署名。复用摘要或短时补查，补查失败不丢弃已取得的作品。
  if (page === 1 && !owner && rows.some((t) => !t.author && !t.authorName && !t.source_name)) {
    const budget = AbortSignal.any([signal, AbortSignal.timeout(1800)])
    const home = await hkAuthor(id, budget, true).catch(() => undefined)
    owner = displayText(home?.author.name)
  }
  const seen = new Set<string>()
  const result = tracks(rows, (t) => {
    if (typeof t.vid !== 'string' && !Number.isSafeInteger(t.vid)) return []
    const vid = String(t.vid)
    if (!/^[1-9]\d{0,22}$/.test(vid) || seen.has(vid)) return []
    const ids = [t.app_id, t.appid, t.third_id, t.mthid]
    if (ids.some((value) => value != null && String(value) !== id)) return []
    const songs = videoRows(vid, {
      ...t,
      author: t.author || t.authorName || owner,
      poster: poster(t.poster) || poster(t.cover_src_pc) || poster(t.cover_src)
    })
    for (const song of songs) {
      seen.add(vid)
      if (song.remote && song.artist) song.remote.credits = [{ id, name: song.artist }]
    }
    return songs
  })
  signal.throwIfAborted()
  if (rows.length && !result.songs.length) throw Error('schema')
  if (previous && cursors.get(key(page)) !== previous) throw Error('cursor')
  const next = String(data.ctime ?? '')
  const more =
    result.songs.length > 0 && /^[1-9]\d{0,21}$/.test(next) && next !== cursor && !offFlag(data.has_more)
  if (more) {
    if (cursors.size >= 256) cursors.delete(cursors.keys().next().value!)
    cursors.set(key(page + 1), { next, name: owner, until: Date.now() + 600000 })
  } else cursors.delete(key(page + 1))
  return { ...result, more }
}
