import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { setImmediate as nextTurn } from 'node:timers/promises'

// Playwright 的页面与上下文共用一条连接。用独立的主进程连接核对原生窗口，
// 并让原渲染器实际执行一次只读查询，避免把尚未回收的进程当作健康页面。
export async function watchPvWindow(app, page) {
  const win = await app.browserWindow(page)
  const id = await win.evaluate(window => window.id).finally(() => win.dispose())
  const read = () => app.evaluate(async ({ BrowserWindow }, key) => {
    const window = BrowserWindow.fromId(key)
    if (!window || window.isDestroyed()) return null
    const web = window.webContents
    if (web.isDestroyed() || web.isCrashed()) return null
    const pid = web.getOSProcessId()
    const result = await web.executeJavaScript(`({
      origin: performance.timeOrigin, ready: document.readyState,
      editor: !!document.querySelector('.pv-editor iframe'),
      preview: !!document.querySelector('.fx-screen iframe')
    })`)
    if (window.isDestroyed() || web.isDestroyed() || web.isCrashed() ||
        web !== window.webContents || pid !== web.getOSProcessId()) return null
    return { ...result, windowId: window.id, webId: web.id, pid }
  }, id)
  const initial = await read()
  return async () => {
    let timer
    try {
      // 只限制附加诊断，绝不改变原场景的操作时限。
      const current = await Promise.race([
        read().catch(() => null),
        new Promise(resolve => { timer = setTimeout(() => resolve(null), 2500) })
      ])
      console.log('原生窗口复核', { initial, current })
      return originalPvWindow(initial, current)
    } finally { clearTimeout(timer) }
  }
}

export function originalPvWindow(initial, current) {
  return !!initial && !!current && initial.pid > 0 && initial.origin > 0 &&
    current.windowId === initial.windowId && current.webId === initial.webId &&
    current.pid === initial.pid && current.origin === initial.origin &&
    current.ready === 'complete' && (current.editor || current.preview)
}

const checks = ['--matrix', '--redesign', '--preview']
const modifiers = ['--day', '--english', '--reduce', '--animated', '--late']

export function canRepeatPv(args, restarted, errors) {
  return !restarted && errors.length === 0 && args.filter(arg => checks.includes(arg)).length === 1 &&
    args.every(arg => checks.includes(arg) || modifiers.includes(arg))
}

export async function recoverPvWindow({ error, session, probe, errors, shots, wire }) {
  // 协议请求可能先于上下文的关闭事件报错。让同一轮关闭通知分发完再复核。
  await nextTurn()
  if (!await session.disconnected(error) || !probe || !await probe()) return false
  const args = process.argv.slice(2)
  if (!wire.canRecover() || !canRepeatPv(args, process.env.LIGHTMUSIC_PV_RESTART, errors)) return false
  console.warn('原编辑器文档仍可响应，渲染控制连接已断。原实例退出后以独立资料完整重跑一次。')
  wire.mark('cleanup')
  await session.close()
  execFileSync(process.execPath, process.argv.slice(1), {
    windowsHide: true,
    stdio: 'inherit',
    env: { ...process.env, LIGHTMUSIC_PV_RESTART: '1', ...(shots && { LIGHTMUSIC_SHOTS: join(shots, 'reconnected') }) }
  })
  return true
}
