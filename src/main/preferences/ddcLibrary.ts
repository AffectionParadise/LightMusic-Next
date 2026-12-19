import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, writeFile, rename, rm, stat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  ddcPath,
  ddcRevision,
  ddcSize,
  ddcSections,
  parseVdc,
  vdcLimit,
  validDdcId,
  type DdcEntry,
  type DdcReply,
  type DdcRequest
} from '../../shared/ddc'

const original = 'ffe69cae85cd41473925f826d92da345c98dac9b48e945477795b502d03601f6'
const urls = [
  'https://raw.githubusercontent.com/vipersaudio/viper4android_fx/' + ddcRevision + '/' + ddcPath,
  'https://cdn.jsdelivr.net/gh/vipersaudio/viper4android_fx@' + ddcRevision + '/' + ddcPath
]
const digest = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex')
const verified = (data: Uint8Array) => data.byteLength === ddcSize && digest(data) === original
type Transport = (url: string, signal: AbortSignal) => Promise<Response>

function validRequest(value: unknown): value is DdcRequest {
  if (typeof value === 'string') return ['load', 'cancel', 'download', 'remove'].includes(value)
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const v = value as Record<string, unknown>
  const n = Object.keys(v).length
  if (v.action === 'import')
    return n === 2 && v.bytes instanceof Uint8Array && v.bytes.byteLength === ddcSize
  if (v.action === 'forget') return n === 2 && validDdcId(v.id) && v.id.startsWith('vdc:')
  return (
    v.action === 'vdc' &&
    n === 3 &&
    typeof v.name === 'string' &&
    v.name.length <= 120 &&
    /^[^\\/\x00-\x1f]+\.vdc$/i.test(v.name) &&
    typeof v.text === 'string' &&
    Buffer.byteLength(v.text) <= vdcLimit
  )
}

async function requestOriginal(fetch: Transport, stop: AbortSignal) {
  for (const url of urls) {
    if (stop.aborted) break
    const signal = AbortSignal.any([stop, AbortSignal.timeout(13000)])
    try {
      const response = await fetch(url, signal)
      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {})
        continue
      }
      const reader = response.body.getReader()
      const bytes = new Uint8Array(ddcSize)
      let offset = 0
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          if (offset + value.byteLength > bytes.length) throw Error('Too large')
          bytes.set(value, offset)
          offset += value.byteLength
        }
      } finally {
        await reader.cancel().catch(() => {})
      }
      if (offset === ddcSize && verified(bytes)) return bytes
    } catch {
      /* Both fixed endpoints must return the exact pinned file. */
    }
  }
  return null
}

// Only a byte-for-byte match to the published snapshot reaches SQLite.
// Open our own exclusively created private copy, not an arbitrary file path.
async function unpack(dir: string, bytes: Uint8Array, install: boolean, signal?: AbortSignal) {
  if (!verified(bytes)) throw Error('Invalid DDC source')
  const { DatabaseSync } = await import('node:sqlite')
  const temp = join(dir, randomUUID() + '.db')
  await writeFile(temp, bytes, { flag: 'wx', mode: 0o600 })
  try {
    const db = new DatabaseSync(temp, { readOnly: true, allowExtension: false })
    let entries: DdcEntry[]
    try {
      const rows = db
        .prepare(
          'SELECT ID, Company, Model, SR_44100_Coeffs, SR_48000_Coeffs FROM DDCData ORDER BY Company COLLATE NOCASE, Model COLLATE NOCASE'
        )
        .all()
      entries = rows.map((r) => ({
        id: 'stock:' + String(r.ID).trim(),
        brand: String(r.Company).trim(),
        model: String(r.Model).trim(),
        at44: ddcSections(String(r.SR_44100_Coeffs)),
        at48: ddcSections(String(r.SR_48000_Coeffs))
      }))
    } finally {
      db.close()
    }
    signal?.throwIfAborted()
    if (install) await rename(temp, join(dir, 'ViPERDDC.db'))
    return entries
  } finally {
    await rm(temp, { force: true })
  }
}

