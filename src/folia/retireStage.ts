// Forcing WEBGL_lose_context while the driver is linking Nebbia's shaders can
// block the entire player. The caller has already stopped drawing and removed
// the canvas listeners. Keep only a weak reference while waiting for the GPU.
type RetiringStage = {
  readonly isContextLost: boolean
  releaseWhenReady(): boolean
}

function schedule(ref: WeakRef<RetiringStage>, delay: number, deadline: number) {
  setTimeout(() => {
    const stage = ref.deref()
    if (!stage || stage.isContextLost || stage.releaseWhenReady()) return
    // A hung driver must not create an endless timer or a synchronous wait.
    // The detached canvas and its GL objects remain eligible for collection.
    if (performance.now() < deadline) schedule(ref, Math.min(delay * 2, 250), deadline)
  }, delay)
}

export function retireStage(stage: RetiringStage) {
  schedule(new WeakRef(stage), 32, performance.now() + 15000)
}
