import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'

const plugin = '../../third-party/folia/build-renderer.mjs'
const { default: createPlugin } = await import(plugin)
const engine = 'three'
const THREE = await import(engine)
const path = resolve('third-party/folia/mods/lizi/lizi-614-portal/stage.mjs')
const original = readFileSync(path, 'utf8')
const adapted = createPlugin().transform(original, path)

// 执行实际建房代码，使用同一组几何常量和可复现的装饰角度。按原场景的世界坐标逐个比较，
// 避免只检查实例数量而遗漏反向旋转的外环、带缩放的门框和倾斜的悬浮板。
function room(code: string) {
  const html = JSON.parse(code.slice(code.indexOf('export default ') + 15).trim().replace(/;$/, '')) as string
  const start = html.indexOf('function addBox(')
  const end = html.indexOf('function applyTheme(', start)
  expect(start).toBeGreaterThan(0)
  expect(end).toBeGreaterThan(start)
  return runInNewContext(html.slice(start, end) + `
    const room = buildRoom(2)
    room.group.position.z += 5
    room.tickA.rotation.z = 0.13
    room.tickB.rotation.z = -0.08
    room.edgeMats[0].color.setHex(0x123456)
    room.frameMats[3].color.setHex(0x654321)
    room.group.updateMatrixWorld(true)
    const boxes = [], transparent = [], sizes = []
    let submissions = 0
    room.group.traverse(mesh => {
      if (mesh.geometry !== BOX) return
      const copy = matrix => [mesh.material.color.getHex(), ...matrix.elements]
      if (mesh.material.transparent) return transparent.push(copy(mesh.matrixWorld))
      submissions++
      if (!mesh.isInstancedMesh) return boxes.push(copy(mesh.matrixWorld))
      sizes.push(mesh.count)
      const local = new THREE.Matrix4()
      for (let i = 0; i < mesh.count; ++i) {
        mesh.getMatrixAt(i, local)
        boxes.push(copy(local.premultiply(mesh.matrixWorld)))
      }
    })
    ;({ submissions, sizes, boxes, transparent })
  `, {
    THREE, scene: new THREE.Scene(), tmpObj: new THREE.Object3D(), BOX: new THREE.BoxGeometry(),
    rooms: [], D: 18, RW: 16, RH: 12, AW: 11.5, AH: 7, glowTex: null,
    GRID_VS: '', GRID_FS: '', GLOW_VS: '', MEM_FS: '',
    paletteFor: () => ({}), applyTheme() {}, hash2: (a: number, b: number) => ((a * 139 + b * 29) % 113) / 113
  }) as { submissions: number, sizes: number[], boxes: number[][], transparent: number[][] }
}

it('传送门每间房的 129 个不透明方块只提交七批，换色、两环旋转和透明件排序不变', () => {
  const before = room(original), after = room(adapted)
  expect(before.submissions).toBe(129)
  expect(after.submissions).toBe(7)
  expect(after.sizes.sort((a, b) => a - b)).toEqual([4, 7, 8, 10, 32, 34, 34])
  expect(after.transparent).toEqual(before.transparent)
  const remaining = [...after.boxes]
  for (const box of before.boxes) {
    const at = remaining.findIndex(other => box.every((n, i) => Math.abs(n - other[i]) < 0.00001))
    expect(at).toBeGreaterThanOrEqual(0)
    remaining.splice(at, 1)
  }
  expect(remaining).toHaveLength(0)
})

it('上游门框改为透明材质时仍单独排序，构建定位点缺失时明确报错', () => {
  const transparent = room(adapted.replace('color: 0xbdf2ff', 'transparent: true, color: 0xbdf2ff'))
  expect(transparent.sizes).not.toContain(4)
  expect(transparent.transparent.length).toBe(room(original).transparent.length + 4)
  expect(() => createPlugin().transform(original.replace('g.position.z = -themeIdx * D;', ''), path)).toThrow()
})
