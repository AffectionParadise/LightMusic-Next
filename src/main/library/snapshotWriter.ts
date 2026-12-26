import { existsSync, renameSync } from 'node:fs'
import { copyFile, unlink, writeFile } from 'node:fs/promises'
import { setImmediate as yieldLoop } from 'node:timers/promises'
import { costs } from '../diagnostics/performance'

// Bound encoded bytes as well as row count. Split oversized individual
// records only at Unicode boundaries so separate UTF-8 writes round-trip.
const budget = 256 * 1024
function* pieces(text: string): Generator<string> {
  if (text.length <= budget / 3 || Buffer.byteLength(text) <= budget) {
    yield text
    return
  }
  for (let i = 0; i < text.length;) {
    let end = Math.min(text.length, i + Math.floor(budget / 3))
    if (end < text.length && /[\ud800-\udbff]/.test(text[end - 1])) end--
    yield text.slice(i, end)
    i = end
  }
}

function* field(value: unknown): Generator<string> {
  if (value && typeof value === 'object' && 'toJSON' in value && typeof value.toJSON === 'function')
    value = value.toJSON()
  if (Array.isArray(value)) {
    yield '['
    for (let i = 0; i < value.length;) {
      if (i) yield ','
      // A single list may contain the entire catalog. Splitting its already
      // encoded string would still block the main thread for that whole list.
      const item = value[i]
      if (Array.isArray(item) || Array.isArray(item?.ids) || Array.isArray(item?.queue)) {
        yield* field(item)
        i++
      } else {
        let end = Math.min(i + 128, value.length)
        for (let j = i + 1; j < end; j++) {
          const next = value[j]
          if (Array.isArray(next) || Array.isArray(next?.ids) || Array.isArray(next?.queue)) end = j
        }
        yield* pieces(JSON.stringify(value.slice(i, end)).slice(1, -1))
        i = end
      }
    }
    yield ']'
  } else if (value && typeof value === 'object') {
    yield '{'
    let comma = ''
    for (const key in value) {
      if (!Object.hasOwn(value, key)) continue
      const v = (value as Record<string, unknown>)[key]
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue
      yield* pieces(comma + JSON.stringify(key) + ':')
      yield* field(v)
      comma = ','
    }
    yield '}'
  } else yield* pieces(JSON.stringify(value))
}

function* serialize(
  snapshot: Record<string, unknown>,
  data: Record<string, unknown>,
  retained: Iterable<string>
): Generator<string> {
  yield '{'
  let comma = ''
  for (const [key, value] of Object.entries(snapshot)) {
    if (value === undefined) continue
    yield comma + JSON.stringify(key) + ':'
    yield* field(value)
    comma = ','
  }
  yield comma + '"data":{'
  const seen = new Set<string>()
  comma = ''
  let n = 0
  for (const id of retained) {
    // Even a long run of duplicate history IDs has to yield.
    if (++n % 512 === 0) yield ''
    if (seen.has(id) || !Object.hasOwn(data, id) || data[id] === undefined) continue
    seen.add(id)
    yield* pieces(comma + JSON.stringify(id) + ':' + JSON.stringify(data[id]))
    comma = ','
  }
  yield '}}'
}

export function* libraryChunks(
  snapshot: Record<string, unknown>,
  data: Record<string, unknown>,
  retained: Iterable<string>
): Generator<string> {
  let bytes = 0, block = '', started = performance.now()
  for (const part of serialize(snapshot, data, retained)) {
    const size = Buffer.byteLength(part)
    if (bytes + size > budget || performance.now() - started >= 4) {
      yield block
      started = performance.now()
      bytes = 0
      block = ''
    }
    block += part
    bytes += size
  }
  if (block) yield block
}

// A later edit, synchronous exit save, or rollback can invalidate an in-flight
// save. Only publish a fully flushed snapshot of the current generation.
export class SnapshotWriter {
  private generation = 0
  private pending = Promise.resolve()
  cancel() {
    this.generation++
  }
  save(file: string, build: () => Iterable<string>) {
    const token = ++this.generation
    const current = () => token === this.generation
    const next = this.pending.then(async () => {
      if (!current()) return false
      const temp = file + '.saving',
        backup = temp + '.bak'
      async function* chunks() {
        const iterator = build()[Symbol.iterator]()
        // Keep the CPU slice small without paying a thread-pool round trip
        // for every slice on a busy disk. Only one write is outstanding.
        let block: Buffer[] = [], bytes = 0, started = performance.now()
        try {
          while (current()) {
            const end = costs?.start('save.encode')
            const result = iterator.next()
            if (!result.done && current() && result.value) {
              const part = Buffer.from(result.value)
              block.push(part)
              bytes += part.byteLength
            }
            end?.()
            if (!current()) break
            if (bytes && (result.done || bytes >= 1024 * 1024)) {
              const packet = block.length === 1 ? block[0] : Buffer.concat(block, bytes)
              block = []
              bytes = 0
              yield packet
              started = performance.now()
            } else if (!result.done && performance.now() - started >= 4) {
              await yieldLoop()
              started = performance.now()
            }
            if (result.done) break
          }
        } finally {
          iterator.return?.()
        }
      }
      try {
        await writeFile(temp, chunks(), { flush: true })
        if (!current()) return false
        if (existsSync(file)) {
          await copyFile(file, backup)
          if (!current()) return false
          renameSync(backup, file + '.bak')
        }
        renameSync(temp, file)
        return true
      } finally {
        await Promise.allSettled([unlink(temp), unlink(backup)])
      }
    })
    this.pending = next.then(() => {}, () => {})
    return next
  }
}
