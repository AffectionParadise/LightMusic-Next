import type { BrowserWindow } from 'electron'
import { beforeEach, expect, it, vi } from 'vitest'
import { empty, type Command } from '../../src/shared/model'
import type { Library } from '../../src/main/library/library'
import { storageCommand } from '../../src/main/preferences/storageCommands'

const ask = vi.hoisted(() => vi.fn())
vi.mock('../../src/main/decision', () => ({ ask }))
vi.mock('../../src/main/system', () => ({ trimCache: () => 0, cacheUsage: () => ({}) }))
vi.mock('electron', () => ({ shell: {} }))

beforeEach(() => { ask.mockReset().mockResolvedValue('cancel') })

function fixture() {
  const lib = { s: empty() } as Library
  const clear = vi.fn(() => 5)
  const context = {
    queries: { clearQueries: clear, memoryRecords: { clear } },
    audioCache: { clear }
  } as unknown as Parameters<typeof storageCommand>[3]
  return {
    run: (c: Command) => storageCommand(c, lib, {} as BrowserWindow, context),
    clear
  }
}

const operations = [
  { type: 'clearCache' },
  { type: 'clearMemoryRecords', kind: 'lyrics' },
  { type: 'clearStorage', scope: 'all' }
] as const satisfies readonly Command[]

it.each(operations)('$type 等待确认时禁止同一曲库从其他入口重复清理', async first => {
  const { run, clear } = fixture()
  let cancel!: () => void
  const prompt = new Promise<string>((resolve) => { cancel = () => resolve('cancel') })
  ask.mockReturnValueOnce(prompt)
  const pending = run(first)
  try {
    for (const command of operations) expect(await run(command)).toBe('busy')
    expect(ask).toHaveBeenCalledTimes(1)
    expect(clear).not.toHaveBeenCalled()
  } finally {
    cancel()
    await pending
  }
  expect(await run({ type: 'clearCache' })).toBe('')
  expect(clear).not.toHaveBeenCalled()
})

it('失败清除占用标记，另一份曲库可以独立响应', async () => {
  const { run } = fixture()
  const other = fixture()
  ask.mockRejectedValueOnce(Error('closed'))
  const pending = run({ type: 'clearStorage', scope: 'all' })
  await Promise.all([
    expect(pending).rejects.toThrow('closed'),
    expect(other.run({ type: 'clearMemoryRecords', kind: 'lyrics' })).resolves.toBe('')
  ])
  expect(await run({ type: 'clearCache' })).toBe('')
})
