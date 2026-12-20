import { existsSync, renameSync } from 'node:fs'
import { copyFile, unlink, writeFile } from 'node:fs/promises'

// Slice the large vectors as well as the track dictionary. A frozen JSON
// string for an entire library can cost more than the live JS objects.
function* field(value: unknown): Generator<string> {
  if (Array.isArray(value)) {
    yield '['
    for (let i = 0; i < value.length; i += 1024) {
      if (i) yield ','
      yield JSON.stringify(value.slice(i, i + 1024)).slice(1, -1)
    }
    yield ']'
  } else if (value && typeof value === 'object') {
    yield '{'
    let comma = ''
    for (const [key, v] of Object.entries(value)) {
      if (v === undefined) continue
      yield comma + JSON.stringify(key) + ':'
      yield* field(v)
      comma = ','
    }
    yield '}'
  } else yield JSON.stringify(value)
}

export function* libraryChunks(
  snapshot: Record<string, unknown>,
  data: Record<string, unknown>,
  retained: Set<string>
): Generator<string> {
  const { lists, queue, queueSave, ...small } = snapshot
  yield JSON.stringify(small).slice(0, -1)
  yield ',"lists":['
  let comma = ''
  for (const list of lists as unknown[]) {
    yield comma
    yield* field(list)
    comma = ','
  }
  yield '],"queue":'
  yield* field(queue)
  if (queueSave) {
    yield ',"queueSave":'
    yield* field(queueSave)
  }
  yield ',"data":{'
  let block = ''
  comma = ''
  for (const id of retained) {
    if (!Object.hasOwn(data, id) || data[id] === undefined) continue
    block += comma + JSON.stringify(id) + ':' + JSON.stringify(data[id])
    comma = ','
    if (block.length >= 256 * 1024) {
      yield block
      block = ''
    }
  }
  yield block + '}}'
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
      if (!current()) return
      const temp = file + '.saving',
        backup = temp + '.bak'
      function* chunks() {
        for (const chunk of build()) {
          if (!current()) return
          if (chunk) yield chunk
        }
      }
      try {
        await writeFile(temp, chunks(), { flush: true })
        if (!current()) return
        if (existsSync(file)) {
          await copyFile(file, backup)
          if (!current()) return
          renameSync(backup, file + '.bak')
        }
        renameSync(temp, file)
      } finally {
        await Promise.allSettled([unlink(temp), unlink(backup)])
      }
    })
    this.pending = next.catch(() => {})
    return next
  }
}
