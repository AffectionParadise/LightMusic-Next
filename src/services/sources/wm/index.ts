import type { SourceAdapter } from '../contract'
import { displayText } from '../../../shared/displayText'
import { field, json, obj, remoteTrack, responseBytes, rowsOf } from '../../media/remote'
import { mediaHost, NotAvailable } from '../../media/mediaPolicy'

const site = 'https://commons.wikimedia.org'
const userAgent = 'LightMusic-Next (https://github.com/AffectionParadise/LightMusic-Next)'
const batch = 30
const identity = /^([1-9]\d{0,14})_([a-f0-9]{40})$/

async function files(params: Record<string, string>, signal: AbortSignal) {
  const query = new URLSearchParams({
    action: 'query',
    format: 'json',
    formatversion: '2',
    prop: 'imageinfo',
    iiprop: 'url|size|sha1|mime|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist|ObjectName',
    ...params
  })
  const response = await fetch(site + '/w/api.php?' + query, {
    signal,
    credentials: 'omit',
    redirect: 'error',
    headers: { 'User-Agent': userAgent }
  })
  const root = obj(json((await responseBytes(response, 2 * 1024 * 1024)).toString('utf8')))
  signal.throwIfAborted()
  const error = field(root, 'error', 'code')
  if (error === 'cirrussearch-too-busy-error' || error === 'maxlag') throw Error('HTTP 503')
  if (error === 'ratelimited') throw Error('HTTP 429')
  if (root.error) throw Error('schema commons')
  const pages = rowsOf(field(root, 'query', 'pages'))
  const next = field(root, 'continue', 'gsroffset')
  return { pages, next }
}

// 页面许可可能随替换文件发生变化。曲库只保存页面编号与文件摘要，不保存地址和许可决定。
function recording(row: Record<string, unknown>) {
  const id = String(row.pageid)
  if (row.ns !== 6 || row.missing || !/^[1-9]\d{0,14}$/.test(id)) return
  const [file] = rowsOf(row.imageinfo)
  if (!file || !/^audio\/(?:x-)?flac$/i.test(String(file.mime))) return
  const metadata = obj(file.extmetadata)
  const license = URL.parse(String(field(metadata, 'LicenseUrl', 'value')))
  if (
    field(metadata, 'LicenseShortName', 'value') !== 'CC0' ||
    !license ||
    !['http:', 'https:'].includes(license.protocol) ||
    license.host !== 'creativecommons.org' ||
    license.username ||
    license.password ||
    !/^\/publicdomain\/zero\/1\.0\/(?:deed(?:\.[\w-]+)?)?$/.test(license.pathname)
  )
    return
  const url = URL.parse(String(file.url))
  if (!url) return
  // imageinfo 的原文件地址可附带统计参数，原件不依赖查询参数或登录会话。
  if (Array.from(url.searchParams.keys()).some((key) => !key.startsWith('utm_'))) return
  url.search = ''
  if (!mediaHost('WM', url)) return
  let name: string
  try {
    name = decodeURIComponent(url.pathname.split('/').at(-1)!).replaceAll('_', ' ')
  } catch {
    return
  }
  const seconds = Number(file.duration)
  if (
    row.title !== 'File:' + name ||
    !Number.isFinite(seconds) ||
    seconds <= 0 ||
    typeof file.size !== 'number' ||
    !Number.isSafeInteger(file.size) ||
    file.size <= 42 ||
    typeof file.sha1 !== 'string' ||
    !/^[0-9a-f]{40}$/.test(file.sha1)
  )
    return
  const title = displayText(field(metadata, 'ObjectName', 'value')) || name.slice(0, -5)
  const credit = displayText(field(metadata, 'Artist', 'value'))
  const artist = credit.match(/\bPerformer:\s*([^;]+)/i)?.[1]?.trim() || credit
  const [track] = remoteTrack('WM', id + '_' + file.sha1, title, artist, '', seconds)
  if (!track) return
  track.remote!.qualityType = 1
  track.remote!.fileSize = file.size
  return { track, url: url.href }
}

async function searchPage(term: string, page: number, signal: AbortSignal) {
  // 完整文件名可以直接定位原件，在搜索索引繁忙时也能核对同一个文件页。
  const exact = /^(?:File:)?([^|/\\\p{Cc}]{1,180}\.flac)$/iu.exec(term.trim())
  if (exact) {
    if (page !== 1) return { songs: [], items: [], more: false }
    const { pages } = await files({ titles: 'File:' + exact[1] }, signal)
    return { songs: pages.flatMap((row) => recording(row)?.track ?? []), items: [], more: false }
  }
  const words = term
    .match(/[\p{L}\p{N}\p{M}]+/gu)
    ?.join(' ')
    .slice(0, 200)
  if (!words || !Number.isInteger(page) || page < 1 || page > 500)
    return { songs: [], items: [], more: false }
  const offset = (page - 1) * batch
  const { pages, next } = await files(
    {
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: 'intitle:"' + words + '" filetype:audio filemime:audio/x-flac',
      gsrlimit: String(batch),
      gsroffset: String(offset)
    },
    signal
  )
  const songs = pages
    .sort((a, b) => Number(a.index) - Number(b.index))
    .flatMap((row) => recording(row)?.track ?? [])
  return { songs, items: [], more: next === offset + batch }
}

export default {
  searchPage,
  async search(q, page, signal) {
    return (await searchPage(q, page, signal)).songs
  },
  async browse() {
    return { songs: [], items: [] }
  },
  page(_track, id) {
    const match = identity.exec(id)
    return match ? site + '/?curid=' + match[1] : ''
  },
  async link({ id, song, signal, purpose }) {
    const match = identity.exec(id)
    const invalid = new NotAvailable(purpose === 'download' ? 'audio-download' : 'unavailable')
    if (!match || song.video) throw invalid
    const { pages } = await files({ pageids: match[1] }, signal)
    signal.throwIfAborted()
    const selected = pages.length === 1 && recording(pages[0])
    if (
      !selected ||
      selected.track.remote?.id !== id ||
      !(Math.abs(selected.track.duration - song.duration) <= 2)
    )
      throw invalid
    return { url: selected.url, format: 'flac', fileChecksum: match[2] }
  }
} satisfies SourceAdapter
