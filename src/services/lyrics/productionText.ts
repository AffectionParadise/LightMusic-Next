import { transcript, editList } from './transcript'
import { load } from 'cheerio'
import type { Caption } from './extraText'

// SMPTE frame fields use the project rate. Fractional second fields use
// decimal time, even for files whose last two digits happen to be below 25.
export function readClock(raw: string, fps = 25) {
  const value = raw.trim().replace(',', '.')
  const rational = value.match(/^(-?\d+(?:\.\d+)?)(?:\/(\d+))?s?$/)
  if (rational) return +rational[1] / Number(rational[2] || 1)
  const time = value.match(/^(?:(\d+):)?(\d\d?):([0-5]\d(?:\.\d+)?)(?:([:;])(\d+))?$/)
  if (!time) return NaN
  const minutes = Number(time[1] || 0) * 60 + +time[2],
    sec = minutes * 60 + +time[3]
  if (!time[4]) return sec
  if (time[5].length > 2) return sec + Number('0.' + time[5])
  const frames = +time[5]
  if (frames >= Math.ceil(fps)) return NaN
  const nominal = Math.round(fps)
  if (time[4] === ';' && (nominal === 30 || nominal === 60)) {
    const skipped = (nominal === 60 ? 4 : 2) * (minutes - Math.floor(minutes / 10))
    return (sec * nominal + frames - skipped) / ((nominal * 1000) / 1001)
  }
  return sec + frames / fps
}
function fields(line: string, delimiter: string) {
  let quote = false,
    cell = ''
  const cells: string[] = []
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quote && line[i + 1] === '"') {
        cell += '"'
        i++
      } else quote = !quote
    } else if (!quote && c === delimiter) {
      cells.push(cell.trim())
      cell = ''
    } else cell += c
  }
  return [...cells, cell.trim()]
}
export function productionText(raw: string, ext: string, fps: number, reading = false): Caption[] {
  const rows: Caption[] = []
  function add(a: number, b: number, text?: string) {
    if (!text?.trim() || rows.length >= 50000) return
    if (Number.isFinite(a) && a >= 0 && a <= 604800)
      rows.push({ start: a, end: Number.isFinite(b) && b > a ? b : a + 3, text: text.trim() })
    else if (reading) rows.push({ start: -1, end: -1, text: text.trim() })
  }
  const rate = /^#INPOINT\s+OUTPOINT\s+PATH\s*$/im.test(raw) ? 30 : fps
  const clock = (v?: string) => readClock(v || '', rate)
  // DOST puts the sequence number before the two frame clocks. Empty position
  // columns must not shift the caption into the generic transcript fields.
  if (ext === 'dost' && /^\$FORMAT\b/im.test(raw) && /^NO\tINTIME\b/im.test(raw)) {
    const project = Number(raw.match(/^\$DROP=(\d+)/im)?.[1]) / 1000
    const hz = project >= 1 && project <= 240 ? project : fps
    for (const line of raw.split(/\r?\n/)) {
      if (!/^\d{4}\t/.test(line)) continue
      const [, from, to, , , text] = line.split('\t', 6)
      if (from && to) add(readClock(from, hz), readClock(to, hz), text)
    }
    return rows
  }
  if (ext === 'txt' || ext === 'utx') {
    const spoken = ext === 'txt' ? transcript(raw, clock) : []
    if (spoken.length) return spoken
    const edits = editList(raw, clock, rate, ext)
    if (edits.length) return edits
  }
  if (['cha', 'chat'].includes(ext)) {
    for (const m of raw.matchAll(/^\*([^:\n]+):[ \t]*(.*?)\x15(\d+)_(\d+)\x15/gm))
      add(+m[3] / 1000, +m[4] / 1000, m[1] + ': ' + m[2].trim())
  } else if (ext === 'spc' || ext === 'subtitle' || ext === 'tts') {
    const index = ext === 'subtitle' ? raw.indexOf('[ItemData]') : -1
    const body = index >= 0 ? raw.slice(index + '[ItemData]'.length).split(/^\[/m, 1)[0] : raw
    for (const line of body.split('\n')) {
      if (index >= 0) {
        const cells = fields(line, ',')
        if (cells.length >= 6) add(clock(cells[2]), clock(cells[3]), cells[5])
      } else {
        const m = line.match(/^(\d+:\d\d:\d\d[:.]\d+)[&,](\d+:\d\d:\d\d[:.]\d+)[#,](?:NTP )?(.+)/)
        if (m) add(clock(m[1]), clock(m[2]), m[3])
      }
    }
  } else if (ext === 'ffmeta' || /^;FFMETADATA1/.test(raw)) {
    for (const part of raw.split(/^\[CHAPTER\]\s*$/gm).slice(1)) {
      const [, num, den] = part.match(/^TIMEBASE=(\d+)\/(\d+)/m) || []
      const unit = num ? +num / +den : 1e-9
      const key = (k: string) => part.match(new RegExp('^' + k + '=(.+)', 'mi'))?.[1]
      add(Number(key('START')) * unit, Number(key('END')) * unit, key('title'))
    }
  } else if ((ext === 'smi' || ext === 'sami') && /<sync\b/i.test(raw)) {
    const events = raw
      .split(/<sync\b/i)
      .slice(1)
      .map((section) => {
        const time = Number(section.match(/^[^>]*?\bstart\s*=\s*["']?(\d+)/i)?.[1]) / 1000
        const $ = load(section.slice(section.indexOf('>') + 1).replace(/<br\s*\/?>/gi, '\n'))
        return {
          time,
          text: $('p')
            .toArray()
            .map((p) => $(p).text().trim())
            .filter(Boolean)
            .join('\n')
        }
      })
    events.forEach(({ time, text }, i) => add(time, events[i + 1]?.time, text))
  } else if (['xml', 'trs', 'exb', 'fcpxml', 'caption', 'html', 'htm', 'ttxt', 'tei'].includes(ext)) {
    // Ignore the conventional external document type declaration. No external
    // identifiers are dereferenced and internal entity subsets are refused.
    if (/<!ENTITY|<!DOCTYPE[^>]*\[/i.test(raw)) throw Error('Unsupported XML subset')
    const $ = load(raw.replace(/<!DOCTYPE[^>]*>/gi, ''), { xml: true })
    $('Turn[startTime]').each((_, el) => {
      const node = $(el),
        end = Number(node.attr('endTime'))
      let start = Number(node.attr('startTime')),
        body = ''
      node.contents().each((_, child) => {
        if (child.type === 'tag' && child.name === 'Sync') {
          const next = Number($(child).attr('time'))
          add(start, next, body)
          start = next
          body = ''
        } else if (child.type === 'text') body += child.data
      })
      add(start, end, body)
    })
    const positions = new Map<string, number>()
    $('tli[id][time],when[xml\\:id]').each((_, e) => {
      const el = $(e),
        id = el.attr('id') || el.attr('xml:id')
      const since = el.attr('since')?.replace(/^#/, '')
      const start = clock(el.attr('time') || el.attr('absolute'))
      const unit = el.closest('timeline').attr('unit') === 'ms' ? 0.001 : 1
      if (id)
        positions.set(
          id,
          Number.isFinite(start)
            ? start
            : (positions.get(since || '') ?? 0) + Number(el.attr('interval')) * unit
        )
    })
    $('event[start][end],u[start][end],annotationBlock[start][end]').each((_, e) => {
      const el = $(e)
      if (el.find('u[start][end]').length) return
      const pos = (key: string) =>
        positions.get((el.attr(key) || '').replace(/^#/, '')) ?? clock(el.attr(key))
      add(pos('start'), pos('end'), el.text())
    })
    $('ChapterAtom').each((_, e) => {
      const el = $(e)
      add(
        clock(el.children('ChapterTimeStart').text()),
        clock(el.children('ChapterTimeEnd').text()),
        el.children('ChapterDisplay').first().find('ChapterString').text()
      )
    })
    $('fcpxml title[offset],fcpxml caption[offset],fcpxml chapter-marker,fcpxml video[lane][offset]').each(
      (_, e) => {
        const el = $(e)
        const a = clock(el.attr('offset') || el.attr('start'))
        const label =
          el
            .find('text text-style')
            .toArray()
            .map((v) => $(v).text())
            .join('') ||
          el.find('param[name="Text"]').attr('value') ||
          el.attr('value') ||
          el.attr('name')
        add(a, a + clock(el.attr('duration')), label)
      }
    )
    $('plist dict').each((_, e) => {
      const el = $(e)
      const prop = (k: string) =>
        el
          .children('key')
          .filter((_, v) => $(v).text() === k)
          .next()
          .text()
      add(clock(prop('in')), clock(prop('out')), prop('text'))
    })
    $('[data-begin][data-end]').each((_, e) => {
      const t = $(e)
      add(clock(t.attr('data-begin')), clock(t.attr('data-end')), t.text())
    })
    const basis = $('captionate timeformat').text().trim()
    const ms = basis === 'ms'
    const declared = Number(basis.split('/')[1]) || fps
    // Legacy Captionate exporters can declare ff/30 while writing hundredths.
    const decimal = $('captionate caption[time]')
      .toArray()
      .some((e) => {
        const m = $(e)
          .attr('time')
          ?.match(/:\d\d:\d\d:(\d\d)$/)
        return m && +m[1] >= Math.ceil(declared)
      })
    const events = $('captionate caption[time],TextSample[sampleTime]')
      .toArray()
      .map((e) => {
        const t = $(e),
          token = t.attr('time'),
          time = token
            ? readClock(decimal ? token.replace(/:(\d\d)$/, '.$1') : token, declared)
            : clock(t.attr('sampleTime'))
        return { time: ms ? time / 1000 : time, text: t.attr('text') || t.text() }
      })
    const holds = events.flatMap(({ time, text }, i) =>
      text.trim() && !events[i + 1]?.text.trim() && events[i + 1]?.time > time
        ? [events[i + 1].time - time]
        : []
    )
    const hold =
      holds.length >= 2 && holds.every((h) => Math.abs(h - holds[0]) < 0.001) ? holds[0] : undefined
    events.forEach(({ time, text }, i) => add(time, events[i + 1]?.time ?? time + (hold ?? NaN), text))
  } else if (['csv', 'tsv'].includes(ext)) {
    const lines = raw.split('\n')
    const heading = lines.slice(0, 10).join('\n')
    const unit = /milliseconds|^start\tend\ttext/im.test(heading) ? 1000 : 1
    const duration = /Position, Duration/i.test(heading)
    // Infer a document-wide basis. A header or any non-frame decimal
    // endpoint disqualifies the CSV5 interpretation for the entire file.
    const csvFrames =
      ext === 'csv' &&
      lines.every((l) => {
        if (!l.trim()) return true
        const m = l.match(/^(\d\d:\d\d:\d\d\.\d\d),(\d\d:\d\d:\d\d\.\d\d),/)
        return m && [m[1], m[2]].every((t) => Number.isFinite(clock(t.replace('.', ':'))))
      })
    for (const line of lines) {
      if (line.length > 32768) continue
      const parts = fields(
        line,
        ext === 'tsv' ? '\t' : line.includes(';') && !line.includes(',') ? ';' : ','
      )
      if (parts.length < 3) continue
      if (duration && /^(?:ON|OFF)$/i.test(parts[1])) parts.splice(1, 1)
      if (
        parts.length >= 4 &&
        /^\d+$/.test(parts[0]) &&
        (parts[1].includes(':') || /number/i.test(lines[0]))
      )
        parts.shift()
      const at = (v: string) => clock(csvFrames ? v.replace('.', ':') : v) / unit
      const a = at(parts[0]),
        b = at(parts[1])
      if (!Number.isFinite(b)) continue
      const text = /line 2/i.test(lines[0])
        ? parts.slice(2).filter(Boolean).join('\n')
        : parts[2] || parts[3]
      add(a, duration ? a + b : b, text)
    }
  } else if (ext === 'rtf' && /^\{\\rtf/.test(raw)) {
    const plain = raw
      .replace(/\\par\b/g, '\n')
      .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(+n & 65535))
      .replace(/\\[a-z]+-?\d* ?/gi, '')
      .replace(/[{}]/g, '')
      .replace(/\n[ \t]*\n/g, '\n')
    const lines = plain.split('\n')
    for (let i = 0; i < lines.length; i++) {
      const pair = lines[i].match(/(\d+:\d\d:\d\d:\d\d)\s*,\s*(\d+:\d\d:\d\d:\d\d)\s*,\s*(.+)/)
      if (pair) {
        add(clock(pair[1]), clock(pair[2]), pair[3])
        continue
      }
      const m = lines[i].match(
        /(\d{1,3}:\d\d:\d\d[:.]\d{2,3})\s+(?:===>\s+)?(\d{1,3}:\d\d:\d\d[:.]\d{2,3})/
      )
      if (m) {
        const framed = /\b\d+:\s*\d+:\d\d:\d\d\.\d\d\b/.test(lines[i])
        const at = (v: string) => clock(framed ? v.replace('.', ':') : v)
        add(at(m[1]), at(m[2]), lines[i + 1])
      }
    }
    if (!rows.length && /\\pard\s+\d+:\d\d:\d\d:\d\d/.test(raw)) {
      const list = [...plain.matchAll(/(\d{1,3}:\d\d:\d\d:\d\d)\s+([^\n]+)/g)]
      list.forEach((m, i) => add(clock(m[1]), clock(list[i + 1]?.[1]), m[2]))
    }
  } else if (['txt', 'stl', 'sub', 'asc', 'edl', 'c', 'utx'].includes(ext)) {
    if (ext === 'sub' && /^\*PART \d+\*/.test(raw)) {
      const part = raw.split('*END*', 1)[0]
      let last = 0
      for (const m of part.matchAll(/^(\d+:\d\d:\d\d:\d\d)\\(\d+:\d\d:\d\d:\d\d)$/gm)) {
        const a = clock(m[1]),
          b = clock(m[2])
        if (last && b > a) add(a, b, part.slice(last, m.index))
        last = m.index + m[0].length
      }
      return rows
    }
    const hundredths = ext === 'sub' && /:\d\d:\d\d:[3456789]\d\b/.test(raw)
    const frame = (v: string) => clock(hundredths ? v.replace(/:(\d\d)$/, '.$1') : v)
    const lines = raw.split('\n')
    if (ext === 'txt' && /\{Open Caption\}/.test(raw)) {
      for (const line of lines) {
        const m = line.match(/^(\d+:\d\d:\d\d:\d\d)(?:\{[^}]+\})+(.+)$/)
        if (m && line.includes('{Open Caption}')) add(clock(m[1]), NaN, m[2])
      }
      return rows
    }
    if (
      ext === 'txt' &&
      /^\d{1,3}:[0-5]\d\s+[^\n]+$/m.test(raw) &&
      !raw.includes(' --> ') &&
      !/^\d+:\d\d\t\d+:\d\d\t/m.test(raw)
    ) {
      const events: { time: number; text: string }[] = []
      for (const line of lines) {
        const m = line.match(/^(\d{1,3}):([0-5]\d)\s+(.+)/)
        if (m) events.push({ time: +m[1] * 60 + +m[2], text: m[3] })
        else if (events.length && line.trim()) events.at(-1)!.text += '\n' + line
      }
      if (events.length >= 2 && !/^\d+:\d\d\s+[–-]\s+\d+:\d\d/m.test(raw)) {
        // Chapter exports can prepend a synthetic zero marker bearing the first real title.
        if (events[0].time === 0 && events[0].text === events[1].text) events.shift()
        events.forEach((e, i) => add(e.time, events[i + 1]?.time, e.text))
        return rows
      }
    }
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim()
      if (line.length > 32768) continue
      const cols = line.split('\t')
      if (cols.length === 3 && /^\d+:\d\d(?::\d\d)?$/.test(cols[0])) {
        if (Number.isFinite(clock(cols[1]))) {
          add(clock(cols[0]), clock(cols[1]), cols[2])
          continue
        }
        if (Number.isFinite(clock(cols[2]))) {
          add(clock(cols[0]), clock(cols[2]), cols[1])
          continue
        }
      }
      const range = line.match(/^(\d+:[0-5]\d)\s+[–-]\s+(\d+:[0-5]\d)$/)
      if (range) {
        add(clock(range[1]), clock(range[2]), lines[++i])
        continue
      }
      const normal = line
        .replace(/^(\d+)[.:)]\s*(?=\d+[:;]\d\d[:;]\d\d[:;.])/, '')
        .replace(/\b(\d+);(\d\d);(\d\d);/g, '$1:$2:$3:')
        .replace(/^(\d+:\d\d:\d\d):(\d{3,4})\s*[–-]\s*(\d+:\d\d:\d\d):(\d{3,4})$/, '$1.$2 $3.$4')
        .replace(/^(\d+:\d\d:\d\d)\.(\d\d)\s+(\d+:\d\d:\d\d)\.(\d\d)\s+\d\d\.\d\d\s+\d+$/, '$1:$2 $3:$4')
      const m = normal.match(
        /^(?:\d+[\s,]+)?(\d+:\d\d:\d\d(?:[:;]\d\d|\.\d{3,4}))[\s,]+(?:\d\d:\d\d\s+)?(\d+:\d\d:\d\d(?:[:;]\d\d|\.\d{3,4}))(?:[\s,]+(.*))?$/
      )
      if (m) {
        let text = (m[3] || '').replace(/^\d+:\d\d:\d\d\.\d{3}\t/, '')
        if (/^(?:\d+:\d\d:)?\d\d[:;]\d\d(?:\s+\d+)?$/.test(text)) text = ''
        if (/^Durée\b/i.test(text)) text = ''
        if (!text) {
          const group: string[] = []
          while (i + 1 < lines.length && lines[i + 1].trim() && !/^\s*\d+:\d\d:\d\d/.test(lines[i + 1]))
            group.push(lines[++i])
          text = group.join('\n')
        }
        add(frame(m[1]), frame(m[2]), text.replace(/\s*\|\s*/g, '\n'))
      } else if (
        /^\d+:\d\d:\d\d:\d\d$/.test(line) &&
        i > 0 &&
        /^\d+:\d\d:\d\d:\d\d$/.test(lines[i + 1]?.trim())
      ) {
        const numbered = /^(?:\[\d+\]|\d+\.?)$/.test(lines[i - 1].trim())
        add(frame(line), frame(lines[i + 1]), numbered ? lines[i + 2] : lines[i - 1])
        i += numbered ? 2 : 1
      }
    }
  }
  return rows
}
