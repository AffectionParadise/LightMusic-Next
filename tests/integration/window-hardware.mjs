import { test } from 'node:test'
import assert from 'node:assert/strict'
import { centered, connectionKey, inspectTarget } from '../helpers/window-hardware.mjs'
import { capabilities, checkEvidence, frameDefect, itinerary, motionBands, pathBetween, registration, testSize } from '../helpers/window-motion-model.mjs'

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
