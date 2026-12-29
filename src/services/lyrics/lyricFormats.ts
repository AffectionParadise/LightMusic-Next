import { inflate } from 'node:zlib'
import { promisify } from 'node:util'
import { load } from 'cheerio'
import { stamp, withLineEnd } from '../../core/neteaseLyrics'
import { qrcBytes } from './qrc'
import { field, rowsOf } from '../media/remote'

// 荔枝以十进制秒计时，保留带时间的空行作为结束标记，保持长间奏同步。
export function lizhiLyrics(data: Record<string, unknown>) {
  const lines = rowsOf(data.lines ?? field(data, 'data', 'lines'))
  const timed: string[] = []
  let length = 0,
    hasText = false
  for (const line of lines) {
    if (typeof line.text !== 'string') continue
    const ms =
      typeof line.time === 'number' || (typeof line.time === 'string' && line.time.trim())
        ? Math.round(Number(line.time) * 1000)
        : NaN
    const text = line.text.replace(/[\r\n\u2028\u2029]+/g, ' ').trim()
    const tag = Number.isSafeInteger(ms) && ms >= 0 ? stamp(ms) : ''
    if (!tag && !text) continue
    const row = tag + text
    length += row.length + 1
    if (length > 4000000 || timed.length >= 50000) break
    if (text) hasText = true
    timed.push(row)
  }
  if (hasText) return timed.join('\n')
  const raw = data.lyrics || field(data, 'data', 'lyrics') || data.plain || field(data, 'data', 'plain')
  return typeof raw === 'string' && raw.length <= 4000000 ? raw.trim() : ''
}
export type LyricsData = {
  matchedSource?: string
  graphic?: Buffer
  lyric: string
  translation?: string
  kana?: string
  roman?: string
  rawTtml?: string
  sourceText?: string
  format?: string
  voices?: import('../../core/lyrics').Line[]
}
const unpack = promisify(inflate)
const decompress = async (data: Buffer) =>
  (await unpack(data, { maxOutputLength: 4000000 })).toString('utf8')
function xor(data: Buffer, key: Buffer) {
  for (let i = 0; i < data.length; i++) data[i] ^= key[i % key.length]
  return data
}

// 酷狗和汽水在字前写相对偏移，QRC 和 MRC 在字后写绝对时间，行标记均以毫秒计。
export function normalizeTimed(raw: string, trailing = false) {
  const rows = raw.replace(/^\uFEFF/, '').split(/\r\n?|\n/)
  const header = /^\[(\d{1,10}),(\d+)\]/
  // 部分 KRC 将 [total] 重复用作末行绝对终点。
  const total = trailing ? 0 : Number(raw.match(/^\uFEFF?\[total:(\d{1,10})\][ \t]*$/im)?.[1] ?? 0)
  const last = total ? rows.findLastIndex((row) => header.test(row)) : -1
  return rows
    .map((row, index) => {
      const head = row.match(header)
      if (!head) return row
      const start = Number(head[1])
      const duration = Number(head[2])
      const content = row.slice(head[0].length)
      const prefix = stamp(start)
      if (!trailing) {
        const length = index === last && duration === total && total > start ? total - start : duration
        return withLineEnd(start, length, prefix + content.replace(/<(-?\d+),(-?\d+),\d+>/g, '<$1,$2>'))
      }
      let at = 0
      const parts = [prefix]
      for (const tag of content.matchAll(/\((-?\d{1,10}),(-?\d{1,10})\)/g)) {
        parts.push('<' + (Number(tag[1]) - start) + ',' + tag[2] + '>', content.slice(at, tag.index))
        at = tag.index + tag[0].length
      }
      return withLineEnd(start, duration, parts.join('') + content.slice(at))
    })
    .join('\n')
}

export async function kugouLyrics(content: string): Promise<LyricsData> {
  const bytes = Buffer.from(content, 'base64')
  const raw =
    bytes.toString('ascii', 0, 4) === 'krc1'
      ? await decompress(xor(bytes.subarray(4), Buffer.from('404761775e3274475136312dced26e69', 'hex')))
      : bytes.toString('utf8')
  const language = raw.match(/\[language:([a-z0-9+/=]+)\]/i)
  const data: LyricsData = {
    sourceText: raw,
    lyric: normalizeTimed(raw.replace(/^\[language:[^\]]*\]\r?$/gm, ''))
  }
  if (language) {
    try {
      const tracks = JSON.parse(Buffer.from(language[1], 'base64').toString('utf8'))
      const rows = data.lyric.split('\n').map(line => line.match(/^(\[\d+:\d+(?:[.:]\d+)?\])(.+)$/)).filter(Boolean)
      for (const track of rowsOf(field(tracks, 'content'))) {
        if (!Array.isArray(track.lyricContent)) continue
        const translation = Number(track.type) === 1
        // KRC 没有独立读音时间。只有每个主词正好对应一个非空读音时才复用该词的时间。
        const lines = track.lyricContent.slice(0, rows.length).map((line, i) => {
          const [, tag, main] = rows[i]!
          if (!Array.isArray(line)) return tag
          const values = line.filter((w): w is string => typeof w === 'string')
          if (!translation && values.length && values.every(w => w.trim())) {
            const marks = main.match(/<-?\d+,-?\d+>/g)
            if (marks?.length === values.length && values.length === line.length)
              return tag + values.map((value, j) => marks[j] + value).join('').trimEnd()
          }
          return tag + values.join('').trim()
        })
        data[translation ? 'translation' : 'roman'] = lines.join('\n')
      }
    } catch {
      /* 语言标签损坏时保留原轨。 */
    }
  }
  return data
}

