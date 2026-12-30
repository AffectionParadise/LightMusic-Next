export type ShutdownPhase = readonly (() => void)[]

// 退出动作按资源依赖顺序执行，并保证迟到的重复退出不会再次释放资源。
export function createServiceShutdown(markExiting: () => void, phases: readonly ShutdownPhase[]) {
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    markExiting()
    for (const [stage, phase] of phases.entries()) {
      for (const [index, close] of phase.entries()) {
        try {
          close()
        } catch {
          // 不能让一个失效的原生资源阻止其他服务释放或曲库保存。避免异常原文泄露路径和账号。
          console.error('退出时服务清理失败', { stage, index })
        }
      }
    }
  }
}
