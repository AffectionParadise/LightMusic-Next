import { afterEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DeveloperRecorder, memoryPoint, safeMessage } from '../../src/main/diagnostics/recordings'
import { DebugFile } from '../../src/main/diagnostics/debugFiles'
import { developerDefaults, logCapacity, sampleCapacity } from '../../src/shared/developer'
import { empty } from '../../src/shared/model'
import { update } from '../../src/main/preferences/preferences'

let root = ''
function setup() {
  root = mkdtempSync(join(tmpdir(), 'lm-dev-records-'))
  const app = {
    getAppMetrics: vi.fn(() => [
      {
        type: 'Browser',
        pid: 42,
        cpu: { percentCPUUsage: 3.2 },
        memory: { workingSetSize: 102400 }
      } as Electron.ProcessMetric
    ])
  }
  return { recorder: new DeveloperRecorder(root, app, () => undefined), app }
}
afterEach(() => {
  vi.useRealTimers()
  if (root) rmSync(root, { recursive: true, force: true })
  root = ''
})
describe('developer recordings', () => {
  it('keeps defaults on unsupported intervals, output modes and invalid types', () => {
    const { prefs } = empty()
    update(prefs, { memoryInterval: 0, memoryMonitor: 1, runtimeLogMode: 'delete', memoryLogMode: 'reset' })
    expect(prefs).toMatchObject(developerDefaults)
    for (const memoryInterval of [1, 2, 5, 15]) {
      update(prefs, { memoryInterval })
      expect(prefs.memoryInterval).toBe(memoryInterval)
    }
  })
  it('masks credentials, locations and identifiers before deriving scopes or writing', () => {
    for (const raw of [
      'cookie: x',
      '{"access_token":"x"}',
      'Authorization: Bearer x',
      '?sig=x',
      'password=x',
      '[SECRET] key x',
      'apiKey=x',
      '<file:///Users/x>',
      'https://localhost:80/x',
      'C:\\name space\\x',
      '/home/user/x',
      'mail x@example.org'
    ])
      expect(safeMessage(raw)).not.toContain('x')
    expect(safeMessage('ok\n[UI] example')).toBe('ok [UI] example')
    expect(safeMessage('笑'.repeat(3000))).toHaveLength(1200)
  })
  it('keeps only recent logs, handles incremental reads and clears without disk writes', () => {
    const { recorder } = setup()
    recorder.sync(developerDefaults)
    for (let i = 0; i < 1100; i++) recorder.log('warn', '[Source] message ' + i)
    const page = recorder.read('runtime', 0)
    expect(page.lines).toHaveLength(logCapacity)
    expect(page.lines[0]).toMatchObject({ level: 'warn', scope: 'Source', text: 'message 100' })
    expect(recorder.read('runtime', page.lines.at(-1)!.id).lines).toEqual([])
    recorder.sync({ ...developerDefaults, consoleCapture: false, runtimeLogEnabled: true })
    recorder.log('error', 'ignored')
    expect(recorder.read('runtime', 0).lines).toEqual([])
    recorder.close()
    expect(existsSync(join(root, 'logs'))).toBe(false)
  })
  it('respects both file gates and strips secrets before persistence', () => {
    const { recorder } = setup()
    const config = { ...developerDefaults, runtimeLogEnabled: true, memoryLogEnabled: true }
    recorder.sync(config)
    recorder.log('info', '[Index] ready')
    recorder.log('error', 'Cookie: hidden')
    recorder.clear('runtime')
    expect(recorder.read('runtime', 0).lines).toHaveLength(0)
    recorder.sync({ ...config, consoleCapture: false })
    recorder.log('info', 'unwanted')
    recorder.close()
    const file = readFileSync(recorder.read('runtime', 0).path, 'utf8')
    expect(file).toContain('[Index] ready')
    expect(file).not.toMatch(/hidden|unwanted/)
    expect(existsSync(recorder.read('memory', 0).path)).toBe(false)
  })
  it('overwrites once on a fresh launch, prunes only dated files and rotates at midnight', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 2, 20, 10))
    setup()
    const writer = new DebugFile(root, 'runtime')
    mkdirSync(writer.directory, { recursive: true })
    const first = writer.path
    writeFileSync(first, 'old\n')
    const prior = join(writer.directory, '2026-03-13.log')
    const other = join(writer.directory, 'keep.log')
    writeFileSync(prior, 'old\n')
    writeFileSync(other, 'safe\n')
    writer.configure(true, 'overwrite')
    writer.add('one')
    writer.configure(false, 'overwrite')
    expect(existsSync(prior)).toBe(false)
    expect(existsSync(other)).toBe(true)
    writer.configure(true, 'overwrite')
    writer.add('two')
    writer.flush()
    expect(readFileSync(first, 'utf8')).toBe('one\ntwo\n')
    writer.add('last entry before midnight')
    vi.setSystemTime(new Date(2026, 2, 21, 0, 0, 1))
    writer.add('three')
    expect(readFileSync(first, 'utf8')).toContain('last entry before midnight')
    writer.flush()
    const again = new DebugFile(root, 'runtime')
    again.configure(true, 'append')
    again.add('four')
    again.flush()
    expect(readFileSync(again.path, 'utf8')).toBe('three\nfour\n')
  })
  it('limits the pending queue, reports write errors and recovers after retry', () => {
    setup()
    const writer = new DebugFile(root, 'runtime')
    writeFileSync(join(root, 'logs'), 'blocked')
    writer.configure(true, 'append')
    for (let i = 0; i < 300; i++) writer.add('line')
    writer.flush()
    expect(writer.problem).toBe('write')
    expect(writer.skipped).toBe(300)
    rmSync(join(root, 'logs'))
    writer.add('ok')
    writer.flush()
    expect(readFileSync(writer.path, 'utf8')).toBe('ok\n')
    expect(writer.problem).toBe('')
  })
  it('retains session extremes beyond 300 chart points and ignores missing metrics until clear', async () => {
    vi.useFakeTimers()
    const { recorder, app } = setup()
    app.getAppMetrics.mockReturnValueOnce([{
      type:'Browser',pid:42,cpu:{percentCPUUsage:0},memory:{workingSetSize:409600,privateBytes:2048}
    } as Electron.ProcessMetric])
    recorder.sync({...developerDefaults,memoryMonitor:true,memoryInterval:1})
    await vi.advanceTimersByTimeAsync(310000)
    const page=recorder.read('memory',0)
    expect(page.points).toHaveLength(300)
    expect(page.points.every(row=>row.working===100)).toBe(true)
    expect(page.summary).toMatchObject({
      working:{count:311,high:400,low:100},cpu:{low:0},privateMB:{count:1,mean:2}
    })
    expect(page.summary?.working?.mean).toBeCloseTo(31400/311)
    expect(page.summary?.heap).toBeUndefined()
    recorder.clear('memory')
    expect(recorder.read('memory',0).summary).toEqual({})
    await vi.advanceTimersByTimeAsync(1000)
    expect(recorder.read('memory',0).summary?.working).toEqual({high:100,low:100,count:1,mean:100})
    recorder.sync(developerDefaults)
    expect(recorder.read('memory',0).summary).toEqual({})
    recorder.close()
  })
  it('samples only while enabled, reschedules once and drops pending results on stop', async () => {
    vi.useFakeTimers()
    const { recorder, app } = setup()
    recorder.sync(developerDefaults)
    expect(app.getAppMetrics).not.toHaveBeenCalled()
    const running = { ...developerDefaults, memoryMonitor: true }
    recorder.sync(running)
    recorder.sync(running)
    await vi.advanceTimersByTimeAsync(2000)
    expect(app.getAppMetrics).toHaveBeenCalledTimes(2)
    expect(recorder.read('memory', 0).points[0]).toMatchObject({
      working: 100,
      privateMB: null,
      heap: null,
      cpu: 3.2
    })
    recorder.sync({ ...running, memoryInterval: 1 })
    await vi.advanceTimersByTimeAsync(1000)
    expect(app.getAppMetrics).toHaveBeenCalledTimes(4)
    await vi.advanceTimersByTimeAsync(305000)
    expect(recorder.read('memory', 0).points).toHaveLength(sampleCapacity)
    recorder.sync(running)
    recorder.sync(developerDefaults)
    await vi.advanceTimersByTimeAsync(3000)
    expect(recorder.read('memory', 0).points).toEqual([])
    expect(vi.getTimerCount()).toBe(0)
    recorder.close()
  })
  it('keeps private memory separate from the working set and heap', () => {
    const metrics = { pid: 12, role: 'Renderer', working: 10, privateMB: 4, cpu: 7, fds: 23 }
    const point = memoryPoint([metrics, { ...metrics, pid: 13, role: 'GPU', privateMB: null }], 1, 4, 123)
    expect(point).toMatchObject({
      working: 20,
      cpu: 14,
      privateMB: null,
      renderer: 4,
      heap: 1,
      rendererFds: 23
    })
  })
})
