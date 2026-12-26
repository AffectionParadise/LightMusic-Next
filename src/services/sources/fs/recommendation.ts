import { asRows, metadata, seconds, tiles, tracks, type Results, type Row } from '../../catalogue/catalogue'
import { feedRows, localPage, pageRows } from '../../catalogue/tagResults'
import { body, clean, json, obj, remoteTrack } from '../../media/remote'
import { playCount } from '../../../shared/playCount'

const numeric = (id: unknown) =>
  (typeof id === 'string' || Number.isSafeInteger(id)) && /^[1-9]\d{0,19}$/.test(String(id))
const kinds = new Map([
  ['1', 'yc'],
  ['2', 'fc'],
  ['3', 'bz'],
  ['yc', 'yc'],
  ['fc', 'fc'],
  ['bz', 'bz']
])
const tables: Record<string, [string, string?]> = {
  fsPremieres: ['new_first_publish_songs'],
  fsLists: ['hot_song_list'],
  fsOriginal: ['song_ranking_list', 'yc'],
  fsCover: ['song_ranking_list', 'fc'],
  fsFans: ['song_ranking_list', 'support'],
  fsBacking: ['bz_songs', 'hot'],
  fsDownloads: ['bz_songs', 'dowload'], // Spelling on the site
  fsVideos: ['video_list', 'mv']
}

// Read only a complete JSON literal on the expected assignment line. Never run site scripts.
async function read(code: string, signal: AbortSignal) {
  const style = /^fs(Yc|Fc)_(composite|ancientStyle|pop|nation|rock|animeGame|ballad)$/.exec(code)
  if (!style && !Object.hasOwn(tables, code)) throw Error('schema unknown feed')
  const [key, group] = style ? ['web_rec_data', style[2]] : tables[code]
  const html = await body('https://5sing.kugou.com/index.html', signal)
  const line = html
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith(key + ' = '))
  if (!line || line.length > 1500000) throw Error('schema')
  const data = json(line.slice(key.length + 3).replace(/;$/, ''))
  const set = group ? obj(data)[group] : data
  const channel = style?.[1].toLowerCase()
  const list = asRows(channel ? obj(set)[channel] : set)
  const rows: Row[] = []
  const seen = new Set<string>()
  const video = code === 'fsVideos'
  const playlist = code === 'fsLists'
  for (const t of list) {
    const author = t.singerId ?? t.userId
    const kind = channel ?? kinds.get(String(t.songKind))
    if (channel && t.songKind != null && channel !== kinds.get(String(t.songKind))) continue
    if ((group === 'yc' && kind !== 'yc') || (group === 'fc' && kind !== 'fc')) continue
    const id = playlist
      ? numeric(t.userId) &&
        /^[a-zA-Z0-9]{1,64}$/.test(String(t.songlistId ?? '')) &&
        t.userId + '_' + t.songlistId
      : video
        ? numeric(t.mvId) && String(t.mvId)
        : kind && numeric(t.songId) && kind + '_' + t.songId
    const name = clean(playlist ? t.title : video ? t.mvTitle : t.songName)
    if (!id || !name || seen.has(id)) continue
    seen.add(id)
    rows.push({
      id,
      name,
      artist: clean(t.singerName ?? t.userNickname),
      author:
        numeric(author) && (!t.singerName || t.singerId || t.singerName === t.userNickname)
          ? author
          : undefined,
      cover: playlist ? t.pic : video ? t.mvImg : t.songImg,
      duration: seconds(t.mvDuration ?? t.songDuration),
      playCount: playCount(t.songPlay ?? t.play ?? t.click)
    })
  }
  return rows
}

export async function recommendation(code: string, page: number, signal: AbortSignal): Promise<Results> {
  const all = await feedRows(code, page, signal, () => read(code, signal))
  const rows = pageRows(all, page)
  const video = code === 'fsVideos'
  const result =
    code === 'fsLists'
      ? tiles('FS', 'playlist', rows, (t) => [
          t.id,
          t.name,
          t.artist,
          t.cover,
          { creatorId: clean(t.author) }
        ])
      : tracks(rows, (t) =>
          metadata(
            remoteTrack('FS', t.id, t.name, t.artist, video ? 'MV' : '', t.duration, video),
            t.cover,
            {
              playCount: t.playCount,
              credits: t.author && t.artist ? [{ id: String(t.author), name: t.artist }] : undefined
            }
          )
        )
  return localPage(result, all.length, page)
}
