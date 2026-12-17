import { extname, join } from 'node:path'
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, writeFile, unlink, rmdir, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'

export const maxFont = 96 * 1024 * 1024
const legacy = [
  'pfb',
  'pfa',
  'pfm',
  'cff',
  'cid',
  't1',
  't42',
  'type1',
  'bdf',
  'pcf',
  'fon',
  'fnt',
  'sfd',
  'pfr',
  'suit',
  'dfont',
  'otb',
  'gsf',
  'pdb',
  'hqx',
  'bin'
]
export const extensions = ['ttf', 'otf', 'ttc', 'otc', 'woff', 'woff2', 'eot', 'svg', 'sfnt', ...legacy]
const align = (n: number) => Math.ceil(n / 4) * 4

// TTC and OTC records point into a shared pool of tables. Rebuild a standalone
// sfnt per face without changing CFF outlines, variations, layout or color data.
export function* collection(data: Buffer) {
  const count = data.readUInt32BE(8)
  if (!count || count > 128) throw Error('collection')
  let total = 0
  for (let face = 0; face < count; face++) {
    const offset = data.readUInt32BE(12 + face * 4)
    const tables = data.readUInt16BE(offset + 4)
    if (!tables || tables > 256) throw Error('tables')
    let size = 12 + 16 * tables
    if (offset + size > data.length) throw Error('header')
    const header = Buffer.from(data.subarray(offset, offset + size))
    const parts: Buffer[] = [header]
    let check = 0
    let name = ''
    for (let i = 0; i < tables; i++) {
      const record = 12 + 16 * i
      const start = header.readUInt32BE(record + 8),
        len = header.readUInt32BE(record + 12)
      if (start + len > data.length || size + align(len) > maxFont) throw Error('table')
      const tag = header.toString('ascii', record, record + 4)
      if (tag === 'head' && len >= 12) check = size + 8
      if (tag === 'name' && len >= 6) {
        const strings = start + data.readUInt16BE(start + 4)
        let score = 0
        for (let j = 0; j < Math.min(data.readUInt16BE(start + 2), 1024); j++) {
          const at = start + 6 + 12 * j
          if (at + 12 > start + len) break
          const lang = data.readUInt16BE(at + 4),
            type = data.readUInt16BE(at + 6)
          if (data.readUInt16BE(at) !== 3 || type !== 4) continue
          const value = strings + data.readUInt16BE(at + 10),
            end = value + data.readUInt16BE(at + 8)
          const rank = lang === 2052 ? 3 : lang === 1033 ? 2 : 1
          if (rank > score && end <= start + len && end - value <= 256) {
            name = new TextDecoder('utf-16be').decode(data.subarray(value, end))
            score = rank
          }
        }
      }
      header.writeUInt32BE(size, record + 8)
      parts.push(data.subarray(start, start + len), Buffer.alloc(align(len) - len))
      size += align(len)
    }
    total += size
    if (!check || total > 384 * 1024 * 1024) throw Error('collection size')
    const bytes = Buffer.concat(parts)
    bytes.writeUInt32BE(0, check)
    let sum = 0
    for (let k = 0; k < size; k += 4) sum = (sum + bytes.readUInt32BE(k)) >>> 0
    bytes.writeUInt32BE((0xb1b0afba - sum) >>> 0, check)
    yield { bytes, name: name || '#' + (face + 1) }
  }
}

// Classic Mac resource forks store each sfnt as a length-prefixed resource.
// Keep all offsets relative to the correct region and ignore non-font resources.
export function* macFonts(data: Buffer) {
  const base = data.readUInt32BE(0),
    map = data.readUInt32BE(4)
  const dataEnd = base + data.readUInt32BE(8),
    mapEnd = map + data.readUInt32BE(12)
  if (dataEnd > data.length || mapEnd > data.length || map + 28 > mapEnd) throw Error('resource')
  const types = map + data.readUInt16BE(map + 24)
  const count = data.readUInt16BE(types) + 1
  if (types + 2 + count * 8 > mapEnd) throw Error('types')
  for (let i = 0; i < count; i++) {
    const entry = types + 2 + i * 8
    if (data.toString('latin1', entry, entry + 4) !== 'sfnt') continue
    const n = data.readUInt16BE(entry + 4) + 1,
      refs = types + data.readUInt16BE(entry + 6)
    if (n > 128 || refs + n * 12 > mapEnd) throw Error('resources')
    let total = 0
    for (let j = 0; j < n; j++) {
      const at = base + data.readUIntBE(refs + 12 * j + 5, 3)
      const len = data.readUInt32BE(at)
      total += len
      if (at + 4 + len > dataEnd || total > maxFont) throw Error('font')
      yield { bytes: data.subarray(at + 4, at + 4 + len), name: '#' + (j + 1) }
    }
    return
  }
  throw Error('no sfnt')
}

