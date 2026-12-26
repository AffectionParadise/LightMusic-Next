import { asRows, get, tiles, tracks, type Results } from '../../catalogue/catalogue'
import { miguCover } from '../../catalogue/miguInfo'
import { clean, obj } from '../../media/remote'
import { miguTrack } from './songs'

export async function recommendation(code: string, page: number, signal: AbortSignal): Promise<Results> {
  if (page > 1) return { items: [], songs: [], more: false }
  if (code !== 'mgHome' && code !== 'mgAuditions') throw Error('schema unknown feed')
  const path =
    code === 'mgHome'
      ? 'index-show/recommend-playlist/v3.0'
      : 'vip-exclusive/auditions-list/v1.0?pageSize=30'
  const reply = await get('https://app.c.nf.migu.cn/bmw/' + path, signal)
  if (reply.code === '290001') throw Error('restricted')
  if (reply.code !== '000000') throw Error('schema')
  if (code === 'mgHome') {
    const rows = asRows(obj(reply.data).playLists).filter(
      (t) => Number(t.resType) === 2021 && /^[1-9]\d{0,23}$/.test(String(t.resId))
    )
    return {
      ...tiles('MG', 'playlist', rows, (t) => [
        t.resId,
        t.txt,
        '',
        miguCover(t.img),
        { description: clean(t.txt2).slice(0, 400) || undefined }
      ]),
      more: false
    }
  }
  const result = tracks(reply.data, (t) => {
    if (Number(t.resType) !== 2 || !/^[a-zA-Z0-9]{1,32}$/.test(String(t.copyrightId ?? ''))) return []
    const songs = miguTrack({ ...t, contentId: t.resId })
    // The audition catalogue itself never authorizes a download.
    for (const song of songs) song.noDownload = true
    return songs
  })
  return { ...result, more: false }
}
