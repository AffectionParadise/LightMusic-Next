import type { App, ProcessMetric } from 'electron'
import { spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'

const services = new Set(['network.mojom.NetworkService', 'audio.mojom.AudioService', 'video_capture.mojom.VideoCaptureService'])

type Metric = Pick<ProcessMetric, 'pid' | 'creationTime' | 'type' | 'serviceName'>

// 页面卸载后 Electron 可能不再列出渲染进程，但 Windows 仍在等待最后一个后台线程。
// 只补回卸载前的渲染进程。原生服务和主进程优先，分析、下载及外部进程不参与。
export function exitTargets(metrics: Metric[], renderers: Metric[] = []) {
  const targets = new Map<number, number>()
  for (const m of metrics)
    if ((m.type === 'Browser' && m.pid === process.pid) || m.type === 'GPU' ||
        (m.type === 'Utility' && services.has(m.serviceName ?? ''))) targets.set(m.pid, m.creationTime)
  for (const m of [...metrics, ...renderers])
    if (m.type === 'Tab' && !targets.has(m.pid)) targets.set(m.pid, m.creationTime)
  return Array.from(targets, ([pid, creationTime]) => ({ pid, creationTime })).slice(0, 16)
}

function usage() {
  let idle = 0, total = 0
  for (const { times: t } of cpus()) {
    idle += t.idle
    total += t.idle + t.sys + t.user + t.irq + t.nice
  }
  return { idle, total }
}

// 首次请求到最终退出之间取样，包含保存和窗口卸载。仅在原生清理已经不可撤销且系统繁忙时介入。
export function observeExitPressure(host: Pick<App, 'once' | 'getAppMetrics'>, sample = usage, launch = assist) {
  host.once('before-quit', () => {
    try {
      const first = sample()
      const renderers = host.getAppMetrics().filter(m => m.type === 'Tab')
      host.once('quit', () => {
        try {
          const last = sample()
          const total = last.total - first.total, idle = last.idle - first.idle
          if (total <= 0 || idle < 0 || idle > total * 0.15) return
          const targets = exitTargets(host.getAppMetrics(), renderers)
          if (targets.length) launch(targets)
        } catch {
          // 进程可能已经关闭，任何采样失败均沿用 Electron 原有退出流程。
        }
      })
    } catch {
      // 读取系统计时失败时不创建额外进程。
    }
  })
}

function assist(targets: ReturnType<typeof exitTargets>) {
  // 此后 Node 工作线程不再运行。使用随包运行时，独立于调试连接，不继承用户资料、端口或启动参数。
  const worker = spawn(process.execPath, [fileURLToPath(new URL('./exitAssist.js', import.meta.url))], {
    windowsHide: true, stdio: 'ignore',
    env: {
      SystemRoot: process.env.SystemRoot, ELECTRON_RUN_AS_NODE: '1',
      LIGHTMUSIC_EXIT_ASSIST: JSON.stringify({ owner: process.pid, started: Date.now(), targets })
    }
  })
  worker.on('error', () => {})
  worker.unref()
}