function personal(name: string, text: string): DdcEntry {
  return {
    id: 'vdc:' + digest(text),
    brand: 'VDC',
    model: name.slice(0, -4).trim() || 'VDC',
    ...parseVdc(text)
  }
}

export function ddcService(profile: string, fetch: Transport) {
  const dir = join(profile, 'ddc')
  const file = join(dir, 'ViPERDDC.db')
  const customFile = (id: string) => join(dir, id.slice(4) + '.json')
  let busy = false,
    loaded = false,
    damaged = false
  let cancel: AbortController | undefined
  let stock: DdcEntry[] = []
  const custom = new Map<string, DdcEntry>()
  const result = (added?: string): DdcReply => ({ entries: [...custom.values(), ...stock], damaged, added })
  async function load() {
    if (loaded) return
    const files = await readdir(dir).catch((e: NodeJS.ErrnoException) => {
      if (e.code === 'ENOENT') return [] as string[]
      throw e
    })
    if (files.includes('ViPERDDC.db')) {
      if ((await stat(file)).size === ddcSize) {
        const bytes = await readFile(file)
        if (verified(bytes)) stock = await unpack(dir, bytes, false)
        else damaged = true
      } else damaged = true
    }
    for (const f of files.filter((x) => /^[a-f0-9]{64}\.json$/.test(x)).slice(0, 128)) {
      try {
        const path = join(dir, f)
        if ((await stat(path)).size > vdcLimit * 6 + 1024) continue
        const item: unknown = JSON.parse(await readFile(path, 'utf8'))
        if (!validRequest(item) || typeof item === 'string' || item.action !== 'vdc') continue
        const entry = personal(item.name, item.text)
        if (customFile(entry.id) === path) custom.set(entry.id, entry)
      } catch {
        /* A damaged local file must not disable other devices. */
      }
    }
    loaded = true
  }
  return async (request: unknown): Promise<DdcReply> => {
    if (!validRequest(request)) return { error: 'invalid' }
    if (request === 'cancel') {
      cancel?.abort()
      return { error: 'canceled' }
    }
    if (busy) return { error: 'busy' }
    busy = true
    if (request === 'download') cancel = new AbortController()
    try {
      await load()
      if (request === 'load') return result()
      if (request === 'remove') {
        await rm(file, { force: true })
        stock = []
        damaged = false
        return result()
      }
      if (request === 'download' || request.action === 'import') {
        const source = request === 'download' ? await requestOriginal(fetch, cancel!.signal) : request.bytes
        if (cancel?.signal.aborted) return { error: 'canceled' }
        if (!source) return { error: 'network' }
        if (!verified(source)) return { error: 'invalid' }
        await mkdir(dir, { recursive: true })
        stock = await unpack(dir, source, true, cancel?.signal)
        damaged = false
        return result()
      }
      if (request.action === 'forget') {
        await rm(customFile(request.id), { force: true })
        custom.delete(request.id)
        return result()
      }
      let entry: DdcEntry
      try {
        entry = personal(request.name, request.text)
      } catch {
        return { error: 'invalid' }
      }
      if (custom.size >= 128 && !custom.has(entry.id)) return { error: 'limit' }
      await mkdir(dir, { recursive: true })
      const temp = join(dir, randomUUID() + '.tmp')
      try {
        await writeFile(temp, JSON.stringify(request), { flag: 'wx', mode: 0o600 })
        await rename(temp, customFile(entry.id))
      } finally {
        await rm(temp, { force: true })
      }
      custom.set(entry.id, entry)
      return result(entry.id)
    } catch {
      return { error: cancel?.signal.aborted ? 'canceled' : 'disk' }
    } finally {
      busy = false
      cancel = undefined
    }
  }
}