export async function kuwoLyrics(data: Buffer): Promise<LyricsData> {
  const header = data.indexOf('\r\n\r\n')
  if (header < 10 || data.toString('ascii', 0, 10).toLowerCase() !== 'tp=content')
    throw Error('Invalid LRCX')
  const body = await decompress(data.subarray(header + 4))
  const raw = body.startsWith('[')
    ? body
    : xor(Buffer.from(body, 'base64'), Buffer.from('yeelion')).toString('utf8')
  return { ...kuwoText(raw), sourceText: raw }
}

export function kuwoText(raw: string): LyricsData {
  const code = parseInt(raw.match(/\[kuwo:([0-7]+)\]/)?.[1] || '', 8)
  const a = Math.floor(code / 10) || 1,
    b = code % 10 || 1
  const rows = raw
    .trim()
    .replace(/^\uFEFF/, '')
    .replace(/<(\d+),(-?\d+)>/g, (_, x, y) => {
      const start = Math.trunc(Math.abs((Number(x) + Number(y)) / (a * 2)))
      const length = Math.trunc(Math.abs((Number(x) - Number(y)) / (b * 2)))
      return '<' + start + ',' + length + '>'
    })
    .split(/\r?\n/)
  const original: string[] = [],
    translation: string[] = []
  const times = rows.map((row) => row.match(/^\[\d+:\d+(?:[.:]\d+)?\]/)?.[0])
  // 译文在原文前，关联下一个时间戳。
  for (const [i, row] of rows.entries()) {
    const time = times[i]
    if (time && (time === times[i + 1] || (translation.length && i === rows.length - 1))) {
      translation.push((times[i - 1] || time) + row.slice(time.length).replace(/<-?\d+,-?\d+>/g, ''))
    } else original.push(row)
  }
  return { lyric: original.join('\n'), translation: translation.join('\n') || undefined }
}

export async function qrcDocument(raw: string) {
  const value = raw.trim()
  return value.startsWith('<') || value.startsWith('[') ? value : decompress(qrcBytes(value))
}
export async function qrcText(hex: string) {
  const xml = await qrcDocument(hex)
  if (xml.startsWith('[')) return normalizeTimed(xml, true)
  const content = load(xml, { xml: true })('[LyricContent]').first().attr('LyricContent')
  return content ? normalizeTimed(content, true) : ''
}
export async function qqDocuments(response: string) {
  const doc = load(response.replace(/<!--|-->/g, ''), { xml: true })
  const optional = async (value: string) =>
    value.trim() ? qrcDocument(value).catch(() => undefined) : undefined
  const [main, translation, roman] = await Promise.all([
    qrcDocument(doc('content').text()),
    optional(doc('contentts').text()),
    optional(doc('contentroma').text())
  ])
  return { main, translation, roman }
}
export async function qqLyrics(response: string): Promise<LyricsData> {
  const { main, translation, roman } = await qqDocuments(response)
  return {
    lyric: await qrcText(main),
    translation: translation ? await qrcText(translation) : undefined,
    roman: roman ? await qrcText(roman) : undefined
  }
}

// Java 的 MrcDecoder 使用有符号 64 位移位和 UTF-16LE，密钥也用同一编码。
export function miguLyrics(raw: string) {
  return normalizeTimed(miguDocument(raw), true)
}
export function miguDocument(raw: string) {
  const value = raw.trim()
  if (value.startsWith('[')) return value
  if (value.length < 32 || value.length > 524288 || value.length % 16 || !/^[a-f0-9]+$/i.test(value))
    throw Error('Invalid MRC')
  const bytes = Buffer.from(value, 'hex')
  const key = Buffer.from('karakal@123Qcomy', 'utf16le')
  const keys = Array.from({ length: 4 }, (_, i) => key.readBigInt64LE(i * 8))
  const n = bytes.length / 8
  const data = Array.from({ length: n }, (_, i) => bytes.readBigInt64BE(i * 8))
  const delta = 2654435769n
  let y = data[0]
  for (let sum = BigInt(6 + Math.floor(52 / n)) * delta; sum > 0; sum -= delta) {
    const e = Number((sum >> 2n) & 3n)
    for (let i = n - 1; i >= 0; i--) {
      const z = data[(i + n - 1) % n]
      const mask =
        ((y ^ sum) + (z ^ keys[(i & 3) ^ e])) ^ (((z >> 5n) ^ (y << 2n)) + ((y >> 3n) ^ (z << 4n)))
      data[i] = y = BigInt.asIntN(64, data[i] - mask)
    }
  }
  data.forEach((word, i) => bytes.writeBigInt64LE(word, i * 8))
  let length = bytes.length
  while (length && bytes[length - 1] === 48) length--
  return bytes.toString('utf16le', 0, length).replace(/\0+$/, '')
}
