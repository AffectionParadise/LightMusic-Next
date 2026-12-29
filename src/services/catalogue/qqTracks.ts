import { sameRecording } from '../../core/match'
import { readKey } from '../integrations/accountReads'
import type { Local } from '../../shared/model'
import { obj, rowsOf } from '../media/remote'
import { qqRequest, qqSong, type Row } from './catalogue'

export function qqNumber(value: unknown) {
  const n = Number(value)
  return (typeof value === 'string' || typeof value === 'number') &&
    /^[1-9]\d*$/.test(String(value)) &&
    Number.isSafeInteger(n)
    ? n
    : undefined
}

export function verifyDiss(data: Row, id: string) {
  if (
    (data.code != null && Number(data.code) !== 0) ||
    (data.subcode != null && Number(data.subcode) !== 0) ||
    Number(data.sac_forbid) > 0
  )
    throw Error('restricted')
  const info = obj(data.dirinfo)
  if (info.id != null && String(info.id) !== id) throw Error('schema id')
  return info
}

export function qqKey(id: string) {
  if (/^\d+$/.test(id)) {
    const n = qqNumber(id)
    if (!n) throw Error('id')
    return { song_id: n }
  }
  if (!/^[\w-]{1,64}$/.test(id)) throw Error('id')
  return { song_mid: id }
}

export class RecordingMismatch extends Error {
  constructor() {
    super('schema id')
  }
}

export function verifyTrack(track: Row, id: string, known?: unknown) {
  const expected = qqKey(id)
  if (
    (expected.song_mid && track.mid != null && track.mid !== expected.song_mid) ||
    (expected.song_id && track.id != null && qqNumber(track.id) !== expected.song_id) ||
    (qqNumber(known) && track.id != null && qqNumber(track.id) !== qqNumber(known))
  )
    throw new RecordingMismatch()
  if (expected.song_id && track.id == null && track.mid !== id) throw new RecordingMismatch()
  return track
}

// 仅共享取消时机相同的进行中查询。
const pending = new WeakMap<AbortSignal, Map<string, Promise<Row>>>()
export async function qqDetail(id: string, signal: AbortSignal, known?: unknown) {
  signal.throwIfAborted()
  const param = qqKey(id)
  let requests = pending.get(signal)
  if (!requests) pending.set(signal, (requests = new Map()))
  const slot = readKey('QQ', id)
  let task = requests.get(slot)
  if (!task) {
    task = qqRequest('music.pf_song_detail_svr', 'get_song_detail_yqq', param, signal).finally(() =>
      requests.delete(slot)
    )
    requests.set(slot, task)
  }
  const data = await task
  signal.throwIfAborted()
  const track = verifyTrack(obj(data.track_info), id, known)
  return { data, track }
}

// 旧的按 ID 导入记录可能只有标题。仅补全换源证据，原条目和本次取流的拒绝状态保持不变。
export async function qqReference(t: Local, signal: AbortSignal): Promise<Local> {
  const remote = t.remote
  if (
    t.source !== 'QQ' ||
    t.path ||
    t.video ||
    !remote ||
    remote.suggestion ||
    !t.title?.trim() ||
    (t.artist?.trim() && t.duration > 0)
  )
    return t
  const id = String(remote.id || remote.songId || '')
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2000)])
  try {
    const { track } = await qqDetail(id, budget, remote.songId)
    budget.throwIfAborted()
    if (
      (qqNumber(id) ? String(track.id) !== id : track.mid !== id) ||
      (remote.mediaMid && remote.mediaMid !== obj(track.file).media_mid) ||
      (remote.releaseId &&
        ![obj(track.album).mid, obj(track.album).id].some(
          (key) => key != null && String(key) === String(remote.releaseId)
        ))
    )
      return t
    const song = qqSong(track)[0]
    if (!song?.artist || !song.album || !(song.duration > 0)) return t
    const reference = {
      ...t,
      artist: t.artist?.trim() || song.artist,
      duration: t.duration || song.duration,
      album: t.album || song.album
    }
    return sameRecording(reference, song) ? reference : t
  } catch {
    signal.throwIfAborted()
    return t
  }
}

