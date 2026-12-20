import { randomInt } from 'node:crypto'
import { DOMParser } from '@xmldom/xmldom'
import type { Local } from '../../shared/model'
import type { SheetResult } from '../../shared/sheets'
import { obj, responseBytes } from '../media/remote'

type Clip = { mix: string; url: string }
const previews = new WeakMap<Local, Map<string, Clip>>()

// These are lists of chord names, with no note durations or bar positions.
export function chordSets(row: Record<string, unknown>) {
  const names = (v: unknown) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v
              .slice(0, 64)
              .filter(
                (name): name is string =>
                  typeof name === 'string' && /^[A-G][a-zA-G0-9#():/,+°♭♯-]{0,26}$/.test(name)
              )
          )
        ]
      : []
  const basic = names(row.basis_chord)
  const advanced = names(row.forward_chord)
  if (basic.length || advanced.length) return { basic, advanced }
}

export function registerClips(track: Local, mix: string) {
  const handles = new Map<string, Clip>()
  previews.set(track, handles)
  return (files: unknown, instrument: number) => {
    const levels = []
    for (const level of [0, 1, 2]) {
      const url = obj(obj(files)[level]).clip_url
      if (
        typeof url !== 'string' ||
        !/^https:\/\/opern\.kugou\.com\/v1\/qupu\/musicxml_clip\?filename=[\w-]{10,256}&instruments=[1-4]$/.test(
          url
        ) ||
        !url.endsWith('=' + instrument)
      )
        continue
      const id = String(randomInt(1e12, 1e13))
      handles.set(id, { mix, url })
      levels.push({ id, level })
    }
    return levels
  }
}

// Remove only the standard external MusicXML declaration. No external files,
// custom entities, stylesheets or embedded web content are needed to draw notes.
function musicXml(bytes: Buffer) {
  const invalid = (): never => {
    throw Error('Invalid sheet preview')
  }
  const xml = new TextDecoder('utf-8', { fatal: true })
    .decode(bytes)
    .replace(/^\s*<\?xml\s+version=['"]1\.0['"](?:\s+encoding=['"]utf-8['"])?\s*\?>/i, '')
    .replace(
      /^\s*<!DOCTYPE score-partwise PUBLIC "-\/\/Recordare\/\/DTD MusicXML [\d.]+ Partwise\/\/EN" "https?:\/\/www\.musicxml\.org\/dtds\/partwise\.dtd">/,
      ''
    )
    .trim()
  if (!xml.startsWith('<score-partwise') || /<\?|<!|(?:https?|data|javascript|file):|url\s*\(/i.test(xml))
    invalid()
  let depth = 0,
    elements = 0
  for (const tag of xml.matchAll(/<([^<>]+)>/g)) {
    if (++elements > 80000) invalid()
    if (tag[1].startsWith('/')) depth--
    else if (!tag[1].endsWith('/')) depth++
    if (depth < 0 || depth > 40) invalid()
  }
  if (depth !== 0) invalid()
  const doc = new DOMParser({ onError: invalid }).parseFromString(xml, 'application/xml')
  if (doc.documentElement?.tagName !== 'score-partwise') invalid()
  let parts = 0,
    measures = 0,
    notes = 0
  for (const el of Array.from(doc.getElementsByTagName('*'))) {
    if (
      el.namespaceURI ||
      /^(?:script|image|link|iframe|object|embed|svg|style|audio|video)$/i.test(el.tagName)
    )
      invalid()
    for (const attr of Array.from(el.attributes)) {
      if (
        !/^[a-z][\w-]*$/i.test(attr.name) ||
        /^(?:on|href|src|style|xmlns)/i.test(attr.name) ||
        /(?:https?|data|javascript|file):|url\s*\(/i.test(attr.value) ||
        attr.value.length > 512
      )
        invalid()
    }
    if (el.tagName === 'part' && (el.parentNode !== doc.documentElement || ++parts > 12)) invalid()
    if (el.tagName === 'measure' && (el.parentNode?.nodeName !== 'part' || ++measures > 400)) invalid()
    if (el.tagName === 'note' && (el.parentNode?.nodeName !== 'measure' || ++notes > 4000)) invalid()
    if (['staves', 'staff-lines', 'frame-strings', 'frame-frets'].includes(el.tagName)) {
      const n = Number(el.textContent)
      if (!Number.isSafeInteger(n) || n < 1 || n > 32) invalid()
    }
  }
  if (!notes || !parts || !measures || doc.getElementsByTagName('part-list').length !== 1) invalid()
  return xml
}

export async function scorePreview(track: Local, mix: string, key: string): Promise<SheetResult> {
  const entry = previews.get(track)?.get(key)
  if (!entry || entry.mix !== mix) throw Error('Unknown sheet')
  const res = await fetch(entry.url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(7500)
  })
  if (
    !/^(?:application\/(?:octet-stream|xml|vnd\.recordare\.musicxml\+xml)|text\/xml)(?:;|$)/i.test(
      res.headers.get('content-type') || ''
    )
  ) {
    await res.body?.cancel()
    throw Error('Invalid sheet preview')
  }
  const bytes = await responseBytes(res, 2 * 1024 * 1024)
  return { rows: [], images: [], musicXml: musicXml(bytes) }
}
