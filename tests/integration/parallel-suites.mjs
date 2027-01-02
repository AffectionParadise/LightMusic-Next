import { spawn } from 'node:child_process'
import { existsSync, mkdtempDisposableSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { cpus, freemem, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'

// 在已构建的主副本运行，参数为另一个准备好依赖的可信工作副本。托盘回归另用已构建的第三份副本。
if (!process.argv[2]) throw Error('请提供第二个独立工作副本的目录')
const options = process.argv.slice(3)
const trayIndex = options.findIndex(option => option.startsWith('--tray='))
const tray = trayIndex < 0 ? undefined : realpathSync(options.splice(trayIndex, 1)[0].slice('--tray='.length))
if (options.some(option => !['--lyrics', '--maxWorkers=2', '--maxWorkers=3'].includes(option))) throw Error('未知并发选项')
const lyrics = options.includes('--lyrics')
const workers = options.filter(option => option.startsWith('--maxWorkers='))
if (workers.length > 1) throw Error('只能指定一次全量并发数')
console.log('全量并发', workers[0] ?? '使用项目默认值', '含歌词窗口', lyrics)
const roots = [realpathSync('.'), realpathSync(process.argv[2])]
if (tray) roots.push(tray)
if (new Set(roots).size !== roots.length) throw Error('不同套件不能共享同一个工作目录')
const suites = roots.map(root => {
  const manifest = join(root, 'package.json')
  const pkg = JSON.parse(readFileSync(manifest, 'utf8'))
  if (pkg.name !== 'lightmusic-next' || !existsSync(join(root, 'vitest.config.ts')))
    throw Error('副本缺少轻音项目或全量测试配置')
  const bin = createRequire(manifest).resolve('vitest/package.json')
  // 让短用例也报告耗时，避免优化生效后因为低于慢测试阈值而丢失观测。
  return [join(dirname(bin), 'vitest.mjs'), 'run', '--config', 'vitest.config.ts',
    '--reporter=verbose', '--slowTestThreshold=0', ...workers]
})
if (!existsSync(join(roots[0], 'out/main/index.js'))) throw Error('请先构建主副本')
if (tray && !existsSync(join(tray, 'out/main/index.js'))) throw Error('请先构建托盘副本')
using scratch = mkdtempDisposableSync(join(tmpdir(), 'lightmusic-parallel-'))
const started = performance.now()
const epoch = Date.now()
if (tray) console.log('并发起点（毫秒）', epoch)
const elapsed = () => Math.round(performance.now() - started)
const windows = []
const active = suites.map(() => Promise.withResolvers())
const pressure = []
// 系统采样只用于说明当时的负载，不能据此判断某个进程的耗时，也不改变并发或截止时间。
function usage() {
  let idle = 0, total = 0
  for (const { times } of cpus()) {
    idle += times.idle
    for (const value of Object.values(times)) total += value
  }
  return { idle, total }
}
let previous = usage(), lowestFree = freemem(), peak = 0, samples = 0, saturated = 0
function sample() {
  const current = usage()
  const delta = current.total - previous.total
  if (delta > 0) {
    const busy = 100 * (1 - (current.idle - previous.idle) / delta)
    samples++
    if (busy >= 95) saturated++
    peak = Math.max(peak, busy)
    if (tray) pressure.push({ at: elapsed(), busy })
  }
  previous = current
  lowestFree = Math.min(lowestFree, freemem())
}
const monitor = setInterval(sample, tray ? 1000 : 5000).unref()

function run(label, cwd, args, onLine, env = {}) {
  const start = elapsed()
  const child = spawn(process.execPath, args, {
    cwd, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...env, NO_COLOR: '1' }
  })
  const failures = [], errors = [], tail = []
  for (const input of [child.stdout, child.stderr]) {
    const lines = createInterface({ input, crlfDelay: Infinity })
    lines.on('line', line => {
      const clean = line.replace(/\x1b\[[0-9;]*m/g, '').trim()
      const safe = clean.replaceAll(cwd, '.').replace(/https?:\/\/\S+/g, '…').slice(0, 360)
      // 单列阶段错误，避免大量用例名称占满输出后看不到失败位置。
      if (/^(× |FAIL )/.test(clean)) failures.push(safe)
      if (/^(Error: |AssertionError|TimeoutError|.*\.(?:click|hover|waitFor): Timeout|.*- waiting for locator\()/.test(clean)) errors.push(safe)
      if (label === 'desktop-settings' && /^(窗口|舞台)计时 /.test(clean)) console.log(clean)
      if (label === 'appearance --lyrics' && /^(PASS |测试连接关闭|主窗口仍在运行|已退出原测试进程)/.test(clean))
        console.log(label, safe)
      if ((!onLine || label.startsWith('托盘')) && clean) {
        tail.push(safe)
        if (tail.length > 18) tail.shift()
      }
      onLine?.(clean)
    })
  }
  return new Promise(resolve => {
    child.on('error', error => failures.push(error.message))
    child.on('close', code => {
      const end = elapsed()
      console.log(label, { start, end, code })
      if (code !== 0) {
        process.exitCode = 1
        console.error(label, onLine && !label.startsWith('托盘') ? [...failures.slice(0, 12), ...errors.slice(0, 12)] :
          [...new Set([...failures.slice(0, 6), ...errors.slice(0, 4), ...tail])])
      }
      resolve({ start, end })
    })
  })
}

async function suite(args, i) {
  const label = '全量' + (i + 1)
  const pcm = [], downloads = [], vp9 = [], controls = [], captions = [], recovery = []
  let first, last
  const interval = await run(label, roots[i], args, line => {
    if (/^(Test Files|Tests |Duration )/.test(line)) console.log(label, line)
    if (/^(VP9 分段 |直接导入 |辅助导入 )/.test(line)) console.log(label, line)
    const time = line.match(/ (\d+)ms$/)?.[1]
    if (!time) return
    const sample = { at: elapsed(), ms: Number(time) }
    // 单独记录曾发生超时的两条路径，输出抵达时间不作为下载或解码的开始时间。
    if (line.includes('下载恢复时重新核实原 HQ，仍然降档 ')) console.log(label, '原 HQ 恢复后仍降档', line.startsWith('✓') ? '通过' : '未通过', sample)
    if (line.includes('reports both detected and mismatched caption families from the local corpus '))
      console.log(label, '字幕语料', line.startsWith('✓') ? '通过' : '未通过', sample)
    if (first === undefined) {
      first = sample.at
      active[i].resolve(true)
    }
    last = sample.at
    if (line.replaceAll('\\', '/').includes('tests/unit/themed-controls.test.ts > ')) {
      const phase = line.includes('按实际源码目录加载') ? '界面规则配置' : '控件规则'
      controls.push({ phase, ...sample })
    }
    if (line.includes('verifies VP9, the output extension, exact audio length and cancellation ')) vp9.push(sample)
    if (line.includes('checks real PCM boundaries and the last seek at 480 s ')) pcm.push(sample)
    if (line.includes('recovers a missing ') && line.includes(' download only when enabled '))
      downloads.push(sample)
    const caption = line.match(/reads encoded sample binary[\\/]([^ ]+) with its project frame rate/)
    if (caption) captions.push({ file: caption[1], ...sample })
    const variant = line.match(/rechecks the playing exact version for download quality only when opted in \(([^)]+)\)/)
    if (variant) recovery.push({ variant: variant[1], ...sample })
  }, { LIGHTMUSIC_MOVIE_TIMINGS: '1' })
  if (first === undefined) active[i].resolve(false)
  return { label, ...interval, first, last, pcm, downloads, vp9, controls, captions, recovery }
}

async function desktop() {
  // 桌面回归独占主副本的构建结果。不同窗口用例依次运行，互不抢占焦点。
  for (const command of [
    ...(lyrics ? ['appearance --lyrics'] : []),
    'appearance --components', 'desktop-toolbar', 'appearance --desktop',
    'desktop-settings', 'window-hover', 'appearance --forms'
  ]) {
    const [name, ...args] = command.split(' ')
    windows.push(await run(command, roots[0], ['tests/e2e/' + name + '.mjs', ...args], undefined, {
      LIGHTMUSIC_SHOTS: join(scratch.path, 'shots'),
      LIGHTMUSIC_PROFILE: join(scratch.path, 'profile'),
      LIGHTMUSIC_TEST_WINDOWS: 'hidden'
    }))
  }
}

async function trayRounds() {
  const records = []
  if (!tray) return records
  // 等每套都有用例完成，避免把字幕编译或仅启动进程算成原负载。独立临时资料由托盘测试管理。
  if (!(await Promise.all(active.map(item => item.promise))).every(Boolean)) return records
  // 先重复原来失败的顺序，最小化都在同一份临时资料的普通退出之后。其余四种场景也各做三轮。
  for (const scenarios of [['main', 'minimized'], ['hidden', 'floating', 'veto', 'blocked']]) {
    for (let round = 1; round <= 3; round++) {
      const label = '托盘' + round
      await run(label, tray, ['tests/e2e/tray-quit.mjs', ...scenarios], line => {
        if (!line.startsWith('TRAY ')) return
        const { scenario, started, ms } = JSON.parse(line.slice(5))
        const at = started - epoch
        const duration = Math.max(ms['browser-gone'], ms['profile-unlocked'], ms['children-gone'])
        const passed = ms.verified !== undefined && ms['deadline-missed'] === undefined && Number.isFinite(duration)
        records.push({ round, scenario, at, passed, end: Number.isFinite(duration) ? at + duration : undefined })
        console.log(label, line)
      })
    }
  }
  return records
}

const [results, , records] = await Promise.all([Promise.all(suites.map(suite)), desktop(), trayRounds()])
const overlapStart = Math.max(...results.map(r => r.start))
const overlapEnd = Math.min(...results.map(r => r.end))
clearInterval(monitor)
sample()
console.log('系统负载', { samples, saturated, peak: Math.round(peak * 10) / 10, minFreeMiB: Math.floor(lowestFree / 2 ** 20) })
if (tray) {
  for (const { label, first, last } of results) console.log(label, '计时用例观测区间', first, last)
  const overlap = records.filter(({ at, end, passed }) => passed && end !== undefined && results.every(r => r.first <= at && r.last >= end) &&
    windows.some(w => w.start <= at && w.end >= end))
  const rounds = new Set(overlap.filter(r => r.scenario === 'minimized').map(r => r.round))
  console.log('三份全量与桌面同时运行期间完成的托盘退出', overlap.length, '最小化轮次', [...rounds])
  const failed = records.filter(r => !r.passed)
  console.log('托盘按时完成', records.length - failed.length, '未通过', failed.map(r => [r.round, r.scenario]))
  for (const row of records.filter(r => r.scenario === 'minimized')) {
    // 退出超时时仍展示截止前的负载，缺少退出信号的样本不算通过。
    const until = row.passed ? row.end : row.at + 7800
    const values = pressure.filter(p => p.at > row.at - 1000 && p.at <= until).map(p => Math.round(p.busy))
    console.log('最小化退出附近的系统占用率', row.round, values)
  }
  if (rounds.size !== 3 || records.length !== 18 || failed.length) {
    process.exitCode = 1
    console.error('托盘存在失败、场景缺失或并发重叠不足，不能判为原负载通过')
  }
}
for (const { label, pcm, downloads, vp9, controls, captions, recovery } of results) {
  console.log(label, '主题控件', controls)
  // 输出行的抵达时间只反映观测时刻，不代表精确的磁盘操作时间。
  const observed = ({ at }) => at >= overlapStart && at <= overlapEnd
    && windows.some(w => w.start <= at && at <= w.end)
  console.log(label, 'VP9', vp9, '三路同时运行时观测到的用例数', vp9.filter(observed).length)
  console.log(label, '480 秒读盘', pcm, '切源耗时', downloads.map(x => x.ms),
    '三路同时运行时观测到的用例数', pcm.filter(observed).length, downloads.filter(observed).length)
  console.log(label, '二进制字幕', captions, '当前版本下载', recovery,
    '三路同时运行时观测到的用例数', captions.filter(observed).length, recovery.filter(observed).length)
  if (!pcm.some(observed) || !downloads.some(observed) ||
      (lyrics && (!captions.some(observed) || !recovery.some(observed)))) {
    process.exitCode = 1
    console.error(label, '未观察到足够重叠，不能判为并发验收通过')
  }
}
