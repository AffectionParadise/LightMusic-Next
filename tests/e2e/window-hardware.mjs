// 使用 npm run test:window-hardware 调用。预检不构建、不显示窗口、不改变任何屏幕设置。
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, appendFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createInterface } from 'node:readline'
import { inspectTarget, readHardware, targets } from '../helpers/window-hardware.mjs'
import { scenes, checkEvidence, stressPlan } from '../helpers/window-motion-model.mjs'

const args = process.argv.slice(2)
const target = args.find(a => a.startsWith('--target='))?.slice(9) ?? 'win10-mixed'
const preflight = args.includes('--preflight') || !args.includes('--desktop-pixels')
const manual = args.includes('--manual-drag')
const built = args.includes('--skip-build')
const plan = stressPlan(args, target)
const known = ['--preflight', '--desktop-pixels', '--manual-drag', '--skip-build', '--target=' + target]
if (plan[0].rounds) known.push('--stress=' + plan[0].rounds)
if (!Object.hasOwn(targets, target) || args.some(a => !known.includes(a)) ||
    args.filter(a => a.startsWith('--target=')).length > 1 ||
    (manual && !['mixed', 'win10-mixed'].includes(target))) {
  throw Error('请指定 --target=win10-mixed、win10、mixed 或 local。仅混合缩放测试支持 --manual-drag。')
}
const dir = resolve('.scratch/window-hardware')
mkdirSync(dir, { recursive: true })
const folder = mkdtempSync(join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '-'))
console.log('验收目录', folder)
const head = spawnSync('git', ['rev-parse', '--verify', 'HEAD'], { encoding: 'utf8', windowsHide: true })
const report = {
  started: new Date().toISOString(), target, manual, preflight, status: '未完成',
  baseline: head.status === 0 ? head.stdout.trim() : null, node: process.version, skipBuild: built,
  environment: {}, route: [], issues: [], checks: [], runs: [], plan
}
const issues = report.issues
const cell = value => String(value).replaceAll('|', '／').replace(/[\r\n]+/g, ' ').slice(0, 200)
function save() {
  writeFileSync(join(folder, 'result.json'), JSON.stringify(report, null, 2) + '\n')
  const rows = [
    '# 轻音窗口硬件验收',
    '',
    '目标为' + targets[target] + '。本次' + (preflight ? '环境预检' : '验收') + report.status + '。',
    '',
    '代码基线 ' + (report.baseline ?? '未知') + '。Node.js ' + report.node + '。',
    '',
    '系统内部版本 ' + (report.environment.build ?? '未知') + '。' +
      (manual ? '由操作员拖动有拖动入口的窗口，固定浮层以系统定位检查。' :
       '只使用系统定位，不计为人工鼠标跨屏拖动。'),
    '',
    ...(report.environment.displays ?? []).map(d =>
      '- ' + d.name + '　' + (d.right - d.left) + ' × ' + (d.bottom - d.top) +
      '　' + d.dpi + ' DPI（' + (d.dpi / 96 * 100) + '%）' +
      (d.physical ? '，已匹配物理输出' : '，未确认物理输出')),
    '',
    ...issues.map(issue => '- ' + cell(issue)),
    '',
    ...(plan[0].rounds ? [
      '每档用独立 Electron 实例模拟设备比例，系统 DPI 不变。快速移窗和可用的缩放、最大化还原各执行 ' +
      plan[0].rounds + ' 轮。移窗与缩放栏记录实测反向次数，最大化还原栏记录已完成轮数。', ''
    ] : []),
    '| 窗口 | 有效帧 | 排除帧 | 每次到达的 DPI | ' + (plan[0].rounds ? '快速移窗' : '已观测手动拖动') +
      ' | 连续缩放 | 最大化还原 | 结果 |',
    '| --- | ---: | ---: | --- | --- | --- | --- | --- |'
  ]
  for (const { percent } of plan) for (const [name, scene] of Object.entries(scenes)) {
    const title = percent ? percent + '% ' + scene : scene
    const item = report.checks.find(check => check.name === name && check.percent === percent)
    if (!item) {
      const skip = name === 'player acrylic' && report.environment.build < 22621
      rows.push('| ' + title + ' | — | — | — | — | — | — | ' + (skip ? '系统不支持' : '未执行') + ' |')
      continue
    }
    const reached = item.visits.map(v => v.dpi).join(' → ')
    const action = (enabled, predicate) => !enabled ? '不适用' :
      item.visits.length && item.visits.every(predicate) ? '通过' : '未通过'
    const drag = !item.caps.drag ? '不适用' : !manual ? '未执行' :
      item.visits.filter(v => v.dragged).length === 2 ? '两次' : '未完成'
    const resized = action(item.caps.resize, v => v.reversed && v.sizes >= 3 && v.resizeFrames >= 4)
    const max = action(item.caps.maximize, v => v.maximized && v.restored && v.maxFrames && v.restoreFrames)
    const counts = (enabled, read) => enabled ? item.visits.map(v => read(v) ?? 0).join(' → ') : '不适用'
    const actions = percent ? [counts(true, v => v.moveReversals), counts(item.caps.resize, v => v.resizeReversals),
      counts(item.caps.maximize, v => v.cycles?.length)] : [drag, resized, max]
    rows.push('| ' + [title, item.frames, item.excluded, reached, ...actions,
      item.passed ? '通过' : cell(item.error || '未完成')].join(' | ') + ' |')
  }
  const suspect = report.checks.filter(item => item.unaligned.length)
  if (suspect.length) rows.push('', '## 待人工复核的未对齐取样', '',
    '下列帧的定位线未对齐，可能含露出的桌面或旧的窗口位置，不纳入通过帧。每个窗口最多保留 12 个样本，详见 result.json。', '',
    ...suspect.map(item => '- ' + (item.percent ? item.percent + '% ' : '') + scenes[item.name] + '　' +
      [...new Set(item.unaligned.map(s => s.phase + ' · ' + s.fault))].join('、')))
  const backdrop = report.checks.flatMap(item => item.visits).reduce((n, v) => n + (v.backdropFrames ?? 0), 0)
  rows.push('', '## 取样范围', '',
    '系统缩放动画尚未覆盖绿色衬底的取样共 ' + backdrop + ' 帧，已计入排除帧。覆盖后再次整边露底会判为异常。', '',
    '停稳后逐像素检查四角与边缘。过渡中检查四条边的连续黑白带，自动测试面另查中心变黑或变白。排除窗口几何同时变化、定位线未对齐和屏幕外的取样。未对齐时中心失色仍报错。两次取样之间的瞬时变化可能漏检。',
    '', ...report.runs.map(r => '- [' + r.name + '](./' + r.name + '.log)　退出码 ' + r.code), '')
  writeFileSync(join(folder, 'result.md'), rows.join('\n'))
}

