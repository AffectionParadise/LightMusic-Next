import { load } from 'cheerio'
import { DatabaseSync } from 'node:sqlite'
import { choose, plainBook, rtfText } from './songBooks'
import { projectEntry } from './singingImports'
import { decodeSongText } from './lyricEncoding'

function value(v: unknown) {
  return v instanceof Uint8Array ? decodeSongText(Buffer.from(v)) : typeof v === 'string' ? v : ''
}
function database(data: Buffer) {
  if (data.toString('ascii', 0, 16) !== 'SQLite format 3\0') throw Error('Unsupported song database')
  const db = new DatabaseSync(':memory:', { allowExtension: false })
  try {
    db.deserialize(data)
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON; PRAGMA temp_store=MEMORY;')
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_schema WHERE type IN ('trigger','view') OR upper(sql) LIKE 'CREATE VIRTUAL%' LIMIT 1"
        )
        .get()
    )
      throw Error('Unsupported database schema')
    return db
  } catch (e) {
    db.close()
    throw e
  }
}

export function songDatabase(buf: Buffer, ext: string, title: string, companion?: Buffer) {
  if (ext === 'db' && companion && buf.readUInt16LE(2) === 2048) return paradox(buf, companion, title)
  const db = database(ext === 'ewsx' ? projectEntry(buf, 'main.db') : buf)
  try {
    if (ext === 'ewsx') {
      const row = choose(
        db.prepare('SELECT rowid,title FROM presentation WHERE presentation_type=6 LIMIT 10001').all(),
        title,
        (r) => String(r.title)
      )
      const slides = db
        .prepare(
          'SELECT t.rtf FROM element e JOIN slide s ON e.slide_id=s.rowid JOIN resource_text t ON t.resource_id=e.foreground_resource_id WHERE e.element_type=6 AND e.element_style_type=4 AND s.presentation_id=? ORDER BY s.order_index LIMIT 2000'
        )
        .all(row.rowid)
      return plainBook(slides.map((r) => rtfText(value(r.rtf))).join('\n'))
    }
    if (companion) {
      const row = choose(db.prepare('SELECT rowid,title FROM song LIMIT 10001').all(), title, (r) =>
        String(r.title)
      )
      const other = database(companion)
      try {
        return plainBook(
          rtfText(
            value(other.prepare('SELECT words FROM word WHERE song_id=? LIMIT 1').get(row.rowid)?.words)
          )
        )
      } finally {
        other.close()
      }
    }
    const row = choose(db.prepare('SELECT id,title FROM songs LIMIT 10001').all(), title, (r) =>
      String(r.title)
    )
    const body = value(db.prepare('SELECT lyrics FROM songs WHERE id=?').get(row.id)?.lyrics)
    const $ = load(body, { xml: true })
    return plainBook(
      $('verse')
        .toArray()
        .map((e) => $(e).text())
        .join('\n')
    )
  } finally {
    db.close()
  }
}

function paradox(db: Buffer, memo: Buffer, title: string) {
  const stride = db.readUInt16LE(0),
    blockSize = db[5] * 1024,
    n = db.readUInt16LE(33)
  if (stride < 10 || blockSize < 1024 || blockSize > 4096 || n > 255) throw Error('Bad song table')
  const names = db.toString('latin1', 385 + 6 * n, 2048).split('\0', n)
  let offset = 0
  const columns = new Map(
    names.map((name, i) => {
      const size = db[121 + i * 2],
        start = offset
      offset += size
      return [name, { size, start }]
    })
  )
  const name = columns.get('Title'),
    lyrics = columns.get('Words')
  if (!name || !lyrics || lyrics.size < 10 || offset > stride) throw Error('Bad songs schema')
  const seen = new Set<number>(),
    items: { title: string; at: number }[] = []
  let block = db.readUInt16LE(14)
  while (block) {
    if (seen.has(block)) throw Error('Cyclic database')
    seen.add(block)
    const p = 2048 + (block - 1) * blockSize
    block = db.readUInt16LE(p)
    const length = db.readInt16LE(p + 4) + stride
    if (length + 6 > blockSize || p + 6 + length > db.length) throw Error('Invalid data block')
    for (let j = p + 6; j + stride <= p + 6 + length; j += stride) {
      const label = db.subarray(j + name.start, j + name.start + name.size)
      items.push({ title: decodeSongText(label).split('\0')[0], at: j + lyrics.start + lyrics.size - 10 })
    }
  }
  const { at } = choose(items, title, (r) => r.title)
  const index = db.readUInt32LE(at),
    base = index - (index & 255),
    count = db.readUInt32LE(at + 4)
  const start =
    memo[base] === 2
      ? base + 9
      : memo[base] === 3 && (index & 255) < 64
        ? base + memo[base + 12 + 5 * (index & 255)] * 16
        : NaN
  if (!Number.isSafeInteger(start) || start + count > memo.length) throw Error('Invalid lyrics memo')
  return plainBook(rtfText(decodeSongText(memo.subarray(start, start + count))))
}

export async function accessBook(buf: Buffer, title: string) {
  const { default: Reader } = await import('mdb-reader')
  const db = new Reader(buf)
  const tables = db.getTableNames({ normalTables: true, systemTables: false, linkedTables: false })
  function rows(name: string) {
    if (!tables.includes(name)) throw Error('Not a local song table')
    const table = db.getTable(name)
    if (table.rowCount > 50000) throw Error('Oversized song table')
    return table.getData({ rowLimit: 50000 })
  }
  if (tables.includes('__SONGDATA')) {
    const fields = rows('__SONGDATA')
    const song = choose(
      fields.filter((r) => r.Field === 'TITLE'),
      title,
      (r) => value(r.Value)
    )
    return plainBook(
      value(fields.find((r) => r.ID === song.ID && r.Field === 'LYRICS')?.Value).replaceAll('&crlf;', '\n')
    )
  }
  if (tables.includes('Verses')) {
    const song = choose(rows('Songs'), title, (r) => value(r.Title))
    return plainBook(
      rows('Verses')
        .filter((r) => r.Record === song.Record)
        .sort((a, b) => Number(a.Type) - Number(b.Type) || Number(a.Number) - Number(b.Number))
        .map((r) => value(r.Text))
        .join('\n')
    )
  }
  const song = choose(rows('Song'), title, (r) => value(r.Title))
  const version = rows('Lyrics')
    .filter((r) => r.SongID === song.ID && Number(r.Type) < 2)
    .sort((a, b) => Number(b.Type) - Number(a.Type))[0]
  return plainBook(rtfText(value(version?.Lyrics)))
}
