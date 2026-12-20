import { broadcastSlot } from './aac'
import { replayId, fmId, type XmSchedule, type XmGroup } from '../../../shared/ximalaya'
import {
  asRows,
  get,
  metadata,
  playlistPage,
  tiles,
  type Context,
  type Results,
  type Row
} from '../../catalogue/catalogue'
import { clean, obj, remoteTrack, rowsOf } from '../../media/remote'
import { optional } from './web'

const base = 'https://mobile.ximalaya.com/radio-first-page-app/'
const clock = /^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/
const number = /^\d{1,12}$/
async function fm(path: string, signal: AbortSignal) {
  const r = await get(base + path, signal)
  if (r.ret !== 0 || !r.data || obj(r.data).riskLevel) throw Error('restricted')
  return obj(r.data)
}
export async function station(key: string, signal: AbortSignal) {
  const id = fmId.exec(key)?.[1]
  if (!id) throw Error('id')
  const t = await fm('v1/radio?radioId=' + id, signal)
  if (String(t.id) !== id || !clean(t.name)) throw Error('schema id')
  return t
}
function stations(list: unknown) {
  return tiles('XM', 'radio', list, (t) => [
    fmId.test('fm_' + clean(t.id)) ? 'fm_' + clean(t.id) : '',
    t.name,
    [clean(t.categoryName), clean(t.programName)].filter(Boolean).join(' · '),
    t.coverLarge || t.coverSmall
  ])
}
export async function fmPage({ term, page, signal }: Context): Promise<Results> {
  const focus = term === 'focus' || term === 'local'
  if (term && !focus && !/^\d{1,12}_\d{1,12}_\d{1,3}$/.test(term)) throw Error('id')
  const [category, location, type] = (focus ? '' : term || '0_0_0').split('_')
  const [home, data] = await Promise.all([
    page === 1 ? optional(signal, (s) => fm('homePage', s)) : undefined,
    focus
      ? undefined
      : fm(
          'search?locationId=' +
            location +
            '&locationTypeId=' +
            type +
            '&categoryId=' +
            category +
            '&pageNum=' +
            page +
            '&pageSize=30',
          signal
        )
  ])
  const modules = rowsOf(home?.modules)
  const filters = modules.find((t) => t.type === 'SEARCH')
  const groups: XmGroup[] = [
    {
      label: '电台',
      en: 'Stations',
      selected: focus ? term : '',
      options: [
        { term: '', label: '全部电台', en: 'All stations' },
        { term: 'focus', label: '精选调频', en: 'Featured FM' },
        { term: 'local', label: '本地台', en: 'Local stations' }
      ]
    }
  ]
  if (!focus && filters) {
    groups.push(
      {
        label: '分类',
        en: 'Category',
        selected: category + '_' + location + '_' + type,
        options: rowsOf(filters.categories)
          .filter((t) => number.test(clean(t.id)))
          .map((t) => ({ term: t.id + '_' + location + '_' + type, label: clean(t.name) }))
      },
      {
        label: '地区',
        en: 'Region',
        selected: category + '_' + location + '_' + type,
        options: rowsOf(filters.locations)
          .filter((t) => number.test(clean(t.id)) && /^\d{1,3}$/.test(clean(t.type)))
          .map((t) => ({ term: category + '_' + t.id + '_' + t.type, label: clean(t.name) }))
      }
    )
  }
  if (!data) {
    if (!home) throw Error('restricted')
    return {
      ...stations(modules.find((t) => t.type === term.toUpperCase())?.radios || []),
      xm: { groups },
      more: false
    }
  }
  if (Number(data.pageNum) !== page || Number(data.pageSize) !== 30) throw Error('schema page')
  const list = asRows(data.radios)
  if (category !== '0' && list.some((t) => String(t.categoryId) !== category))
    throw Error('schema category')
  return { ...playlistPage(stations(list), page, data.total, list.length), xm: { groups } }
}

function day(
  input: unknown,
  radio: string,
  index: number,
  now: number,
  slots: Map<string, string>
): XmSchedule[] {
  const ids = new Set<string>()
  return rowsOf(input)
    .slice(0, 160)
    .flatMap((t) => {
      const id = clean(t.programScheduleId),
        name = clean(t.programName),
        start = clean(t.startTime),
        end = clean(t.endTime)
      if (!number.test(id) || ids.has(id) || !name || !clock.test(start) || !clock.test(end)) return []
      ids.add(id)
      const slot = broadcastSlot(t.listenBackUrl, radio, index, start, end, now)
      if (slot) slots.set(slot.id, slot.url)
      return [
        {
          id,
          name,
          start,
          end,
          replay: slot?.id,
          hosts: rowsOf(t.announcerList)
            .map((a) => clean(a.name || a.nickName || a.announcerName))
            .filter(Boolean)
            .slice(0, 6)
        }
      ]
    })
}
async function schedules(id: string, signal: AbortSignal) {
  const r = await get(base + 'v1/getProgramSchedules?device=ios&radioId=' + id, signal)
  const t = obj(r.result)
  if (r.ret !== '0000' || (t.radioId != null && String(t.radioId) !== id)) throw Error('schema')
  const now = Date.now(),
    slots = new Map<string, string>()
  const days = [t.yesterdaySchedules, t.todaySchedules, t.tomorrowSchedules].map((raw, i) =>
    day(raw, id, i, now, slots)
  )
  return { days, slots }
}

export async function replaySchedule(key: string, signal: AbortSignal) {
  const m = replayId.exec(key)
  if (!m) throw Error('id')
  const { days, slots } = await schedules(m[1], signal)
  const show = days.flat().find((s) => s.replay === key)
  const url = slots.get(key)
  if (!show || !url) throw Error('expired')
  return { show, slot: { url }, radio: 'fm_' + m[1], duration: (Number(m[3]) - Number(m[2])) / 1000 }
}

async function replayPage(key: string, signal: AbortSignal): Promise<Results> {
  const { show, radio, duration } = await replaySchedule(key, signal)
  const t = await station(radio, signal)
  const date = new Date(Number(key.split('_')[3]) + 28800000).toISOString().slice(0, 10)
  const songs = metadata(
    remoteTrack(
      'XM',
      key,
      show.name,
      show.hosts.join(' / ') || t.name,
      clean(t.name) + ' · ' + date + ' ' + show.start,
      duration
    ),
    t.coverLarge || t.coverSmall,
    { releaseId: radio }
  )
  for (const song of songs) {
    song.format = 'M3U8'
    song.noDownload = true
  }
  return { songs, items: [], more: false }
}
export function stationName(t: Row) {
  return clean(t.programName)
}
export async function stationPage({ term, signal }: Context): Promise<Results> {
  if (replayId.test(term)) return replayPage(term, signal)
  const id = fmId.exec(term)?.[1]
  if (!id) throw Error('id')
  const [t, days] = await Promise.all([station(term, signal), optional(signal, (s) => schedules(id, s))])
  const name = clean(t.name),
    now = stationName(t)
  const songs = metadata(remoteTrack('XM', term, name, 'FM', name), t.coverLarge || t.coverSmall, {
    releaseId: term,
    playCount: t.playCount
  })
  for (const song of songs) {
    song.format = 'M3U8'
    song.noDownload = true
  }
  return {
    items: [],
    songs,
    more: false,
    xm: { station: { name, now, current: clean(t.programScheduleId), days: days?.days || [[], [], []] } }
  }
}
