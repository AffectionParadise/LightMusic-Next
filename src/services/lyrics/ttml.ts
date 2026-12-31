import { load } from 'cheerio'
import type { Cue } from './structuredLyrics'
import { ms, cues } from './subtitleTiming'
import { type Line, type Word, timedPart } from '../../core/lyrics'
import { addVocalTrack, fitVocalWords, kanaLanguage, languageKey } from './vocalTrack'

// 音乐 TTML 通常使用绝对时刻，保留音节间空白，将注解排除在唱词之外。
export function ttml(raw: string) {
  const prefix = raw.match(/<([\w.-]+):tt[\s>]/)?.[1]
  const xml = prefix
    ? raw.replace(/(<\/?)([\w.-]+):(tt|body|div|p|span|br)(?=[\s/>])/g, (all, open, name, element) =>
        name === prefix ? open + element : all
      )
    : raw
  const $ = load(xml, { xml: true }),
    rows: Cue[] = []
  const root = $.root().children().first()
  const parameter = (key: string) => root.attr('ttp:' + key) || root.attr(key)
  const number = (key: string, fallback: number) => {
    const v = Number(parameter(key))
    return v > 0 && Number.isFinite(v) ? v : fallback
  }
  const [num, den] = (parameter('frameRateMultiplier') || '1 1').trim().split(/\s+/).map(Number)
  const fps = number('frameRate', 30) * (num > 0 && den > 0 ? num / den : 1)
  const parts = number('subFrameRate', 1)
  const ticks = number('tickRate', parameter('frameRate') ? fps * parts : 1)
  function clock(value?: string) {
    const f = value?.match(/^(\d+):(\d{2}):(\d{2}):(\d+)(?:\.(\d+))?$/)
    if (f)
      return Math.round(
        (+f[1] * 3600 + +f[2] * 60 + +f[3] + (+f[4] + Number(f[5] || 0) / parts) / fps) * 1000
      )
    const u = value?.match(/^(\d+(?:\.\d+)?)([ft])$/)
    return u ? Math.round((+u[1] * 1000) / (u[2] === 'f' ? fps : ticks)) : ms(value)
  }
  const paragraphs = $('body p, body tt\\:p, tt\\:body tt\\:p')
  // 容器定义局部时钟，音乐导出也可能在段内使用绝对音节时间及独立伴唱起点。
  function resolveTimes(node: typeof paragraphs, origin: number, level: number, inherited: boolean) {
    if (level > 64) throw Error('Nested TTML')
    const seq = node.attr('timeContainer') === 'seq'
    const children = node.children('body,div,p,span')
    const inVoice = node.is('p,span')
    const onset = children.filter('[begin]').first().attr('begin')
    const relative =
      !inVoice ||
      seq ||
      !!(
        onset &&
        /^[\d.]+(?:ms|s|f|t)$/.test(onset) &&
        clock(onset) < origin &&
        !children.filter('[begin]').first().is('[ttm\\:role],[role]') &&
        !node.attr('itunes:key')
      )
    let cursor = origin,
      last = origin
    for (const el of children.toArray()) {
      const child = $(el)
      const base = seq ? cursor : relative ? origin : 0
      const begin = clock(child.attr('begin')),
        end = clock(child.attr('end')),
        duration = clock(child.attr('dur'))
      const timed = Number.isFinite(begin)
      const start = timed ? base + begin : seq ? cursor : origin
      const stop = Number.isFinite(end) ? base + end : start + duration
      if (
        timed ||
        (child.is('p') && (seq || inherited || Number.isFinite(duration))) ||
        (seq && child.is('span'))
      )
        child.attr('begin', start + 'ms')
      if (Number.isFinite(stop)) child.attr('end', stop + 'ms')
      const nested = resolveTimes(child, start, level + 1, inherited || timed || seq)
      cursor = Number.isFinite(stop) ? stop : nested
      last = Math.max(cursor, last)
    }
    return last
  }
  resolveTimes(root, 0, 0, false)
  type Track = 'sub' | 'roman' | 'kana'
  type Note = { type: Track; language: string; node: typeof paragraphs }
  const lang = (node: typeof paragraphs) =>
    node.attr('xml:lang') || node.parents('[xml\\:lang]').not('tt').first().attr('xml:lang') || ''
  function annotation(node: typeof paragraphs, role: string): Note | undefined {
    const language = lang(node)
    if (/kana|furigana/i.test(role)) return { type: 'kana', language, node }
    if (/roman|translit/i.test(role)) return { type: kanaLanguage(language) ? 'kana' : 'roman', language, node }
    if (/translat/i.test(role)) return { type: 'sub', language, node }
  }
  const extra = new Map<string, Note[]>()
  $('head [for]').each((_, el) => {
    const node = $(el)
    const key = node.attr('for')!.replace(/^#/, '')
    const role = node.parents().is('transliterations,transliteration,romanizations,romanization')
      ? 'roman' : 'translation'
    const note = annotation(node, role)!
    const list = extra.get(key) ?? []
    if (list.length < 64) list.push(note)
    extra.set(key, list)
  })
  // 按文档顺序累计未加注音的正文长度。同字反复出现时不能从句首查找第一个同字。
  function extractRuby(node: typeof paragraphs) {
    const annotations: { base: string; before: number; reading: string; words?: Word[] }[] = []
    const selector = 'ruby,[tts\\:ruby="container"],[ruby="container"]'
    if (!node.find(selector).length && !node.is(selector)) return annotations
    let count = 0
    function walk(parent: typeof node, depth: number) {
      if (depth > 64) throw Error('Nested ruby')
      if (parent.is(selector)) {
        const words: Word[] = []
        const bases = parent.find('[tts\\:ruby="base"],[ruby="base"],rb').toArray()
          .map(item => $(item).text().replace(/\s+/g, ' ').trim())
        const readings: { text: string; word?: Word }[] = []
        let reading = ''
        for (const el of parent.find('rt,[tts\\:ruby="text"],[ruby="text"]').toArray()) {
          const part = $(el)
          const text = part.text().trim()
          reading += text
          const start = clock(part.attr('begin'))
          const end = clock(part.attr('end'))
          const word = text && start >= 0 && end >= start
            ? { text, startTime: start / 1000, endTime: end / 1000 } : undefined
          if (word) words.push(word)
          readings.push({ text, word })
          part.remove()
        }
        parent.find('rp,[tts\\:ruby="delimiter"],[ruby="delimiter"],[tts\\:ruby="textContainer"],[ruby="textContainer"]').remove()
        const base = parent.text().replace(/\s+/g, ' ').trim()
        if (base && /^[\p{L}\p{M} '’.-]{1,1024}$/u.test(reading)) {
          // 多个底文字段和注音字段一一对应时分开定位。复合词的一对多音节仍保留整词。
          if (bases.length > 1 && bases.length === readings.length && bases.every(Boolean) &&
              bases.join('') === base.replace(/\s/g, '') && readings.every(r => r.text)) {
            for (const [i, piece] of bases.entries()) {
              const { text, word } = readings[i]
              annotations.push({ base: piece, before: i ? 0 : count, reading: text, words: word ? [word] : undefined })
            }
          } else annotations.push({ base, before: count, reading,
            words: words.length && words.map(w => w.text).join('') === reading ? words : undefined })
          count = 0
        } else count += base.replace(/\s/g, '').length
        return
      }
      for (const item of parent.contents().toArray()) {
        if (item.type === 'text') count += item.data.replace(/\s/g, '').length
        else if (item.type === 'tag') walk($(item), depth + 1)
      }
    }
    walk(node, 0)
    return annotations
  }
  // 分别读取主唱、伴唱、翻译或注音时间轴。
  function timedText(node: typeof paragraphs, from: number, until: number, separate: boolean) {
    node.find('br,tt\\:br').replaceWith(' ')
    const spans = node
      .find('[begin]')
      .toArray()
      .flatMap((item) => {
        const word = $(item)
        const begin = clock(word.attr('begin'))
        if (word.find('[begin]').length || !Number.isSafeInteger(begin)) return []
        const end = clock(word.attr('end'))
        return [{ word, begin, end: Number.isFinite(end) ? end : begin + clock(word.attr('dur')) }]
      })
    const own = clock(node.attr('begin'))
    const start =
      separate && spans.length
        ? spans[0].begin
        : Number.isSafeInteger(own)
          ? own
          : (spans[0]?.begin ?? from)
    if (!Number.isSafeInteger(start)) {
      const text = node.text().replace(/\s+/g, ' ').trim()
      if (!text) return
      const voice: Line = { time: -1, text, words: [] }
      return { voice, start: NaN, end: NaN, text }
    }
    let end = clock(node.attr('end'))
    if (!Number.isFinite(end)) end = start + clock(node.attr('dur'))
    const tail = spans.at(-1)?.end
    if ((separate || !Number.isFinite(end)) && tail != null && Number.isFinite(tail)) end = tail
    if (!Number.isFinite(end)) end = until
    spans.forEach(({ word, begin, end: stop }, j) => {
      const finish = Number.isFinite(stop) ? stop : (spans[j + 1]?.begin ?? end)
      word.text('<' + (begin - start) + ',' + (finish > begin ? finish - begin : 0) + '>' + word.text())
    })
    const text = node.text().replace(/\s+/g, ' ').trim()
    const voice = timedPart(start, end, text)
    if (!voice.text.trim()) return
    return { voice, start, end, text }
  }
  const voices: Line[] = []
  const pending: Line[] = []
  const agents = new Map<string, 'start' | 'end'>()
  paragraphs.each((i, el) => {
    const p = $(el)
    const agentOf = (node: typeof p) => node.attr('ttm:agent') || node.attr('agent')
    const roleOf = (node: typeof p) => node.attr('ttm:role') || node.attr('role') || ''
    const bg = (node: typeof p) => /(?:^|\s)x-bg(?:$|\s)/i.test(roleOf(node))
    const owner = agentOf(p) || agentOf(p.parents('[ttm\\:agent],[agent]').first())
    const keyOf = (node: typeof p) => node.attr('itunes:key') || node.attr('xml:id')
    const id = keyOf(p) || 'p' + i
    const from = clock(p.attr('begin')),
      to = clock(p.attr('end'))
    const until = Number.isFinite(to) ? to : from + clock(p.attr('dur'))
    // 读取父节点文本前先提取各声部子树，p 的时间范围可能覆盖两人，包括伴唱的提前进入或拖尾。
    function part(node: typeof p, key: string, separate: boolean) {
      const notes = [...(extra.get(key) ?? [])]
      // 同一种注音可能逐词写在主词内部。先按语言和角色收集片段，继承所在词的时钟；
      // 句级译文、伴唱和元数据中的其他版本仍各自独立。
      const fragments = new Map<string, { note: Note; onset: number; stop: number }[]>()
      node.find('[ttm\\:role],[role]').each((_, child) => {
        const part = $(child)
        const note = annotation(part, roleOf(part))
        if (!note) return
        const owner = part.is('[begin]') ? part : part.parentsUntil(node).filter('span[begin]').first()
        const onset = clock(owner.attr('begin'))
        if (Number.isFinite(onset) && !part.find('[begin]').length) {
          const id = note.type + ':' + languageKey(note.language)
          const list = fragments.get(id) ?? []
          list.push({ note, onset, stop: clock(owner.attr('end')) })
          fragments.set(id, list)
        } else notes.push(note)
        part.remove()
      })
      const rubies = extractRuby(node)
      const parsed = timedText(node, from, until, separate)
      if (!parsed) return
      const { voice, start, end, text } = parsed
      let cursor = 0
      for (const { base, before, reading, words } of rubies) {
        let count = before
        while (cursor < voice.text.length && count > 0) {
          if (!/\s/.test(voice.text[cursor])) count--
          cursor++
        }
        const at = voice.text.indexOf(base, cursor)
        if (at < 0) continue
        cursor = at + base.length
        ;(voice.furigana ??= []).push({ start: at, end: cursor, reading, ...(words && { words }) })
      }
      voice.id = key
      voice.agent = agentOf(node) ?? owner
      for (const note of notes) {
        const track = timedText(note.node.clone(), start, end, true)?.voice
        if (track) addVocalTrack(voice, note.type, track, note.language)
      }
      for (const list of fragments.values()) {
        const { type, language } = list[0].note
        const parts: Word[] = []
        let previous = -1
        for (const [i, { note, onset, stop }] of list.entries()) {
          const value = note.node.text().replace(/\s+/g,' ')
          if (!value.trim()) continue
          if (onset < previous) {
            parts.length = 0
            break
          }
          const tail = Number.isFinite(stop) ? stop : (list[i+1]?.onset ?? end)
          parts.push({ text: value, startTime: onset / 1000, endTime: (tail >= onset ? tail : onset) / 1000 })
          previous = onset
        }
        if (!parts.length) {
          // 倒序片段不伪造时钟，仍保留文档顺序的全部读音。
          const full = list.map(item => item.note.node.text()).join('').replace(/\s+/g,' ').trim()
          addVocalTrack(voice,type,{ text:full, time:voice.time, words:[] },language)
          continue
        }
        parts[0].text = parts[0].text.trimStart()
        const last = parts.at(-1)!
        last.text = last.text.trimEnd()
        const role = type === 'sub' ? 'translation' : type === 'roman' ? 'romanization' : 'kana'
        const complete = voice.alternateTexts?.find(t =>
          t.role === role && languageKey(t.language ?? '') === languageKey(language))
        const value = complete?.text ?? parts.map(p => p.text).join('')
        const words = fitVocalWords(value, parts)
        if (words) addVocalTrack(voice, type, { time: parts[0].startTime, endTime: last.endTime, text: value, words }, language)
      }
      return { voice, cue: { start, end, text, translation: voice.sub, roman: voice.roman, kana: voice.kana } }
    }
    const backing: Line[] = []
    const layers = p
      .find('*')
      .filter((_, child) => bg($(child)))
      .toArray()
    for (const [j, child] of layers.entries()) {
      const layer = $(child)
      const item = part(layer, keyOf(layer) ?? id + '-bg' + j, true)
      if (item) backing.push(item.voice)
      layer.remove()
    }
    const main = part(p, id, backing.length > 0)
    if (!main || bg(p)) {
      // 独立 x-bg 段落可能早于首句主唱，也可能只是无主唱文本的容器。
      const prev = voices.at(-1)
      const target = prev ? (prev.backing ??= []) : pending
      if (main) target.push(main.voice)
      target.push(...backing)
      return
    }
    const line = main.voice
    if (pending.length || backing.length) line.backing = [...pending.splice(0), ...backing]
    voices.push(line)
    rows.push(main.cue)
  })
  // 仅含伴唱的文件也可提供可读的定时文本。
  for (const voice of pending) {
    voices.push(voice)
    rows.push({
      start: Math.round(voice.time * 1000),
      end: Math.round((voice.endTime ?? NaN) * 1000),
      text: voice.text,
      translation: voice.sub,
      roman: voice.roman
    })
  }
  for (const lead of voices)
    for (const part of [lead, ...(lead.backing ?? [])]) {
      if (part.agent && !agents.has(part.agent)) agents.set(part.agent, agents.size % 2 ? 'end' : 'start')
    }
  if (agents.size > 1)
    for (const lead of voices) {
      lead.side = lead.agent ? agents.get(lead.agent) : undefined
      for (const part of lead.backing ?? []) part.side = (part.agent && agents.get(part.agent)) || lead.side
    }
  return {
    ...cues(rows),
    rawTtml: raw,
    voices: voices.some((v) => v.time < 0) ? voices : voices.sort((a, b) => a.time - b.time)
  }
}
