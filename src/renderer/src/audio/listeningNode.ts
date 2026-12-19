import { listeningSettings, type ListeningPrefs } from '../../../shared/listening'
import stageURL from './sceneProcessor.js?url&no-inline'

// Install on first use. The original link remains audible during module
// loading and is restored if the processor fails. No clock or new output.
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
  input.connect(output)
  let latest: ReturnType<typeof listeningSettings> = null
  let node: AudioWorkletNode | undefined
  let loading = false
  let protectedOutput = false
  let signature = 'null'
  function send(reset: boolean) {
    node?.port.postMessage({ settings: latest, reset, protectedOutput })
  }
  async function load() {
    loading = true
    try {
      await ctx.audioWorklet.addModule(stageURL)
      if (ctx.state === 'closed') return
      node = new AudioWorkletNode(ctx, 'listening-stage', { outputChannelCount: [2] })
      node.onprocessorerror = () => {
        if (!node) return
        input.disconnect(node)
        node.disconnect()
        input.connect(output)
        node = undefined
        report(true)
      }
      send(true)
      input.connect(node)
      node.connect(output)
      input.disconnect(output)
      report(false)
    } catch {
      report(true)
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
      else if (!loading && latest) void load()
    },
    protect(enabled: boolean) {
      protectedOutput = enabled
      send(false)
    },
    flush: () => send(true)
  }
}