async function run(name, command, audit) {
  const log = join(folder, name + '.log')
  const env = { ...process.env }
  delete env.LIGHTMUSIC_WINDOW_AUDIT
  delete env.ELECTRON_RUN_AS_NODE
  if (audit) env.LIGHTMUSIC_WINDOW_AUDIT = JSON.stringify({ route: report.route, manual, ...audit })
  console.log('开始执行', name)
  const child = spawn(process.execPath, command, { env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
  const done = new Promise((ok, fail) => {
    child.on('error', fail)
    child.on('close', (code, signal) => ok(code ?? signal ?? '中断'))
  })
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', line => {
      appendFileSync(log, line + '\n')
      if (line.startsWith('WINDOW_AUDIT ')) {
        try {
          const item = JSON.parse(line.slice(13))
          if (!audit || item.percent !== audit.percent || item.rounds !== audit.rounds ||
              !Object.hasOwn(scenes, item.name)) throw Error('场景或压力档位不匹配')
          report.checks.push(item)
          console.log(scenes[item.name], item.passed ? '通过' : item.error)
          save()
        } catch (error) {
          issues.push('取样结果读取失败 ' + error.message)
        }
      } else if (audit || line.startsWith('FAIL')) console.log(line)
    })
  }
  const code = await done
  report.runs.push({ name, code })
  if (code !== 0) issues.push(name + ' 执行失败，请查看同名日志')
  save()
  return code === 0
}

async function verify() {
  report.environment = await readHardware()
  const result = inspectTarget(report.environment, target)
  report.route = result.route
  issues.push(...result.issues)
  if (issues.length) {
    report.status = '条件不符'
    process.exitCode = 2
    return
  }
  if (preflight) {
    report.status = '通过，尚未运行窗口检查'
    return
  }
  save()
  if (!built) {
    if (!process.env.npm_execpath) throw Error('请用 npm run test:window-hardware 启动，或构建后指定 --skip-build')
    if (!await run('build', [process.env.npm_execpath, 'run', 'build'])) throw Error('构建未完成')
  }
  for (const file of ['out/main/index.js', 'out/preload/index.cjs', 'out/renderer/index.html'])
    if (!existsSync(file)) throw Error('缺少构建产物 ' + file)
  if (report.route.length === 2)
    await run('displays', ['tests/e2e/main-corners-displays.mjs', '--require-cross-screen'])
  for (const step of plan) {
    const suffix = step.percent ? '-' + step.percent : ''
    await run('main' + suffix, ['tests/e2e/main-corner-pixels.mjs', '--desktop-pixels'], step)
    await run('windows' + suffix, ['tests/e2e/window-edge-pixels.mjs', '--desktop-pixels'], step)
    for (const [name, scene] of Object.entries(scenes)) {
      if (name === 'player acrylic' && report.environment.build < 22621) continue
      const title = step.percent ? step.percent + '% ' + scene : scene
      const items = report.checks.filter(check => check.name === name && check.percent === step.percent)
      if (items.length !== 1) issues.push(title + ' 缺失或重复')
      else {
        const [item] = items
        const reasons = checkEvidence(item, report.route, manual, step)
        if (!item.passed || reasons.length) issues.push(title + ' ' + (item.error || reasons.join('、')))
      }
    }
  }
  const end = inspectTarget(await readHardware(), target)
  if (end.issues.length || JSON.stringify(end.route) !== JSON.stringify(report.route))
    issues.push('验收期间显示器拓扑或 DPI 已变化')
  report.status = issues.length ? '未通过' : '通过'
  if (issues.length) process.exitCode = 1
}

try {
  await verify()
} catch (error) {
  report.status = '未完成'
  issues.push(error.message)
  process.exitCode = 1
} finally {
  report.finished = new Date().toISOString()
  save()
  console.log(targets[target], report.status)
  for (const message of issues) console.error(message)
  console.log(join(folder, 'result.md'))
}
