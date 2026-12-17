import { load } from 'cheerio/slim'
import type { CommentMark, CommentRun } from '../../shared/comments'

const formats = new Map<string, CommentMark>([
  ['b', 'strong'],
  ['strong', 'strong'],
  ['i', 'em'],
  ['em', 'em'],
  ['u', 'u'],
  ['del', 's'],
  ['s', 's'],
  ['strike', 's'],
  ['code', 'code'],
  ['pre', 'code'],
  ['blockquote', 'quote']
])
const faces = new Map(
  Object.entries({
    爱心: '❤️',
    心碎: '💔',
    大笑: '😄',
    可爱: '😊',
    流泪: '😢',
    强: '👍',
    赞: '👍',
    多多大笑: '😄',
    玫瑰: '🌹',
    呲牙: '😁',
    开心: '😄',
    鼓掌: '👏',
    亲亲: '😘',
    音乐: '🎵',
    星星: '⭐',
    比心: '🫶',
    捂脸: '🤦',
    狗头: '🐶',
    色: '😍',
    蛋糕: '🎂'
  })
)

function webLink(raw?: string) {
  if (!raw || raw.length > 1024 || !/^https?:\/\//i.test(raw)) return
  const url = URL.parse(raw)
  if (url && !url.username && !url.password) return url.href
}

// Parse untrusted source markup into inert text runs. No source tag, CSS,
// event handler or embedded image is passed to the renderer.
export function richComment(raw: string) {
  const input = raw
    .slice(0, 12000)
    .replace(/\\n|\r\n?/g, '\n')
    .trim()
  const runs: CommentRun[] = []
  let length = 0
  const append = (text: string, marks: CommentMark[], link?: string, emoji?: string) => {
    if (!text || length >= 2500) return
    const chunk = text.slice(0, 2500 - length)
    length += chunk.length
    if (runs.length >= 300) {
      if (runs.length === 300) runs.push({ text: chunk })
      else runs[300].text += chunk
      return
    }
    runs.push({ text: chunk, marks: marks.length ? marks : undefined, link, emoji })
  }
  const newline = () => {
    if (length && !runs.at(-1)?.text.endsWith('\n')) append('\n', [])
  }
  function inline(value: string, marks: CommentMark[], link?: string) {
    if (link || marks.includes('code')) return append(value, marks, link)
    const tokens =
      /\[([^\]\n]{1,120})\]\((https?:\/\/[^\s()<>]{1,1024})\)|https?:\/\/[^\s<>"，。！？、）]+|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|`([^`\n]+)`|\*([^*\n]+)\*|@[\p{L}\p{N}_.-]{1,48}|#[^#\n]{1,60}#|\[([^\]\n]{1,16})\]/gu
    let at = 0
    for (const m of value.matchAll(tokens)) {
      append(value.slice(at, m.index), marks)
      const [full, label, url, bold, strike, code, italic, face] = m
      if (label) append(label, marks, webLink(url))
      else if (full.startsWith('http')) append(full, marks, webLink(full))
      else if (face) append(full, marks, undefined, faces.get(face))
      else {
        const mark = bold
          ? 'strong'
          : strike
            ? 's'
            : code
              ? 'code'
              : italic
                ? 'em'
                : full[0] === '@'
                  ? 'mention'
                  : 'topic'
        append(bold || strike || code || italic || full, [...marks, mark])
      }
      at = m.index + full.length
      if (length >= 2500) return
    }
    append(value.slice(at), marks)
  }

  if (/<[a-z!/]|&(?:#\w+|[a-z]+);/i.test(input)) {
    const nodes = load(input, {}, false).root().contents().toArray()
    function visit(node: (typeof nodes)[number], marks: CommentMark[], depth: number, link?: string) {
      if (depth > 22 || length >= 2500) return
      if (node.type === 'text') return inline(node.data, marks, link)
      if (
        node.type !== 'tag' ||
        /^(script|style|iframe|object|svg|template|noscript|form)$/.test(node.name)
      )
        return
      const name = node.name
      if (name === 'br') return append('\n', marks)
      if (name === 'img') {
        // 5sing often returns only inline face images, with no alt text.
        // Keep their identity without loading the supplied image URL.
        const face = /\/images\/face\/(\d{1,4})\.gif(?:[?#]|$)/i.exec(node.attribs.src || '')
        return inline(node.attribs.alt || (face ? '[表情' + face[1] + ']' : ''), marks)
      }
      const block = /^(p|div|li|blockquote|pre|h[1-6])$/.test(name)
      if (block) newline()
      if (name === 'li') append('• ', marks)
      const style = formats.get(name)
      const next = style && !marks.includes(style) ? [...marks, style] : marks
      const href = name === 'a' ? webLink(node.attribs.href) : link
      for (const child of node.children) visit(child, next, depth + 1, href)
      if (block) newline()
    }
    for (const node of nodes) visit(node, [], 0)
  } else inline(input, [])
  while (runs.length && !runs.at(-1)!.text.trim()) runs.pop()
  const text = runs
    .map((r) => r.text)
    .join('')
    .trim()
  return { text, runs: runs.some((r) => r.marks || r.emoji || r.link) ? runs : undefined }
}
