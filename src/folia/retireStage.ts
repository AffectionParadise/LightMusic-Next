// 驱动链接 Nebbia 着色器时强制丢失上下文可能阻塞播放器。调用方已停绘并移除监听，
// 等待 GPU 期间仅保留弱引用。
type RetiringStage = {
  readonly isContextLost: boolean
  releaseWhenReady(): boolean
}

function schedule(ref: WeakRef<RetiringStage>, delay: number, deadline: number) {
  setTimeout(() => {
    const stage = ref.deref()
    if (!stage || stage.isContextLost || stage.releaseWhenReady()) return
    // 驱动卡住时禁止无限轮询和同步等待，脱离文档的画布及其 GL 对象仍可回收。
    if (performance.now() < deadline) schedule(ref, Math.min(delay * 2, 250), deadline)
  }, delay)
}

export function retireStage(stage: RetiringStage) {
  schedule(new WeakRef(stage), 32, performance.now() + 15000)
}
