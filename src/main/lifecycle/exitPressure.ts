import type { App, ProcessMetric } from 'electron'
import { spawn } from 'node:child_process'
import { cpus } from 'node:os'
import { fileURLToPath } from 'node:url'

const services = new Set(['network.mojom.NetworkService', 'audio.mojom.AudioService', 'video_capture.mojom.VideoCaptureService'])

// 只带出 Chromium 自有的四类进程。渲染页、下载、分析任务与其他应用不参与调度。
export function exitTargets(metrics: Pick<ProcessMetric, 'pid' | 'creationTime' | 'type' | 'serviceName'>[]) {
  return metrics.filter(m => m.type === 'GPU' || (m.type === 'Utility' && services.has(m.serviceName ?? '')))
    .map(({ pid, creationTime }) => ({ pid, creationTime }))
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
      host.once('quit', () => {
        try {
          const last = sample()
          const total = last.total - first.total, idle = last.idle - first.idle
          if (total <= 0 || idle < 0 || idle > total * 0.15) return
          const targets = exitTargets(host.getAppMetrics())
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
