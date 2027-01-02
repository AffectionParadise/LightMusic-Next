// 只有这些内置舞台能在常规帧暂停时独立绘制一次。窗口调度和沙箱宿主须同时认可当前配置。
const supported = new Set([
  'mod:lizi-581-spatial-glass:stage', 'mod:lizi-582-tunnel:stage',
  'mod:lizi-614-portal:stage', 'mod:lizi-674-neon-alley:stage'
])

export function supportsEarlyRedraw(mode: string, frameLimit?: number) {
  return (!frameLimit || frameLimit >= 50) && supported.has(mode)
}