export async function qqBatch(
  keys: string[],
  numeric: boolean,
  signal: AbortSignal,
  types = new Map<string, number>()
) {
  signal.throwIfAborted()
  const wanted = [
    ...new Set(keys.filter((k) => (numeric ? qqNumber(k) : /^[a-z0-9_-]{1,64}$/i.test(k))))
  ].slice(0, 30)
  const found = new Map<string, Row>()
  if (!wanted.length) return found
  const data = await qqRequest(
    'music.trackInfo.UniformRuleCtrl',
    'CgiGetTrackInfo',
    {
      ctx: 0,
      client: 1,
      types: wanted.map((k) => types.get(k) ?? 0),
      modify_stamp: wanted.map(() => 0),
      ...(numeric ? { ids: wanted.map(Number) } : { mids: wanted })
    },
    signal
  )
  signal.throwIfAborted()
  for (const t of rowsOf(data.tracks).slice(0, 60)) {
    if (!qqNumber(t.id) || typeof t.mid !== 'string' || !/^[\w-]{1,64}$/.test(t.mid)) continue
    const k = String(numeric ? t.id : t.mid)
    if (wanted.includes(k) && !found.has(k)) found.set(k, t)
  }
  return found
}

// 缺行属于正常情况，禁止按位置将部分响应与用户队列配对。
export async function enrich(songs: Local[], signal: AbortSignal) {
  signal.throwIfAborted()
  const budget = AbortSignal.any([signal, AbortSignal.timeout(2500)])
  const missing = songs.filter(
    (t) =>
      t.source === 'QQ' &&
      !t.video &&
      t.remote &&
      (qqNumber(t.remote.id) ||
        (!t.remote.mediaMid && t.remote.songId) ||
        !t.artist ||
        !t.title ||
        !t.duration ||
        !t.remote.releaseId ||
        !t.remote.albumThumbUrl ||
        !t.album ||
        !t.remote.id)
  )
  const key = (t: Local) => String(t.remote?.id || t.remote?.songId || '')
  await Promise.all(
    [true, false].map(async (numeric) => {
      const group = missing.filter((t) => /^\d+$/.test(key(t)) === numeric)
      if (!group.length) return
      const types = new Map(group.map((t) => [key(t), qqNumber(t.remote?.songType) ?? 0]))
      const matches = await qqBatch(group.map(key), numeric, budget, types).catch(() => undefined)
      if (!matches || budget.aborted) return
      for (const song of group) {
        const r = song.remote!
        const row = matches.get(key(song))
        if (
          !row ||
          (qqNumber(r.songId) && Number(r.songId) !== qqNumber(row.id)) ||
          (r.mediaMid && obj(row.file).media_mid && r.mediaMid !== obj(row.file).media_mid)
        )
          continue
        const fresh = qqSong(row)[0]
        if (!fresh?.remote) continue
        if (numeric) r.id = fresh.remote.id
        for (const k of [
          'name',
          'artist',
          'duration',
          'songId',
          'mediaMid',
          'qualityType',
          'mvId',
          'credits'
        ])
          if ((!r[k] || (Array.isArray(r[k]) && !r[k].length)) && fresh.remote[k]) r[k] = fresh.remote[k]
        song.title ||= fresh.title
        song.artist ||= fresh.artist
        song.duration ||= fresh.duration
        if (
          !r.releaseId ||
          r.releaseId === fresh.remote.releaseId ||
          String(r.releaseId) === String(obj(row.album).id)
        ) {
          song.album ||= fresh.album
          r.albumName ||= song.album
          if (fresh.remote.releaseId) r.releaseId = fresh.remote.releaseId
          r.albumThumbUrl ||= fresh.remote.albumThumbUrl
        }
      }
    })
  )
  signal.throwIfAborted()
}
