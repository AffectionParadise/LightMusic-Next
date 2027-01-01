import { test } from 'node:test'
import assert from 'node:assert/strict'
import { centered, connectionKey, inspectTarget } from '../helpers/window-hardware.mjs'
import {
  capabilities, checkEvidence, frameDefect, itinerary, motionBands, pathBetween, registration,
  reversals, rimSpeck, scaleArgs, stressPath, stressPlan, testSize
} from '../helpers/window-motion-model.mjs'

const home = { name: 'A', primary: true, physical: true, left: 0, top: 0, right: 1920, bottom: 1080, dpi: 120 }
const left = { name: 'B', primary: false, physical: true, left: -2560, top: -300, right: 0, bottom: 1140, dpi: 144 }
const hardware = { windows: true, workstation: true, build: 19045, displays: [home, left] }

test('接口路径与 WMI 活动连接按实例匹配，同型号的不同输出不能合并', () => {
  const a = connectionKey('\\\\?\\DISPLAY#LM012#port1#{abc-123}')
  assert.equal(a, connectionKey('display\\LM012\\port1_0'))
  assert.notEqual(a, connectionKey('DISPLAY\\LM012\\port2_0'))
})

test('真实混合缩放允许负坐标和纵向扩展，始终回到主屏', () => {
  const result = inspectTarget(hardware, 'win10-mixed')
  assert.deepEqual(result.issues, [])
  assert.deepEqual(itinerary(result.route), [home, left, home])
  const top = { ...left, left: 0, top: -1440, right: 2560, bottom: 0 }
  assert.deepEqual(inspectTarget({ ...hardware, displays: [home, top] }, 'mixed').issues, [])
  assert.deepEqual(centered(left, 960, 640), [-1760, 100])
  assert.deepEqual(pathBetween([10, 2], [-12, 8], 2), [[-1, 5], [-12, 8]])
})

test('Windows 11、服务器、远程和虚拟机不能作为 Windows 10 真机证据', () => {
  for (const patch of [{ build: 22000 }, { workstation: false }, { remote: true },
    { virtual: true }, { windows: false }])
    assert(inspectTarget({ ...hardware, ...patch }, 'win10').issues.length)
  assert.deepEqual(inspectTarget({ ...hardware, build: 22631 }, 'mixed').issues, [])
  assert.deepEqual(inspectTarget({ ...hardware, displays: [home] }, 'win10').route, [home])
  assert.throws(() => inspectTarget(hardware, 'fake'))
})

test('镜像、单屏、同倍率与未核实的物理接口不能通过扩展屏验收', () => {
  for (const displays of [[], [home], [home, { ...left, dpi: home.dpi }],
    [home, { ...left, physical: false }], [home, { ...home, primary: false, dpi: 144 }]])
    assert(inspectTarget({ ...hardware, displays }, 'mixed').issues.length)
})

test('副屏在高缩放下按实际工作区缩小测试窗，不能突破最小逻辑尺寸', () => {
  const route = [{ ...home, work: home }, { ...left, dpi: 192, work: { ...left, bottom: 1020 } }]
  assert.deepEqual(testSize(route, [760, 720], [690, 490]), [760, 628])
  assert.throws(() => testSize(route, [760, 720], [690, 650]), /最小尺寸/)
})

function example() {
  return {
    caps: { resize: true, maximize: true, drag: true }, defects: [],
    visits: [home, left, home].map(({ name, dpi }, i) => ({
      display: name, dpi, notices: i ? [dpi] : [], moveFrames: 3, dragged: !!i,
      resizeFrames: 10, sizes: 5, reversed: true, corners: true,
      maximized: true, restored: true, maxFrames: 3, restoreFrames: 3
    }))
  }
}

test('跨屏缺回程、未收到通知、未实际拖动或仅逻辑尺寸变化时不通过', () => {
  const check = item => checkEvidence(item, [home, left], true)
  assert.deepEqual(check(example()), [])
  for (const change of [{ display: 'A' }, { dpi: 120 }, { notices: [] }, { dragged: false },
    { corners: false }, { moveFrames: 0 }, { sizes: 1 }, { resizeFrames: 0 }, { reversed: false },
    { maximized: false }, { restored: false }, { maxFrames: 0 }, { restoreFrames: 0 }]) {
    const item = example()
    Object.assign(item.visits[1], change)
    assert(check(item).length, JSON.stringify(change))
  }
  const incomplete = example()
  incomplete.visits.pop()
  assert(check(incomplete).length)
  const bad = example()
  bad.defects.push({ fault: '白帧' })
  assert(check(bad).length)
})

test('五档模拟仅用于本机验收，不替代混合屏实测和真实 DPI', () => {
  assert.deepEqual(stressPlan([], 'local'), [{ rounds: 0 }])
  assert.deepEqual(scaleArgs('{}'), [])
  const plan = stressPlan(['--stress=3'], 'local')
  assert.deepEqual(plan.map(item => scaleArgs(JSON.stringify(item))[0]),
    ['1', '1.25', '1.5', '1.75', '2'].map(n => '--force-device-scale-factor=' + n))
  assert.throws(() => scaleArgs('{"percent":210}'))
  assert.throws(() => stressPlan(['--stress=3'], 'mixed'))
  for (const args of [['--stress=1'], ['--stress=2.5'], ['--stress=21'], ['--stress=3', '--stress=4']])
    assert.throws(() => stressPlan(args, 'local'))
  assert.deepEqual(testSize([{ ...home, work: home }], [1000, 600], [500, 360], 200), [928, 508])
})

