import { obj, clean, rowsOf } from '../../media/remote'
import { asRows, kwSong, playlistPage, tiles, tracks, type Row } from '../../catalogue/catalogue'
import { supplement } from '../../catalogue/songFields'
import { sectionFields } from '../../catalogue/songSections'
import type { Local } from '../../../shared/model'
import { current, kwId, optional, pc, recording, web } from '../../catalogue/kuwo'
import { picture } from '../../../shared/picture'

export function albumCover(...values: unknown[]) {
  for (const value of values) {
    const url = picture(value)
    if (url && /^https:\/\/(?:[\w-]+\.)*kuwo\.cn\/star\/albumcover\//i.test(url)) return url
  }
}

export async function chartMenu(signal: AbortSignal) {
  const [base, groups, previews] = await Promise.allSettled([
    pc('https://qukudata.kuwo.cn/q.k?op=query&cont=tree&node=2&pn=0&rn=1000&fmt=json&level=2', signal).then(
      (d) => asRows(d.child)
    ),
    optional(signal, async (budget) =>
      asRows(await web('bang/bang/bangMenu', {}, budget)).flatMap((group) => rowsOf(group.list))
    ),
    optional(signal, async (budget) => asRows(await web('bang/index/bangList', {}, budget)))
  ])
  signal.throwIfAborted()
  const secondary = groups.status === 'fulfilled' ? groups.value : undefined
  if (base.status === 'rejected' && (!secondary?.length || /restricted|HTTP 4/.test(String(base.reason))))
    throw base.reason
  const rows = new Map<string, Row>()
  for (const row of [...(base.status === 'fulfilled' ? base.value : []), ...(secondary || [])]) {
    const id = kwId(row.sourceid)
    if (!id || !clean(row.name)) continue
    const prior = rows.get(id)
    if (!prior) rows.set(id, { ...row })
    else {
      prior.pic ||= row.pic
      prior.intro ||= row.intro
    }
  }
  for (const preview of previews.status === 'fulfilled' ? previews.value || [] : []) {
    const row = rows.get(kwId(preview.id))
    if (!row) continue
    row.pic ||= preview.pic
    // Homepage previews are short samples. Their counts do not describe a full chart.
    row.preview = rowsOf(preview.musicList)
      .filter(current)
      .map((t) => clean(t.name))
      .filter(Boolean)
      .slice(0, 3)
      .join('\n')
  }
  return tiles('KW', 'rank', [...rows.values()], (t) => [
    t.sourceid,
    t.name,
    t.info || t.intro,
    t.pic,
    { preview: clean(t.preview).split(/\r?\n/).filter(Boolean).slice(0, 3) }
  ])
}

// Keep duplicate playlist positions, but never guess which recording to patch.
export function repairRows(songs: Local[], original: Row[], candidates: Row[]) {
  const byId = new Map<string, Row>()
  const excluded = new Set<string>()
  const seen = new Set<string>()
  for (const row of original) {
    const id = kwId(row.id)
    if (
      !id ||
      seen.has(id) ||
      !current(row) ||
      (row.DC_TARGETID != null && kwId(row.DC_TARGETID) !== id) ||
      (row.musicrid != null && clean(row.musicrid).replace(/^MUSIC_/, '') !== id) ||
      (row.rid != null && kwId(row.rid) !== id)
    ) {
      excluded.add(id)
      excluded.add(kwId(row.DC_TARGETID))
    }
    seen.add(id)
  }
  for (const row of candidates) {
    const id = recording(row)
    if (
      !id ||
      row.musicrid == null ||
      byId.has(id) ||
      !current(row) ||
      (row.id != null && kwId(row.id) !== id)
    ) {
      excluded.add(kwId(row.rid))
      excluded.add(kwId(clean(row.musicrid).replace(/^MUSIC_/, '')))
    } else byId.set(id, row)
  }
  for (const song of songs) {
    const remote = song.remote
    if (!remote || song.source !== 'KW' || song.video) continue
    const id = kwId(remote.id)
    const row = byId.get(id)
    if (
      !row ||
      !seen.has(id) ||
      excluded.has(id) ||
      !(song.duration > 0) ||
      !(Number(row.duration) > 0) ||
      Math.abs(Number(row.duration) - song.duration) > 3
    )
      continue
    const album = kwId(remote.releaseId)
    const candidate = kwId(row.albumid)
    if (!remote.albumThumbUrl && (!album || !candidate || album === candidate)) {
      const cover = albumCover(row.albumpic, row.pic, row.pic120)
      if (cover) remote.albumThumbUrl = cover
    }
    if (!remote.songSections || (Array.isArray(remote.songSections) && !remote.songSections.length)) {
      const sections = sectionFields('KW', { payInfo: row.payInfo }, song.duration)
      if (sections.length) remote.songSections = sections
    }
  }
}

export async function chartPage(id: string, page: number, signal: AbortSignal) {
  if (!kwId(id)) throw Error('id')
  const data = await pc(
    'https://kbangserver.kuwo.cn/ksong.s?from=pc&fmt=json&type=bang&data=content&id=' +
      id +
      '&pn=' +
      (page - 1) +
      '&rn=30',
    signal
  )
  const rows = asRows(data.musiclist)
  const result = tracks(rows, (t) => kwSong(t), { page })
  if (result.songs.length)
    await supplement([id], signal, async (bangId, budget) => {
      const response = obj(await web('bang/bang/musicList', { bangId, pn: page, rn: 30 }, budget))
      if (response.bangId != null && kwId(response.bangId) !== id) return
      if (response.pn != null && Number(response.pn) !== page) return
      budget.throwIfAborted()
      repairRows(result.songs, rows, asRows(response.musicList))
    })
  // The PC endpoint returns an empty object beyond the last page.
  return playlistPage(result, page, data.num, rows.length)
}
