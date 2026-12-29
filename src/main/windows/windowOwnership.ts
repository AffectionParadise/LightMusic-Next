/**
 * 窗口回调发布前只接受仍由角色表持有的实例。
 * 旧窗口关闭后同角色可能已经替换为新实例，身份比较必须在每次回调时重新执行。
 */
export function ownsWindow<T>(current: T | undefined, candidate: T) {
  return current === candidate
}

/**
 * 退出开始或窗口销毁后不再向旧实例发布状态和命令。
 */
export function canPublishWindow<T extends { isDestroyed: () => boolean }>(
  current: T | undefined,
  candidate: T,
  exiting: boolean
) {
  return !exiting && ownsWindow(current, candidate) && !candidate.isDestroyed()
}
