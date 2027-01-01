import assert from 'node:assert/strict'
import { checkMatrix } from './pv-matrix.mjs'
import { withFrameRemoval } from './pv-preview.mjs'
import { checkRedesign } from './pv-redesign.mjs'

export function enduranceRounds(args) {
  const counts = args.filter(arg => arg === '--endurance' || arg.startsWith('--endurance='))
  if (!counts.length) return 0
  // 防止长测和单项入口互相遮蔽，尤其不能把导出、写入等操作放进循环。
  const options = ['--english', '--day', '--reduce', '--animated', '--trace-connection']
  if (counts.length !== 1 || !/^--endurance=([1-9]|1\d|20)$/.test(counts[0]) ||
      args.some(arg => arg !== counts[0] && !options.includes(arg)))
    throw Error('请单独指定 --endurance=1 至 --endurance=20，可附加语言、主题、动效与连接追踪选项')
  return Number(counts[0].split('=')[1])
}

// 在同一窗口、同一顶层文档里交替运行两个历史失败场景。每次只允许替换编辑器与预览子帧。
export async function checkEndurance(context, rounds) {
  const { win, w, field, open, status, edit, wire, shot } = context
  const identity = () => win.evaluate(async b => {
    const web = b.webContents
    return [b.id, web.id, web.getOSProcessId(), await web.executeJavaScript('performance.timeOrigin')]
  })
  const original = await identity()
  let frame = context.frame
  for (let index = 1; index <= rounds; index++) {
    const started = performance.now()
    for (const [name, check] of [['matrix', checkMatrix], ['redesign', checkRedesign]]) {
      wire.mark(`round-${index}-${name}`)
      // 保留 zoom- 前缀，按原矩阵用原生窗口截图验证缩放后的完整内容区。
      await check({ ...context, frame, shot: key => shot(`${key}-round-${index}`) })
      wire.mark(`status-${name}`)
      assert.equal(await status.count(), 1)
      const lyrics = await frame.locator('#lyrics').inputValue()
      wire.mark(`return-${name}`)
      await w.locator('.pv-top .fx-back').click()
      await withFrameRemoval(w, frame, () => Promise.all([
        field.waitFor({ state: 'detached' }),
        w.locator('.fx-screen iframe[data-stage-state=ready]').waitFor()
      ]))
      assert.equal(await status.count(), 0)
      await edit.waitFor()
      assert.deepEqual(await identity(), original)
      wire.verify()
      wire.mark(`reopen-${name}`)
      frame = await open()
      assert.equal(await frame.locator('#lyrics').inputValue(), lyrics)
      assert.deepEqual(await identity(), original)
      wire.verify()
    }
    console.log('PV-ROUND', index, Math.round(performance.now() - started))
  }
}
