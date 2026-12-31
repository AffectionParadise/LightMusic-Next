import { expect, it } from 'vitest'
import { WebmWriter } from '../../src/services/media/webmWriter'

function sink(limit = Infinity) {
  const bytes = Buffer.alloc(200000)
  const abort = new AbortController()
  let calls = 0
  const writer = new WebmWriter(async (data, offset, size, at) => {
    calls++
    return { bytesWritten: data.copy(bytes, at, offset, offset + Math.min(size, limit)) }
  }, abort.signal)
  return { writer, bytes, abort, calls: () => calls }
}

it('将小包和同一缓冲内的长度回填合在一次写入中', async () => {
  const { writer, bytes, calls } = sink()
  await writer.flush()
  for (const part of ['size', 'abcd', 'efgh']) await writer.write(Buffer.from(part))
  await writer.write(Buffer.from('0008'), 0)
  expect(calls()).toBe(0)
  await writer.flush()
  expect(calls()).toBe(1)
  expect(bytes.toString('ascii', 0, writer.position)).toBe('0008abcdefgh')
})

it('正确续写短写入、超大块和跨缓冲边界的回填', async () => {
  const { writer, bytes } = sink(731)
  await writer.write(Buffer.from('head'))
  await writer.write(Buffer.alloc(66000, 1))
  await writer.write(Buffer.from('tail'))
  await writer.write(Buffer.from('ABCD'), 0)
  await writer.write(Buffer.from('1234'), 66002)
  await writer.flush()
  expect(bytes.subarray(0, writer.position)).toEqual(Buffer.concat([
    Buffer.from('ABCD'), Buffer.alloc(65998, 1), Buffer.from('1234il')
  ]))
})

it('零写入、越界回填和取消均阻止继续输出', async () => {
  const { writer, abort } = sink(0)
  await writer.write(Buffer.alloc(3))
  await expect(writer.write(Buffer.alloc(4), 1)).rejects.toThrow('offset')
  await expect(writer.flush()).rejects.toThrow('incomplete')
  abort.abort()
  await expect(writer.flush()).rejects.toMatchObject({ name: 'AbortError' })
})