const execute = promisify(execFile)
// Only use a known local installation. No shell, PATH lookup or user-provided commands.
async function convertLegacy(data: Buffer, ext: string) {
  const binary = (
    process.platform === 'win32'
      ? [
          'C:/Program Files/FontForgeBuilds/bin/fontforge.exe',
          'C:/Program Files (x86)/FontForgeBuilds/bin/fontforge.exe',
          'C:/Program Files/FontForge/bin/fontforge.exe'
        ]
      : [
          '/usr/bin/fontforge',
          '/usr/local/bin/fontforge',
          '/opt/homebrew/bin/fontforge',
          '/Applications/FontForge.app/Contents/MacOS/FontForge'
        ]
  ).find((x) => existsSync(x))
  if (!binary) throw Error('FontForge')
  const dir = await mkdtemp(join(tmpdir(), 'lm-font-'))
  const input = join(dir, 'input.' + ext),
    out = join(dir, 'output.ttf')
  try {
    await writeFile(input, data, { flag: 'wx' })
    await execute(binary, ['-lang=ff', '-c', 'Open($1); Generate($2)', input, out], {
      windowsHide: true,
      timeout: 15000,
      cwd: dir
    })
    if ((await stat(out)).size > maxFont) throw Error('size')
    return await readFile(out)
  } finally {
    for (const path of [input, out]) await unlink(path).catch(() => {})
    await rmdir(dir).catch(() => {})
  }
}

export async function* fontFaces(data: Buffer, file: string) {
  if (data.length > maxFont || data.length < 12) throw Error('size')
  const tag = data.toString('latin1', 0, 4)
  if (tag === 'ttcf') {
    yield* collection(data)
    return
  }
  let bytes = data
  const ext = extname(file).slice(1).toLowerCase()
  if (['dfont', 'suit'].includes(ext)) {
    try {
      const faces = Array.from(macFonts(data))
      if (faces.length) {
        yield* faces
        return
      }
    } catch {
      /* Other suitcase types can be handled by FontForge. */
    }
  }
  if (tag === 'wOF2' && data.toString('latin1', 4, 8) === 'ttcf') {
    if (data.length < 48 || data.readUInt32BE(16) > maxFont) throw Error('size')
    const { woff2 } = await import('fonteditor-core')
    await woff2.init()
    yield* collection(Buffer.from(woff2.decode(data)))
    return
  }
  if (!['OTTO', 'true', 'wOFF', 'wOF2', '\x00\x01\x00\x00'].includes(tag)) {
    if (data.length > 82 && data.readUInt16LE(34) === 0x504c) {
      const { default: core } = await import('fonteditor-core')
      bytes = Buffer.from(core.eot2ttf(new Uint8Array(data).buffer))
    } else if (data.length <= 4 * 1024 * 1024 && /<svg\b/i.test(data.toString('utf8', 0, 2048))) {
      const text = data.toString('utf8')
      if (!/<font[\s>]/i.test(text) || !/<glyph\s/i.test(text) || /<!ENTITY/i.test(text)) throw Error('svg')
      const { createFont } = await import('fonteditor-core')
      const ttf = createFont(text, { type: 'svg' }).write({ type: 'ttf', toBuffer: true })
      if (typeof ttf === 'string') throw Error('svg')
      bytes = Buffer.from(new Uint8Array(ttf))
    } else if (legacy.includes(ext)) bytes = await convertLegacy(data, ext)
    else throw Error('format')
  }
  yield { bytes, name: '' }
}
