import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const checks = ['--matrix', '--redesign', '--preview']
const modifiers = ['--day', '--english', '--reduce', '--animated', '--late']

export function canRepeatPv(args, restarted, errors) {
  return !restarted && errors.length === 0 && args.filter(arg => checks.includes(arg)).length === 1 &&
    args.every(arg => checks.includes(arg) || modifiers.includes(arg))
}

export async function recoverPvWindow({ error, session, errors, shots, wire }) {
  const args = process.argv.slice(2)
  // 重跑开关只决定是否再开一次，不应跳过原生窗口诊断。追踪模式始终保留首轮失败。
  if (!await session.disconnected(error)) return false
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
