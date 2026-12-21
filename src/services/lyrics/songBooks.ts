import { load } from 'cheerio'
import { inflateSync } from 'node:zlib'
import { fields } from './binarySinging'
import JSON5 from 'json5'
import { cleanText, objects } from './structuredLyrics'
import { decodeSongText } from './lyricEncoding'
import type { LyricsData } from './lyricFormats'

export function plainBook(body: string): LyricsData {
  const lyric = body
    .split(/\r\n?|\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !/^(?:\[(?:\w+[\d ]*)\]|---+|===|(?:verse|chorus|bridge|refrain|pre-chorus|strophe|intro|outro|tag|ending|interlude|instrumental|coda)(?:\s+\d+)?[:.]?)$/i.test(
          l
        )
    )
    .join('\n')
  if (!lyric || lyric.length > 4000000 || lyric.includes('\0')) throw Error('Missing song text')
  return { lyric }
}

// Never load arbitrary RTF objects or expose style tables as lyrics.
export function rtfText(raw: string) {
  if (!raw.trimStart().startsWith('{\\rtf')) return raw
  const chars: string[] = [],
    skip: boolean[] = []
  const win = new TextDecoder('windows-1252')
  let hidden = false
  for (const m of raw.matchAll(/\\(?:'([a-f0-9]{2})|([a-z]+)(-?\d+)? ?|(.))|([{}])|([^\\{}\r\n]+)/gi)) {
    if (m[5] === '{') {
      skip.push(hidden)
      continue
    }
    if (m[5] === '}') {
      hidden = skip.pop() ?? false
      continue
    }
    if (
      m[4] === '*' ||
      /^(?:fonttbl|colortbl|stylesheet|info|pict|object|header|footer|generator|listtable|fldinst)$/.test(
        m[2]
      )
    )
      hidden = true
    if (hidden) continue
    if (m[1]) chars.push(win.decode(Uint8Array.of(parseInt(m[1], 16))))
    else if (m[2] === 'u') chars.push(String.fromCharCode(Number(m[3]) & 65535))
    else if (m[2] === 'par' || m[2] === 'line') chars.push('\n')
    else if (m[4]) chars.push(m[4])
    else if (m[6]) chars.push(m[6])
  }
  return chars.join('').replace(/([^\x00-\x7f])\?/g, '$1')
}

export function choose<T>(rows: T[], title: string, get: (r: T) => string) {
  const key = (s: string) => s.normalize('NFKC').trim().toLowerCase()
  const matches = rows.length === 1 ? rows : rows.filter((r) => title && key(get(r)) === key(title))
  if (rows.length > 10000 || matches.length !== 1) throw Error('No unique song match')
  return matches[0]
}

function bookXml(raw: string, title: string, ext: string) {
  const $ = load(raw, { xml: true })
  const lines = (sel: string) =>
    plainBook(
      $(sel)
        .toArray()
        .map((e) => $(e).text())
        .join('\n')
    )
  if ($('SongLyrics').length) return lines('SongLyrics > *')
  if ($('Text1 > Text').length) return lines('Text1 > Text')
  if ($('Item > Contents').length) {
    const item = choose($('Item').toArray(), title, (x) => $(x).children('Title1').text())
    return plainBook($(item).children('Contents').text())
  }
  if ($('strophen > strophe').length) return lines('strophen > strophe > text_, strophen > strophe > text')
  if ($('songtext > part').length) return lines('songtext > part > slide > line')
  if (ext === 'sng') return lines('verses > verse')
  if (ext === 'song') return lines('Song > Text')
  if ($('BaseObjectData[Name="SlideCol"]').length) {
    const records = $('BaseObjectData[Name="SlideCol"] > Record')
      .toArray()
      .filter((e) => $(e).find('f[n="Type"]').text().trim() === 'song')
    const song = choose(records, title, (e) => $(e).find('f[n="Title"]').text())
    const id = $(song).find('f[n="_rowid"]').text().trim()
    const parts = $('BaseObjectData[Name="SlideColSlides"] > Record')
      .toArray()
      .filter((e) => $(e).children('f[n="SlideCol_rowid"]').text().trim() === id)
    return plainBook(
      parts
        .map((e) =>
          $(e)
            .children('f[n="kText"]')
            .text()
            .replaceAll('^`^', "'")
            .replace(/&#x0D;/gi, '\n')
            .replace(/&#x09;/gi, ' ')
        )
        .join('\n')
    )
  }
  if ($('RVPresentationDocument').length) {
    const fields = $('RVTextElement[RTFData], RVTextElement [rvXMLIvarName="RTFData"]').toArray()
    return plainBook(
      fields
        .map((el) => rtfText(Buffer.from($(el).attr('RTFData') ?? $(el).text(), 'base64').toString()))
        .join('\n')
    )
  }
}

function delimited(raw: string, title: string) {
  const rows: string[][] = []
  let row: string[] = [],
    word = '',
    quote = false
  for (let i = 0; i <= raw.length; i++) {
    const c = raw[i] ?? '\n'
    if (c === '"') {
      if (quote && raw[i + 1] === '"') {
        word += '"'
        i++
      } else quote = !quote
    } else if (!quote && (c === ',' || c === '\n')) {
      row.push(word)
      word = ''
      if (c === '\n') {
        if (row.length > 1) rows.push(row)
        row = []
      }
    } else word += c
  }
  if (!rows.length || quote) return
  const head = rows[0].map((s) => s.trim().toUpperCase())
  const index = head.indexOf('LYRICS2')
  if (index >= 0 || head.includes('LYRICS')) {
    const r = choose(
      rows.slice(1),
      title,
      (r) => r[head.indexOf('TITLE')] || r[head.indexOf('TITLE1')] || ''
    )
    return plainBook(r[index >= 0 ? index : head.indexOf('LYRICS')])
  }
  if (rows.every((r) => r.length >= 7 && /^\d+$/.test(r[0]) && r[3]?.includes('\n')))
    return plainBook(choose(rows, title, (r) => r[1])[3])
}

export function bookText(raw: string, ext: string, title = ''): LyricsData | undefined {
  if (
    ext === 'xml' &&
    !/<(?:SongLyrics|Text1|Item|strophen|songtext|BaseObjectData|RVPresentationDocument)(?:\s|>)/.test(raw)
  )
    return
  if (['pro4', 'pro5', 'pro6', 'ppl', 'foil', 'song', 'sng', 'xml'].includes(ext) && raw.startsWith('<')) {
    const book = bookXml(raw, title, ext)
    if (book || ext !== 'xml') return book
  }
  if (ext === 'json' && /"?Verses"?\s*:\s*\[/.test(raw)) {
    const data = JSON5.parse(raw.replace(/"(?:\\.|[^"\\])*"/g, (s) => s.replace(/\r?\n/g, '\\n')))
    const song = choose(objects(data.Songs ?? [data]), title, (r) => cleanText(r.Text))
    return plainBook(
      objects(song.Verses)
        .map((v) => v.Text)
        .join('\n')
    )
  }
  if (ext === 'csv' && (/LYRICS2?/i.test(raw.split('\n', 1)[0]) || /^"\d+","/.test(raw)))
    return delimited(raw, title)
  if (ext === 'ptf') {
    return plainBook(
      [...raw.matchAll(/#rtf:\s*"([^"]+)"/gi)]
        .map((m) => rtfText(m[1].replaceAll('^^', '"').replaceAll('^', "'")))
        .join('\n')
    )
  }
  if (ext === 'sng' || (ext === 'txt' && /^#(?:LangCount|Title)=/im.test(raw))) {
    const blocks = raw.split(/^---+\s*$/m)
    return plainBook(
      blocks
        .slice(1)
        .join('\n')
        .replace(/<[^>\n]+>/g, '')
        .replace(/^#.*$/gm, '')
    )
  }
  if (ext === 'onsong' || ext === 'songpro') {
    const body = raw
      .split('\n')
      .filter(
        (l, i) => !/^[@#!]|^[^:]{1,40}:\s*.*$/.test(l) && !(i < 2 && ext === 'onsong' && !l.includes('['))
      )
      .join('\n')
    const stripped = body.replace(/\[[A-G][^\]\n]{0,18}\]/g, '')
    return plainBook(
      stripped
        .split('\n')
        .filter(
          (line) =>
            !line
              .trim()
              .split(/\s+/)
              .every((s) => /^[A-G][#b]?(?:m|maj|min|sus|add|dim|aug|\d|\/[A-G])*$/.test(s))
        )
        .join('\n')
    )
  }
  if (ext === 'tex' && /\\beginsong/.test(raw)) {
    const song = choose(raw.split(/\\beginsong\{/).slice(1), title, (r) => r.split('}', 1)[0])
    return plainBook(
      [...song.matchAll(/\\begin(verse\*?|chorus)\b([\s\S]*?)\\end(?:verse|chorus)/g)]
        .map((m) => m[2].replace(/\\\[[^\]]*\]|%.*|\\[a-z]+\*?|[{}]/g, ''))
        .join('\n')
    )
  }
  if (ext === 'txt' && /^#T\s*$/m.test(raw) && /^#[1-7BCD]\s*$/m.test(raw)) {
    const song = choose(raw.split(/^#T\s*$/m).slice(1), title, (s) => s.trim().split('\n')[0])
    return plainBook(
      song
        .split(/(?=^#)/m)
        .filter((s) => /^#[1-7BCD]\s*\n/.test(s))
        .map((s) => rtfText(s.slice(s.indexOf('\n') + 1).trim()))
        .join('\n')
    )
  }
  if (ext === 'txt' && /Reproduced from Singing the Faith Electronic Words Edition/i.test(raw))
    return plainBook(
      raw
        .split(/Reproduced from/i)[0]
        .trim()
        .split('\n\n')
        .filter((l) => !/\(\w+\.?\s*\d{4}/.test(l))
        .join('\n')
        .replace(/^\*?\s*\d+\s+/gm, '')
    )
  if (ext === 'txt' && /^-{12,}/.test(raw) && /^CCLI/im.test(raw))
    return plainBook(
      raw
        .split(/^CCLI/im)[0]
        .split('\n')
        .slice(5)
        .join('\n')
        .replace(/^\d+\.\s*/gm, '')
    )
  if (['usr', 'bin'].includes(ext) && /^\[File\]/i.test(raw)) {
    const body = raw.match(/^Words=(.*)$/m)?.[1]
    if (!body) throw Error('Missing CCLI words')
    return plainBook(body.replace(/\/[tn]| \| /g, '\n'))
  }
  if (ext === 'usr' || (ext === 'txt' && /^CCLI (?:Song )?(?:No\.|#|Number)/im.test(raw))) {
    return plainBook(
      raw
        .split(/^CCLI /im)[0]
        .split('\n')
        .slice(1)
        .join('\n')
    )
  }
  if (ext === 'rtf' && /Songs of Fellowship/i.test(raw)) return plainBook(rtfText(raw))
}

export function bookBinary(b: Buffer, ext: string) {
  const parts: string[] = []
  if (ext === 'pro' && b.includes(Buffer.from('{\\rtf')) && (b.includes(0) || b[0] === 106 || b[0] < 32)) {
    // Presentation.cues → actions → slide → presentation → base_slide
    // → elements → element → text → rtf_data.
    let payloads: Buffer[] = [b]
    for (const id of [13, 5, 23, 2, 1, 1, 1, 13, 5]) payloads = payloads.flatMap((p) => fields(p).all(id))
    return plainBook(payloads.map((p) => rtfText(p.toString())).join('\n'))
  }
  let p = 0
  const take = (n: number) => {
    if (n < 0 || p + n > b.length) throw Error('Invalid song block')
    p += n
    return b.subarray(p - n, p)
  }
  const uint = () => take(4).readUInt32LE(),
    byte = () => take(1)[0]
  const windows = (n: number) => new TextDecoder('windows-1252').decode(take(n))
  if (ext === 'sbsong') {
    while (p + 8 <= b.length) {
      const key = uint(),
        size = uint(),
        end = p + size
      if (!key) break
      if (end > b.length) throw Error('Bad slide')
      if ([12, 20, 24, 37].includes(key)) {
        byte()
        const id = byte()
        if (key === 37) take(id)
        const t = byte(),
          n = t === 12 || t === 20 ? uint() : t === 2 ? 1 : t === 9 ? 0 : byte()
        parts.push(windows(n))
        if (p > end) throw Error('Invalid slide length')
      }
      p = end
    }
  } else if (ext === 'wow-song' || ext === 'wsg') {
    if (
      take(20).toString() !== 'WoW File\nSong Words\n' ||
      b.toString('ascii', 66, 82) !== 'CSongDoc::CBlock'
    )
      throw Error('Invalid WoW file')
    const major = uint(),
      minor = uint(),
      count = b[56]
    p = 82
    for (let i = 0; i < count; i++) {
      if (i) take(2)
      let n = uint()
      while (n--) {
        const size = byte()
        parts.push(windows(size === 255 ? take(2).readUInt16LE() : size))
        if (major > 2 || (major === 2 && minor >= 1)) byte()
      }
      uint()
    }
  } else if (ext === 'ews' && b.toString('ascii', 0, 25).startsWith('EasyWorship Schedule')) {
    let limit = 4000000,
      tests = 0
    for (let i = 0; i < b.length - 2; i++) {
      if (b[i] !== 120 || ![1, 94, 156, 218].includes(b[i + 1])) continue
      if (++tests > 128) break
      try {
        const data = inflateSync(b.subarray(i), { maxOutputLength: limit })
        limit -= data.length
        if (data.toString('ascii', 0, 5) === '{\\rtf') parts.push(rtfText(decodeSongText(data)))
        if (!limit) break
      } catch {
        continue
      }
    }
    if (parts.length !== 1) throw Error('No unique schedule song')
  } else if (ext === 'song' && b[0] === 5 && b.toString('ascii', 1, 6) === 'TITLE') {
    const read = () => {
      let len = 0
      for (let j = 0; j < 4; j++) {
        const n = byte()
        len += (n & 127) * 2 ** (j * 7)
        if (n < 128) return take(len).toString()
      }
      throw Error('String too long')
    }
    while (p < b.length) {
      const label = read()
      if (!label) break
      const value = read()
      if (label === 'PART') parts.push(value)
    }
  } else return
  return plainBook(parts.join('\n'))
}
