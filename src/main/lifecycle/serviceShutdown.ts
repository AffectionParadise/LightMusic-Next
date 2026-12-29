export type ShutdownPhase = readonly (() => void)[]

// 退出动作按资源依赖顺序执行，并保证迟到的重复退出不会再次释放资源。
export function createServiceShutdown(markExiting: () => void, phases: readonly ShutdownPhase[]) {
  let stopped = false
  return () => {
    if (stopped) return
    stopped = true
    markExiting()
    for (const phase of phases) {
      for (const close of phase) close()
    }
  }
}
