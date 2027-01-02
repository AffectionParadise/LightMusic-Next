import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { startExitProcess } from '../../src/services/integrations/exitProcess.ts'

const windows = process.platform === 'win32' && process.arch === 'x64'

test('真实 Windows 子进程在父进程释放后不再占用可继承的独占文件句柄', { skip: !windows }, async () => {
  const kernel = createRequire(import.meta.url)('koffi').load('kernel32.dll')
  const open = kernel.func('intptr_t __stdcall CreateFileW(str16,uint32,uint32,void*,uint32,uint32,intptr_t)')
  const inherit = kernel.func('int __stdcall SetHandleInformation(intptr_t,uint32,uint32)')
  const close = kernel.func('int __stdcall CloseHandle(intptr_t)')
  const root = resolve('.scratch')
  await mkdir(root, { recursive: true })
  const dir = await mkdtemp(join(root, '退出助手 '))
  const entry = join(dir, '检查 继承.mjs'), lock = join(dir, 'owner'), done = join(dir, 'done')
  const ready = join(dir, 'released'), partial = join(dir, 'pending')
  try {
    await writeFile(lock, '已释放')
    // 子进程在收到释放标记后才读取。若继承了句柄，自己的独占锁就会阻止读取。
    await writeFile(entry, `
      import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
      import { setTimeout as delay } from 'node:timers/promises'
      const file = name => new URL(name, import.meta.url)
      const end = Date.now() + 10000
      while (!existsSync(file('released')) && Date.now() < end) await delay(20)
      let result = '未收到标记'
      if (existsSync(file('released'))) {
        try { result = readFileSync(file('owner'), 'utf8') } catch (error) { result = error.code }
      }
      writeFileSync(file('pending'), JSON.stringify([process.pid, process.ppid, result]))
      renameSync(file('pending'), file('done'))
    `)
    const handle = open(lock, 0x80000000, 0, null, 3, 0, 0)
    assert.ok(handle !== -1 && handle !== -1n)
    let pid
    try {
      assert.ok(inherit(handle, 1, 1))
      await assert.rejects(readFile(lock), { code: 'EBUSY' })
      pid = startExitProcess(entry, [{ pid: process.pid, creationTime: Date.now() }])
      assert.ok(pid)
    } finally {
      close(handle)
    }
    await writeFile(ready, '')
    const end = Date.now() + 10000
    for (;;) {
      const data = await readFile(done, 'utf8').catch(error => {
        if (error.code !== 'ENOENT') throw error
      })
      if (data) {
        assert.deepEqual(JSON.parse(data), [pid, process.pid, '已释放'])
        break
      }
      assert.ok(Date.now() < end, '子进程未在原时限内报告文件状态')
      await delay(20)
    }
  } finally {
    for (const file of [entry, lock, ready, partial, done]) await unlink(file).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    await rmdir(dir)
  }
})
