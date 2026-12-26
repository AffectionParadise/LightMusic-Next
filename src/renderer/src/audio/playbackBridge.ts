import { QueueReceiver } from '../../../core/queueTransfer'
import { progress } from '../features/library/downloadProgress'
import type { Bridge, State } from '../../../shared/model'

// Reconstruct after the isolated-world boundary. Passing a full snapshot
// through contextBridge once per subscriber would clone the library twice.
export function playbackBridge(base: Bridge): Bridge {
  const receiver = new QueueReceiver()
  const observers = new Set<(s: State) => void>()
  let latest: State | undefined
  let ready: Promise<State> | undefined
  let resolve: ((s: State) => void) | undefined
  let waiting = false
  const request = () => {
    if (waiting) return
    waiting = true
    base.requestState()
  }
  base.onDownloadProgress?.(progress.receive)
  base.onQueueUpdate((update) => {
    const sequence = update.performanceSequence
    const start = sequence ? performance.now() : 0
    const state = receiver.receive(update)
    if (sequence) {
      performance.clearMeasures('lm.decode')
      performance.measure('lm.decode', { start, detail: sequence })
    }
    if (!state) return request()
    if (base.onDownloadProgress) progress.bind(state)
    waiting = false
    latest = state
    resolve?.(state)
    resolve = ready = undefined
    for (const observer of observers) observer(state)
  })
  return {
    ...base,
    initial() {
      if (latest) return Promise.resolve(latest)
      if (!ready) {
        ready = new Promise<State>((done) => {
          resolve = done
        })
        request()
      }
      return ready
    },
    onState(observer) {
      observers.add(observer)
      return () => {
        observers.delete(observer)
      }
    }
  }
}
