import { windowStamp, type MixDecision, type MixView } from '../../../../core/autoMix'
import type { Bridge, Prefs } from '../../../../shared/model'
import type { NeuralPair, NeuralRequest } from './filters'

// A single bounded worker per pending handover. A late reply can never change
// the graph once either deck is audible in the blend.
export function neuralPrep(api: Bridge, sampleRate: number) {
  let generation = 0,
    current = '',
    worker: Worker | undefined,
    pending = 0,
    data: NeuralPair | undefined
  function stop() {
    clearTimeout(pending)
    worker?.terminate()
    worker = undefined
  }
  function clear() {
    generation++
    stop()
    current = ''
    data = undefined
  }
  function prepare(view: MixView | undefined, p: Prefs) {
    const plan = view?.plan
    if (!view?.neural || !plan?.stems || !p.mixNeural || !p.mixStems || p.mixSuspend || !navigator.gpu)
      return clear()
    const stamp = windowStamp(plan)
    const id = JSON.stringify([view.session, view.key, stamp, p.mixVocals, p.mixBass])
    if (id === current) return
    clear()
    current = id
    const bass = p.mixBass && !['beat', 'bars', 'beats'].includes(plan.kind)
    const ticket = generation
    // Coalesce plan revisions while both beat passes are completing.
    pending = window.setTimeout(() => {
      void api
        .mixWindow(view.session, view.key, stamp)
        .then((input) => {
          if (!input || ticket !== generation) return
          const instance = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
          worker = instance
          const finish = (value?: NeuralPair) => {
            if (instance !== worker) return
            if (
              value?.length === 2 &&
              value.every((a) => a.length === 128 * (Math.ceil(plan.seconds * 50) + 1))
            )
              data = value
            stop()
          }
          instance.onmessage = ({ data }) => finish(data)
          instance.onerror = () => finish()
          pending = window.setTimeout(() => finish(), 45000)
          const request: NeuralRequest = { ...input, plan, bass, vocals: p.mixVocals, sampleRate }
          instance.postMessage(request, [
            input.weights.buffer,
            input.pcm[0].buffer,
            input.pcm[1].buffer
          ] as ArrayBuffer[])
        })
        .catch(() => {
          if (ticket === generation) stop()
        })
    }, 350)
  }
  function take(session: number, key: string, plan: MixDecision, p: Prefs) {
    const result =
      p.mixStems &&
      p.mixNeural &&
      !p.mixSuspend &&
      current === JSON.stringify([session, key, windowStamp(plan), p.mixVocals, p.mixBass])
        ? data
        : undefined
    clear()
    return result
  }
  return { clear, prepare, take }
}
