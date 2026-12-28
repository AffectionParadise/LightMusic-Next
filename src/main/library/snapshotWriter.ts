import { pipeline } from 'node:stream/promises'
import { createReadStream, createWriteStream, existsSync, renameSync } from 'node:fs'
import { copyFile, open, unlink, type FileHandle } from 'node:fs/promises'
import { setImmediate as yieldLoop } from 'node:timers/promises'
import { costs } from '../diagnostics/performance'

// 同时限制编码字节数和行数。单条过长时仅在 Unicode 字符边界拆分，保证多次 UTF-8 写入可还原。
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
      // 单列表可能包含整个曲库，若编码后才分割字符串，主线程仍会在整表编码期间阻塞。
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
    // 大量连续重复的历史标识也须让出执行权。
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

// 普通文件单次写入可能不足一个向量，仅按确认的字节数推进，包括末尾未完成的 UTF-8 序列。
export async function writeBuffers(handle: Pick<FileHandle, 'writev'>, block: Buffer[]) {
  const end = costs?.start('save.write')
  while (block.length) {
    let { bytesWritten } = await handle.writev(block)
    if (!bytesWritten) throw new Error('Snapshot write made no progress')
    let i = 0
    while (i < block.length && bytesWritten >= block[i].length) bytesWritten -= block[i++].length
    if (i === block.length) break
    block = block.slice(i)
    if (bytesWritten) block[0] = block[0].subarray(bytesWritten)
  }
  end?.()
}

// 后续编辑、同步退出保存或回滚可能使写入中的保存失效，仅发布当前版本已全部落盘的快照。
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
      const write = async () => {
        const handle = await open(temp, 'w')
        let writing: Promise<void> | undefined
        let failure: { reason: unknown } | undefined
        try {
          const iterator = build()[Symbol.iterator]()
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
              if (!current() || failure) break
              // 上一组交给系统写入时编码下一组。仅一个写入操作持有文件偏移，避免再复制整份数据。
              if (bytes && (result.done || bytes >= 1024 * 1024)) {
                await writing
                if (failure || !current()) break
                writing = writeBuffers(handle, block).catch(reason => { failure = { reason } })
                block = []
                bytes = 0
              }
              if (result.done) break
              if (performance.now() - started >= 4) {
                await yieldLoop()
                started = performance.now()
              }
            }
          } finally {
            iterator.return?.()
          }
          await writing
          if (failure) throw failure.reason
          if (current()) {
            const end = costs?.start('save.flush')
            await handle.sync()
            end?.()
          }
        } finally {
          await writing
          await handle.close()
        }
      }
      try {
        const hasPrevious = existsSync(file)
        const backupPrevious = async () => {
          if (!hasPrevious) return
          const end = costs?.start('save.backup')
          // CopyFileW 可能阻止退出时同步写入源文件，Node 流则共享访问。
          // 已取消版本待两项操作均结束后丢弃未完成的备份。
          if (process.platform === 'win32')
            await pipeline(createReadStream(file, { highWaterMark: budget }), createWriteStream(backup))
          else await copyFile(file, backup)
          end?.()
        }
        // 两项操作都结束后才能发布文件。已取消版本不得清理后续版本的临时文件。
        const results = await Promise.allSettled([write(), backupPrevious()])
        for (const result of results) if (result.status === 'rejected') throw result.reason
        if (!current()) return false
        if (hasPrevious) renameSync(backup, file + '.bak')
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
