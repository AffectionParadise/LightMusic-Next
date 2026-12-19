import { listeningSettings, type ListeningPrefs } from '../../../shared/listening'
import { onProcessorFailure } from './mixing'
import stageURL from './sceneProcessor.js?url&no-inline'

let failed = false
const listeners = new Set<() => void>()
function report(value: boolean) {
  failed = value
  for (const listener of listeners) listener()
}
export const stageFailed = () => failed
export function subscribeStage(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
export function listeningNode(ctx: AudioContext, input: AudioNode, output: AudioNode) {
  // The worklet returns only the change to each sample. The direct link
  // stays in place even if the worklet has not started or stops rendering.
  input.connect(output)
  let latest: ReturnType<typeof listeningSettings> = null
  let node: AudioWorkletNode | undefined
  let registered = false
  let loading = false
  let protectedOutput = false
  let signature = 'null'
  function discard(target: AudioWorkletNode) {
    if (node !== target) return
    node = undefined
    input.disconnect(target)
    target.disconnect()
    target.port.close()
    report(!!latest)
  }
  function send(reset: boolean) {
    if (!node) return
    try {
      node.port.postMessage({ settings: latest, reset, protectedOutput })
    } catch {
      discard(node)
    }
  }
  async function load() {
    loading = true
    try {
      if (!registered) {
        await ctx.audioWorklet.addModule(stageURL)
        registered = true
      }
      if (!latest || ctx.state === 'closed') return
      const next = new AudioWorkletNode(ctx, 'listening-stage', { outputChannelCount: [2] })
      onProcessorFailure(next, () => discard(next))
      input.connect(next)
      node = next
      next.connect(output)
      send(true)
      if (node === next) report(false)
    } catch {
      if (node) discard(node)
      else if (latest && ctx.state !== 'closed') report(true)
    } finally {
      loading = false
    }
  }
  return {
    configure(p: ListeningPrefs, reset: boolean) {
      const settings = listeningSettings(p)
      const key = JSON.stringify(settings)
      if (signature === key && !reset) return
      signature = key
      latest = settings
      if (node) send(reset)
      else if (!latest) report(false)
      else if (!loading) void load()
    },
    protect(enabled: boolean) {
      protectedOutput = enabled
      send(false)
    },
    flush: () => send(true)
  }
}