test('快速移窗必须发生反向，最后回到工作区中心', () => {
  const target = centered(home, 900, 600)
  const points = stressPath(target, target, home, [900, 600], 3)
  assert.deepEqual(points.at(-1), target)
  assert(points.every(([x, y]) => x >= 0 && y >= 0 && x + 900 <= 1920 && y + 600 <= 1080))
  assert(reversals(points.map(p => p[0])) >= 5)
  assert.equal(reversals([2, 2, 5, 5, 8, 5, 5, 7]), 2)
})

test('模拟缩放逐轮核验，还原失败不能被最后一轮成功覆盖', () => {
  const step = { percent: 200, rounds: 3 }
  const item = { ...example(), ...step }
  const cycles = Array.from({ length: 3 }, () => ({ maxFrames: 4, restoreFrames: 4 }))
  const visit = { ...item.visits[0], zoom: 1.25, pixelRatio: 2.5, moveReversals: 6, moveFrames: 12,
    resizeReversals: 5, cycles }
  const check = change => checkEvidence({ ...item, visits: [{ ...visit, ...change }] }, [home], false, step)
  assert.deepEqual(check({}), [])
  for (const change of [{ dpi: 192 }, { pixelRatio: 2 }, { moveReversals: 4 }, { resizeReversals: 3 },
    { cycles: cycles.slice(1) }, { cycles: [{ maxFrames: 2, restoreFrames: 0 }, ...cycles.slice(1)] }])
    assert(check(change).length)
  const work = { left: 0, top: 0, right: 2560, bottom: 1540 }
  const transparent = { ...item, name: 'player transparent', visits: [{ ...visit, cycles }] }
  const verify = () => checkEvidence(transparent, [{ ...home, work }], false, step)
  for (const cycle of cycles) cycle.maxBounds = [0, 0, 2560, 1540]
  assert.deepEqual(verify(), [])
  cycles[0].maxBounds = [0, 0, 2561, 1541]
  assert(verify().includes('透明窗口最大化未贴合物理工作区'))
})

test('移动中定位四边和角内的单独黑白点，不将轮廓外的桌面计入', () => {
  const stride = 150, width = 120, height = 100
  const pixels = Buffer.alloc(stride * height * 4)
  const read = () => rimSpeck(pixels, stride, width, height, 4)
  assert.equal(read(), undefined)
  for (const [x, y, side] of [[20, 12, '上'], [60, 99, '下'], [0, 52, '左'], [119, 52, '右']]) {
    pixels.fill(Buffer.from([27, 58, 75, 255]))
    const k = (y * stride + x) * 4
    pixels.fill(255, k, k + 4)
    assert.equal(read()[0], side)
    pixels.fill(0, k, k + 4)
    assert.match(read(), /黑点/)
  }
})

test('固定浮层保留移窗与像素核对，画中画保留缩放，只有可最大化窗口执行还原', () => {
  const native = { movable: true, resizable: true, maximizable: true }
  const item = example()
  item.caps = capabilities('tray', native)
  assert.deepEqual(item.caps, { drag: false, resize: false, maximize: false })
  assert.deepEqual(capabilities('pip animated resize', { ...native, maximizable: false }),
    { drag: true, resize: true, maximize: false })
  item.visits[1].restored = false
  item.visits[1].sizes = 1
  assert.deepEqual(checkEvidence(item, [home, left], true), [])
  item.visits[1].moveFrames = 0
  assert(checkEvidence(item, [home, left], true).length)
})

test('合成坐标定位线识别单独偏移与缺失，读取时遵守实际行距', () => {
  const pixels = new Uint8Array(128 * 80 * 4)
  const mark = (edge, expected = 4) => {
    pixels.fill(0)
    for (let y = 0; y < 80; y++) for (let x = 0; x < 90; x++) {
      if ([4, edge].includes(x) || [4, 75].includes(y)) pixels.set([177, 99, 18, 255], 4 * (y * 128 + x))
    }
    return registration(pixels, 128, 90, 80, expected)
  }
  assert.deepEqual(mark(85), { aligned: true, marks: [4, 4, 4, 4] })
  assert.equal(mark(80).aligned, false)
  assert.equal(mark(-1).aligned, false)
  assert.equal(mark(85, 3).aligned, false)
})

test('四条边分别检查，白帧、黑帧与真实内容分开判定', () => {
  assert.equal(frameDefect([], []), undefined)
  assert.equal(frameDefect([], [255, 255, 255]), '白帧')
  assert.equal(frameDefect([], [0, 0, 0]), '黑帧')
  for (let i = 0; i < 4; i++) {
    const bands = Array.from({ length: 4 }, () => [0, 0])
    bands[i] = [96, 0]
    assert.equal(frameDefect(bands, [75, 58, 27]), '上下左右'[i] + '白边')
    bands[i] = [0, 96]
    assert.equal(frameDefect(bands, []), '上下左右'[i] + '黑边')
  }
})

test('小于 64 像素的短边仍按有效行距检查，边带覆盖恰好 95% 不能误报', () => {
  const pixels = new Uint8Array(256 * 40 * 4).fill(80)
  const read = () => motionBands(pixels, 256, 123, 40)
  for (let y = 10; y < 29; y++) pixels.fill(255, y * 1024, y * 1024 + 4)
  assert.equal(read()[2][0], 95)
  assert.equal(frameDefect(read(), []), undefined)
  pixels.fill(255, 29 * 1024, 29 * 1024 + 4)
  assert.equal(frameDefect(read(), []), '左白边')
  assert.deepEqual(read()[3], [0, 0, 0])
  for (let y = 10; y < 30; y++) pixels.set([73, 118, 39, 255], y * 1024 + 122 * 4)
  assert.deepEqual(read()[3], [0, 0, 100])
})
